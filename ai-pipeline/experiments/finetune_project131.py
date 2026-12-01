"""Tinh chỉnh GRU tiền huấn luyện trên visign (100 lớp) sang 131 sign của dự án, đánh giá leave-one-video-out (LOVO).

Chạy trong cùng notebook Colab sau build_train_visign.py (dùng `OUT`) và sau khi upload project131.npz vào /content
(tạo bằng experiments/build_project131.py). Đầu ra: unified/finetune_project131.json + finetuned_project131.pt.
LOVO chỉ có 27 video (13 sign có >=2 video): bài kiểm tra rất nhỏ, khoảng tin cậy rất rộng.
So 5 phương pháp: knn_raw (baseline cũ), emb_knn (embedding đóng băng), emb_logreg, scratch_ft (không tiền huấn luyện), pre_ft (tiền huấn luyện + tinh chỉnh).
"""
import json
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from sklearn.linear_model import LogisticRegression

t0 = time.time()
dev = 'cuda' if torch.cuda.is_available() else 'cpu'
d = np.load(OUT + '/visign_mp_pp1.npz')
XV, yV = d['X'], d['y']
ok = np.linalg.norm(XV.reshape(len(XV), -1), axis=1) > 0
XV, yV = XV[ok], yV[ok]
p = np.load('/content/project131.npz')
XP, yP = p['X'], p['y']
mu, sd = XV.reshape(-1, 225).mean(0), XV.reshape(-1, 225).std(0) + 1e-6
mu_t, sd_t = torch.tensor(mu, device=dev), torch.tensor(sd, device=dev)
clsP = sorted(set(yP))
ciP = {c: i for i, c in enumerate(clsP)}
yPi = np.array([ciP[c] for c in yP])
NC = len(clsP)


def augment(x):
    b, t, _ = x.shape
    q = x.view(b, t, 75, 3)
    mask = (q != 0).float()
    s = torch.empty(b, 1, 1, 1, device=x.device).uniform_(0.9, 1.1)
    shift = 0.03 * torch.randn(b, 1, 1, 3, device=x.device)
    q = (q * s + shift * mask) * mask
    x = q.view(b, t, 225)
    lo, hi = int(np.random.uniform(0, 0.15) * t), t - int(np.random.uniform(0, 0.15) * t)
    return F.interpolate(x[:, lo:hi].transpose(1, 2), size=t, mode='linear', align_corners=False).transpose(1, 2)


class Net2(nn.Module):
    def __init__(self, n_cls, hid=192, drop=0.4):
        super().__init__()
        self.g = nn.GRU(225, hid, batch_first=True, bidirectional=True)
        self.d = nn.Dropout(drop)
        self.o = nn.Linear(2 * hid, n_cls)

    def emb(self, x):
        h, _ = self.g(x)
        return h.mean(1)

    def forward(self, x):
        return self.o(self.d(self.emb(x)))


def fit(model, X, y, epochs, lr, bs):
    Xt, yt = torch.tensor(X, device=dev), torch.tensor(y, device=dev)
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-2)
    for ep in range(epochs):
        model.train()
        perm = torch.randperm(len(Xt), device=dev)
        for b in range(0, len(perm), bs):
            idx = perm[b:b + bs]
            x = (augment(Xt[idx]) - mu_t) / sd_t
            x = x + 0.05 * torch.randn_like(x)
            loss = F.cross_entropy(model(x), yt[idx], label_smoothing=0.1)
            opt.zero_grad()
            loss.backward()
            opt.step()
    return model


def run(model, X, fn='forward'):
    model.eval()
    with torch.no_grad():
        return getattr(model, fn)((torch.tensor(X, device=dev) - mu_t) / sd_t).cpu().numpy()


torch.manual_seed(0)
np.random.seed(0)
clsV = sorted(set(yV))
ciV = {c: i for i, c in enumerate(clsV)}
pre = fit(Net2(len(clsV)).to(dev), XV, np.array([ciV[c] for c in yV]), 40, 2e-3, 64)
pre_state = {k: v.clone() for k, v in pre.state_dict().items() if not k.startswith('o.')}
print('tien huan luyen xong: %d clip, %d lop | %.0fs' % (len(XV), len(clsV), time.time() - t0))


def make(pretrained):
    m = Net2(NC).to(dev)
    if pretrained:
        m.load_state_dict(pre_state, strict=False)
    return m


EP = run(pre, XP, 'emb')
En = EP / (np.linalg.norm(EP, axis=1, keepdims=True) + 1e-9)
flat = XP.reshape(len(XP), -1)
U = flat / (np.linalg.norm(flat, axis=1, keepdims=True) + 1e-9)
test_idx = [i for i in range(len(yPi)) if (yPi == yPi[i]).sum() >= 2]
N = lambda s: s.lower()
ov = np.array([N(yP[i]) in {N(c) for c in clsV} for i in test_idx])
print('LOVO:', len(test_idx), 'video | trung ten voi visign:', int(ov.sum()))


def hit(sc, t):
    o = np.argsort(-sc)
    return [float(o[0] == t), float(t in o[:3])]


res = {k: [] for k in ('knn_raw', 'emb_knn', 'emb_logreg', 'scratch_ft_s0', 'scratch_ft_s1', 'pre_ft_s0', 'pre_ft_s1')}
for n_i, i in enumerate(test_idx):
    tr = np.array([j for j in range(len(yPi)) if j != i])
    t = yPi[i]
    for key, M in (('knn_raw', U), ('emb_knn', En)):
        sc = np.full(NC, -9.0)
        np.maximum.at(sc, yPi[tr], M[tr] @ M[i])
        res[key].append(hit(sc, t))
    lr = LogisticRegression(max_iter=300).fit(En[tr], yPi[tr])
    sc = np.full(NC, -9.0)
    sc[lr.classes_] = lr.predict_proba(En[i:i + 1])[0]
    res['emb_logreg'].append(hit(sc, t))
    for seed in (0, 1):
        for key, pt in (('scratch_ft', False), ('pre_ft', True)):
            torch.manual_seed(1000 * seed + i)
            np.random.seed(1000 * seed + i)
            m = fit(make(pt), XP[tr], yPi[tr], 30, 1e-3, 32)
            res['%s_s%d' % (key, seed)].append(hit(run(m, XP[i:i + 1])[0], t))
    if n_i % 5 == 4:
        print('fold', n_i + 1, '/', len(test_idx), '| %.0fs' % (time.time() - t0))


def wilson(k, n, z=1.96):
    ph = k / n
    c = (ph + z * z / (2 * n)) / (1 + z * z / n)
    h = z * np.sqrt(ph * (1 - ph) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return [round(float(c - h), 3), round(float(c + h), 3)]


A = {k: np.array(v) for k, v in res.items()}
methods = {'knn_raw': ['knn_raw'], 'emb_knn': ['emb_knn'], 'emb_logreg': ['emb_logreg'],
           'scratch_ft': ['scratch_ft_s0', 'scratch_ft_s1'], 'pre_ft': ['pre_ft_s0', 'pre_ft_s1']}
summary = {}
for m, ks in methods.items():
    per = np.mean([A[k] for k in ks], 0)  # (n_video, 2): TB theo seed
    n = len(per)
    summary[m] = dict(top1=float(per[:, 0].mean()), top3=float(per[:, 1].mean()), ci95_top1=wilson(per[:, 0].sum(), n),
                      top1_overlap_names=float(per[ov, 0].mean()), top1_other=float(per[~ov, 0].mean()), n=n)
    print(m, '| top1 %.3f (CI %s) top3 %.3f | trung ten %.3f (n=%d) khac %.3f (n=%d)' % (
        summary[m]['top1'], summary[m]['ci95_top1'], summary[m]['top3'], summary[m]['top1_overlap_names'], int(ov.sum()), summary[m]['top1_other'], int((~ov).sum())))
torch.manual_seed(0)
np.random.seed(0)
final = fit(make(True), XP, yPi, 30, 1e-3, 32)
torch.save(dict(state=final.state_dict(), classes=clsP, mu=mu, sd=sd, note='pretrain visign 100 lop + finetune 131 sign (145 video)'), OUT + '/finetuned_project131.pt')
json.dump(dict(summary=summary, n_lovo=len(test_idx), n_overlap=int(ov.sum()), note='LOVO 27 video, 2 seed cho mo hinh than kinh, mu/sd chuan hoa tu visign', device=dev),
          open(OUT + '/finetune_project131.json', 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
print('xong | %.0fs' % (time.time() - t0))
