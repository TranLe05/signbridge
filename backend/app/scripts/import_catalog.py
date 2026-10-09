import argparse
import json
import sys
from pathlib import Path

from sqlalchemy.orm import Session
from sqlalchemy import select

from app.db.database import SessionLocal
from app.models.catalog import SignCategory, Sign

def import_data(file_path: str, dry_run: bool):
    print(f"--- BẮT ĐẦU IMPORT TỪ ĐIỂN ({'DRY-RUN' if dry_run else 'THẬT'}) ---")
    
    if not Path(file_path).exists():
        print(f"Lỗi: Không tìm thấy file {file_path}")
        sys.exit(1)

    with open(file_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    db: Session = SessionLocal()
    stats = {"inserted": 0, "updated": 0, "errors": 0, "categories_created": 0}
    
    try:
        # Lấy sẵn map category: slug -> id để tra cứu cho nhanh
        categories = db.scalars(select(SignCategory)).all()
        category_map = {c.slug: c.id for c in categories}

        for row_idx, item in enumerate(data, start=1):
            sign_key = item.get("key")
            cat_slug = item.get("category_slug")
            
            if not sign_key or not cat_slug:
                print(f"[Dòng {row_idx}] Lỗi: Thiếu 'key' hoặc 'category_slug'. Bỏ qua.")
                stats["errors"] += 1
                continue

            # TỰ ĐỘNG TẠO CATEGORY NẾU CHƯA TỒN TẠI
            cat_id = category_map.get(cat_slug)
            if not cat_id:
                # Nếu file JSON có truyền category_name thì dùng, không thì lấy slug viết hoa
                cat_name = item.get("category_name", cat_slug.replace("-", " ").title())
                
                new_cat = SignCategory(
                    slug=cat_slug,
                    name=cat_name,
                    description=f"Tự động tạo từ script import_catalog"
                )
                db.add(new_cat)
                db.flush()  # Đẩy nhẹ xuống DB để sinh ID ngay lập tức (chưa commit)
                
                cat_id = new_cat.id
                category_map[cat_slug] = cat_id  # Lưu vào map để dòng sau xài chung khỏi tạo lại
                stats["categories_created"] += 1
                print(f"[+] Đã tạo danh mục mới: '{cat_name}' (slug: {cat_slug})")

            # TÌM KIẾM ĐỂ UPSERT TỪ VỰNG THEO CỘT 'key'
            existing_sign = db.scalar(select(Sign).where(Sign.key == sign_key))
            
            if existing_sign:
                existing_sign.word = item.get("word", existing_sign.word)
                existing_sign.gloss = item.get("gloss", existing_sign.gloss)
                existing_sign.description = item.get("description", existing_sign.description)
                existing_sign.category_id = cat_id
                existing_sign.region = item.get("region", existing_sign.region)
                existing_sign.source = item.get("source", "import")
                stats["updated"] += 1
            else:
                new_sign = Sign(
                    key=sign_key,
                    word=item.get("word", ""),
                    gloss=item.get("gloss", ""),
                    description=item.get("description"),
                    category_id=cat_id,
                    region=item.get("region", ""),
                    has_regional_variant=item.get("has_regional_variant", False),
                    source=item.get("source", "import"),
                    validation_status="accepted"
                )
                db.add(new_sign)
                stats["inserted"] += 1

        if dry_run:
            db.rollback()
            print("\n[!] Chế độ DRY-RUN: Đã hoàn tác (rollback). DB không thay đổi.")
        else:
            db.commit()
            print("\n[V] Chế độ THẬT: Đã lưu (commit) dữ liệu.")

    except Exception as e:
        db.rollback()
        print(f"\n[X] Lỗi nghiêm trọng: {e}. Đã rollback toàn bộ.")
    finally:
        db.close()

    print("\n--- BÁO CÁO KẾT QUẢ ---")
    print(f"Tổng số dòng JSON       : {len(data)}")
    print(f"Danh mục tạo mới        : {stats['categories_created']}")
    print(f"Từ vựng thêm mới        : {stats['inserted']}")
    print(f"Từ vựng cập nhật        : {stats['updated']}")
    print(f"Lỗi / Bỏ qua            : {stats['errors']}")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Import catalog idempotent (Auto-create Category)")
    parser.add_argument("file", help="File JSON")
    parser.add_argument("--dry-run", action="store_true", help="Chạy nháp")
    args = parser.parse_args()
    import_data(args.file, args.dry_run)