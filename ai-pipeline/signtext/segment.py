"""B3 (POC): tách luồng landmark liên tục thành các đoạn sign theo sự hiện diện của tay, rồi nhận dạng từng đoạn.

Chỉ dùng cho controlled-domain: ranh giới = khoảng không có tay (hạ tay). Chưa phải continuous sign recognition tự do.
"""
import numpy as np

from . import config, normalizer
from .train import vec


def segments(feats, min_len=8, max_gap=4):
    """feats (N,225) -> [(start, end)) các đoạn có tay; khoảng trống <= max_gap frame được nối lại."""
    active = (np.asarray(feats)[:, 99:] != 0).any(1)
    segs, start, gap = [], None, 0
    for i, a in enumerate(active):
        if a:
            start = i if start is None else start
            gap = 0
        elif start is not None:
            gap += 1
            if gap > max_gap:
                segs.append((start, i - gap + 1))
                start, gap = None, 0
    if start is not None:
        segs.append((start, len(active) - gap))
    return [(s, e) for s, e in segs if e - s >= min_len]


def recognize(feats, bundle, accept=config.CONF_ACCEPT):
    """-> (tokens, details); đoạn confidence thấp -> '<unk>' để normalizer bỏ qua."""
    model, name_of = bundle["model"], bundle["name_of"]
    tokens, details = [], []
    for s, e in segments(feats):
        p = model.predict_proba(vec(feats[s:e])[None])[0]
        i = int(np.argmax(p))
        ok = p[i] >= accept
        tokens.append(name_of[model.classes_[i]] if ok else normalizer.UNKNOWN)
        details.append(dict(start=s, end=e, sign=name_of[model.classes_[i]], confidence=round(float(p[i]), 3), accepted=bool(ok)))
    return tokens, details
