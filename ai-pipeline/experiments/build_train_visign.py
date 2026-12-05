"""Hợp nhất visign_mediapipe (Haloroute) -> 225 chiều theo đúng frame_feat của pipeline, rồi train baseline + GRU.

Chạy trên Colab (Drive đã mount, dữ liệu ở signbridge_data/visign_mediapipe). Chỉ dùng split `train` (có nhãn).
Đầu ra: signbridge_data/unified/visign_mp_pp1.npz + metrics.json. Số liệu là benchmark 100 lớp visign,
KHÔNG phải độ chính xác cho 131 sign của dự án (tên sign khác nhau, xem TRAIN_PLAN.md).
"""
import glob
import json
import os
import time
import unicodedata

import numpy as np

ROOT = '/content/drive/MyDrive/signbridge_data'
OUT = ROOT + '/unified'
T = 32
SEED = 42
COLS = ['pose_pts', 'left_hand_pts', 'left_hand_conf', 'right_hand_pts', 'right_hand_conf', 'transcript', 'key']


def feat(pose, lh, lc, rh, rc):
    """(n,33,3),(n,21,3),(n,21),... -> (n,225). Giống landmarks.frame_feat: gốc = giữa 2 vai, scale = rộng vai; thiếu = 0."""
    out = np.zeros((len(pose), 225), np.float32)
    for t in range(len(pose)):
        p = pose[t]
        if not np.any(p):
            continue
        o = (p[11] + p[12]) / 2
        s = np.linalg.norm(p[11, :2] - p[12, :2]) + 1e-6
        parts = [(p - o) / s]
        for h, c in ((lh[t], lc[t]), (rh[t], rc[t])):
            parts.append((h - o) / s if np.max(c) > 0 else np.zeros((21, 3), np.float32))
        out[t] = np.concatenate(parts).ravel()
    return out


def resample(a, n=T):
    x, xi = np.linspace(0, 1, len(a)), np.linspace(0, 1, n)
    return np.stack([np.interp(xi, x, a[:, j]) for j in range(a.shape[1])], 1)


def load():
    import pyarrow.parquet as pq
    X, y, keys = [], [], []
    for f in sorted(glob.glob(ROOT + '/visign_mediapipe/data/shard_*-train.parquet')):
        tb = pq.read_table(f, columns=COLS)
        d = {c: tb[c].to_pylist() for c in COLS}
        for i in range(tb.num_rows):
            g = lambda c: np.asarray(d[c][i], np.float32)
            pose = g('pose_pts')
            assert pose.ndim == 3 and pose.shape[1:] == (33, 3), pose.shape
            X.append(resample(feat(pose, g('left_hand_pts'), g('left_hand_conf'), g('right_hand_pts'), g('right_hand_conf'))))
            y.append(unicodedata.normalize('NFC', d['transcript'][i]))
            keys.append(d['key'][i])
    return np.stack(X).astype(np.float32), np.array(y), np.array(keys)


def metrics(yt, yp, top3=None):
    from sklearn.metrics import accuracy_score, f1_score
    r = dict(top1=float(accuracy_score(yt, yp)), macro_f1=float(f1_score(yt, yp, average='macro', zero_division=0)))
    if top3 is not None:
        r['top3'] = float(top3)
    return r


def run_gru(Xtr, ytr, Xte, yte, classes, epochs=60):
    import torch
    import torch.nn as nn
    torch.manual_seed(SEED)
    dev = 'cuda' if torch.cuda.is_available() else 'cpu'
    ci = {c: i for i, c in enumerate(classes)}
    mu, sd = Xtr.reshape(-1, 225).mean(0), Xtr.reshape(-1, 225).std(0) + 1e-6
    tx = lambda a: torch.tensor((a - mu) / sd, dtype=torch.float32, device=dev)
    Xt, Xe = tx(Xtr), tx(Xte)
    yt = torch.tensor([ci[c] for c in ytr], device=dev)
    ye = np.array([ci[c] for c in yte])

    class Net(nn.Module):
        def __init__(self):
            super().__init__()
            self.g = nn.GRU(225, 128, batch_first=True, bidirectional=True)
            self.d = nn.Dropout(0.3)
            self.o = nn.Linear(256, len(classes))

        def forward(self, x):
            h, _ = self.g(x)
            return self.o(self.d(h.mean(1)))

    m = Net().to(dev)
    opt = torch.optim.AdamW(m.parameters(), lr=2e-3, weight_decay=1e-2)
    for ep in range(epochs):
        m.train()
        perm = torch.randperm(len(Xt), device=dev)
        for b in range(0, len(perm), 64):
            idx = perm[b:b + 64]
            x = Xt[idx] + 0.05 * torch.randn_like(Xt[idx])  # augmentation: nhiễu nhẹ
            loss = nn.functional.cross_entropy(m(x), yt[idx], label_smoothing=0.1)
            opt.zero_grad()
            loss.backward()
            opt.step()
    m.eval()
    with torch.no_grad():
        lg = m(Xe).cpu().numpy()  # báo epoch CUỐI, không chọn epoch theo tập đánh giá
    top = np.argsort(-lg, 1)
    return metrics(ye, top[:, 0], np.mean([ye[i] in top[i, :3] for i in range(len(ye))])), dev


def main():
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import StratifiedKFold, StratifiedShuffleSplit
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    X, y, keys = load()
    classes = sorted(set(y))
    np.savez_compressed(OUT + '/visign_mp_pp1.npz', X=X, y=y, keys=keys)
    cnt = {c: int((y == c).sum()) for c in classes}
    print('clip:', len(X), '| lop:', len(classes), '| clip/lop min-max:', min(cnt.values()), max(cnt.values()), '| load %.0fs' % (time.time() - t0))
    pose_rate = float(np.mean([np.any(x[:, :99], 1).mean() for x in X]))
    print('ti le frame co pose: %.2f' % pose_rate)
    flat = X.reshape(len(X), -1)
    tr, te = next(StratifiedShuffleSplit(1, test_size=0.2, random_state=SEED).split(flat, y))
    res = dict(n_clips=len(X), n_classes=len(classes), split='stratified 80/20 theo clip (da khu trung), seed %d' % SEED)
    knn = make_pipeline(KNeighborsClassifier(n_neighbors=1, metric='cosine')).fit(flat[tr], y[tr])
    res['knn1_holdout'] = metrics(y[te], knn.predict(flat[te]))
    cv = []
    for a, b in StratifiedKFold(5, shuffle=True, random_state=SEED).split(flat, y):
        cv.append(np.mean(KNeighborsClassifier(n_neighbors=1, metric='cosine').fit(flat[a], y[a]).predict(flat[b]) == y[b]))
    res['knn1_5fold_top1'] = float(np.mean(cv))
    print('kNN holdout:', res['knn1_holdout'], '| 5-fold:', round(res['knn1_5fold_top1'], 3))
    lr = make_pipeline(StandardScaler(), LogisticRegression(max_iter=300, random_state=SEED)).fit(flat[tr], y[tr])
    pr = lr.predict_proba(flat[te])
    top = np.argsort(-pr, 1)
    top3 = np.mean([y[te][i] in lr.classes_[top[i, :3]] for i in range(len(te))])
    res['logreg_holdout'] = metrics(y[te], lr.classes_[top[:, 0]], top3)
    print('logreg holdout:', res['logreg_holdout'], '| %.0fs' % (time.time() - t0))
    res['gru_holdout'], dev = run_gru(X[tr], y[tr], X[te], y[te], classes)
    res['gru_device'] = dev
    print('GRU holdout:', res['gru_holdout'], '| device', dev, '| %.0fs' % (time.time() - t0))
    res['note'] = 'Benchmark 100 lop visign, split theo clip (chua co signer). Co the con ro ri neu clip gan trung. Khong phai do chinh xac cho 131 sign.'
    json.dump(res, open(OUT + '/metrics.json', 'w', encoding='utf-8'), indent=2, ensure_ascii=False)
    print('xong')


main()
