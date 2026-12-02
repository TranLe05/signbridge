"""A3 + C4: features, train baseline, evaluate với metrics gắn context, confusion matrix đầy đủ, release checksum."""
import hashlib
import json
import shutil
import time
import warnings

import joblib
import numpy as np

from . import config, quality, registry

warnings.filterwarnings("ignore", message="The number of unique classes")  # cố ý: 1 video/sign, kết quả đã kèm cảnh báo riêng

LIMITATION = ("Mỗi sign chỉ có 1-3 video: test rất nhỏ, mỗi video sai/đúng làm lệch nhiều % -> số liệu chỉ để tham khảo. "
              "Không so với con số 99% cũ (đo trên tập khác/trùng train). Signer/camera đơn lẻ, chưa có unseen signer.")


def resample(a, n=config.T):
    x, xi = np.linspace(0, 1, len(a)), np.linspace(0, 1, n)
    return np.stack([np.interp(xi, x, a[:, j]) for j in range(a.shape[1])], 1)


HAND_BLOCKS = ((99, 162), (162, 225))  # tay trái, tay phải trong vector 225


def fill_hands(a):
    """pp2: frame mất 1 tay (khối toàn 0) -> nội suy tuyến tính theo thời gian từ frame có tay; 2 đầu giữ giá trị gần nhất.
    MediaPipe mất tay ~28% frame; nội suy đưa top-1 chuyển giao 16,8% -> 42,0% (BAO_CAO 9.7)."""
    a = np.array(a, np.float32)
    t = np.arange(len(a))
    for s, e in HAND_BLOCKS:
        ok = a[:, s:e].any(1)
        if 0 < ok.sum() < len(a):
            for j in range(s, e):
                a[~ok, j] = np.interp(t[~ok], t[ok], a[ok, j])
    return a


def vec(seq, pp=config.PREPROCESS_VERSION):
    """Chuỗi landmark (N,225) -> vector đặc trưng cố định T*225; dùng chung cho train và realtime."""
    a = np.asarray(seq, np.float32)
    return resample(a if pp == "pp1" else fill_hands(a)).ravel()


def dataset_version(rows):
    return "ds-" + hashlib.sha1(",".join(sorted(r["video_id"] for r in rows)).encode()).hexdigest()[:8]


def make_models():
    from sklearn.linear_model import LogisticRegression
    from sklearn.neighbors import KNeighborsClassifier
    from sklearn.pipeline import make_pipeline
    from sklearn.preprocessing import StandardScaler
    return {"knn1": make_pipeline(KNeighborsClassifier(n_neighbors=1, metric="cosine")),
            "logreg": make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000, random_state=config.SEED))}


def evaluate(model, X, y, y_pred, classes):
    """Metrics trên union(y_true, y_pred) để class dự đoán ngoài y_true không bị bỏ sót."""
    from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
    labels = sorted(set(y) | set(y_pred))
    r = dict(accuracy=float(accuracy_score(y, y_pred)),
             macro_f1=float(f1_score(y, y_pred, labels=labels, average="macro", zero_division=0)))
    if hasattr(model, "predict_proba"):
        top = np.argsort(-model.predict_proba(X), 1)
        for k in (1, 3, 5):
            r[f"top{k}"] = float(np.mean([t in model.classes_[top[i, :k]] for i, t in enumerate(y)]))
    return r, labels, confusion_matrix(y, y_pred, labels=labels)


def loo(Xall, yall):
    """Leave-one-video-out trên sign có >=2 video: ổn định hơn holdout 14 video."""
    from sklearn.base import clone
    idx = [i for i, g in enumerate(yall) if (yall == g).sum() >= 2]
    out = {}
    for name, m in make_models().items():
        hit = 0
        for i in idx:
            keep = np.arange(len(yall)) != i
            hit += clone(m).fit(Xall[keep], yall[keep]).predict(Xall[i:i + 1])[0] == yall[i]
        out[name] = dict(accuracy=hit / len(idx), n_videos=len(idx))
    return out


def run(log=print):
    rows = [q for q in quality.load() if q["eligible"]]
    lm_dir = config.RUN_DIR / "landmarks"
    X = np.stack([vec(np.load(lm_dir / f'{q["video_id"]}.npy')) for q in rows])
    y = np.array([q["sign_id"] for q in rows])
    sp = np.array([q["split"] for q in rows])
    name_of = {q["sign_id"]: q["sign_name"] for q in rows}
    ds = dataset_version(registry.load_manifest())
    tr, te, va = sp == "train", sp == "test", sp == "val"
    log(f"{ds}: train={tr.sum()} val={va.sum()} test={te.sum()} | {len(set(y[tr]))} sign train, {len(set(y[te]))} sign test")

    out = config.RUN_DIR / "model"
    out.mkdir(parents=True, exist_ok=True)
    results, cms = {}, {}
    for name, m in make_models().items():
        m.fit(X[tr], y[tr])
        pred = m.predict(X[te])
        r, labels, cm = evaluate(m, X[te], y[te], pred, m.classes_)
        results[name], cms[name] = r, (labels, cm)
        log(f"{name}: " + ", ".join(f"{k}={v:.3f}" for k, v in r.items()))
        joblib.dump(dict(model=m, classes=list(m.classes_), name_of=name_of, T=config.T,
                         modelVersion=f"bl-{name}-1.0.0+{ds}", preprocessingVersion=config.PREPROCESS_VERSION,
                         datasetVersion=ds), out / f"baseline_{name}.joblib")
    best = max(results, key=lambda k: results[k]["macro_f1"])
    labels, cm = cms[best]
    _confusion(best, labels, cm, name_of, len(y[te]))

    cv = loo(X, y)
    log("leave-one-video-out: " + ", ".join(f'{k}={v["accuracy"]:.3f} (n={v["n_videos"]})' for k, v in cv.items()))
    metrics = dict(datasetVersion=ds, splitType="holdout-last-video", preprocessingVersion=config.PREPROCESS_VERSION, T=config.T,
                   n_train=int(tr.sum()), n_val=int(va.sum()), n_test=int(te.sum()),
                   n_signs_train=len(set(y[tr])), n_signs_test=len(set(y[te])), n_signs_total=len(set(y)),
                   results=results, best_by_macro_f1=best, leave_one_video_out=cv, limitation=LIMITATION)
    json.dump(metrics, open(config.RUN_DIR / "metrics.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    return metrics


def _confusion(name, labels, cm, name_of, n_test):
    import csv

    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    names = [name_of.get(l, l) for l in labels]
    with open(config.RUN_DIR / f"confusion_matrix_{name}.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["thực tế \\ dự đoán"] + names)
        for n, row in zip(names, cm):
            w.writerow([n] + list(row))
    fig, ax = plt.subplots(figsize=(max(6, len(labels) * .45),) * 2)
    ax.imshow(cm, cmap="Blues")
    ax.set_xticks(range(len(labels)), names, rotation=90, fontsize=7)
    ax.set_yticks(range(len(labels)), names, fontsize=7)
    ax.set_xlabel("dự đoán")
    ax.set_ylabel("thực tế")
    ax.set_title(f"Confusion matrix {name}: union(y_true,y_pred)={len(labels)} class, {n_test} video test")
    fig.tight_layout()
    fig.savefig(config.RUN_DIR / f"confusion_matrix_{name}.png", dpi=130)
    plt.close(fig)


def release(model_name="logreg"):
    """C4: release.json có version + checksum + config để pin/rollback; không retrain sau freeze."""
    def sha(p):
        return hashlib.sha256(open(p, "rb").read()).hexdigest()
    bundle = joblib.load(config.RUN_DIR / "model" / f"baseline_{model_name}.joblib")
    from .export_web import OUT  # artifact FE thật sự tải: phải `export-web` trước `release`
    web = [OUT / "weights.bin", OUT / "meta.json"]
    files = [config.RUN_DIR / "model" / f"baseline_{model_name}.joblib", registry.MANIFEST_CSV, registry.REGISTRY_CSV,
             config.RUN_DIR / "metrics.json", config.ROOT / "signtext" / "config.py"]
    meta = json.load(open(OUT / "meta.json", encoding="utf-8"))
    assert meta["modelVersion"] == bundle["modelVersion"], "meta.json lệch model: chạy lại `python -m signtext export-web`"
    rel = dict(modelVersion=bundle["modelVersion"], preprocessingVersion=bundle["preprocessingVersion"],
               datasetVersion=bundle["datasetVersion"], T=bundle["T"], sha256={p.name: sha(p) for p in files + web},
               rollback=f"bản sao artifact FE ở runs/releases/{bundle['modelVersion']}/ (giữ nguyên khi có release mới); FE/BE pin theo modelVersion",
               created=time.strftime("%Y-%m-%d"))
    json.dump(rel, open(config.RUN_DIR / "release.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    keep = config.RUN_DIR / "releases" / bundle["modelVersion"]  # rollback copy: weights.bin + meta.json + release.json
    keep.mkdir(parents=True, exist_ok=True)
    for p in web + [config.RUN_DIR / "release.json"]:
        shutil.copy2(p, keep / p.name)
    return rel
