import argparse
import json
import sys
from collections import Counter
from pathlib import Path

from sqlalchemy import select

from app.core.config import settings
from app.db.database import SessionLocal
from app.models.catalog import MotionAsset, Sign, SignCategory

SIGN_FIELDS = ("word", "gloss", "description", "region", "has_regional_variant", "source", "validation_status")
MOTION_REQUIRED = ("skeleton_version", "motion_version", "asset_uri", "clip_name", "duration_ms", "sample_rate")
MOTION_FIELDS = MOTION_REQUIRED + (
    "entry_pose_key", "exit_pose_key", "face_track", "validation_status", "format_meta",
)


def _apply(obj, values: dict) -> bool:
    changed = False
    for field, value in values.items():
        if getattr(obj, field) != value:
            setattr(obj, field, value)
            changed = True
    return changed


def _validate(item, db, category_map, seen, create_categories) -> str | None:
    if not isinstance(item, dict):
        return "Dòng không phải object JSON"
    key = str(item.get("key") or "").strip()
    slug = str(item.get("category_slug") or "").strip()
    if not key:
        return "Thiếu 'key'"
    if key in seen:
        return f"Trùng key '{key}' trong file"
    if not slug:
        return f"Thiếu 'category_slug' (key={key})"
    if slug not in category_map and not create_categories:
        return f"Thiếu category '{slug}' (key={key}). Thêm --create-categories nếu muốn tự tạo"

    region = item.get("region")
    if region not in (None, "") and region not in settings.supported_regions:
        return f"region '{region}' không hợp lệ (key={key}), chỉ nhận: {', '.join(settings.supported_regions)}"

    exists = db.scalar(select(Sign.id).where(Sign.key == key)) is not None
    if not exists and not (item.get("word") and item.get("gloss")):
        return f"Sign mới '{key}' thiếu 'word' hoặc 'gloss'"

    for i, motion in enumerate(item.get("motions") or [], start=1):
        if not isinstance(motion, dict):
            return f"motions[{i}] của '{key}' không phải object"
        missing = [f for f in MOTION_REQUIRED if motion.get(f) in (None, "")]
        if missing:
            return f"motions[{i}] của '{key}' thiếu: {', '.join(missing)}"
        mregion = motion.get("region")
        if mregion not in (None, "") and mregion not in settings.supported_regions:
            return f"motions[{i}] của '{key}' có region '{mregion}' không hợp lệ"
    return None


def _apply_row(db, item, category_map, stats) -> None:
    key = str(item["key"]).strip()
    slug = str(item["category_slug"]).strip()

    category = category_map.get(slug)
    if category is None:
        category = SignCategory(
            slug=slug,
            name=item.get("category_name") or slug.replace("-", " ").title(),
            description="Auto-created by import_catalog",
        )
        db.add(category)
        db.flush()
        category_map[slug] = category
        stats["categories_created"] += 1
        print(f"[+] Tạo category mới: {slug}")

    values = {f: item[f] for f in SIGN_FIELDS if item.get(f) is not None}
    values["category_id"] = category.id

    sign = db.scalar(select(Sign).where(Sign.key == key))
    if sign is None:
        sign = Sign(key=key, **{"source": "import", "validation_status": "accepted", **values})
        db.add(sign)
        db.flush()  # cần sign.id cho motions
        stats["inserted"] += 1
    elif _apply(sign, values):
        stats["updated"] += 1
    else:
        stats["unchanged"] += 1

    for motion in item.get("motions") or []:
        mvalues = {f: motion[f] for f in MOTION_FIELDS if motion.get(f) is not None}
        mvalues["region"] = motion.get("region") or ""
        existing = db.scalar(select(MotionAsset).where(
            MotionAsset.sign_id == sign.id,
            MotionAsset.region == mvalues["region"],
            MotionAsset.skeleton_version == motion["skeleton_version"],
            MotionAsset.motion_version == motion["motion_version"],
        ))
        if existing is None:
            db.add(MotionAsset(sign_id=sign.id, **mvalues))
            stats["motions_inserted"] += 1
        elif _apply(existing, mvalues):
            stats["motions_updated"] += 1
        else:
            stats["motions_unchanged"] += 1


def run_import(file_path: str, dry_run=False, create_categories=False, skip_errors=False) -> tuple[int, Counter]:
    stats: Counter = Counter()
    path = Path(file_path)
    if not path.exists():
        print(f"Lỗi: không tìm thấy file {file_path}")
        return 1, stats
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        print(f"Lỗi: file không phải JSON hợp lệ ({exc})")
        return 1, stats
    if not isinstance(data, list):
        print("Lỗi: file phải là một mảng JSON các sign")
        return 1, stats

    mode = "DRY-RUN" if dry_run else "THẬT"
    print(f"--- IMPORT CATALOG ({mode}) | {len(data)} dòng ---")
    errors: list[str] = []
    exit_code = 0

    with SessionLocal() as db:
        category_map = {c.slug: c for c in db.scalars(select(SignCategory))}
        seen: set[str] = set()
        try:
            for idx, item in enumerate(data, start=1):
                err = _validate(item, db, category_map, seen, create_categories)
                if err:
                    errors.append(f"[Dòng {idx}] {err}")
                    stats["errors"] += 1
                    continue
                seen.add(str(item["key"]).strip())
                _apply_row(db, item, category_map, stats)

            if errors and not skip_errors:
                db.rollback()
                exit_code = 1
                print("\n[X] Có lỗi -> KHÔNG ghi gì. Sửa file hoặc dùng --skip-errors.")
            elif dry_run:
                db.rollback()
                print("\n[!] DRY-RUN: đã hoàn tác, DB không đổi.")
            else:
                db.commit()
                print("\n[V] Đã commit.")
        except Exception as exc:  # lỗi DB bất ngờ
            db.rollback()
            print(f"\n[X] Lỗi nghiêm trọng: {exc}. Đã rollback toàn bộ.")
            return 1, stats

    for line in errors:
        print(line)
    print("\n--- BÁO CÁO ---")
    print(f"Category tạo mới     : {stats['categories_created']}")
    print(f"Sign thêm mới        : {stats['inserted']}")
    print(f"Sign cập nhật        : {stats['updated']}")
    print(f"Sign không đổi       : {stats['unchanged']}")
    print(f"Motion thêm/đổi/giữ  : {stats['motions_inserted']}/{stats['motions_updated']}/{stats['motions_unchanged']}")
    print(f"Dòng lỗi             : {stats['errors']}")
    return exit_code, stats


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Import catalog idempotent")
    parser.add_argument("file", help="File JSON")
    parser.add_argument("--dry-run", action="store_true", help="Chạy nháp, không ghi DB")
    parser.add_argument("--create-categories", action="store_true", help="Tự tạo category chưa có")
    parser.add_argument("--skip-errors", action="store_true", help="Ghi các dòng hợp lệ, bỏ qua dòng lỗi")
    args = parser.parse_args()
    sys.exit(run_import(args.file, args.dry_run, args.create_categories, args.skip_errors)[0])