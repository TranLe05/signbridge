"""P0: từ landmark đã trích -> cắt đoạn nghỉ -> T=32 -> dataset_v1.npz + kiểm tra nhãn chéo nguồn + bảng lệch miền.

Đầu vào : D:/signbridge_data/v1/{clips.csv, extract_index.csv, landmarks/*.npy}
Đầu ra  : D:/signbridge_data/v1/dataset_v1.npz, summary_v1.json (in ra màn hình)
Chạy    : python experiments/build_dataset_v1.py
"""
import csv
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from signtext import config  # noqa: E402
from signtext.segment import segments  # noqa: E402
from signtext.train import resample  # noqa: E402

V1 = Path(r"D:\signbridge_data\v1")
T = config.T
MARGIN = 2  # giữ thêm 2 frame quanh đoạn có tay


def trim(f):
    """Cắt đoạn nghỉ đầu/cuối theo sự hiện diện của tay (segment.segments); không có đoạn nào -> giữ nguyên."""
    segs = segments(f, min_len=6, max_gap=4)
    if not segs:
        return f, False
    a, b = max(0, segs[0][0] - MARGIN), min(len(f), segs[-1][1] + MARGIN)
    return f[a:b], True


def stats(feats):
    pose = np.mean([np.any(x[:, :99] != 0, 1).mean() for x in feats])
    left = np.mean([np.any(x[:, 99:162] != 0, 1).mean() for x in feats])
    right = np.mean([np.any(x[:, 162:] != 0, 1).mean() for x in feats])
    wy = np.mean([x[:, [46, 49]].mean() for x in feats])
    hs = np.mean([np.abs(x[:, 99:162][x[:, 99:162] != 0]).mean() for x in feats if (x[:, 99:162] != 0).any()])
    return dict(n=len(feats), pose=round(float(pose), 2), left=round(float(left), 2), right=round(float(right), 2), wrist_y=round(float(wy), 2), hand_span=round(float(hs), 2),
                frames=round(float(np.mean([len(x) for x in feats])), 1))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    clips = {r["clip_id"]: r for r in csv.DictReader(open(V1 / "clips.csv", encoding="utf-8-sig"))}
    idx = {r["clip_id"]: r for r in csv.DictReader(open(V1 / "extract_index.csv", encoding="utf-8"))}
    X, rows, raw_by_src, trim_by_src, dropped = [], [], defaultdict(list), defaultdict(list), Counter()
    for cid, c in clips.items():
        f = V1 / "landmarks" / f"{cid}.npy"
        if not f.exists():
            dropped["chua_trich"] += 1
            continue
        a = np.load(f)
        pose = float(np.any(a[:, :99] != 0, 1).mean())
        hand = float(np.any(a[:, 99:] != 0, 1).mean())
        if pose < config.MIN_POSE_RATE:
            dropped["pose_thap"] += 1
            continue
        if c["role"] == "sign" and hand < config.MIN_HAND_RATE:
            dropped["it_tay"] += 1
            continue
        b, ok = trim(a) if c["role"] != "negative" or c["label"] != "__idle__" else (a, False)
        if len(b) < 6:
            dropped["qua_ngan"] += 1
            continue
        if c["role"] == "sign":
            raw_by_src[c["source"]].append(a)
            trim_by_src[c["source"]].append(b)
        X.append(resample(b, T).astype(np.float32))
        rows.append(dict(c, trimmed=int(ok), frames_raw=len(a), frames_trim=len(b)))
    X = np.stack(X)
    np.savez_compressed(V1 / "dataset_v1.npz", X=X, clip_id=np.array([r["clip_id"] for r in rows]), label=np.array([r["label"] for r in rows]),
                        role=np.array([r["role"] for r in rows]), source=np.array([r["source"] for r in rows]), session=np.array([r["session"] for r in rows]),
                        orig_class=np.array([r["orig_class"] for r in rows]))
    print("dataset_v1:", X.shape, "| bo qua:", dict(dropped))
    print("theo vai tro:", dict(Counter(r["role"] for r in rows)))
    by = defaultdict(Counter)
    for r in rows:
        if r["role"] == "sign":
            by[r["label"]][r["source"]] += 1
    print("tang A (clip dung duoc, theo nguon):")
    for w, c in sorted(by.items(), key=lambda kv: -sum(kv[1].values())):
        print("  %-12s %4d  %s" % (w, sum(c.values()), dict(c)))
    print("cat doan nghi: %d/%d clip sign duoc cat | frame TB truoc -> sau: %.1f -> %.1f" % (
        sum(r["trimmed"] for r in rows if r["role"] == "sign"), sum(1 for r in rows if r["role"] == "sign"),
        np.mean([r["frames_raw"] for r in rows if r["role"] == "sign"]), np.mean([r["frames_trim"] for r in rows if r["role"] == "sign"])))
    print("LECH MIEN (clip sign): truoc cat / sau cat")
    for s in raw_by_src:
        print("  %-7s raw %s" % (s, stats(raw_by_src[s])))
        print("  %-7s cat %s" % (s, stats(trim_by_src[s])))
    # --- kiểm tra nhãn chéo nguồn ---
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    lab, src, role = (np.array([r[k] for r in rows]) for k in ("label", "source", "role"))
    flat = X.reshape(len(X), -1)
    both = [w for w, c in by.items() if len(c) == 2]
    print("\nKIEM TRA CHEO NGUON, tu co ca 2 nguon:", both)
    for a, b in (("visign", "khang"), ("khang", "visign")):
        tr = (role == "sign") & (src == a) & np.isin(lab, both)
        te = (role == "sign") & (src == b) & np.isin(lab, both)
        if tr.sum() == 0 or te.sum() == 0:
            continue
        m = make_pipeline(StandardScaler(), LogisticRegression(max_iter=300)).fit(flat[tr], lab[tr])
        p = m.predict(flat[te])
        per = {w: round(float((p[lab[te] == w] == w).mean()), 2) for w in both if (lab[te] == w).any()}
        print("  train %-6s -> test %-6s | top1 %.3f (ngau nhien 1/%d = %.2f) | tung tu %s" % (a, b, (p == lab[te]).mean(), len(both), 1 / len(both), per))
    # lớp nghi nhầm: khang 'toi' / 'buoi_toi' được mô hình (huấn luyện trên mọi clip sign) gán nhãn gì
    tr = role == "sign"
    m = make_pipeline(StandardScaler(), LogisticRegression(max_iter=300)).fit(flat[tr], lab[tr])
    for oc in ("toi", "buoi_toi"):
        sel = np.array([r["orig_class"] == oc for r in rows])
        if sel.any():
            print("  khang '%s' (%d clip) bi gan nhan: %s" % (oc, sel.sum(), dict(Counter(m.predict(flat[sel])).most_common(5))))
    # khối nghi trùng phiên
    print("\nso session:", len({r["session"] for r in rows}), "| ghi chu: session KhangCN chi la khoi 15 clip lien tiep, KHONG phai nguoi ky")


if __name__ == "__main__":
    main()
