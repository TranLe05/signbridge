"""So 3 cấu hình GRU (nhiễu / + tăng cường / + rộng hơn) trên chia THEO NHÓM (stress test), 3 seed, seed GRU thay đổi.

Chạy trong cùng notebook Colab sau build_train_visign.py (dùng lại `metrics`, `OUT`). Đầu ra: unified/gru_aug.json.
Tăng cường (chỉ ở train): co giãn x0.9-1.1, tịnh tiến nhỏ (chỉ điểm khác 0 để không biến 'thiếu tay' thành có tay),
cắt-nội suy theo thời gian, nhiễu 0.05. KHÔNG lật gương (đổi tay trái/phải).
"""
import json
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from scipy.cluster.hierarchy import fcluster, linkage
from scipy.spatial.distance import squareform
from sklearn.model_selection import StratifiedGroupKFold

t0 = time.time()
dev = 'cuda' if torch.cuda.is_available() else 'cpu'
d = np.load(OUT + '/visign_mp_pp1.npz')
X, y = d['X'], d['y']
ok = np.linalg.norm(X.reshape(len(X), -1), axis=1) > 0  # bỏ clip không có đặc trưng
X, y = X[ok], y[ok]
flat = X.reshape(len(X), -1)
unit = flat / (np.linalg.norm(flat, axis=1, keepdims=True) + 1e-9)
D = 1 - unit @ unit.T
np.fill_diagonal(D, 9)
nn_same = np.where(y[:, None] == y[None, :], D, 9).min(1)
thr = float(np.median(nn_same[nn_same < 9]))
groups, g0 = np.zeros(len(y), int), 0
for c in np.unique(y):
    idx = np.where(y == c)[0]
    sub = np.clip(np.where(np.eye(len(idx), dtype=bool), 0, D[np.ix_(idx, idx)]), 0, None)
    lab = np.array([1]) if len(idx) == 1 else fcluster(linkage(squareform(sub, checks=False), 'single'), thr, 'distance')
    groups[idx] = lab + g0
    g0 += int(lab.max())
print('clip:', len(X), '| nhom:', len(set(groups)), '| thr %.4f' % thr, '| device', dev)


class Net(nn.Module):
    def __init__(self, n_cls, hid, drop):
        super().__init__()
        self.g = nn.GRU(225, hid, batch_first=True, bidirectional=True)
        self.d = nn.Dropout(drop)
        self.o = nn.Linear(2 * hid, n_cls)

    def forward(self, x):
        h, _ = self.g(x)
        return self.o(self.d(h.mean(1)))


def augment(x):
    """x: (B,T,225) thô (chưa chuẩn hóa)."""
    b, t, _ = x.shape
    p = x.view(b, t, 75, 3)
    mask = (p != 0).float()
    s = torch.empty(b, 1, 1, 1, device=x.device).uniform_(0.9, 1.1)
    shift = 0.03 * torch.randn(b, 1, 1, 3, device=x.device)
    p = (p * s + shift * mask) * mask
    x = p.view(b, t, 225)
    lo, hi = int(np.random.uniform(0, 0.15) * t), t - int(np.random.uniform(0, 0.15) * t)
    return F.interpolate(x[:, lo:hi].transpose(1, 2), size=t, mode='linear', align_corners=False).transpose(1, 2)


def train_eval(tr, te, seed, aug, hid, drop, epochs=40):
    torch.manual_seed(seed)
    np.random.seed(seed)
    classes = sorted(set(y[tr]))
    ci = {c: i for i, c in enumerate(classes)}
    mu, sd = X[tr].reshape(-1, 225).mean(0), X[tr].reshape(-1, 225).std(0) + 1e-6
    mu_t, sd_t = torch.tensor(mu, device=dev), torch.tensor(sd, device=dev)
    Xt, Xe = torch.tensor(X[tr], device=dev), torch.tensor(X[te], device=dev)
    yt = torch.tensor([ci[c] for c in y[tr]], device=dev)
    ye = np.array([ci[c] for c in y[te]])
    m = Net(len(classes), hid, drop).to(dev)
    opt = torch.optim.AdamW(m.parameters(), lr=2e-3, weight_decay=1e-2)
    for ep in range(epochs):
        m.train()
        perm = torch.randperm(len(Xt), device=dev)
        for b in range(0, len(perm), 64):
            idx = perm[b:b + 64]
            x = augment(Xt[idx]) if aug else Xt[idx]
            x = (x - mu_t) / sd_t
            x = x + 0.05 * torch.randn_like(x)
            loss = F.cross_entropy(m(x), yt[idx], label_smoothing=0.1)
            opt.zero_grad()
            loss.backward()
            opt.step()
    m.eval()
    with torch.no_grad():
        lg = m((Xe - mu_t) / sd_t).cpu().numpy()
    top = np.argsort(-lg, 1)
    return metrics(ye, top[:, 0], np.mean([ye[i] in top[i, :3] for i in range(len(ye))]))


CONFIGS = {'base': dict(aug=False, hid=128, drop=0.3), 'aug': dict(aug=True, hid=128, drop=0.3), 'aug_wide': dict(aug=True, hid=192, drop=0.4)}
runs = {k: [] for k in CONFIGS}
for seed in (0, 1, 2):
    tr, te = next(StratifiedGroupKFold(5, shuffle=True, random_state=seed).split(flat, y, groups))
    te = te[np.isin(y[te], np.unique(y[tr]))]
    for k, cfg in CONFIGS.items():
        r = train_eval(tr, te, seed, **cfg)
        r['n_test'] = int(len(te))
        runs[k].append(r)
        print('seed', seed, k, 'n_test', len(te), '| top1 %.3f top3 %.3f f1 %.3f' % (r['top1'], r['top3'], r['macro_f1']), '| %.0fs' % (time.time() - t0))
summary = {k: {m: float(np.mean([r[m] for r in v])) for m in ('top1', 'top3', 'macro_f1')} | dict(top1_std=float(np.std([r['top1'] for r in v]))) for k, v in runs.items()}
for k, v in summary.items():
    print('TONG', k, 'top1 %.3f+-%.3f top3 %.3f f1 %.3f' % (v['top1'], v['top1_std'], v['top3'], v['macro_f1']))
json.dump(dict(configs=CONFIGS, runs=runs, summary=summary, note='chia theo nhom (stress test), seed doi ca split va GRU, 40 epoch, device ' + dev),
          open(OUT + '/gru_aug.json', 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
print('xong')
