"""Thu hẹp khoảng cách DWPose -> MediaPipe. Chạy trên Colab SAU multivsl_mp_check.py (dùng lại cache MediaPipe + npz DWPose).

Giả thuyết: MediaPipe mất tay ở ~28% frame (tay thả xuống/ra mép khung), DWPose thì gần như luôn trả tay
-> model học trên DWPose chưa từng thấy "tay = 0". Thử:
  plain      : train DWPose như cũ                       -> test MP thô / MP nội suy tay
  mask       : train DWPose, che tay khi điểm tin cậy tay < TH (TH chọn để tỉ lệ có-tay khớp MediaPipe)
  mask+fill  : như mask, nhưng nội suy tay bị mất ở CẢ train lẫn test (app làm được y hệt)
Đầu ra: /content/mvcheck/fix_result.json
"""
import json
import os
import pickle

import numpy as np

exec(open("/content/multivsl_mp_check.py", encoding="utf-8").read().replace("\nmain()\n", "\n"))
HANDS = (slice(10, 31), slice(31, 52))


def fill(P):
    """Nội suy tuyến tính tay bị mất theo thời gian (ngoài 2 đầu thì giữ giá trị gần nhất)."""
    P = P.copy()
    t = np.arange(len(P))
    for s in HANDS:
        ok = ~np.isnan(P[:, s.start, 0])
        if 0 < ok.sum() < len(P):
            for j in range(s.start, s.stop):
                for c in (0, 1):
                    P[~ok, j, c] = np.interp(t[~ok], t[ok], P[ok, j, c])
    return P


def hand_scores(z):
    sc = z["all_score"].astype(np.float32)
    return sc[:, DW_LH].mean(1), sc[:, DW_RH].mean(1)


def dw_masked(z, wh, th):
    P = dw_points(z, wh)
    ls, rs = hand_scores(z)
    P[ls < th, HANDS[0]] = np.nan
    P[rs < th, HANDS[1]] = np.nan
    return P


def main():
    names = hf_list()
    dw_rel = {os.path.basename(n): n for n in names if n.startswith("data/") and n.endswith(".npz")}
    mp_out = pickle.load(open(WORK + "/mp_cache.pkl", "rb"))
    demo = []
    for p, (po, l, r, wh) in mp_out.items():
        m = PAT.search(os.path.basename(p))
        f = os.path.join(WORK, "dw", os.path.basename(p)[:-4] + ".npz")
        if m and m.group(2) == "center" and os.path.exists(f):
            demo.append((p, int(m.group(1)), int(m.group(3)), np.load(f), po, l, r, wh))
    # 1) hiệu chỉnh ngưỡng: tỉ lệ có-tay của DWPose theo ngưỡng điểm vs MediaPipe, + độ trùng từng frame
    mp_det, dw_sc = [], []
    for _, _, _, z, po, l, r, wh in demo:
        n = min(len(l), len(z["all_score"]))
        ls, rs = hand_scores(z)
        mp_det += [~np.isnan(l[:n, 0, 0]), ~np.isnan(r[:n, 0, 0])]
        dw_sc += [ls[:n], rs[:n]]
    mp_det, dw_sc = np.concatenate(mp_det), np.concatenate(dw_sc)
    calib = {round(th, 2): dict(rate=round(float((dw_sc >= th).mean()), 3), agree=round(float(((dw_sc >= th) == mp_det).mean()), 3)) for th in np.arange(0.3, 0.96, 0.05)}
    th = min(calib, key=lambda k: abs(calib[k]["rate"] - mp_det.mean()))
    log(f"HIEU CHINH: MP co tay {mp_det.mean():.3f} | chon TH={th} -> {calib[th]} | bang {json.dumps(calib)}")
    # 2) đặc trưng demo
    D = dict(y=[], s=[], dw=[], dw_mask=[], mp=[], mp_fill=[], dw_mask_fill=[])
    for p, sg, gl, z, po, l, r, wh in demo:
        fs = tuple(int(v) for v in z["frame_size"])
        Pm = mp_points(po, l, r, wh)
        cand = dict(dw=dw_points(z, fs), dw_mask=dw_masked(z, fs, th), mp=Pm, mp_fill=fill(Pm))
        cand["dw_mask_fill"] = fill(cand["dw_mask"])
        f = {k: feats(v) for k, v in cand.items()}
        if f["dw"][1] >= 0.6 and f["mp"][1] >= 0.6:
            D["y"].append(gl)
            D["s"].append(sg)
            for k in cand:
                D[k].append(f[k][0])
    D = {k: np.array(v) for k, v in D.items()}
    # 3) tập train DWPose (cùng gloss, trừ chính clip demo)
    demo_names = {os.path.basename(d[0])[:-4] + ".npz" for d in demo}
    gl_set = set(D["y"].tolist())
    Tr = dict(y=[], s=[], plain=[], mask=[], mask_fill=[])
    for b in dw_rel:
        m = PAT.search(b)
        f = os.path.join(WORK, "dw", b)
        if not m or int(m.group(3)) not in gl_set or b in demo_names or not os.path.exists(f):
            continue
        try:
            z = np.load(f)
            fs = tuple(int(v) for v in z["frame_size"])
            fp, g = feats(dw_points(z, fs))
        except Exception:  # noqa: BLE001 — file tải dở
            continue
        if g < 0.6:
            continue
        Pk = dw_masked(z, fs, th)
        Tr["plain"].append(fp)
        Tr["mask"].append(feats(Pk)[0])
        Tr["mask_fill"].append(feats(fill(Pk))[0])
        Tr["y"].append(int(m.group(3)))
        Tr["s"].append(int(m.group(1)))
    Tr = {k: np.array(v) for k, v in Tr.items()}
    log(f"train {len(Tr['y'])} clip | demo {len(D['y'])} clip")
    plan = {"plain": ["dw", "mp", "mp_fill"], "mask": ["dw_mask", "mp", "mp_fill"], "mask_fill": ["dw_mask_fill", "mp_fill"]}
    tot = {}
    for fold in (0, 1):
        trm, tem = Tr["s"] % 2 != fold, D["s"] % 2 == fold
        tem &= np.isin(D["y"], np.unique(Tr["y"][trm]))
        for tv, tests in plan.items():
            r_ = gru(Tr[tv][trm], Tr["y"][trm], {k: (D[k][tem], D["y"][tem]) for k in tests}, epochs=30)
            log(f"  nhom {fold} train={tv}: {json.dumps(r_)}")
            for k, v in r_.items():
                t = tot.setdefault(f"{tv}->{k}", dict(n=0, top1=0.0, top5=0.0))
                t["n"] += v["n"]; t["top1"] += v["top1"] * v["n"]; t["top5"] += v["top5"] * v["n"]
    out = dict(threshold=th, mp_hand_rate=round(float(mp_det.mean()), 3), calib=calib,
               results={k: dict(n=v["n"], top1=round(v["top1"] / v["n"], 4), top5=round(v["top5"] / v["n"], 4)) for k, v in tot.items()})
    log("KET QUA: " + json.dumps(out["results"]))
    json.dump(out, open(WORK + "/fix_result.json", "w"), indent=2)
    log("xong")


main()
