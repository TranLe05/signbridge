"""Review-gated workflow. No raw videos or pending poses are public catalog assets."""
import uuid
from datetime import timedelta
from sqlalchemy import select, or_, update
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.security import now_utc
from app.core.config import settings
from app.models.contribution import Contribution, ContributionMedia
from app.models.motion_job import MotionJob
from app.models.catalog import MotionAsset
from app.services.eligibility import latest_consents

PIPELINE_VERSION = 'holistic-pose-v1'


def eligible(db: Session, contribution: Contribution) -> bool:
    if contribution is None:
        return False
    grants = latest_consents(db, contribution.id)
    return contribution.status == 'accepted' and all(grants.get(p) for p in ('storage', 'qa_review', 'motion_publication'))


def require_eligible(db, contribution):
    if not eligible(db, contribution):
        raise AppError(409, ErrorCode.CONSENT_REQUIRED, 'Accepted video and explicit motion publication consent are required')


def create_job(db: Session, contribution_id, requester_id, client_key: str, region: str | None):
    contribution = db.scalar(select(Contribution).where(Contribution.id == contribution_id).with_for_update(of=Contribution))
    if contribution is None:
        raise NotFoundError('Contribution not found')
    require_eligible(db, contribution)
    region = region or contribution.region or contribution.sign.region
    if region not in settings.supported_regions:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, 'Choose a supported sign region')
    replay = db.scalar(select(MotionJob).where(MotionJob.requested_by == requester_id, MotionJob.client_request_id == client_key))
    if replay and (replay.contribution_id != contribution.id or replay.region != region):
        raise AppError(409, ErrorCode.IDEMPOTENCY_KEY_REUSED, 'Job request payload changed')
    existing = replay or db.scalar(select(MotionJob).where(MotionJob.contribution_id == contribution.id))
    if existing:
        if existing.region != region:
            raise AppError(409, ErrorCode.CONFLICT, 'A job for another region already exists')
        return existing
    media = db.scalar(select(ContributionMedia).where(ContributionMedia.contribution_id == contribution.id,
        ContributionMedia.kind == 'raw', ContributionMedia.upload_completed_at.is_not(None))
        .order_by(ContributionMedia.created_at.desc()).limit(1))
    if not media:
        raise NotFoundError('Completed source media not found')
    if media.bucket != settings.S3_BUCKET:
        raise AppError(409, ErrorCode.CONFLICT, 'Source storage bucket is not configured for this worker')
    job = MotionJob(contribution_id=contribution.id, source_media_id=media.id, requested_by=requester_id,
        client_request_id=client_key, region=region, pipeline_version=PIPELINE_VERSION)
    db.add(job)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        replay = db.scalar(select(MotionJob).where(MotionJob.requested_by == requester_id, MotionJob.client_request_id == client_key))
        if replay and replay.contribution_id == contribution_id and replay.region == region:
            return replay
        raise AppError(409, ErrorCode.CONFLICT, 'Job was created concurrently; reload before retrying')
    db.refresh(job)
    return job


def claim_job(db: Session):
    now = now_utc()
    job = db.scalar(select(MotionJob).where(or_(MotionJob.status == 'queued',
        (MotionJob.status == 'running') & (MotionJob.lease_until < now)))
        .order_by(MotionJob.created_at).with_for_update(skip_locked=True).limit(1))
    if job is None:
        return None
    contribution = db.get(Contribution, job.contribution_id)
    if not contribution or not eligible(db, contribution):
        job.status = 'cancelled'; job.error_code = 'CONSENT_WITHDRAWN'; db.commit(); return None
    # CAS also protects SQLite/local workers where FOR UPDATE is a no-op.
    token = uuid.uuid4()
    condition = or_(MotionJob.status == 'queued', (MotionJob.status == 'running') & (MotionJob.lease_until < now))
    result = db.execute(update(MotionJob).where(MotionJob.id == job.id, condition).values(
        status='running', lease_token=token, lease_until=now + timedelta(minutes=20),
        attempts=MotionJob.attempts + 1, started_at=now, finished_at=None, error_code=None))
    db.commit()
    if not result.rowcount:
        return None
    db.expire_all(); job = db.get(MotionJob, job.id)
    return job.id, token


def complete_job(db, job_id, token, key, stats, warnings):
    snapshot = db.get(MotionJob, job_id)
    if not snapshot: return False
    # Lock contribution first, matching consent updates and publication.
    contribution = db.scalar(select(Contribution).where(Contribution.id == snapshot.contribution_id).with_for_update(of=Contribution))
    job = db.scalar(select(MotionJob).where(MotionJob.id == job_id).with_for_update().execution_options(populate_existing=True))
    if not job or job.status != 'running' or job.lease_token != token:
        return False
    if not contribution or not eligible(db, contribution):
        job.status = 'cancelled'; job.error_code = 'CONSENT_WITHDRAWN'
    else:
        job.status = 'ready'; job.output_key = key; job.stats = stats; job.warnings = warnings
    job.finished_at = now_utc(); job.lease_until = None; job.lease_token = None
    db.commit(); return job.status == 'ready'


def fail_job(db, job_id, token, code='PROCESSING_FAILED'):
    db.rollback()
    db.execute(update(MotionJob).where(MotionJob.id == job_id, MotionJob.status == 'running', MotionJob.lease_token == token)
        .values(status='failed', error_code=code[:100], lease_token=None, lease_until=None, finished_at=now_utc()))
    db.commit()


def publish_job(db, job_id, reviewer_id):
    snapshot = db.get(MotionJob, job_id)
    if snapshot is None:
        raise NotFoundError('Motion job not found')
    contribution = db.scalar(select(Contribution).where(Contribution.id == snapshot.contribution_id).with_for_update(of=Contribution))
    job = db.scalar(select(MotionJob).where(MotionJob.id == job_id).with_for_update().execution_options(populate_existing=True))
    require_eligible(db, contribution)
    if job.status == 'published' and job.motion_id:
        return job
    if job.status != 'ready' or not job.output_key or not job.stats:
        raise AppError(409, ErrorCode.CONFLICT, 'Motion is not ready for review/publication')
    # Add a reviewed version; never overwrite an existing Tôi or another asset.
    motion = MotionAsset(id=uuid.uuid5(job.id, 'motion-' + str(job.attempts)), sign_id=contribution.sign_id, region=job.region,
        skeleton_version='v1', motion_version='job-' + job.id.hex[:12] + '-' + str(job.attempts), asset_uri=job.output_key,
        clip_name=contribution.sign.word, duration_ms=job.stats['duration_ms'], sample_rate=job.stats['sample_rate'],
        face_track=False, validation_status='verified',
        format_meta={'format': 'mediapipe_pose_json', 'sourceContributionId': str(contribution.id),
            'motionJobId': str(job.id), 'pipelineVersion': job.pipeline_version, 'quality': job.stats.get('quality')})
    db.add(motion); db.flush(); job.motion_id = motion.id; job.status = 'published'
    job.reviewed_by = reviewer_id; job.reviewed_at = now_utc()
    db.commit(); db.refresh(job); return job


def revoke_jobs(db, contribution_id, *, commit=True):
    jobs = db.scalars(select(MotionJob).where(MotionJob.contribution_id == contribution_id).with_for_update()).all()
    for job in jobs:
        if job.motion_id:
            motion = db.get(MotionAsset, job.motion_id)
            if motion:
                motion.validation_status = 'revoked'
        job.status = 'cancelled'; job.error_code = 'CONSENT_WITHDRAWN'
        job.lease_token = None; job.lease_until = None
    if commit: db.commit()
