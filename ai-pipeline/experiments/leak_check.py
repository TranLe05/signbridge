"""Kiểm tra rò rỉ: so chia ngẫu nhiên theo clip với chia theo NHÓM clip gần giống (cùng lớp).

Chạy trong cùng notebook Colab SAU build_train_visign.py (dùng lại `metrics`, `run_gru`, `OUT`).
Nhóm = single-linkage trong từng lớp với ngưỡng cosine = trung vị khoảng cách tới clip cùng lớp gần nhất.
Đây là bài kiểm tra khắt khe (loại luôn cả biến thiên tự nhiên trong lớp), nên là cận dưới, không phải số thật.
Đầu ra: unified/leak_check.json.
"""
import json
import time

import numpy as np
from scipy.cluster.hierarchy import fcluster, linkage
from scipy.spatial.distance import squareform
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedGroupKFold, StratifiedShuffleSplit
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

t0 = time.time()
d = np.load(OUT + '/visign_mp_pp1.npz')
X, y = d['X'], d['y']
flat = X.reshape(len(X), -1)
print('clip khong co dac trung:', int((np.linalg.norm(flat, axis=1) == 0).sum()))
unit = flat / (np.linalg.norm(flat, axis=1, keepdims=True) + 1e-9)
D = 1 - unit @ unit.T
np.fill_diagonal(D, 9)
same = y[:, None] == y[None, :]
nn_same = np.where(same, D, 9).min(1)
nn_diff = np.where(~same, D, 9).min(1)
thr = float(np.median(nn_same[nn_same < 9]))
groups, g0 = np.zeros(len(y), int), 0
for c in np.unique(y):
    idx = np.where(y == c)[0]
    sub = np.clip(np.where(np.eye(len(idx), dtype=bool), 0, D[np.ix_(idx, idx)]), 0, None)  # clip không pose có vector 0 -> cosine NaN, nên dùng ma trận tính sẵn
    lab = np.array([1]) if len(idx) == 1 else fcluster(linkage(squareform(sub, checks=False), 'single'), thr, 'distance')
    groups[idx] = lab + g0
    g0 += int(lab.max())
sizes = np.bincount(groups)[1:]
sizes = sizes[sizes > 0]
info = dict(threshold=thr, n_groups=int(len(sizes)), clips_in_multi_groups=int(sizes[sizes > 1].sum()), max_group=int(sizes.max()),
            frac_nn_same_closer_than_nn_diff=float(np.mean(nn_same < nn_diff)))
print('nhom:', info, '| %.0fs' % (time.time() - t0))


def evaluate(tr, te, seed):
    te = te[np.isin(y[te], np.unique(y[tr]))]
    r = dict(n_train=int(len(tr)), n_test=int(len(te)), test_groups_seen_in_train=float(np.mean(np.isin(groups[te], groups[tr]))))
    r['knn1'] = metrics(y[te], KNeighborsClassifier(n_neighbors=1, metric='cosine').fit(flat[tr], y[tr]).predict(flat[te]))
    lr = make_pipeline(StandardScaler(), LogisticRegression(max_iter=300, random_state=seed)).fit(flat[tr], y[tr])
    r['logreg'] = metrics(y[te], lr.predict(flat[te]))
    r['gru'], _ = run_gru(X[tr], y[tr], X[te], y[te], sorted(set(y[tr])), epochs=40)
    return r


runs = {'random': [], 'group': []}
for seed in (0, 1, 2):
    tr, te = next(StratifiedShuffleSplit(1, test_size=0.2, random_state=seed).split(flat, y))
    runs['random'].append(evaluate(tr, te, seed))
    tr, te = next(StratifiedGroupKFold(5, shuffle=True, random_state=seed).split(flat, y, groups))
    runs['group'].append(evaluate(tr, te, seed))
    for k in ('random', 'group'):
        r = runs[k][-1]
        print('seed', seed, k, 'n_test', r['n_test'], 'nhom_test_thay_trong_train %.2f' % r['test_groups_seen_in_train'],
              '| knn %.3f logreg %.3f gru %.3f (f1 %.3f)' % (r['knn1']['top1'], r['logreg']['top1'], r['gru']['top1'], r['gru']['macro_f1']),
              '| %.0fs' % (time.time() - t0))
summary = {}
for k in runs:
    summary[k] = {m: dict(top1_mean=float(np.mean([r[m]['top1'] for r in runs[k]])), top1_std=float(np.std([r[m]['top1'] for r in runs[k]])),
                          macro_f1_mean=float(np.mean([r[m]['macro_f1'] for r in runs[k]]))) for m in ('knn1', 'logreg', 'gru')}
    print('TONG', k, {m: '%.3f+-%.3f' % (v['top1_mean'], v['top1_std']) for m, v in summary[k].items()})
json.dump(dict(group_info=info, runs=runs, summary=summary, note='group = stress test khat khe; 3 seed chi doi split (GRU seed co dinh); 40 epoch'),
          open(OUT + '/leak_check.json', 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
print('xong')
