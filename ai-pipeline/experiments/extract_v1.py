"""P0: trích landmark bằng cấu hình GIỐNG APP (HolisticLandmarker, RunningMode.VIDEO, cùng file .task, cùng frame_feat) cho clips.csv.

Đầu vào : D:/signbridge_data/v1/clips.csv (clip_id,source,path,label,role,session)
Đầu ra  : D:/signbridge_data/v1/landmarks/<clip_id>.npy (N,225) + extract_index.csv (n_total, fps, w, h, stride, n_frames)
Chạy lại được (bỏ qua clip đã có). Chạy: python experiments/extract_v1.py [--limit N]
"""
import csv
import math
import multiprocessing as mp
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
V1 = Path(r"D:\signbridge_data\v1")
LM = V1 / "landmarks"
MAX_FRAMES = 72  # tối đa số frame đưa vào landmarker mỗi clip (stride đều); sau đó resample T=32 như pipeline
_lm = None


def _init():
    global _lm
    from mediapipe.tasks.python import BaseOptions
    from mediapipe.tasks.python.vision import HolisticLandmarker, HolisticLandmarkerOptions, RunningMode
    from signtext import config, landmarks
    _lm = (HolisticLandmarker, HolisticLandmarkerOptions, RunningMode, BaseOptions, landmarks, config)


def work(item):
    import cv2
    import mediapipe as mp_
    cid, path = item
    out = LM / f"{cid}.npy"
    if out.exists():
        return None
    HolisticLandmarker, Options, RunningMode, BaseOptions, landmarks, config = _lm
    tmp = Path(tempfile.mkdtemp()) / "v.mp4"  # cv2 trên Windows không mở được đường dẫn có dấu
    try:
        shutil.copyfile(path, tmp)
        cap = cv2.VideoCapture(str(tmp))
        n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        stride = max(1, math.ceil(max(n, 1) / MAX_FRAMES))
        det = HolisticLandmarker.create_from_options(Options(base_options=BaseOptions(model_asset_path=str(landmarks.ensure_model())),
                                                             running_mode=RunningMode.VIDEO))
        rows, i, last = [], 0, -1
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if i % stride == 0:
                ts = max(int(i * 1000 / fps), last + 1)
                last = ts
                img = mp_.Image(image_format=mp_.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                try:
                    rows.append(landmarks.frame_feat(det.detect_for_video(img, ts)))
                except RuntimeError:
                    rows.append(np.zeros(config.FEATURE_DIM, np.float32))
            i += 1
        det.close()
        cap.release()
        if not rows:
            return (cid, 0, fps, w, h, stride, 0)
        np.save(out, np.stack(rows).astype(np.float32))
        return (cid, n, round(fps, 2), w, h, stride, len(rows))
    finally:
        shutil.rmtree(tmp.parent, ignore_errors=True)


def main():
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
    LM.mkdir(parents=True, exist_ok=True)
    rows = list(csv.DictReader(open(V1 / "clips.csv", encoding="utf-8-sig")))
    todo = [(r["clip_id"], r["path"]) for r in rows if not (LM / f'{r["clip_id"]}.npy').exists()][:limit]
    procs = max(1, (os.cpu_count() or 4) // 2)
    print(f"{len(rows)} clip, can trich {len(todo)}, {procs} tien trinh", flush=True)
    idx = V1 / "extract_index.csv"
    new = not idx.exists()
    t0 = time.time()
    with open(idx, "a", newline="", encoding="utf-8") as f, mp.get_context("spawn").Pool(procs, initializer=_init) as pool:
        w = csv.writer(f)
        if new:
            w.writerow(["clip_id", "n_total", "fps", "width", "height", "stride", "n_frames"])
        for k, r in enumerate(pool.imap_unordered(work, todo), 1):
            if r:
                w.writerow(r)
            if k % 25 == 0:
                f.flush()
                print(k, "/", len(todo), "| %.0fs" % (time.time() - t0), flush=True)
    print("xong | %.0fs" % (time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
