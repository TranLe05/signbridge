import uuid
from typing import Literal
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from app.api.deps import get_current_admin
from app.core.config import settings
from app.core.envelope import success, paginated
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.db.database import get_db
from app.models.user import User
from app.models.catalog import Sign
from app.models.contribution import Contribution, ContributionMedia
from app.models.motion_job import MotionJob
from app.schemas.common import CamelModel
from app.services import storage_service
from app.services.eligibility import latest_consents, missing_required_consents
from app.services.motion_jobs import create_job, publish_job, require_eligible
from app.api.v1.reviews import _submit_review
from app.schemas.contribution import ReviewCreateReq

router = APIRouter(prefix='/admin', tags=['motion-workflow'])


class JobIn(CamelModel):
    contribution_id: uuid.UUID
    client_request_id: uuid.UUID
    region: str | None = Field(default=None, max_length=20)


def job_out(job, db):
    contribution = db.get(Contribution, job.contribution_id)
    return {'meaning': contribution.sign.word if contribution else '', 'id': str(job.id), 'contributionId': str(job.contribution_id), 'status': job.status,
        'region': job.region, 'attempts': job.attempts, 'pipelineVersion': job.pipeline_version,
        'errorCode': job.error_code, 'warnings': job.warnings, 'stats': job.stats,
        'motionId': str(job.motion_id) if job.motion_id else None, 'createdAt': job.created_at}


@router.get('/contributions')
def videos(status: Literal['uploaded','in_review','accepted','rejected'] = 'accepted',
        q: str = Query(default='', max_length=120), region: str | None = None,
        page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=50, alias='pageSize'),
        db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    stmt = select(Contribution).join(Sign, Sign.id == Contribution.sign_id).where(Contribution.status == status)
    if q.strip(): stmt = stmt.where(Sign.word.ilike('%' + q.strip().replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_') + '%', escape='\\'))
    if region: stmt = stmt.where(Contribution.region == region)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(Contribution.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    items = []
    for contribution in rows:
        grants = latest_consents(db, contribution.id)
        job = db.scalar(select(MotionJob).where(MotionJob.contribution_id == contribution.id))
        items.append({'id': str(contribution.id), 'meaning': contribution.sign.word, 'signId': str(contribution.sign_id),
            'region': contribution.region or contribution.sign.region, 'status': contribution.status,
            'motionConsent': all(grants.get(p) for p in ('storage','qa_review','motion_publication')),
            'ownVideo': contribution.user_id == admin.id, 'job': job_out(job, db) if job else None})
    return paginated(items, page, page_size, total)


@router.get('/contributions/{contribution_id}/media')
def video_preview(contribution_id: uuid.UUID, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    contribution = db.get(Contribution, contribution_id)
    if not contribution or missing_required_consents(db, contribution.id):
        raise NotFoundError('Video is unavailable or consent was withdrawn')
    media = db.scalar(select(ContributionMedia).where(ContributionMedia.contribution_id == contribution.id,
        ContributionMedia.kind == 'raw', ContributionMedia.upload_completed_at.is_not(None))
        .order_by(ContributionMedia.created_at.desc()).limit(1))
    if not media: raise NotFoundError('Uploaded media not found')
    return success({'videoUrl': storage_service.presign_get(media.object_key, min(settings.PRESIGN_TTL_SECONDS, 300))})


@router.post('/contributions/{contribution_id}/review')
def admin_review(contribution_id: uuid.UUID, body: ReviewCreateReq, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    return _submit_review(contribution_id, body, db, admin)


@router.post('/motion-jobs')
def queue(body: JobIn, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    return success(job_out(create_job(db, body.contribution_id, admin.id, str(body.client_request_id), body.region), db))


@router.get('/motion-jobs')
def jobs(status: Literal['queued','running','ready','published','failed','cancelled'] | None = None,
        page: int = Query(default=1, ge=1), page_size: int = Query(default=20, ge=1, le=50, alias='pageSize'),
        db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    stmt = select(MotionJob)
    if status: stmt = stmt.where(MotionJob.status == status)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(MotionJob.created_at.desc()).offset((page - 1) * page_size).limit(page_size)).all()
    return paginated([job_out(row, db) for row in rows], page, page_size, total)


@router.post('/motion-jobs/{job_id}/retry')
def retry(job_id: uuid.UUID, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    job = db.scalar(select(MotionJob).where(MotionJob.id == job_id).with_for_update())
    if not job: raise NotFoundError('Motion job not found')
    require_eligible(db, db.get(Contribution, job.contribution_id))
    if job.status not in ('failed', 'cancelled'):
        raise AppError(409, ErrorCode.CONFLICT, 'Only failed/cancelled jobs can be retried')
    job.status = 'queued'; job.error_code = None; job.output_key = None; job.stats = None; job.warnings = []
    job.finished_at = None; job.motion_id = None
    db.commit(); db.refresh(job); return success(job_out(job, db))


@router.get('/motion-jobs/{job_id}/preview')
def preview(job_id: uuid.UUID, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    job = db.get(MotionJob, job_id)
    if not job: raise NotFoundError('Motion job not found')
    contribution = db.get(Contribution, job.contribution_id)
    require_eligible(db, contribution)
    if job.status not in ('ready', 'published') or not job.output_key:
        raise AppError(409, ErrorCode.CONFLICT, 'Motion is not ready')
    return success({'poseUrl': storage_service.presign_get(job.output_key, min(settings.PRESIGN_TTL_SECONDS, 300)),
        'signId': str(contribution.sign_id), 'meaning': contribution.sign.word})


class PublishIn(CamelModel):
    confirmed: bool = False


@router.post('/motion-jobs/{job_id}/publish')
def publish(job_id: uuid.UUID, body: PublishIn, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    if not body.confirmed: raise AppError(422, ErrorCode.VALIDATION_ERROR, 'Motion review confirmation required')
    return success(job_out(publish_job(db, job_id, admin.id), db))


@router.post('/motion-jobs/{job_id}/cancel')
def cancel(job_id: uuid.UUID, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    job = db.scalar(select(MotionJob).where(MotionJob.id == job_id).with_for_update())
    if not job: raise NotFoundError('Motion job not found')
    if job.motion_id:
        from app.models.catalog import MotionAsset
        motion = db.get(MotionAsset, job.motion_id)
        if motion: motion.validation_status = 'revoked'
    job.status = 'cancelled'; job.error_code = 'ADMIN_CANCELLED'; job.lease_token = None; job.lease_until = None
    db.commit(); db.refresh(job); return success(job_out(job, db))


@router.get('/organizations')
def organization_list(q: str = Query(default='', max_length=120), page: int = Query(default=1, ge=1),
        db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    from app.models.organization import Organization
    from app.services.organizations import seats_used
    stmt = select(Organization)
    if q.strip(): stmt = stmt.where(Organization.name.ilike('%' + q.strip().replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_') + '%', escape='\\'))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(Organization.created_at.desc()).offset((page - 1) * 20).limit(20)).all()
    return paginated([{'id': str(org.id), 'name': org.name, 'contactEmail': org.contact_email,
        'seatsUsed': seats_used(db, org.id)} for org in rows], page, 20, total)


@router.get('/organizations/{organization_id}/subscriptions')
def organization_subscriptions(organization_id: uuid.UUID, db: Session = Depends(get_db), admin: User = Depends(get_current_admin)):
    from app.models.organization import Organization, OrgSubscription
    if not db.get(Organization, organization_id): raise NotFoundError('Organization not found')
    rows = db.scalars(select(OrgSubscription).where(OrgSubscription.organization_id == organization_id)
        .order_by(OrgSubscription.created_at.desc()).limit(30)).all()
    return success([{'id': str(row.id), 'planId': row.plan_id, 'seatLimit': row.seat_limit,
        'startsAt': row.starts_at, 'endsAt': row.ends_at, 'status': row.status, 'amount': row.amount,
        'proposalRef': row.proposal_ref, 'scopeNotes': row.scope_notes} for row in rows])
