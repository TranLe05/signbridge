"""C1: xuất model logreg sang định dạng chạy trên thiết bị (android-app) + fixture kiểm tra khớp Python <-> TypeScript.

weights.bin = float32 little-endian: mean[D] | scale[D] | coef[K*D] | intercept[K]; meta.json mô tả offset, class, version.
Fixture: vài chuỗi landmark thật cùng xác suất Python kỳ vọng, và 1 frame landmark thô cùng vector 225 kỳ vọng.
"""
import hashlib
import json
from types import SimpleNamespace

import joblib
import numpy as np

from . import config, landmarks, quality
from .train import vec

OUT = config.ROOT.parent / "android-app" / "public" / "models" / "signtext"
FIXTURE = config.ROOT.parent / "android-app" / "src" / "features" / "recognition" / "engine" / "__fixtures__" / "parity.json"


def run():
    b = joblib.load(config.RUN_DIR / "model" / "baseline_logreg.joblib")
    scaler, lr = b["model"].steps[0][1], b["model"].steps[1][1]
    assert list(lr.classes_) == b["classes"]
    D, K = lr.coef_.shape[1], lr.coef_.shape[0]
    parts = [scaler.mean_, scaler.scale_, lr.coef_.ravel(), lr.intercept_]
    blob = np.concatenate([p.astype("<f4") for p in parts]).astype("<f4")
    OUT.mkdir(parents=True, exist_ok=True)
    blob.tofile(OUT / "weights.bin")
    meta = dict(modelVersion=b["modelVersion"], preprocessingVersion=b["preprocessingVersion"], datasetVersion=b["datasetVersion"],
                T=b["T"], dim=D, weightsSha256=hashlib.sha256(blob.tobytes()).hexdigest(), classes=b["classes"], names=[b["name_of"][c] for c in b["classes"]],
                layout=dict(mean=0, scale=D, coef=2 * D, intercept=2 * D + K * D), floats=int(blob.size),
                thresholds=dict(accept=config.CONF_ACCEPT, unknown=config.CONF_UNKNOWN, smoothK=config.SMOOTH_K, window=config.WINDOW,
                                minFill=config.MIN_FILL, stride=config.STRIDE, noHandFrames=config.NO_HAND_FRAMES, idleMotion=config.IDLE_MOTION))
    json.dump(meta, open(OUT / "meta.json", "w", encoding="utf-8"), ensure_ascii=False)

    rng = np.random.default_rng(0)
    seqs = []
    for q in [q for q in quality.load() if q["eligible"]][::40][:4]:
        a = np.round(np.load(config.RUN_DIR / "landmarks" / f'{q["video_id"]}.npy'), 5).astype(np.float32)
        p = b["model"].predict_proba(vec(a)[None])[0]
        seqs.append(dict(video=q["filename"], frames=a.tolist(), proba=[round(float(x), 7) for x in p]))
    pts = lambda n: [dict(x=float(rng.random()), y=float(rng.random()), z=float(rng.normal() * .1)) for _ in range(n)]
    pose, lh, rh = pts(33), pts(21), pts(21)
    P = lambda l: [SimpleNamespace(**p) for p in l]
    expect = landmarks.frame_feat(SimpleNamespace(pose_landmarks=P(pose), left_hand_landmarks=P(lh), right_hand_landmarks=None))
    FIXTURE.parent.mkdir(parents=True, exist_ok=True)
    json.dump(dict(sequences=seqs, frame=dict(pose=pose, left=lh, right=None, expect=[round(float(x), 6) for x in expect])),
              open(FIXTURE, "w"), separators=(",", ":"))
    return dict(weights_bytes=int(blob.nbytes), classes=K, dim=D, fixture_sequences=len(seqs), out=str(OUT))
