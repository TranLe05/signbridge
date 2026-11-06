"""C03: đánh giá nhận dạng trên clip ĐỘC LẬP (ngoài 148 video train) theo từng sign / signer.

Dùng: python -m signtext eval-independent <thư-mục-clip>
Thư mục cần `labels.csv` (UTF-8) với cột: filename,sign_name,signer,camera,background. Mỗi clip = 1 sign.
Kết quả: runs/independent_eval.json. Chưa có clip -> lệnh dừng, KHÔNG sinh số nào (không claim độ chính xác).
"""
import csv
import json
from collections import defaultdict
from pathlib import Path

import numpy as np

from . import bench, config, landmarks, registry
from .inference import RecognitionAdapter

NEED = {"filename", "sign_name", "signer", "camera", "background"}


def load_labels(folder):
    path = Path(folder) / "labels.csv"
    if not path.exists():
        raise SystemExit(f"Thiếu {path}: cần quay clip độc lập + labels.csv (filename,sign_name,signer,camera,background).")
    rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
    if not rows or not NEED <= set(rows[0]):
        raise SystemExit(f"labels.csv phải có đủ cột {sorted(NEED)} và ít nhất 1 dòng.")
    seen = {registry.nfc(r["filename"]) for r in registry.load_manifest()}
    leak = [r["filename"] for r in rows if registry.nfc(r["filename"]) in seen]
    if leak:
        raise SystemExit(f"Clip trùng tên với tập train (leakage): {leak}")
    return rows


def summarize(results):
    """results: [{truth, signer, preds:[{state,signName,topK:[{signName}]}], reject_rate}] -> số liệu per-sign/per-signer."""
    per_sign, per_signer = defaultdict(lambda: [0, 0, 0, 0]), defaultdict(lambda: [0, 0])  # n, top1, top3, no_output
    for r in results:
        rec = [p["signName"] for p in r["preds"] if p["state"] == "recognized"]
        top3 = {t["signName"] for p in r["preds"] for t in p["topK"]}
        s = per_sign[r["truth"]]
        s[0] += 1
        s[1] += bool(rec) and rec[0] == r["truth"]
        s[2] += r["truth"] in top3
        s[3] += not rec
        g = per_signer[r["signer"]]
        g[0] += 1
        g[1] += bool(rec) and rec[0] == r["truth"]
    n = len(results)
    return dict(clips=n, top1=sum(v[1] for v in per_sign.values()) / n, top3=sum(v[2] for v in per_sign.values()) / n,
                unknown_or_low_rate=sum(v[3] for v in per_sign.values()) / n,
                per_sign={k: dict(n=v[0], top1=v[1], top3=v[2], no_recognized=v[3]) for k, v in sorted(per_sign.items())},
                per_signer={k: dict(n=v[0], top1=v[1]) for k, v in sorted(per_signer.items())})


def run(folder, log=print):
    rows = load_labels(folder)
    adapter, results, E = RecognitionAdapter(), [], []
    for r in rows:
        adapter.reset()
        ex = landmarks.Extractor()
        _, _, e2e, preds = bench.replay(Path(folder) / r["filename"], adapter, ex)
        ex.close()
        E += e2e
        results.append(dict(truth=r["sign_name"], signer=r["signer"], camera=r["camera"], background=r["background"],
                            preds=[p.to_dict() for p in preds], reject_rate=round(adapter.reject_rate(), 3)))
        log(f'{r["filename"]} ({r["sign_name"]}): {[p.state for p in preds]}')
    out = dict(summarize(results), fps=round(len(E) / sum(E), 1), end_to_end_ms_p95=round(float(np.percentile(E, 95)) * 1e3, 2),
               modelVersion=adapter.model_version, thresholds=dict(accept=config.CONF_ACCEPT, unknown=config.CONF_UNKNOWN),
               note="Clip độc lập; số lượng nhỏ nên chỉ dùng chọn ngưỡng + báo giới hạn, không phải cam kết độ chính xác.")
    json.dump(dict(out, results=results), open(config.RUN_DIR / "independent_eval.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    return out
