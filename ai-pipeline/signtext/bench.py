"""B0: realtime pipeline end-to-end trên video (thay camera): MediaPipe -> cửa sổ trượt -> model -> Prediction.

Đo FPS và latency theo từng tầng (preprocess = decode+MediaPipe+chuẩn hoá, inference = adapter.push).
Camera thật: run_camera() dùng chung Extractor/RecognitionAdapter, chỉ khác nguồn frame.
"""
import json
import time

import numpy as np

from . import config, landmarks, registry
from .inference import RecognitionAdapter


def replay(path, adapter, ex):
    cap, tmp = landmarks._open(path)
    pre, inf, e2e, preds = [], [], [], []
    try:
        while True:
            t0 = time.perf_counter()
            ok, frame = cap.read()
            if not ok:
                break
            feat = ex.feat(frame)
            t1 = time.perf_counter()
            p = adapter.push(feat)
            t2 = time.perf_counter()
            pre.append(t1 - t0)
            inf.append(t2 - t1)
            e2e.append(t2 - t0)
            if p:
                preds.append(p)
    finally:
        cap.release()
        import shutil
        shutil.rmtree(tmp.parent, ignore_errors=True)
    return pre, inf, e2e, preds


def run(manifest, n=6, log=print):
    adapter = RecognitionAdapter()
    step = max(1, len(manifest) // n)
    vids = manifest[::step][:n]
    P, I, E, per = [], [], [], []
    for r in vids:
        adapter.reset()
        ex = landmarks.Extractor()  # độ phân giải khác nhau -> landmarker mới
        pre, inf, e2e, preds = replay(registry.resolve(r["rel_path"]), adapter, ex)
        ex.close()
        P += pre
        I += inf
        E += e2e
        per.append(dict(video=r["filename"], truth=r["sign_name"], frames=len(e2e),
                        states=[p.state for p in preds], recognized=[p.signName for p in preds if p.state == "recognized"],
                        reject_rate=round(adapter.reject_rate(), 3)))
        log(f'{r["filename"]}: {len(e2e)} frame, {[p.state for p in preds]}')
    ms = lambda a: dict(mean=round(float(np.mean(a)) * 1e3, 2), p50=round(float(np.percentile(a, 50)) * 1e3, 2),
                        p95=round(float(np.percentile(a, 95)) * 1e3, 2))
    out = dict(videos=len(vids), frames=len(E), fps=round(len(E) / sum(E), 1), preprocess_ms=ms(P), inference_ms=ms(I),
               end_to_end_ms=ms(E), thresholds=dict(accept=config.CONF_ACCEPT, unknown=config.CONF_UNKNOWN,
                                                   smooth_k=config.SMOOTH_K, stride=config.STRIDE),
               per_video=per, note="Đo trên CPU máy dev, nguồn = file video (chưa đo webcam/thiết bị mục tiêu).")
    json.dump(out, open(config.RUN_DIR / "bench_latency.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    return out


def run_camera(index=0):  # pragma: no cover - cần webcam; chưa kiểm thử trên thiết bị mục tiêu
    import cv2
    adapter, ex, cap = RecognitionAdapter(), landmarks.Extractor(), cv2.VideoCapture(index)
    while cap.isOpened():
        ok, frame = cap.read()
        if not ok:
            break
        p = adapter.push(ex.feat(frame))
        if p:
            print(json.dumps(p.to_dict(), ensure_ascii=False))
        cv2.imshow("signtext (q để thoát)", frame)
        if cv2.waitKey(1) & 0xFF == ord("q"):
            break
    cap.release()
    ex.close()
