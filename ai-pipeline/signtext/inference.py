"""B0/B1/C0: RecognitionAdapter - cửa sổ trượt landmark -> Prediction theo contract, có Unknown/Reject, smoothing, dedup.

push(feat) nhận 1 vector 225 / frame (từ landmarks.Extractor.feat). Chỉ trả Prediction khi state ĐỔI hoặc có sign
mới được chấp nhận - không phát mỗi frame.
"""
import time
import uuid
from collections import Counter, deque
from dataclasses import asdict, dataclass, field

import joblib
import numpy as np

from . import config, normalizer
from .train import vec

STATES = ("loading", "no_hand", "idle", "low_confidence", "unknown", "recognized", "model_error")


@dataclass
class Prediction:
    state: str
    signId: str | None = None
    signName: str | None = None
    confidence: float = 0.0
    topK: list = field(default_factory=list)
    modelVersion: str = ""
    preprocessingVersion: str = ""
    timestamp: float = 0.0
    textStandard: str | None = None
    textSimplified: str | None = None
    predictionId: str = field(default_factory=lambda: uuid.uuid4().hex)

    def to_dict(self):
        return asdict(self)


class RecognitionAdapter:
    def __init__(self, model_path=None, bundle=None, accept=config.CONF_ACCEPT, unknown=config.CONF_UNKNOWN,
                 smooth_k=config.SMOOTH_K):
        b = bundle or joblib.load(model_path or config.RUN_DIR / "model" / "baseline_logreg.joblib")
        self.model, self.name_of = b["model"], b["name_of"]
        self.model_version, self.pp_version = b["modelVersion"], b["preprocessingVersion"]
        self.accept, self.unknown, self.smooth_k = accept, unknown, smooth_k
        self.reset()

    def reset(self):
        self.buf, self.hist = deque(maxlen=config.WINDOW), deque(maxlen=self.smooth_k)
        self.no_hand, self.n, self.last_state, self.last_sign = 0, 0, None, None
        self.counts = Counter()

    def reject_rate(self):
        """Tỉ lệ dự đoán bị từ chối (unknown + low_confidence) / tổng số lần chạy model."""
        total = sum(self.counts.values())
        return (self.counts["unknown"] + self.counts["low_confidence"]) / total if total else 0.0

    def _emit(self, state, ts, sign=None, conf=0.0, top=None):
        text = std = None
        if state == "recognized":
            std = normalizer.to_standard([self.name_of[sign]])
            text = normalizer.to_simplified(std)
        return Prediction(state=state, signId=sign, signName=self.name_of.get(sign), confidence=round(float(conf), 4),
                          topK=top or [], modelVersion=self.model_version, preprocessingVersion=self.pp_version,
                          timestamp=ts, textStandard=std, textSimplified=text)

    def _transition(self, state, ts):
        if state == self.last_state:
            return None
        self.last_state = state
        return self._emit(state, ts)

    def push(self, feat, ts=None):
        ts = time.time() if ts is None else ts
        hands = feat[99:]
        if not hands.any():
            self.no_hand += 1
            if self.no_hand < config.NO_HAND_FRAMES:
                return None
            self.buf.clear()
            self.hist.clear()
            self.last_sign = None  # tay biến mất = ranh giới giữa 2 sign -> cho phép phát lại cùng sign
            return self._transition("no_hand", ts)
        self.no_hand = 0
        self.buf.append(feat)
        self.n += 1
        if len(self.buf) < config.MIN_FILL:
            return self._transition("loading", ts)
        if self.n % config.STRIDE:
            return None
        recent = np.array(self.buf)[-config.MIN_FILL:, 99:]
        if np.abs(np.diff(recent, axis=0)).mean() < config.IDLE_MOTION:
            self.last_sign = None
            return self._transition("idle", ts)
        try:
            p = self.model.predict_proba(vec(self.buf, self.pp_version)[None])[0]
        except Exception:
            return self._transition("model_error", ts)
        order = np.argsort(-p)[:3]
        top = [dict(signId=self.model.classes_[i], signName=self.name_of[self.model.classes_[i]], confidence=round(float(p[i]), 4))
               for i in order]
        sign, conf = self.model.classes_[order[0]], float(p[order[0]])
        state = "unknown" if conf < self.unknown else "low_confidence" if conf < self.accept else "recognized"
        self.counts[state] += 1
        self.hist.append((state, sign))
        if state != "recognized":
            if state == self.last_state:
                return None  # không spam: chỉ phát khi state đổi
            self.last_state = state
            return self._emit(state, ts, sign if state == "low_confidence" else None, conf, top)
        if len(self.hist) < self.smooth_k or any(h != ("recognized", sign) for h in self.hist):
            return None  # chưa ổn định: chờ đủ K lần liên tiếp cùng sign
        if sign == self.last_sign:
            return None  # dedup: không phát lại cùng sign cho tới khi no_hand/idle
        self.last_sign, self.last_state = sign, "recognized"
        return self._emit("recognized", ts, sign, conf, top)
