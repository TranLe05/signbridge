"""python -m ops.import_poses <directory> --skeleton-version v1 --motion-version v1
        [--region north|south] [--status pending|verified] [--map map.json] [--dry-run] [--skip-errors] [--allow-overwrite]

Each <sign_key>_pose.json file: check schema, gzip compress, upload to motions/..., then upsert motion_assets.
The sign must already exist in the catalog (run ops/import_catalog first). Idempotent: skipped if content is unchanged."""
import argparse
import gzip
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

from sqlalchemy import select

from app.core.config import settings
from app.core.errors import AppError
from app.db.database import SessionLocal
from app.models.catalog import MotionAsset, Sign
from app.services import storage_keys, storage_service
from app.services.pose_validation import pose_stats, validate_pose


def sign_key_for(path: Path, mapping: dict) -> str:
    if path.name in mapping:
        return str(mapping[path.name]).strip()
    stem = path.stem
    return stem[:-5] if stem.endswith("_pose") else stem


def run(
    directory: str,
    skeleton_version: str,
    motion_version: str,
    region: str = "",
    status: str = "pending",
    dry_run: bool = False,
    mapping: dict | None = None,
    skip_errors: bool = False,
    allow_overwrite: bool = False,
) -> tuple[int, Counter]:
    stats: Counter = Counter()
    errors: list[str] = []
    mapping = mapping or {}

    if region and region not in settings.supported_regions:
        print(f"Error: region must be one of {', '.join(settings.supported_regions)}")
        return 1, stats
        
    files = sorted(Path(directory).glob("*.json"))
    if not files:
        print(f"No .json files found in {directory}")
        return 1, stats

    print(f"--- IMPORT POSE ({'DRY-RUN' if dry_run else 'LIVE'}) | {len(files)} files ---")
    with SessionLocal() as db:
        for path in files:
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError) as exc:
                errors.append(f"[{path.name}] failed to read: {exc}")
                stats["errors"] += 1
                continue

            problems, warnings = validate_pose(data)
            for w in warnings:
                print(f"[!] {path.name}: {w}")
            if problems:
                errors.extend(f"[{path.name}] {p}" for p in problems[:5])
                stats["errors"] += 1
                continue

            key = sign_key_for(path, mapping)
            sign_id = db.scalar(select(Sign.id).where(Sign.key == key))
            if sign_id is None:
                errors.append(f"[{path.name}] missing sign '{key}' in catalog (run import_catalog first)")
                stats["errors"] += 1
                continue

            payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            content_hash = hashlib.md5(payload).hexdigest()
            payload_sha256 = hashlib.sha256(payload).hexdigest()

            # Kiểm tra xem asset đã tồn tại chưa
            stmt = select(MotionAsset).where(
                MotionAsset.sign_id == sign_id,
                MotionAsset.skeleton_version == skeleton_version,
                MotionAsset.motion_version == motion_version,
                MotionAsset.region == region
            )
            existing_asset = db.scalar(stmt)

            if existing_asset:
                existing_meta = existing_asset.format_meta or {}
                if existing_meta.get("content_hash") == content_hash:
                    stats["unchanged"] += 1
                    continue
                if not allow_overwrite:
                    errors.append(f"[{path.name}] content changed but --allow-overwrite not set")
                    stats["errors"] += 1
                    continue

            # Nếu là dry-run thì chỉ tăng biến đếm thống kê và bỏ qua upload/ghi DB
            if dry_run:
                if existing_asset:
                    stats["updated"] += 1
                else:
                    stats["inserted"] += 1
                continue

            try:
                # Upload lên Storage (S3 / R2 / MinIO...)
                object_key = storage_keys.motion_asset_key(key, skeleton_version, motion_version, region) if hasattr(storage_keys, 'motion_asset_key') else f"motions/{skeleton_version}/{key}_{motion_version}.json.gz"
                compressed_payload = gzip.compress(payload)
                storage_service.put_object(object_key, compressed_payload, ContentType="application/json", ContentEncoding="gzip")

                # Lấy thống kê pose (duration, frames...) để fill vào DB
                p_info = pose_stats(data)
                # Đảm bảo p_info là dict
                p_dict = p_info if isinstance(p_info, dict) else (
                    p_info.model_dump() if hasattr(p_info, "model_dump") else p_info.__dict__
                )

                new_meta = {
                    "content_hash": content_hash,
                    "format": "pose-json",
                    "sha256": payload_sha256
                }

                # Cập nhật DB với tên cột chuẩn xác
                if existing_asset:
                    existing_asset.asset_uri = object_key
                    existing_asset.clip_name = p_dict.get("clip_name", path.stem)
                    existing_asset.duration_ms = p_dict.get("duration_ms", 0)
                    existing_asset.sample_rate = p_dict.get("sample_rate", 0)
                    existing_asset.entry_pose_key = p_dict.get("entry_pose_key")
                    existing_asset.exit_pose_key = p_dict.get("exit_pose_key")
                    existing_asset.face_track = p_dict.get("face_track", False)
                    existing_asset.validation_status = status
                    existing_asset.format_meta = new_meta
                    stats["updated"] += 1
                else:
                    new_asset = MotionAsset(
                        sign_id=sign_id,
                        skeleton_version=skeleton_version,
                        motion_version=motion_version,
                        region=region,
                        asset_uri=object_key,
                        clip_name=p_dict.get("clip_name", path.stem),
                        duration_ms=p_dict.get("duration_ms", 0),
                        sample_rate=p_dict.get("sample_rate", 0),
                        entry_pose_key=p_dict.get("entry_pose_key"),
                        exit_pose_key=p_dict.get("exit_pose_key"),
                        face_track=p_dict.get("face_track", False),
                        validation_status=status,
                        format_meta=new_meta
                    )
                    db.add(new_asset)
                    stats["inserted"] += 1
                
                db.commit()
            except Exception as e:
                db.rollback()
                errors.append(f"[{path.name}] DB/Upload Error: {e}")
                stats["errors"] += 1

    if errors and not skip_errors:
        for err in errors:
            print(err)
        return 1, stats

    return 0, stats


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory")
    parser.add_argument("--skeleton-version", required=True)
    parser.add_argument("--motion-version", required=True)
    parser.add_argument("--region", default="")
    parser.add_argument("--status", default="pending")
    parser.add_argument("--map", dest="map_file")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--skip-errors", action="store_true")
    parser.add_argument("--allow-overwrite", action="store_true")
    args = parser.parse_args()

    mapping_data = {}
    if args.map_file:
        mapping_data = json.loads(Path(args.map_file).read_text(encoding="utf-8"))

    exit_code, final_stats = run(
        directory=args.directory,
        skeleton_version=args.skeleton_version,
        motion_version=args.motion_version,
        region=args.region,
        status=args.status,
        dry_run=args.dry_run,
        mapping=mapping_data,
        skip_errors=args.skip_errors,
        allow_overwrite=args.allow_overwrite
    )
    
    print(f"Stats: {dict(final_stats)}")
    sys.exit(exit_code)