"""python -m ops.seed_loadtest_catalog 2000   (chỉ local/staging)"""
import sys
import uuid

from sqlalchemy import func, select

from app.core.config import settings
from app.db.database import SessionLocal
from app.models.catalog import MotionAsset, Sign, SignCategory

BATCH = 500


def main(n: int) -> None:
    if settings.ENV == "production":
        sys.exit("Không chạy trên production")
    with SessionLocal() as db:
        cat = db.scalar(select(SignCategory).where(SignCategory.slug == "loadtest"))
        if cat is None:
            cat = SignCategory(slug="loadtest", name="Load test", sort_order=99)
            db.add(cat)
            db.flush()
        have = db.scalar(select(func.count()).select_from(Sign)
                         .where(Sign.key.startswith("lt_", autoescape=True))) or 0
        for lo in range(have + 1, n + 1, BATCH):
            ids = {i: uuid.uuid4() for i in range(lo, min(lo + BATCH, n + 1))}
            db.add_all(Sign(id=sid, key=f"lt_{i:05d}", word=f"từ thử {i}", gloss=f"LT-{i}",
                            category_id=cat.id, validation_status="verified")
                       for i, sid in ids.items())
            db.flush()
            db.add_all(MotionAsset(sign_id=sid, region="", skeleton_version="v1", motion_version="v1",
                                   asset_uri=f"mock://motions/lt_{i:05d}.json", clip_name=f"lt_{i:05d}",
                                   duration_ms=1500, sample_rate=30, validation_status="verified")
                       for i, sid in ids.items())
            db.commit()
    print(f"Catalog thử đã đủ {n} từ")


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 2000)