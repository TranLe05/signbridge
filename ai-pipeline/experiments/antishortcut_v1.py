"""P0b: thử các bộ đặc trưng CHỐNG LỐI TẮT (người ký/phiên quay/khung hình) trên dataset v1.

Với mỗi bộ đặc trưng đo 4 thứ (logreg, T=32 trên clip thô chưa cắt):
 (1) chéo nguồn trên 5 từ có ở cả visign và KhangCN (huấn luyện nguồn này, thử nguồn kia): CÀNG CAO CÀNG TỐT (phải khái quát qua người/nền khác);
 (2) nhận ra NGUỒN từ đặc trưng (visign hay KhangCN), chia theo phiên: CÀNG THẤP CÀNG TỐT (đặc trưng ít chứa dấu vết miền);
 (3) trong-nguồn trên 5 từ (chia theo phiên) và (4) KhangCN 10 lớp (chia theo phiên): giảm so với F0 là dấu hiệu bỏ được lối tắt, không phải xấu đi.
Chạy: python experiments/antishortcut_v1.py     Đầu ra: D:/signbridge_data/v1/antishortcut.json
"""
import csv
import json
import sys
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from signtext.train import resample  # noqa: E402

V1 = Path(r"D:\signbridge_data\v1")
T = 32
UPPER = [0, 2, 5, 9, 10, 11, 12]  # mũi, mắt, miệng, vai
ARMS = [13, 14, 15, 16]  # khuỷu, cổ tay
SHARED = ["Cảm ơn", "Ăn", "Xin lỗi", "Đi", "Uống"]


def pose_xy(a, ids):
    return np.stack([a[:, 3 * i:3 * i + 2] for i in ids], 1).reshape(len(a), -1)


def hand_local(a):
    out = []
    for s in (99, 162):
        h = a[:, s:s + 63].reshape(len(a), 21, 3)
        present = np.any(h != 0, (1, 2))
        loc = h - h[:, :1]
        size = np.linalg.norm(h[:, 9] - h[:, 0], axis=1) + 1e-6
        loc = loc / size[:, None, None]
        loc[~present] = 0
        out.append(loc.reshape(len(a), -1))
    return np.hstack(out)


def rest(a, k=4):
    ok = a[np.any(a[:, :99] != 0, 1)]
    return ok[:k].mean(0) if len(ok) else np.zeros(a.shape[1], np.float32)


def feats(a, name):
    pose_present = np.any(a[:, :99] != 0, 1)
    if name == "F0_pp1_goc":
        return a
    if name == "F1_tru_tu_the_nghi":  # pose trừ tư thế nghỉ của chính clip; tay giữ nguyên
        p = a[:, :99] - rest(a)[:99]
        p[~pose_present] = 0
        return np.hstack([p, a[:, 99:]])
    if name == "F2_than_tren_xy":  # bỏ hông/chân, bỏ z của pose; tay giữ tương đối vai
        return np.hstack([pose_xy(a, UPPER + ARMS), a[:, 99:]])
    if name == "F3_tay_cuc_bo+vi_tri":  # hình dạng tay cục bộ (bất biến khoảng cách) + vị trí khuỷu/cổ tay/mũi
        return np.hstack([hand_local(a), pose_xy(a, [0] + ARMS)])
    if name == "F4_chi_dong_hoc":  # hình dạng tay cục bộ + VẬN TỐC khuỷu/cổ tay (bỏ hết vị trí tuyệt đối)
        p = pose_xy(a, ARMS)
        v = np.vstack([np.zeros((1, p.shape[1])), np.diff(p, axis=0)])
        v[~pose_present] = 0
        return np.hstack([hand_local(a), v])
    if name == "F5_vi_tri_tru_nghi":  # như F3 nhưng vị trí trừ vị trí lúc nghỉ của clip
        p = pose_xy(a, [0] + ARMS)
        r = pose_xy(rest(a)[None], [0] + ARMS)[0]
        p = p - r
        p[~pose_present] = 0
        return np.hstack([hand_local(a), p])
    raise ValueError(name)


NAMES = ["F0_pp1_goc", "F1_tru_tu_the_nghi", "F2_than_tren_xy", "F3_tay_cuc_bo+vi_tri", "F4_chi_dong_hoc", "F5_vi_tri_tru_nghi"]


def model():
    return make_pipeline(StandardScaler(), LogisticRegression(max_iter=300))


def gcv(X, y, g, seed=0):
    acc = []
    for tr, te in StratifiedGroupKFold(5, shuffle=True, random_state=seed).split(X, y, g):
        acc.append((model().fit(X[tr], y[tr]).predict(X[te]) == y[te]).mean())
    return float(np.mean(acc)), float(np.std(acc))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    rows = [r for r in csv.DictReader(open(V1 / "clips.csv", encoding="utf-8-sig")) if r["role"] == "sign"]
    raw = {}
    for r in rows:
        f = V1 / "landmarks" / f"{r['clip_id']}.npy"
        if f.exists():
            a = np.load(f)
            if np.any(a[:, :99] != 0, 1).mean() >= 0.6:
                raw[r["clip_id"]] = a
    rows = [r for r in rows if r["clip_id"] in raw]
    src = np.array([r["source"] for r in rows])
    lab = np.array([r["label"] for r in rows])
    ses = np.array([r["session"] for r in rows])
    sh = np.isin(lab, SHARED)
    kh = src == "khang"
    print("clip:", len(rows), "| 5 tu chung:", int(sh.sum()), {s: int((sh & (src == s)).sum()) for s in ("visign", "khang")}, "| khang 10 lop:", int(kh.sum()))
    maj = max(np.mean(lab[sh & (src == "khang")] == w) for w in SHARED)
    print("moc: ngau nhien 5 tu = 0.200 | lop lon nhat (khang) = %.3f | nguon lon nhat = %.3f" % (maj, max(np.mean(src[sh] == "khang"), 1 - np.mean(src[sh] == "khang"))))
    res = {}
    for name in NAMES:
        X = np.stack([resample(feats(raw[r["clip_id"]], name), T).astype(np.float32).ravel() for r in rows])
        X = np.nan_to_num(X)
        a2b = (model().fit(X[sh & (src == "visign")], lab[sh & (src == "visign")]).predict(X[sh & (src == "khang")]) == lab[sh & (src == "khang")]).mean()
        b2a = (model().fit(X[sh & (src == "khang")], lab[sh & (src == "khang")]).predict(X[sh & (src == "visign")]) == lab[sh & (src == "visign")]).mean()
        sid = gcv(X[sh], (src[sh] == "khang").astype(int), ses[sh])
        win_v = gcv(X[sh & (src == "visign")], lab[sh & (src == "visign")], ses[sh & (src == "visign")])
        win_k = gcv(X[sh & kh], lab[sh & kh], ses[sh & kh])
        k10 = gcv(X[kh], lab[kh], ses[kh])
        res[name] = dict(dim=int(X.shape[1] // T), cross_visign_to_khang=round(float(a2b), 3), cross_khang_to_visign=round(float(b2a), 3),
                         cross_mean=round(float((a2b + b2a) / 2), 3), source_id=round(sid[0], 3), within_visign_5=round(win_v[0], 3),
                         within_khang_5=round(win_k[0], 3), khang_10class=round(k10[0], 3))
        print("%-22s dim %3d | CHEO vis->kh %.3f kh->vis %.3f (TB %.3f) | nhan ra NGUON %.3f | trong-nguon visign5 %.3f khang5 %.3f | khang10 %.3f" % (
            name, res[name]["dim"], a2b, b2a, res[name]["cross_mean"], sid[0], win_v[0], win_k[0], k10[0]), flush=True)
    json.dump(res, open(V1 / "antishortcut.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("xong")


if __name__ == "__main__":
    main()
