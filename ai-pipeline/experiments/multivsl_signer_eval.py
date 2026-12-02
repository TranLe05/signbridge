"""Đánh giá TÁCH THEO NGƯỜI KÝ trên Multi-VSL (DWPose 2D) — so với chia ngẫu nhiên theo clip, + kiểm tra lối tắt tư thế nghỉ.

Bố cục 128 điểm (đã kiểm chứng): 0–17 thân kiểu OpenPose (0 mũi, 1 cổ, 2/3/4 vai/khuỷu/cổ tay PHẢI, 5/6/7 vai/khuỷu/cổ tay TRÁI,
14/15 mắt), 18–85 mặt, 86–106 tay trái (gắn cổ tay 7), 107–127 tay phải (gắn cổ tay 4).
Đặc trưng F2_2d (104 chiều/frame): 10 điểm thân trên + 2 bàn tay, gốc = giữa 2 vai, thang = rộng vai; NaN/score<0.3 -> 0; resample T=32.
Chạy: python experiments/multivsl_signer_eval.py [--views center] [--glosses 100] [--epochs 40]
"""
import glob
import json
import re
import sys
import time
from pathlib import Path

import numpy as np

ROOT = Path(r"D:\signbridge_data\multivsl")
BODY = [0, 1, 2, 3, 4, 5, 6, 7, 14, 15]
LH, RH = list(range(86, 107)), list(range(107, 128))
T = 32
PAT = re.compile(r"signer(\d+)_(center|left|right)_ord\d+_(\d+)\.npz$")


def arg(n, d):
    return sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d


def resample(a, n=T):
    x, xi = np.linspace(0, 1, len(a)), np.linspace(0, 1, n)
    return np.stack([np.interp(xi, x, a[:, j]) for j in range(a.shape[1])], 1)


def feat(xy, sc):
    xy = xy.astype(np.float32).copy()
    sc = sc.astype(np.float32)
    xy[(sc < 0.3) | np.isnan(xy).any(-1)] = np.nan
    o = (xy[:, 2] + xy[:, 5]) / 2
    s = np.linalg.norm(xy[:, 2] - xy[:, 5], axis=1)
    good = np.isfinite(s) & (s > 1e-6)
    out = np.zeros((len(xy), (len(BODY) + 42) * 2), np.float32)
    pts = xy[:, BODY + LH + RH]
    rel = (pts - o[:, None]) / np.where(good, s, 1)[:, None, None]
    rel[~good] = np.nan
    out[:] = np.nan_to_num(rel, nan=0.0).reshape(len(xy), -1)
    return out, good


def load(views, n_gloss):
    X, y, g, rest = [], [], [], []
    for f in glob.glob(str(ROOT / "*" / "*" / "*.npz")):
        m = PAT.search(f)
        if not m or m.group(2) not in views or int(m.group(3)) >= n_gloss:
            continue
        z = np.load(f)
        a, good = feat(z["all_xy"], z["all_score"])
        if good.mean() < 0.6 or len(a) < 8:
            continue
        X.append(resample(a).astype(np.float32))
        rest.append(a[np.where(good)[0][:4], : len(BODY) * 2].mean(0))  # tư thế nghỉ 4 frame đầu (chỉ thân)
        y.append(int(m.group(3)))
        g.append(int(m.group(1)))
    return np.stack(X), np.array(y), np.array(g), np.stack(rest)


def metrics(yt, logits_or_pred, classes=None):
    from sklearn.metrics import f1_score
    if logits_or_pred.ndim == 2:
        top = classes[np.argsort(-logits_or_pred, 1)]
        p1 = top[:, 0]
        t5 = float(np.mean([yt[i] in top[i, :5] for i in range(len(yt))]))
    else:
        p1, t5 = logits_or_pred, None
    return dict(top1=round(float(np.mean(p1 == yt)), 4), top5=None if t5 is None else round(t5, 4), macro_f1=round(float(f1_score(yt, p1, average="macro", zero_division=0)), 4))


def gru_fit_predict(Xtr, ytr, Xte, epochs, seed=0):
    import torch
    torch.set_num_threads(8)
    import torch.nn as nn
    import torch.nn.functional as F
    torch.manual_seed(seed)
    classes = np.unique(ytr)
    ci = {c: i for i, c in enumerate(classes)}
    mu, sd = Xtr.reshape(-1, Xtr.shape[-1]).mean(0), Xtr.reshape(-1, Xtr.shape[-1]).std(0) + 1e-6
    Xt = torch.tensor((Xtr - mu) / sd, dtype=torch.float32)
    Xe = torch.tensor((Xte - mu) / sd, dtype=torch.float32)
    yt = torch.tensor([ci[c] for c in ytr])

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.g = nn.GRU(Xt.shape[-1], 192, batch_first=True, bidirectional=True)
            self.d = nn.Dropout(0.4)
            self.o = nn.Linear(384, len(classes))

        def forward(self, x):
            h, _ = self.g(x)
            return self.o(self.d(h.mean(1)))

    m = Net()
    opt = torch.optim.AdamW(m.parameters(), lr=2e-3, weight_decay=1e-2)
    for _ in range(epochs):
        m.train()
        perm = torch.randperm(len(Xt))
        for b in range(0, len(perm), 64):
            i = perm[b:b + 64]
            loss = F.cross_entropy(m(Xt[i] + 0.05 * torch.randn_like(Xt[i])), yt[i], label_smoothing=0.1)
            opt.zero_grad()
            loss.backward()
            opt.step()
    m.eval()
    with torch.no_grad():
        return m(Xe).numpy(), classes


def run_split(name, splits, X, y, epochs, log):
    from sklearn.linear_model import LogisticRegression
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    flat = X.reshape(len(X), -1)
    out = {"knn1": [], "logreg": [], "gru": []}
    for k, (tr, te) in enumerate(splits):
        te = te[np.isin(y[te], np.unique(y[tr]))]
        out["knn1"].append(metrics(y[te], KNeighborsClassifier(1, metric="cosine").fit(flat[tr], y[tr]).predict(flat[te])))
        lr = make_pipeline(StandardScaler(), LogisticRegression(max_iter=300)).fit(flat[tr], y[tr])
        out["logreg"].append(metrics(y[te], lr.predict_proba(flat[te]), lr.classes_))
        lg, cl = gru_fit_predict(X[tr], y[tr], X[te], epochs, seed=k)
        out["gru"].append(metrics(y[te], lg, cl))
        log(f"  {name} fold {k + 1}/{len(splits)} n_test={len(te)} | knn {out['knn1'][-1]['top1']:.3f} logreg {out['logreg'][-1]['top1']:.3f} gru {out['gru'][-1]['top1']:.3f} (top5 {out['gru'][-1]['top5']:.3f})")
    summ = {mname: {k: (round(float(np.mean([r[k] for r in rs])), 4), round(float(np.std([r[k] for r in rs])), 4)) for k in ("top1", "macro_f1")} for mname, rs in out.items()}
    for mname in out:
        if out[mname][0]["top5"] is not None:
            summ[mname]["top5"] = round(float(np.mean([r["top5"] for r in out[mname]])), 4)
    return dict(folds=out, summary=summ)


def main():
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import GroupKFold, StratifiedGroupKFold, StratifiedKFold
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    sys.stdout.reconfigure(encoding="utf-8")
    views, n_gloss, epochs = arg("--views", "center").split(","), int(arg("--glosses", "100")), int(arg("--epochs", "40"))
    t0 = time.time()
    log = lambda s: print(s + "  | %.0fs" % (time.time() - t0), flush=True)
    X, y, g, rest = load(views, n_gloss)
    log(f"clip {len(X)} | gloss {len(set(y))} | nguoi ky {len(set(g))} | clip/gloss min-max {np.bincount(y).min()}-{np.bincount(y).max()} | goc {views}")
    # 1) lối tắt: đoán gloss chỉ từ tư thế nghỉ (tách người ký)
    acc = []
    for tr, te in StratifiedGroupKFold(5, shuffle=True, random_state=0).split(rest, y, g):
        acc.append(np.mean(make_pipeline(StandardScaler(), LogisticRegression(max_iter=500)).fit(rest[tr], y[tr]).predict(rest[te]) == y[te]))
    log(f"LOI TAT tu the nghi -> gloss (tach nguoi ky): {np.mean(acc):.3f} (ngau nhien {1 / len(set(y)):.3f})")
    res = dict(n_clips=int(len(X)), n_gloss=int(len(set(y))), n_signers=int(len(set(g))), views=views, rest_probe=round(float(np.mean(acc)), 4))
    # 2) chia ngẫu nhiên theo clip (người ký có mặt ở cả train và test) vs 3) tách người ký
    res["random_clip"] = run_split("ngau-nhien", list(StratifiedKFold(5, shuffle=True, random_state=0).split(X, y))[:2], X, y, epochs, log)
    res["signer_disjoint"] = run_split("tach-nguoi-ky", list(GroupKFold(5).split(X, y, g)), X, y, epochs, log)
    for k in ("random_clip", "signer_disjoint"):
        log(f"TONG {k}: " + " | ".join(f"{m} top1 {v['top1'][0]:.3f}+-{v['top1'][1]:.3f}" + (f" top5 {v['top5']:.3f}" if 'top5' in v else "") for m, v in res[k]["summary"].items()))
    json.dump(res, open(ROOT / f"eval_{'_'.join(views)}_{n_gloss}.json", "w", encoding="utf-8"), indent=2)
    log("xong")


if __name__ == "__main__":
    main()
