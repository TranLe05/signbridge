"""Kiểm tra khoảng cách DWPose ↔ MediaPipe trên video demo Multi-VSL (chạy trên COLAB, Drive đã mount).

1) Chạy MediaPipe HolisticLandmarker (VIDEO mode, cùng file .task với app) trên video demo góc chính diện.
2) So từng frame với keypoint DWPose của CÙNG clip (Tri1/Multi-VSL-front-skeleton): sai lệch điểm (đơn vị rộng vai), tỉ lệ bắt được tay.
3) Kiểm tra chuyển giao: huấn luyện BiGRU trên DWPose của người ký KHÔNG có trong demo (cùng tập gloss), thử trên demo
   bằng đặc trưng DWPose và bằng đặc trưng MediaPipe -> chênh lệch = cái giá khi đổi định dạng keypoint.
Đặc trưng: 10 điểm thân trên + 2 bàn tay, toạ độ PIXEL, gốc giữa 2 vai, thang rộng vai, T=32. Đầu ra: /content/mvcheck/result.json
"""
import glob
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np

ROOT = "/content/drive/MyDrive/signbridge_data"
DEMO = ROOT + "/multivsl_wacv"
WORK = "/content/mvcheck"
REPO = "Tri1/Multi-VSL-front-skeleton"
TASK_URL = "https://storage.googleapis.com/mediapipe-models/holistic_landmarker/holistic_landmarker/float16/1/holistic_landmarker.task"
TASK_SHA = "e2dab61191e2dcd0a15f943d8e3ed1dce13c82dfa597b9dd39f562975a50c3f8"
PAT = re.compile(r"signer(\d+)_(center|left|right)_ord\d+_(\d+)\.(?:mp4|npz)$")
DW_BODY = [0, 1, 2, 3, 4, 5, 6, 7, 14, 15]  # mũi, cổ, vai/khuỷu/cổ tay PHẢI, vai/khuỷu/cổ tay TRÁI, mắt P, mắt T
DW_LH, DW_RH = list(range(86, 107)), list(range(107, 128))
MP_BODY = [0, None, 12, 14, 16, 11, 13, 15, 5, 2]  # None = cổ = giữa vai 11/12
T = 32
t0 = time.time()
log = lambda s: print(f"{s}  | {time.time() - t0:.0f}s", flush=True)
UA = {"User-Agent": "curl/8"}


def setup():
    os.makedirs(WORK, exist_ok=True)
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "mediapipe"], check=True)
    task = WORK + "/holistic_landmarker.task"
    if not os.path.exists(task):
        urllib.request.urlretrieve(TASK_URL, task)
    sha = hashlib.sha256(open(task, "rb").read()).hexdigest()
    log(f"task sha256 khop app: {sha == TASK_SHA}")
    return task


def hf_list():
    return [s["rfilename"] for s in json.loads(urllib.request.urlopen(urllib.request.Request(f"https://huggingface.co/api/datasets/{REPO}", headers=UA), timeout=120).read())["siblings"]]


def hf_get(rel):
    dst = os.path.join(WORK, "dw", os.path.basename(rel))
    if not os.path.exists(dst):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        for _ in range(4):
            try:
                open(dst, "wb").write(urllib.request.urlopen(urllib.request.Request(f"https://huggingface.co/datasets/{REPO}/resolve/main/{urllib.parse.quote(rel)}", headers=UA), timeout=60).read())
                break
            except Exception:  # noqa: BLE001
                time.sleep(1)
    return dst


def mp_extract(args):
    path, task = args
    import cv2
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions
    from mediapipe.tasks.python.vision import HolisticLandmarker, HolisticLandmarkerOptions, RunningMode
    det = HolisticLandmarker.create_from_options(HolisticLandmarkerOptions(base_options=BaseOptions(model_asset_path=task), running_mode=RunningMode.VIDEO))
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    pose, lh, rh, i, last = [], [], [], 0, -1
    while True:
        ok, fr = cap.read()
        if not ok or i >= 400:
            break
        ts = max(int(i * 1000 / fps), last + 1)
        last = ts
        r = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(fr, cv2.COLOR_BGR2RGB)), ts)
        def arr(l, n):
            l = l[0] if l and isinstance(l[0], (list, tuple)) else l
            return np.array([[p.x, p.y] for p in l[:n]], np.float32) if l else np.full((n, 2), np.nan, np.float32)
        pose.append(arr(r.pose_landmarks, 33))
        lh.append(arr(r.left_hand_landmarks, 21))
        rh.append(arr(r.right_hand_landmarks, 21))
        i += 1
    det.close()
    cap.release()
    return path, np.stack(pose) if pose else None, np.stack(lh) if lh else None, np.stack(rh) if rh else None, (w, h)


def mp_points(pose, lh, rh, wh):
    """-> (N, 52, 2) pixel theo thứ tự DW_BODY + tay trái + tay phải."""
    neck = (pose[:, 11] + pose[:, 12]) / 2
    body = np.stack([neck if j is None else pose[:, j] for j in MP_BODY], 1)
    return np.concatenate([body, lh, rh], 1) * np.array(wh, np.float32)


def dw_points(z, wh):
    xy = z["all_xy"].astype(np.float32).copy()
    sc = z["all_score"].astype(np.float32)
    xy[(sc < 0.3) | np.isnan(xy).any(-1)] = np.nan
    return xy[:, DW_BODY + DW_LH + DW_RH] * np.array(wh, np.float32)


def feats(pts):
    o = (pts[:, 2] + pts[:, 5]) / 2
    s = np.linalg.norm(pts[:, 2] - pts[:, 5], axis=1)
    good = np.isfinite(s) & (s > 1e-6)
    rel = (pts - o[:, None]) / np.where(good, s, 1)[:, None, None]
    rel[~good] = np.nan
    a = np.nan_to_num(rel, nan=0.0).reshape(len(pts), -1)
    x, xi = np.linspace(0, 1, len(a)), np.linspace(0, 1, T)
    return np.stack([np.interp(xi, x, a[:, j]) for j in range(a.shape[1])], 1).astype(np.float32), good.mean()


def gru(Xtr, ytr, tests, epochs=40):
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    torch.manual_seed(0)
    cl = np.unique(ytr)
    ci = {c: i for i, c in enumerate(cl)}
    mu, sd = Xtr.reshape(-1, Xtr.shape[-1]).mean(0), Xtr.reshape(-1, Xtr.shape[-1]).std(0) + 1e-6
    tt = lambda a: torch.tensor((a - mu) / sd, dtype=torch.float32)
    Xt, yt = tt(Xtr), torch.tensor([ci[c] for c in ytr])

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.g = nn.GRU(Xt.shape[-1], 192, batch_first=True, bidirectional=True)
            self.d = nn.Dropout(0.4)
            self.o = nn.Linear(384, len(cl))

        def forward(self, x):
            h, _ = self.g(x)
            return self.o(self.d(h.mean(1)))

    m = Net()
    opt = torch.optim.AdamW(m.parameters(), lr=2e-3, weight_decay=1e-2)
    for ep in range(epochs):
        m.train()
        perm = torch.randperm(len(Xt))
        for b in range(0, len(perm), 64):
            i = perm[b:b + 64]
            loss = F.cross_entropy(m(Xt[i] + 0.05 * torch.randn_like(Xt[i])), yt[i], label_smoothing=0.1)
            opt.zero_grad()
            loss.backward()
            opt.step()
    m.eval()
    out = {}
    with torch.no_grad():
        for k, (Xe, ye) in tests.items():
            top = cl[np.argsort(-m(tt(Xe)).numpy(), 1)]
            out[k] = dict(n=int(len(ye)), top1=round(float(np.mean(top[:, 0] == ye)), 4), top5=round(float(np.mean([ye[i] in top[i, :5] for i in range(len(ye))])), 4))
    return out


def main():
    task = setup()
    vids = sorted(glob.glob(DEMO + "/*.mp4"))
    meta = [(v, PAT.search(os.path.basename(v))) for v in vids]
    allv = [(v, int(m.group(1)), m.group(2), int(m.group(3))) for v, m in meta if m]
    from collections import Counter
    log(f"demo: {len(vids)} video | goc: {dict(Counter(a[2] for a in allv))} | nguoi ky: {sorted(Counter(a[1] for a in allv).items())}")
    demo = [a for a in allv if a[2] == "center"]
    glosses = sorted({a[3] for a in demo})
    signers = sorted({a[1] for a in demo})
    log(f"demo center: {len(demo)} clip, {len(glosses)} gloss, nguoi ky {signers}")
    names = hf_list()
    dw_rel = {os.path.basename(n): n for n in names if n.startswith("data/") and n.endswith(".npz")}
    # DWPose của chính clip demo + tập huấn luyện (người ký KHÁC demo, cùng tập gloss)
    need_demo = [dw_rel.get(os.path.basename(a[0])[:-4] + ".npz") for a in demo]
    demo_names = {os.path.basename(a[0])[:-4] + ".npz" for a in demo}
    train_rel = [n for b, n in dw_rel.items() if (m := PAT.search(b)) and int(m.group(3)) in set(glosses) and b not in demo_names]  # demo có đủ 30 người ký -> tách người ký theo 2 nhóm chẵn/lẻ ở bước chuyển giao
    log(f"DWPose: demo co {sum(x is not None for x in need_demo)}/{len(demo)} | train {len(train_rel)} clip")
    with ThreadPoolExecutor(16) as ex:
        list(ex.map(hf_get, [n for n in need_demo if n] + train_rel))
    log("tai DWPose xong")
    import pickle
    from multiprocessing import Pool
    cache = WORK + "/mp_cache.pkl"
    mp_out = pickle.load(open(cache, "rb")) if os.path.exists(cache) else {}
    todo = [(a[0], task) for a in demo if a[0] not in mp_out]
    log(f"MediaPipe: da co {len(mp_out)}, can chay {len(todo)}, cpu {os.cpu_count()}")
    with Pool(max(1, os.cpu_count())) as pool:
        for k, (p, po, l, r, wh) in enumerate(pool.imap_unordered(mp_extract, todo), 1):
            if po is not None:
                mp_out[p] = (po, l, r, wh)
            if k % 50 == 0:
                pickle.dump(mp_out, open(cache, "wb"))
                log(f"  MediaPipe {k}/{len(todo)}")
    pickle.dump(mp_out, open(cache, "wb"))
    log(f"MediaPipe xong: {len(mp_out)} clip")
    # so sánh điểm từng frame
    dist_b, dist_h, swap_h, mp_hand, dw_hand, Xd, Xm, yd, sd_, order_note = [], [], [], [], [], [], [], [], [], Counter()
    for a in demo:
        rel = dw_rel.get(os.path.basename(a[0])[:-4] + ".npz")
        if not rel or a[0] not in mp_out:
            continue
        z = np.load(os.path.join(WORK, "dw", os.path.basename(rel)))
        po, l, r, wh = mp_out[a[0]]
        fs = tuple(int(v) for v in z["frame_size"])
        dwh = fs if fs == wh else (fs[::-1] if fs[::-1] == wh else fs)
        order_note["frame_size==video(w,h)" if fs == wh else "dao nguoc" if fs[::-1] == wh else f"khac:{fs}vs{wh}"] += 1
        P_m, P_d = mp_points(po, l, r, wh), dw_points(z, dwh)
        n = min(len(P_m), len(P_d))
        P_m, P_d = P_m[:n], P_d[:n]
        sw = np.linalg.norm(P_d[:, 2] - P_d[:, 5], axis=1)[:, None]
        d = np.linalg.norm(P_m - P_d, axis=2) / sw
        dist_b.append(np.nanmedian(d[:, :10], 0))
        dist_h.append([np.nanmedian(d[:, 10:31]), np.nanmedian(d[:, 31:52])])
        dsw = np.linalg.norm(P_m[:, 10:31] - P_d[:, 31:52], axis=2) / sw
        swap_h.append(np.nanmedian(dsw))
        mp_hand.append([np.mean(~np.isnan(l[:, 0, 0])), np.mean(~np.isnan(r[:, 0, 0]))])
        dw_hand.append([np.mean(~np.isnan(P_d[:, 10, 0])), np.mean(~np.isnan(P_d[:, 31, 0]))])
        fd, gd = feats(P_d)
        fm, gm = feats(P_m)
        if gd >= 0.6 and gm >= 0.6:
            Xd.append(fd)
            Xm.append(fm)
            yd.append(a[3])
            sd_.append(a[1])
    res = dict(n_compared=len(dist_b), frame_size_vs_video=dict(order_note),
               body_median_err_shoulder_widths=dict(zip(["mui", "co", "vaiP", "khuyuP", "cotayP", "vaiT", "khuyuT", "cotayT", "matP", "matT"], np.round(np.nanmedian(np.array(dist_b), 0), 3).tolist())),
               hand_median_err=dict(zip(["tay_trai", "tay_phai"], np.round(np.nanmedian(np.array(dist_h), 0), 3).tolist())), hand_err_if_swapped_left=round(float(np.nanmedian(swap_h)), 3),
               hand_detect_rate_mediapipe=dict(zip(["trai", "phai"], np.round(np.mean(mp_hand, 0), 3).tolist())), hand_detect_rate_dwpose_score03=dict(zip(["trai", "phai"], np.round(np.mean(dw_hand, 0), 3).tolist())))
    log("SO SANH DIEM: " + json.dumps(res, ensure_ascii=False))
    # chuyển giao
    Xtr, ytr, str_ = [], [], []
    for n in train_rel:
        f = os.path.join(WORK, "dw", os.path.basename(n))
        if not os.path.exists(f):
            continue
        try:
            z = np.load(f); z["all_xy"]
        except Exception:  # noqa: BLE001 — file tải dở/rỗng
            continue
        fx, g = feats(dw_points(z, tuple(int(v) for v in z["frame_size"])))
        if g >= 0.6:
            Xtr.append(fx)
            mm = PAT.search(os.path.basename(n))
            ytr.append(int(mm.group(3)))
            str_.append(int(mm.group(1)))
    Xtr, ytr, str_, yd, sd_ = np.stack(Xtr), np.array(ytr), np.array(str_), np.array(yd), np.array(sd_)
    Xd, Xm = np.stack(Xd), np.stack(Xm)
    log(f"chuyen giao: {len(Xtr)} clip DWPose ({len(set(ytr))} gloss) | demo dung duoc {len(yd)} clip | 2 nhom nguoi ky chan/le")
    tot = {}
    for fold in (0, 1):
        trm, tem = str_ % 2 != fold, sd_ % 2 == fold
        tem &= np.isin(yd, np.unique(ytr[trm]))
        r_ = gru(Xtr[trm], ytr[trm], {"test_DWPose": (Xd[tem], yd[tem]), "test_MediaPipe": (Xm[tem], yd[tem])}, epochs=30)
        log(f"  nhom {fold}: train {trm.sum()} | {json.dumps(r_)}")
        for k, v in r_.items():
            t = tot.setdefault(k, dict(n=0, top1=0.0, top5=0.0))
            t["n"] += v["n"]; t["top1"] += v["top1"] * v["n"]; t["top5"] += v["top5"] * v["n"]
    res["transfer"] = {k: dict(n=v["n"], top1=round(v["top1"] / v["n"], 4), top5=round(v["top5"] / v["n"], 4)) for k, v in tot.items()}
    log("CHUYEN GIAO: " + json.dumps(res["transfer"]))
    json.dump(res, open(WORK + "/result.json", "w"), indent=2, ensure_ascii=False)
    log("xong")


main()
