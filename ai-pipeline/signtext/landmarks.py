"""Trích landmark MediaPipe Holistic (pose 33 + tay trái 21 + tay phải 21) -> vector 225/frame."""
import shutil
import tempfile
import time
import urllib.request
from pathlib import Path

import numpy as np

from . import config, registry

_cv2 = _mp = None


def _lazy():
    global _cv2, _mp
    if _cv2 is None:
        import cv2
        import mediapipe
        _cv2, _mp = cv2, mediapipe
    return _cv2, _mp


def _pts(lms, n):
    if lms and isinstance(lms[0], (list, tuple)):  # phòng bản mediapipe trả list lồng
        lms = lms[0]
    if not lms:
        return None
    return np.array([[p.x, p.y, p.z] for p in lms[:n]], dtype=np.float32)


def frame_feat(res):
    """Kết quả Holistic -> vector 225, gốc = giữa 2 vai, scale = rộng vai; phần thiếu = 0."""
    pose = _pts(res.pose_landmarks, 33)
    if pose is None:
        return np.zeros(config.FEATURE_DIM, np.float32)
    origin = (pose[11] + pose[12]) / 2
    scale = np.linalg.norm(pose[11, :2] - pose[12, :2]) + 1e-6
    out = []
    for arr, n in ((pose, 33), (_pts(res.left_hand_landmarks, 21), 21), (_pts(res.right_hand_landmarks, 21), 21)):
        out.append(np.zeros((n, 3), np.float32) if arr is None else (arr - origin) / scale)
    return np.concatenate(out).ravel()


def ensure_model():
    if not config.MODEL_TASK.exists():
        config.MODEL_TASK.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(config.MODEL_URL, config.MODEL_TASK)
    return config.MODEL_TASK


class Extractor:
    """1 landmarker cho 1 độ phân giải (khác độ phân giải thì graph báo lỗi -> tạo Extractor mới)."""

    def __init__(self):
        _, mp = _lazy()
        from mediapipe.tasks.python import BaseOptions
        from mediapipe.tasks.python.vision import HolisticLandmarker, HolisticLandmarkerOptions, RunningMode
        self._lm = HolisticLandmarker.create_from_options(HolisticLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=str(ensure_model())), running_mode=RunningMode.IMAGE))

    def feat(self, bgr):
        cv2, mp = _lazy()
        img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        try:
            return frame_feat(self._lm.detect(img))
        except RuntimeError:
            return np.zeros(config.FEATURE_DIM, np.float32)  # frame lỗi tính như không detect

    def close(self):
        self._lm.close()


def _open(path):
    """cv2 trên Windows không mở được đường dẫn có dấu tiếng Việt -> copy sang tên ASCII tạm."""
    cv2, _ = _lazy()
    tmp = Path(tempfile.mkdtemp()) / "v.mp4"
    shutil.copyfile(path, tmp)
    return cv2.VideoCapture(str(tmp)), tmp


def extract_video(path, max_frames=config.MAX_FRAMES):
    cap, tmp = _open(path)
    try:
        total = int(cap.get(_cv2.CAP_PROP_FRAME_COUNT))
        if total <= 0:
            return None
        want = set(np.linspace(0, total - 1, min(max_frames, total)).astype(int).tolist())
        ex, rows, i = Extractor(), [], 0
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if i in want:
                rows.append(ex.feat(frame))
            i += 1
        ex.close()
        return np.stack(rows) if rows else None
    finally:
        cap.release()
        shutil.rmtree(tmp.parent, ignore_errors=True)


def extract_all(manifest, log=print):
    lm_dir = config.RUN_DIR / "landmarks"
    lm_dir.mkdir(parents=True, exist_ok=True)
    t0, done, skipped = time.time(), 0, 0
    for k, r in enumerate(manifest, 1):
        f = lm_dir / f'{r["video_id"]}.npy'
        if f.exists():
            continue  # chạy lại được, bỏ qua video đã trích
        arr = extract_video(registry.resolve(r["rel_path"]))
        if arr is None:
            log(f'SKIP {r["filename"]}: không đọc được video')
            skipped += 1
            continue
        np.save(f, arr)
        done += 1
        log(f'[{k}/{len(manifest)}] {r["filename"]}: {len(arr)} frame ({time.time() - t0:.0f}s)')
    return done, skipped
