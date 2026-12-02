"""Đóng gói landmark của 131 sign dự án (runs/landmarks/*.npy, đã trích bằng pipeline) thành project131.npz (T=32 x 225).

Chỉ video `eligible` trong runs/landmark_quality.csv. Ghi ra D:\\signbridge_data\\unified\\project131.npz (ngoài repo) để upload lên Drive.
Chạy: python experiments/build_project131.py   (chỉ cần numpy)
"""
import csv
import sys
import unicodedata
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = Path(r'D:\signbridge_data\unified')
T = 32


def resample(a, n=T):
    x, xi = np.linspace(0, 1, len(a)), np.linspace(0, 1, n)
    return np.stack([np.interp(xi, x, a[:, j]) for j in range(a.shape[1])], 1)


rows = [r for r in csv.DictReader(open(ROOT / 'runs' / 'landmark_quality.csv', encoding='utf-8-sig')) if r['eligible'] == 'True']
X = np.stack([resample(np.load(ROOT / 'runs' / 'landmarks' / f"{r['video_id']}.npy")) for r in rows]).astype(np.float32)
names = np.array([unicodedata.normalize('NFC', r['sign_name']) for r in rows])
OUT.mkdir(parents=True, exist_ok=True)
np.savez_compressed(OUT / 'project131.npz', X=X, y=names, sign_id=np.array([r['sign_id'] for r in rows]),
                    video_id=np.array([r['video_id'] for r in rows]), split=np.array([r['split'] for r in rows]))
cnt = {n: int((names == n).sum()) for n in set(names)}
sys.stdout.reconfigure(encoding='utf-8')
print('video:', len(X), '| sign:', len(cnt), '| video/sign min-max:', min(cnt.values()), max(cnt.values()),
      '| sign co >=2 video:', sum(v >= 2 for v in cnt.values()), '| file:', OUT / 'project131.npz', (OUT / 'project131.npz').stat().st_size // 1024, 'KB')
