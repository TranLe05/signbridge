"""Add nine reviewed South-region poses; preserve the existing newer Tôi.

No signs, aliases, users, rewards, or database schema are changed.
The API reads MotionAsset on each request, so importing rows needs no restart.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
import math
import unicodedata
from pathlib import Path
import re
import urllib.request
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError

from app.db.database import SessionLocal
from app.models.catalog import MotionAsset, Sign

ROOT = Path(__file__).resolve().parents[2]
MANIFEST = ROOT / "data/reviewed_motions_20261031.json"
ASSET_BASE = "https://app.signbridge.id.vn/motion/retargeting/"
BATCH = "drive-20261031"


def _number(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def load_assets(assets_root: Path, manifest_path: Path = MANIFEST) -> list[dict]:
    manifest = json.loads(manifest_path.read_text(encoding="utf-8-sig"))
    if (manifest.get("version") != 1 or manifest.get("batch") != BATCH
            or manifest.get("assetBaseUrl") != ASSET_BASE
            or manifest.get("review", {}).get("status") != "accepted"
            or manifest["review"].get("region") != "south"
            or len(manifest.get("motions", [])) != 10):
        raise ValueError("Manifest must contain the ten reviewed South-region motions")
    assets, keys = [], set()
    for row in manifest["motions"]:
        word = row.get("word")
        if (not isinstance(word, str) or not re.fullmatch(r"[a-z0-9_]+", word)
                or (word != "toi" and row.get("file") != word + "_pose.json") or row.get("region") != "south"
                or row.get("signKey") in keys or not isinstance(row.get("label"), str)):
            raise ValueError("Invalid or duplicate manifest entry")
        UUID(row["signId"])
        keys.add(row["signKey"])
        if word == "toi":
            if row.get("policy") != "preserve_existing_newer_version":
                raise ValueError("Tôi must be preserved; do not replace its newer existing version")
            assets.append(dict(row))
            continue
        path = assets_root / "motion/retargeting" / row["file"]
        raw = path.read_bytes()
        if hashlib.sha256(raw).hexdigest() != row["sha256"]:
            raise ValueError("Source checksum mismatch: " + row["file"])
        pose = json.loads(raw)
        fps, frames = pose.get("fps"), pose.get("frames")
        if (pose.get("word") != word or not _number(fps) or fps <= 0
                or not isinstance(frames, list) or len(frames) < 2
                or pose.get("n_frames") != len(frames)
                or not all(_number(pose.get(k)) and pose[k] > 0 for k in ("video_width", "video_height"))):
            raise ValueError("Invalid pose header: " + word)
        previous = -1.0
        for frame in frames:
            if not _number(frame.get("t")) or frame["t"] <= previous or frame["t"] < 0:
                raise ValueError("Invalid frame timing: " + word)
            previous = frame["t"]
            for field, size in (("body", 33), ("body_world", 33), ("right_hand", 21),
                                ("left_hand", 21), ("right_hand_world", 21), ("left_hand_world", 21)):
                points = frame.get(field)
                if points is None and field != "body":
                    continue
                if not isinstance(points, list) or len(points) not in (0, size):
                    raise ValueError("Invalid landmark count: " + word)
                if any(not all(_number(p.get(k)) for k in ("x", "y", "z"))
                       or ("v" in p and not _number(p["v"])) for p in points):
                    raise ValueError("Invalid landmark value: " + word)
            if not frame.get("body_world") or not (frame.get("left_hand_world") or frame.get("right_hand_world")):
                raise ValueError("Frame missing usable world landmarks: " + word)
        assets.append({**row, "url": ASSET_BASE + row["file"],
                       "duration_ms": round((frames[-1]["t"] - frames[0]["t"] + 1 / fps) * 1000),
                       "fps": fps, "n_frames": len(frames)})
    if sum(a.get("policy") == "preserve_existing_newer_version" for a in assets) != 1:
        raise ValueError("Expected nine additions and one preserved Tôi entry")
    return assets


def verify_http_assets(assets):
    checked = 0
    for asset in assets:
        if asset.get("policy") == "preserve_existing_newer_version":
            continue
        request = urllib.request.Request(asset["url"], headers={"Cache-Control": "no-cache"})
        with urllib.request.urlopen(request, timeout=12) as response:
            if response.status != 200 or response.url != asset["url"]:
                raise ValueError("Unexpected asset HTTP response: " + asset["file"])
            raw = response.read(2_000_001)
        if len(raw) > 2_000_000 or hashlib.sha256(raw).hexdigest() != asset["sha256"]:
            raise ValueError("Web asset differs from reviewed source: " + asset["file"])
        checked += 1
    return checked


def snapshot(motion):
    return {column.name: getattr(motion, column.name) for column in MotionAsset.__table__.columns}


def build_plan(db, assets):
    plan = []
    for asset in assets:
        # Sign eagerly joins category; PostgreSQL must lock only the non-null
        # signs side rather than applying FOR UPDATE to the outer join.
        sign = db.scalar(select(Sign).where(Sign.key == asset["signKey"]).with_for_update(of=Sign))
        if sign is None or str(sign.id) != asset["signId"] or sign.region != "south" or unicodedata.normalize("NFC", sign.word).strip().casefold() != unicodedata.normalize("NFC", asset["label"]).strip().casefold():
            raise ValueError("Catalog ID/key/label/region mismatch: " + asset["label"])
        if asset.get("policy") == "preserve_existing_newer_version":
            existing_toi = db.scalars(select(MotionAsset).where(MotionAsset.sign_id == sign.id).with_for_update()).all()
            available = sorted((m for m in existing_toi if m.region in ("south", "")), key=lambda m: (m.region != "south", str(m.id)))
            if not available:
                raise ValueError("No existing South-compatible Tôi motion; stop rather than install the older batch")
            plan.append({"signKey": sign.key, "signId": str(sign.id), "label": asset["label"],
                         "action": "preserve", "motionId": str(available[0].id),
                         "before": [snapshot(m) for m in existing_toi], "values": {},
                         "note": "Existing newer Tôi records and served files remain unchanged"})
            continue
        foreign_owner = db.scalar(select(MotionAsset.id).where(
            MotionAsset.asset_uri == asset["url"], MotionAsset.sign_id != sign.id))
        if foreign_owner is not None:
            raise ValueError("This source URL belongs to another catalog sign; review mapping: " + asset["label"])
        existing = db.scalars(select(MotionAsset).where(MotionAsset.sign_id == sign.id).with_for_update()).all()
        same_asset = [m for m in existing if m.asset_uri == asset["url"]]
        if len(same_asset) > 1:
            raise ValueError("Duplicate existing motions; resolve before import: " + asset["label"])
        motion = same_asset[0] if same_asset else None
        if motion is not None and motion.region not in ("", "south"):
            raise ValueError("Existing source is registered for another region: " + asset["label"])
        if any(m.region == "south" and m is not motion for m in existing):
            raise ValueError("Another South-region motion exists; no automatic replacement: " + asset["label"])
        metadata = dict(motion.format_meta or {}) if motion else {}
        metadata.update({"format": "mediapipe_pose_json", "importBatch": BATCH,
                         "sourceSha256": asset["sha256"], "sourceUrl": asset["sourceUrl"],
                         "fps": asset["fps"], "nFrames": asset["n_frames"],
                         "reviewer": "Trân", "reviewConfirmedBy": "user", "regionConfirmedBy": "user"})
        values = {"region": "south", "skeleton_version": "v1", "motion_version": "drive-20261031-v1",
                  "asset_uri": asset["url"], "clip_name": asset["word"],
                  "duration_ms": asset["duration_ms"], "sample_rate": round(asset["fps"]),
                  "entry_pose_key": None, "exit_pose_key": None, "face_track": False,
                  "validation_status": "accepted", "format_meta": metadata}
        motion_id = motion.id if motion else uuid5(NAMESPACE_URL, BATCH + ":" + asset["signKey"] + ":south")
        if motion is None and db.get(MotionAsset, motion_id) is not None:
            raise ValueError("Motion ID collision: " + asset["label"])
        action = "insert" if motion is None else ("unchanged" if all(getattr(motion, k) == v for k, v in values.items()) else "update")
        plan.append({"signKey": sign.key, "signId": str(sign.id), "label": asset["label"],
                     "action": action, "motionId": str(motion_id), "before": snapshot(motion) if motion else None,
                     "values": values})
    return plan


def _lock_batch(db):
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": 202610310010})
    elif dialect == "sqlite":
        db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    else:
        raise ValueError("Only PostgreSQL and SQLite are supported")


def apply_registration(db, assets, backup_dir):
    """Caller supplies a fresh session; all rows commit or roll back together."""
    with db.begin():
        _lock_batch(db)
        plan = build_plan(db, assets)
        if all(p["action"] in ("unchanged", "preserve") for p in plan):
            return plan, None
        backup_dir.mkdir(parents=True, exist_ok=True)
        backup = backup_dir / ("motions-" + datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%S-%f") + "-" + uuid4().hex[:8] + ".json")
        with backup.open("x", encoding="utf-8") as output:
            json.dump({"batch": BATCH, "plan": plan}, output, ensure_ascii=False, indent=2, default=str)
        for entry in plan:
            if entry["action"] in ("unchanged", "preserve"):
                continue
            motion = db.get(MotionAsset, UUID(entry["motionId"])) if entry["action"] == "update" else None
            if motion is None:
                motion = MotionAsset(id=UUID(entry["motionId"]), sign_id=UUID(entry["signId"]))
                db.add(motion)
            for field, value in entry["values"].items():
                setattr(motion, field, value)
        db.flush()
        # Re-plan inside the same transaction; no commit if any mapping differs.
        if any(p["action"] not in ("unchanged", "preserve") for p in build_plan(db, assets)):
            raise ValueError("Post-import verification failed; transaction rolled back")
    return plan, backup


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assets-root", type=Path, default=ROOT.parent / "android-app/public")
    parser.add_argument("--manifest", type=Path, default=MANIFEST)
    parser.add_argument("--dry-run", action="store_true", help="Read-only preview (also the default)")
    parser.add_argument("--check-assets", action="store_true", help="Verify nine new HTTPS assets; preserve Tôi")
    parser.add_argument("--apply", action="store_true", help="Verify HTTPS, back up and write one transaction")
    parser.add_argument("--backup-dir", type=Path, default=Path.home() / "signbridge-backups")
    args = parser.parse_args()
    if args.apply and args.dry_run:
        parser.error("Choose --apply or --dry-run")
    assets = load_assets(args.assets_root.resolve(), args.manifest.resolve())
    if args.check_assets or args.apply:
        checked = verify_http_assets(assets)
        print(f"PASS: {checked} new web assets match source checksums; existing Tôi is preserved.")
    with SessionLocal() as db:
        if args.apply:
            plan, backup = apply_registration(db, assets, args.backup_dir)
        else:
            plan, backup = build_plan(db, assets), None
    print(json.dumps({"mode": "apply" if args.apply else "dry-run", "region": "south",
                      "counts": dict(Counter(p["action"] for p in plan)),
                      "motions": [{k: p[k] for k in ("label", "signKey", "motionId", "action")} for p in plan]},
                     ensure_ascii=False, indent=2))
    if backup:
        print("Backup:", backup)
    print("PASS: " + ("Motion registration completed." if args.apply else "Preview only; database unchanged."))


if __name__ == "__main__":
    try:
        main()
    except SQLAlchemyError as error:
        raise SystemExit("DUNG: Database operation failed; no partial import committed (" + type(error).__name__ + ").") from None
    except (ValueError, OSError) as error:
        raise SystemExit("DUNG: " + str(error)) from None
