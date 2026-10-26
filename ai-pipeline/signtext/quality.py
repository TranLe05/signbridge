"""A2: Recognition Quality Gate + bảng đối soát dataset.

Raw -> Processible (có landmark) -> QA usable (pose đủ) -> Recognition eligible (có ít nhất 1 tay đủ) -> Train/Val/Test.
Tách pose / tay trái / tay phải / required_hands để về sau BE/Data Flywheel dùng lại trạng thái eligibility.
"""
import csv
import json
from collections import Counter

import numpy as np

from . import config, registry

QUALITY_FIELDS = ["video_id", "sign_id", "sign_name", "filename", "frames", "pose", "left", "right",
                  "required_hands", "usable", "eligible", "split"]


def split_name(rank, n):
    """Deterministic theo thứ tự rel_path: 1 video -> train; 2 -> train,test; >=3 -> train...,val,test."""
    if n == 1 or rank < n - 2 + (n == 2):
        return "train"
    return "val" if rank == n - 2 else "test"


def run():
    lm_dir = config.RUN_DIR / "landmarks"
    rows = []
    for r in registry.load_manifest():
        f = lm_dir / f'{r["video_id"]}.npy'
        if not f.exists():
            continue
        a = np.load(f)
        pose, left, right = ((a[:, s] != 0).any(1).mean() for s in (slice(0, 99), slice(99, 162), slice(162, 225)))
        L, R = bool(left >= config.MIN_HAND_RATE), bool(right >= config.MIN_HAND_RATE)
        usable = bool(pose >= config.MIN_POSE_RATE)
        rows.append(dict(video_id=r["video_id"], sign_id=r["sign_id"], sign_name=r["sign_name"], filename=r["filename"],
                         frames=len(a), pose=round(pose, 3), left=round(left, 3), right=round(right, 3),
                         required_hands="both" if L and R else "left" if L else "right" if R else "none",
                         usable=usable, eligible=usable and (L or R), split=""))
    by_sign = {}
    for q in rows:
        if q["eligible"]:
            by_sign.setdefault(q["sign_id"], []).append(q)
    for g in by_sign.values():
        for rank, q in enumerate(g):
            q["split"] = split_name(rank, len(g))

    manifest = registry.load_manifest()
    cnt = Counter(q["split"] for q in rows if q["eligible"])
    funnel = dict(
        raw_videos=len(manifest), raw_signs=len({r["sign_id"] for r in manifest}),
        processible_videos=len(rows), processible_signs=len({q["sign_id"] for q in rows}),
        qa_usable_videos=sum(q["usable"] for q in rows), qa_usable_signs=len({q["sign_id"] for q in rows if q["usable"]}),
        eligible_videos=sum(q["eligible"] for q in rows), eligible_signs=len(by_sign),
        train=cnt["train"], val=cnt["val"], test=cnt["test"],
        signs_with_test=len({q["sign_id"] for q in rows if q["split"] == "test"}),
        signs_train_only=len({s for s, g in by_sign.items() if len(g) == 1}),
        required_hands=dict(Counter(q["required_hands"] for q in rows)),
        gate=dict(min_pose_rate=config.MIN_POSE_RATE, min_hand_rate=config.MIN_HAND_RATE),
        note="Gate pose đơn lẻ cho 148/148 usable nên không đủ lọc; eligible thêm điều kiện >=1 tay đủ frame.")
    config.RUN_DIR.mkdir(parents=True, exist_ok=True)
    with open(config.RUN_DIR / "landmark_quality.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, QUALITY_FIELDS)
        w.writeheader()
        w.writerows(rows)
    json.dump(funnel, open(config.RUN_DIR / "quality_funnel.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    return rows, funnel


def load():
    with open(config.RUN_DIR / "landmark_quality.csv", encoding="utf-8") as f:
        return [dict(r, eligible=r["eligible"] == "True", usable=r["usable"] == "True") for r in csv.DictReader(f)]
