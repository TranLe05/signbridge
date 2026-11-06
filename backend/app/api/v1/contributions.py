import uuid

from fastapi import APIRouter, Depends, Header, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.envelope import paginated, success
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.security import now_utc
from app.db.database import get_db
from app.models.catalog import Sign
from app.models.contribution import ConsentRecord, Contribution, ContributionMedia
from app.models.user import User
from app.schemas.contribution import (
    ConsentUpdateReq, ContributionCreateReq, ContributionOut,
    MediaCompleteReq, MediaPresignOut, MediaPresignReq,
)
from app.services import storage_keys, storage_service, usage
from app.services.eligibility import eligibility, latest_consents, missing_required_consents
from app.core.idempotency import clean_key
from app.core.rate_limit import limit_presign


router = APIRouter()



DISPLAY_STATUS = {
    "draft": "pending", "uploaded": "pending", "in_review": "pending",
    "accepted": "accepted", "rejected": "rejected",
}


def _to_out(c: Contribution) -> ContributionOut:
    return ContributionOut(
        id=str(c.id),
        sign_id=str(c.sign_id),
        status=DISPLAY_STATUS[c.status],
        lifecycle_status=c.status,
        has_media=c.status != "draft",
        region=c.region,
        client_request_id=c.client_request_id,
        created_at=c.created_at,
    )

def _find_by_key(db: Session, user_id, key: str) -> Contribution | None:
    return db.scalar(
        select(Contribution).where(
            Contribution.user_id == user_id, Contribution.client_request_id == key
        )
    )


def _replay(existing: Contribution, sign_id: uuid.UUID):
    if existing.sign_id != sign_id:
        raise AppError(
            409, ErrorCode.IDEMPOTENCY_KEY_REUSED,
            "This clientRequestId was already used for a different sign",
        )
    resp = success(_to_out(existing), status_code=200)
    resp.headers["Idempotent-Replayed"] = "true"
    return resp


def _get_own(db: Session, contrib_id: uuid.UUID, user: User) -> Contribution:
    c = db.scalar(
        select(Contribution).where(Contribution.id == contrib_id, Contribution.user_id == user.id).with_for_update(of=Contribution)
    )
    if c is None:
        raise NotFoundError("Contribution not found")
    return c


@router.post("", status_code=201)
def create_contribution(
    req: ContributionCreateReq,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    key = clean_key(req.client_request_id or idempotency_key)

    region = (req.region or "").strip() or None
    if region and region not in settings.supported_regions:
        raise AppError(
            422, ErrorCode.VALIDATION_ERROR, "Request validation failed",
            [{"field": "region", "message": f"Must be one of: {', '.join(settings.supported_regions)}"}],
        )
    if db.get(Sign, req.sign_id) is None:
        raise NotFoundError("Sign not found")

    user_id = current_user.id          # lấy trước: sau rollback đối tượng current_user bị hết hạn
    if key:
        existing = _find_by_key(db, user_id, key)
        if existing is not None:
            return _replay(existing, req.sign_id)

    c = Contribution(
        sign_id=req.sign_id, user_id=user_id, status="draft",
        client_request_id=key, region=region,
    )
    db.add(c)
    try:
        db.commit()
    except IntegrityError:             # hai request cùng key chạy song song: bên chậm hơn vào đây
        db.rollback()
        existing = _find_by_key(db, user_id, key) if key else None
        if existing is None:
            raise AppError(409, ErrorCode.CONFLICT, "Could not create contribution, please retry")
        return _replay(existing, req.sign_id)
    db.refresh(c)
    return success(_to_out(c), status_code=201)

@router.get("")
def list_history(
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100, alias="pageSize"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stmt = select(Contribution).where(Contribution.user_id == current_user.id)
    total_items = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Contribution.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return paginated([_to_out(r) for r in rows], page=page, page_size=page_size, total_items=total_items)


@router.post("/{contrib_id}/media/presign", dependencies=[Depends(limit_presign)])
def get_media_presign(
    contrib_id: uuid.UUID,
    req: MediaPresignReq | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    req = req or MediaPresignReq()
    contrib = _get_own(db, contrib_id, current_user)
    if contrib.status != "draft":
        raise AppError(409, "INVALID_STATE", "Media was already uploaded for this contribution")

    content_type = req.content_type.split(";")[0].strip().lower()
    if content_type not in storage_keys.ALLOWED_CONTENT_TYPES:
        raise AppError(
            422, ErrorCode.VALIDATION_ERROR, "Unsupported content type",
            [{"field": "contentType", "message": f"Must be one of: {', '.join(sorted(storage_keys.ALLOWED_CONTENT_TYPES))}"}],
        )
    if req.size_bytes and req.size_bytes > settings.MAX_UPLOAD_BYTES:
        raise AppError(
            422, ErrorCode.VALIDATION_ERROR, "File too large",
            [{"field": "sizeBytes", "message": f"Max {settings.MAX_UPLOAD_BYTES} bytes"}],
        )

    missing = missing_required_consents(db, contrib.id)
    if missing:
        raise AppError(409, ErrorCode.CONSENT_REQUIRED,
                       "Please review and accept the data usage notice before uploading",
                       {"missing": missing, "policyVersion": settings.POLICY_VERSION})

    media_id = uuid.uuid4()
    key = storage_keys.raw_video_key(contrib.id, media_id, content_type)
    db.add(ContributionMedia(
        id=media_id, contribution_id=contrib.id, kind="raw", bucket=settings.S3_BUCKET,
        object_key=key, content_type=content_type, size_bytes=req.size_bytes or 0,
    ))
    db.commit()

    url = storage_service.presign_put(key, content_type, settings.PRESIGN_TTL_SECONDS)
    return success(MediaPresignOut(
        upload_url=url, media_id=str(media_id), object_key=key,
        headers={"Content-Type": content_type}, expires_in=settings.PRESIGN_TTL_SECONDS,
    ))

@router.post("/{contrib_id}/media/complete")
def complete_media(
    contrib_id: uuid.UUID,
    req: MediaCompleteReq | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    req = req or MediaCompleteReq()
    contrib = _get_own(db, contrib_id, current_user)

    stmt = select(ContributionMedia).where(
        ContributionMedia.contribution_id == contrib.id, ContributionMedia.kind == "raw"
    )
    if req.media_id:
        stmt = stmt.where(ContributionMedia.id == req.media_id)
    media = db.scalar(stmt.order_by(ContributionMedia.created_at.desc()).limit(1))
    if media is None:
        raise NotFoundError("Media not found (call media/presign first)")
    if media.upload_completed_at is not None:  
        return success(_to_out(contrib))
    if contrib.status != "draft":
        raise AppError(409, "INVALID_STATE", "Contribution is not in draft state")

    head = storage_service.head_object(media.object_key)
    if head is None:
        raise AppError(400, "UPLOAD_NOT_FOUND", "File has not been uploaded to storage yet")
    actual = head["ContentLength"]
    if actual > settings.MAX_UPLOAD_BYTES or (media.size_bytes and actual != media.size_bytes):
        raise AppError(400, "UPLOAD_SIZE_MISMATCH", "Uploaded file size does not match the declared size")

    media.size_bytes = actual
    media.etag = (head.get("ETag") or "").strip('"') or None
    media.sha256 = req.sha256.lower() if req.sha256 else None
    media.upload_completed_at = now_utc()
    contrib.status = "uploaded"
    contrib.submitted_at = now_utc()
    usage.add(db, usage.UPLOAD_BYTES, actual)
    usage.add(db, usage.UPLOAD_OBJECTS, 1)
    db.commit()
    db.refresh(contrib)
    return success(_to_out(contrib))


def _apply_consents(db: Session, user_id, contrib_id, wanted: dict[str, bool]) -> None:
    for purpose, granted in wanted.items():
        latest = db.scalar(
            select(ConsentRecord)
            .where(ConsentRecord.contribution_id == contrib_id, ConsentRecord.purpose == purpose)
            .order_by(ConsentRecord.version.desc())
            .limit(1)
        )
        if latest and latest.granted == granted:
            continue
        db.add(ConsentRecord(
            user_id=user_id, contribution_id=contrib_id, purpose=purpose, granted=granted,
            policy_version=settings.POLICY_VERSION,
            version=(latest.version + 1) if latest else 1,
        ))
    db.flush()


@router.post("/{contrib_id}/consents")
def update_consents(
    contrib_id: uuid.UUID,
    req: ConsentUpdateReq,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    contrib = _get_own(db, contrib_id, current_user)
    if req.policy_version and req.policy_version != settings.POLICY_VERSION:
        raise AppError(
            409, ErrorCode.POLICY_VERSION_MISMATCH,
            "The terms were updated, please review the latest version",
            {"current": settings.POLICY_VERSION},
        )

    user_id, cid = current_user.id, contrib.id
    wanted = {item.purpose: item.granted for item in req.consents}  # trùng purpose: dòng cuối thắng

    for _ in range(3):  # 2 request song song cùng tính next_version -> thử lại
        try:
            # Serialize grants and publication changes in the same transaction.
            contrib = _get_own(db, contrib_id, current_user)
            _apply_consents(db, user_id, cid, wanted)
            from app.services.motion_jobs import eligible, revoke_jobs
            if not eligible(db, contrib):
                revoke_jobs(db, cid, commit=False)
            db.commit()
            break
        except IntegrityError:
            db.rollback()
    else:
        raise AppError(409, "CONFLICT", "Consent was modified concurrently, please retry")

    contrib = db.get(Contribution, cid)
    return success({"consents": latest_consents(db, cid), "eligibility": eligibility(db, contrib)})


@router.get("/{contrib_id}/consents")
def get_consents(
    contrib_id: uuid.UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    contrib = _get_own(db, contrib_id, current_user)
    return success({"consents": latest_consents(db, contrib.id), "eligibility": eligibility(db, contrib)})