"""Thử nhanh ngưỡng tay (gate) và vài biến thể đặc trưng bằng leave-one-video-out kNN trên landmark đã trích.

Chạy: python experiments/feature_sensitivity.py   (cần `python -m signtext landmarks` trước)
Kết luận đọc ở evidence/B2_feature_experiment.txt: ngưỡng tay quyết định số video eligible; biến thể đặc trưng không cứu được
độ chính xác vì video cùng sign thường là biến thể ký hiệu khác nhau, không phải lặp lại cùng ký hiệu.
"""
import sys
from pathlib import Path

import numpy as np
from sklearn.neighbors import KNeighborsClassifier

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from signtext import config, registry  # noqa: E402
from signtext.train import resample  # noqa: E402

rows = registry.load_manifest()
A = {r["video_id"]: np.load(config.RUN_DIR / "landmarks" / f'{r["video_id"]}.npy') for r in rows}
sign = {r["video_id"]: r["sign_id"] for r in rows}


def hand_rate(a):
    return max((a[:, 99:162] != 0).any(1).mean(), (a[:, 162:] != 0).any(1).mean())


def crop(a):  # cắt đoạn đầu/cuối không có tay
    act = (a[:, 99:] != 0).any(1)
    if act.sum() < 4:
        return a
    i, j = np.where(act)[0][[0, -1]]
    return a[i:j + 1]


def feat(a, mode):
    x = resample(crop(a) if "crop" in mode else a)
    if "hands" in mode:
        x = x[:, 99:]  # bỏ pose, chỉ giữ tay
    if "vel" in mode:
        x = np.concatenate([x, np.diff(x, axis=0, prepend=x[:1])], 1)
    return x.ravel()


def loo(vids, mode):
    X, y = np.stack([feat(A[v], mode) for v in vids]), np.array([sign[v] for v in vids])
    idx = [i for i, g in enumerate(y) if (y == g).sum() >= 2]
    hit = sum(KNeighborsClassifier(1, metric="cosine").fit(X[np.arange(len(y)) != i], y[np.arange(len(y)) != i])
              .predict(X[i:i + 1])[0] == y[i] for i in idx)
    return hit, len(idx)


print("Số video có ít nhất 1 tay đủ tỉ lệ frame (trên 148 video):")
for th in (0.5, 0.35, 0.25, 0.15, 0.05):
    n = [v for v, a in A.items() if hand_rate(a) >= th]
    print(f"  ngưỡng >= {th:<4} -> {len(n):>3} video, {len({sign[v] for v in n}):>3} sign")
print("\nLeave-one-video-out kNN (đúng / số video thuộc sign có >=2 video; ngẫu nhiên ~ 1/100):")
for th in (0.5, 0.25):
    vids = [v for v, a in A.items() if hand_rate(a) >= th]
    for mode in ("base", "crop", "hands", "crop hands", "crop hands vel"):
        h, n = loo(vids, mode)
        print(f"  ngưỡng tay {th:<4} đặc trưng={mode:<15} {h}/{n}")
