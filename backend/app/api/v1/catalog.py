import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.envelope import paginated, success
from app.core.errors import NotFoundError
from app.db.database import get_db
from app.models.catalog import MotionAsset, Sign, SignCategory
from app.schemas.catalog import CategoryOut, MotionOut, SignDetail, SignListItem
from app.services import storage_service

from app.services.access import is_free_category

router = APIRouter(tags=["dictionary"])


# helpers
def _to_category_out(category: SignCategory) -> CategoryOut:
    return CategoryOut(
        id=str(category.id), slug=category.slug, name=category.name,
        description=category.description, sort_order=category.sort_order,
        learning_free=is_free_category(category.slug),
    )


def _to_sign_list_item(sign: Sign) -> SignListItem:
    return SignListItem(
        id=str(sign.id),
        key=sign.key,
        word=sign.word,
        gloss=sign.gloss,
        category=_to_category_out(sign.category),
        region=sign.region,
        has_regional_variant=sign.has_regional_variant,
        validation_status=sign.validation_status,
    )


def _to_motion_out(motion: MotionAsset) -> MotionOut:
    return MotionOut(
        id=str(motion.id),
        sign_id=str(motion.sign_id),
        region=motion.region,
        skeleton_version=motion.skeleton_version,
        motion_version=motion.motion_version,
        asset_uri=motion.asset_uri,
        clip_name=motion.clip_name,
        duration_ms=motion.duration_ms,
        sample_rate=motion.sample_rate,
        entry_pose_key=motion.entry_pose_key,
        exit_pose_key=motion.exit_pose_key,
        face_track=motion.face_track,
        validation_status=motion.validation_status,
        format_meta=motion.format_meta,
        asset_url=storage_service.asset_url(motion.asset_uri),
    )


# routes
@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    """Tra ve toan bo category, sap xep theo sort_order."""
    rows = db.scalars(select(SignCategory).order_by(SignCategory.sort_order)).all()
    return success([_to_category_out(row) for row in rows])


@router.get("/signs")
def list_signs(
    q: str | None = Query(default=None, description="Tim theo word/gloss/key"),
    category: str | None = Query(default=None, description="Loc theo category slug"),
    region: str | None = Query(default=None, description="Loc theo vung: north/south"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    db: Session = Depends(get_db),
):
    stmt = select(Sign)

    if q:
        # tim khong phan biet hoa/thuong, khop 1 trong 3 truong
        keyword = f"%{q.lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Sign.word).like(keyword),
                func.lower(Sign.gloss).like(keyword),
                func.lower(Sign.key).like(keyword),
            )
        )

    if category:
        stmt = stmt.join(SignCategory).where(SignCategory.slug == category)

    if region:
        stmt = stmt.where(Sign.region == region)

    # dem tong so ket qua (truoc khi phan trang) de FE biet co bao nhieu trang
    total_items = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0

    stmt = stmt.order_by(Sign.word).offset((page - 1) * page_size).limit(page_size)
    rows = db.scalars(stmt).all()

    items = [_to_sign_list_item(row) for row in rows]
    return paginated(items, page=page, page_size=page_size, total_items=total_items)


@router.get("/signs/{sign_id}")
def get_sign_detail(sign_id: uuid.UUID, db: Session = Depends(get_db)):
    """Tra ve 1 sign kem toan bo motion cua no."""
    sign = db.get(Sign, sign_id)
    if sign is None:
        raise NotFoundError("Sign not found")

    motions = db.scalars(
        select(MotionAsset).where(MotionAsset.validation_status != 'revoked').where(MotionAsset.sign_id == sign_id).order_by(MotionAsset.region, (MotionAsset.validation_status == 'verified').desc(), MotionAsset.created_at.desc(), MotionAsset.id)
    ).all()

    detail = SignDetail(
        id=str(sign.id),
        key=sign.key,
        word=sign.word,
        gloss=sign.gloss,
        category=_to_category_out(sign.category),
        region=sign.region,
        has_regional_variant=sign.has_regional_variant,
        validation_status=sign.validation_status,
        description=sign.description,
        source=sign.source,
        created_at=sign.created_at,
        motions=[_to_motion_out(m) for m in motions],
    )
    return success(detail)


@router.get("/motions")
def list_motion_manifest(
    sign_id: uuid.UUID | None = Query(default=None, alias="signId"),
    region: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    stmt = select(MotionAsset).where(MotionAsset.validation_status != 'revoked')
    if sign_id:
        stmt = stmt.where(MotionAsset.sign_id == sign_id)
    if region:
        stmt = stmt.where(MotionAsset.region == region)

    rows = db.scalars(stmt.order_by((MotionAsset.validation_status == 'verified').desc(), MotionAsset.created_at.desc(), MotionAsset.id)).all()
    return success([_to_motion_out(row) for row in rows])
