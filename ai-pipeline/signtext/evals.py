"""Bộ eval đóng gói theo HYBRID_DESIGN_PLAN.md mục 8b: một lệnh -> chỉ số + cổng + hồi quy + leaderboard.

Dùng: python -m signtext evals <thư-mục-clip>
Thư mục cần `labels.csv` (UTF-8): filename,sign_name,signer,camera,background[,kind]
  - kind = sign (mặc định) hoặc negative (clip KHÔNG phải sign / sign ngoài từ vựng; sign_name để trống).
Ghi: runs/evals/<modelVersion>.json và thêm 1 dòng vào runs/leaderboard.csv.
`compute()` thuần numpy/stdlib (test được không cần mediapipe); phần chạy model import lười trong `run()`.
Ngưỡng cổng GATES là ĐỀ XUẤT (chưa được chốt với sản phẩm) — đổi tại đây và ở HYBRID_DESIGN_PLAN.md mục 6.
"""
import csv
import hashlib
import json
import math
import subprocess
import time
from collections import Counter, defaultdict
from pathlib import Path

from . import config

GATES = dict(top1_ci_low=0.80, precision=0.95, false_accept=0.05, min_sign_recall=0.60)
MIN_NEG, MIN_RECOGNIZED, MIN_PER_SIGN = 20, 20, 5  # dưới mức này, cổng tương ứng là 'na' (chưa đủ mẫu), không phải 'pass'
REGRESSION_TOL = 0.02


def wilson(k, n, z=1.96):
    if n == 0:
        return [None, None]
    ph = k / n
    c = (ph + z * z / (2 * n)) / (1 + z * z / n)
    h = z * math.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return [round(c - h, 4), round(c + h, 4)]


def _decide(c):
    """-> (tên sign đã phát 'recognized' hoặc None, tên dự đoán có confidence cao nhất, confidence đó)."""
    rec = [p for p in c["preds"] if p["state"] == "recognized"]
    named = [p for p in c["preds"] if p.get("signName")]
    best = max(named, key=lambda p: p["confidence"]) if named else None
    return (rec[0]["signName"] if rec else None), (best["signName"] if best else None), (best["confidence"] if best else 0.0)


def _rate(k, n):
    return None if n == 0 else round(k / n, 4)


def compute(clips, gates=GATES):
    """clips: [{filename, truth|None, kind, signer, camera, background, preds:[{state,signName,confidence,topK:[{signName}]}]}]."""
    S = [c for c in clips if c["kind"] == "sign"]
    N = [c for c in clips if c["kind"] == "negative"]
    dec = {id(c): _decide(c) for c in clips}
    correct = sum(dec[id(c)][0] == c["truth"] for c in S)
    recognized = sum(dec[id(c)][0] is not None for c in S)
    out = dict(n_sign=len(S), n_negative=len(N))
    out["top1"] = _rate(correct, len(S))
    out["top1_ci95"] = wilson(correct, len(S))
    out["coverage"] = _rate(recognized, len(S))  # tỉ lệ clip sign được phát 'recognized'
    out["precision_when_recognized"] = _rate(correct, recognized)
    out["precision_ci95"] = wilson(correct, recognized)
    out["top1_ignoring_reject"] = _rate(sum(dec[id(c)][1] == c["truth"] for c in S), len(S))
    out["top3"] = _rate(sum(c["truth"] in {t["signName"] for p in c["preds"] for t in p["topK"]} for c in S), len(S))
    fa = sum(dec[id(c)][0] is not None for c in N)
    out["false_accept"] = _rate(fa, len(N))  # clip âm bị phát 'recognized'
    out["false_accept_ci95"] = wilson(fa, len(N))
    for key in ("sign", "signer", "camera", "background"):
        grp = defaultdict(lambda: [0, 0])
        for c in S:
            g = grp[c["truth"] if key == "sign" else c[key]]
            g[0] += 1
            g[1] += dec[id(c)][0] == c["truth"]
        out["per_" + key] = {k: dict(n=v[0], top1=_rate(v[1], v[0])) for k, v in sorted(grp.items(), key=lambda kv: str(kv[0]))}
    bins, n_b = [0.0] * 10, [0] * 10  # ECE trên dự đoán có confidence cao nhất của clip sign
    for c in S:
        _, name, conf = dec[id(c)]
        if name is None:
            continue
        b = min(int(conf * 10), 9)
        n_b[b] += 1
        bins[b] += (name == c["truth"]) - conf
    tot = sum(n_b)
    out["ece"] = None if tot == 0 else round(sum(abs(bins[i]) for i in range(10)) / tot, 4)
    curve = []
    for t in [i / 20 for i in range(2, 20)]:
        sel = [c for c in S if dec[id(c)][2] >= t and dec[id(c)][1] is not None]
        neg = [c for c in N if dec[id(c)][2] >= t and dec[id(c)][1] is not None]
        curve.append(dict(threshold=t, coverage=_rate(len(sel), len(S)), precision=_rate(sum(dec[id(c)][1] == c["truth"] for c in sel), len(sel)),
                          false_accept=_rate(len(neg), len(N))))
    out["precision_coverage_curve"] = curve
    wrong = Counter((c["truth"], dec[id(c)][0] or dec[id(c)][1] or "(không đoán)") for c in S if dec[id(c)][0] != c["truth"])
    out["top_confusions"] = [dict(truth=a, predicted=b, n=n) for (a, b), n in wrong.most_common(10)]
    recalls = [v["top1"] for v in out["per_sign"].values() if v["n"] >= MIN_PER_SIGN]
    out["gates"] = {
        "top1_ci_low": _gate(out["top1_ci95"][0], gates["top1_ci_low"], ">=", len(S) > 0, "chưa có clip sign"),
        "precision": _gate(out["precision_when_recognized"], gates["precision"], ">=", recognized >= MIN_RECOGNIZED, f"cần >= {MIN_RECOGNIZED} clip được phát recognized"),
        "false_accept": _gate(out["false_accept"], gates["false_accept"], "<=", len(N) >= MIN_NEG, f"cần >= {MIN_NEG} clip âm"),
        "min_sign_recall": _gate(min(recalls) if recalls else None, gates["min_sign_recall"], ">=", bool(recalls), f"cần sign có >= {MIN_PER_SIGN} clip"),
    }
    out["gates_pass"] = all(g["status"] == "pass" for g in out["gates"].values())  # 'na' tính là CHƯA đạt
    out["test_set_hash"] = hashlib.sha1("\n".join(sorted(f'{c["filename"]}|{c["kind"]}|{c["truth"]}' for c in clips)).encode()).hexdigest()[:10]
    return out


def _gate(value, threshold, op, enough, why):
    if not enough or value is None:
        return dict(value=value, threshold=threshold, op=op, status="na", reason=why)
    ok = value >= threshold if op == ">=" else value <= threshold
    return dict(value=value, threshold=threshold, op=op, status="pass" if ok else "fail")


def compare(prev, cur, tol=REGRESSION_TOL):
    """Hồi quy chỉ so được khi CÙNG tập test (test_set_hash trùng)."""
    if prev is None:
        return dict(comparable=False, reason="chưa có bản trước")
    if prev.get("test_set_hash") != cur.get("test_set_hash"):
        return dict(comparable=False, reason="khác tập test")
    d1 = None if None in (cur["top1"], prev["top1"]) else round(cur["top1"] - prev["top1"], 4)
    dp = None if None in (cur["precision_when_recognized"], prev["precision_when_recognized"]) else round(cur["precision_when_recognized"] - prev["precision_when_recognized"], 4)
    return dict(comparable=True, delta_top1=d1, delta_precision=dp, regression=bool((d1 is not None and d1 < -tol) or (dp is not None and dp < -tol)))


def _git():
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, cwd=config.ROOT, timeout=5).stdout.strip() or None
    except Exception:
        return None


def _prev_eval(evals_dir, current):
    files = sorted((f for f in Path(evals_dir).glob("*.json") if f.stem != current), key=lambda f: f.stat().st_mtime)
    return json.load(open(files[-1], encoding="utf-8")) if files else None


def write_outputs(result, model_version, evals_dir=None, board=None):
    evals_dir = Path(evals_dir or config.RUN_DIR / "evals")
    board = Path(board or config.RUN_DIR / "leaderboard.csv")
    evals_dir.mkdir(parents=True, exist_ok=True)
    prev = _prev_eval(evals_dir, model_version)
    result["regression_vs_previous"] = compare(prev and prev.get("metrics"), result)
    result["previous_model"] = prev and prev.get("modelVersion")
    doc = dict(modelVersion=model_version, date=time.strftime("%Y-%m-%d"), git=_git(), metrics=result)
    json.dump(doc, open(evals_dir / f"{model_version}.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    cols = ["date", "modelVersion", "git", "test_set_hash", "n_sign", "n_negative", "top1", "top1_ci95", "top3", "coverage",
            "precision_when_recognized", "false_accept", "ece", "gates_pass", "fps", "end_to_end_ms_p95"]
    new = not board.exists()
    with open(board, "a", newline="", encoding="utf-8-sig" if new else "utf-8") as f:
        w = csv.writer(f)
        if new:
            w.writerow(cols)
        row = dict(result, date=doc["date"], modelVersion=model_version, git=doc["git"])
        w.writerow([row.get(k) for k in cols])
    return doc


def run(folder, log=print):  # pragma: no cover - cần mediapipe + clip thật
    import numpy as np

    from . import bench, eval_independent, landmarks
    from .inference import RecognitionAdapter
    rows = eval_independent.load_labels(folder)
    adapter, clips, E = RecognitionAdapter(), [], []
    for r in rows:
        kind = (r.get("kind") or "").strip() or ("sign" if (r["sign_name"] or "").strip() else "negative")
        assert kind in ("sign", "negative"), f'kind không hợp lệ: {kind}'
        adapter.reset()
        ex = landmarks.Extractor()
        _, _, e2e, preds = bench.replay(Path(folder) / r["filename"], adapter, ex)
        ex.close()
        E += e2e
        clips.append(dict(filename=r["filename"], truth=(r["sign_name"].strip() or None) if kind == "sign" else None, kind=kind, signer=r["signer"],
                          camera=r["camera"], background=r["background"], preds=[p.to_dict() for p in preds]))
        log(f'{r["filename"]} [{kind}]: {[p.state for p in preds]}')
    res = compute(clips)
    res.update(fps=round(len(E) / sum(E), 1), end_to_end_ms_p95=round(float(np.percentile(E, 95)) * 1e3, 2),
               thresholds=dict(accept=config.CONF_ACCEPT, unknown=config.CONF_UNKNOWN, smooth_k=config.SMOOTH_K))
    return write_outputs(res, adapter.model_version)
