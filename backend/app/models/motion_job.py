import uuid
from sqlalchemy import Column, String, Integer, DateTime, ForeignKey, Uuid, JSON, CheckConstraint, UniqueConstraint
from sqlalchemy.sql import func
from app.db.database import Base


class MotionJob(Base):
    __tablename__ = 'motion_jobs'
    __table_args__ = (
        CheckConstraint("status IN ('queued','running','ready','published','failed','cancelled')", name='ck_motion_jobs_status'),
        UniqueConstraint('contribution_id', name='uq_motion_jobs_contribution'),
        UniqueConstraint('requested_by', 'client_request_id', name='uq_motion_jobs_request'),
    )
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    contribution_id = Column(Uuid(as_uuid=True), ForeignKey('contributions.id', ondelete='RESTRICT'), nullable=False, index=True)
    source_media_id = Column(Uuid(as_uuid=True), ForeignKey('contribution_media.id', ondelete='RESTRICT'), nullable=False)
    requested_by = Column(Uuid(as_uuid=True), ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    client_request_id = Column(String(64), nullable=False)
    region = Column(String(20), nullable=False)
    pipeline_version = Column(String(30), nullable=False, default='holistic-pose-v1')
    status = Column(String(20), nullable=False, default='queued', index=True)
    attempts = Column(Integer, nullable=False, default=0)
    lease_token = Column(Uuid(as_uuid=True), nullable=True)
    lease_until = Column(DateTime(timezone=True), nullable=True)
    output_key = Column(String(500), nullable=True)
    stats = Column(JSON, nullable=True)
    warnings = Column(JSON, nullable=False, default=list)
    error_code = Column(String(100), nullable=True)
    reviewed_by = Column(Uuid(as_uuid=True), ForeignKey('users.id', ondelete='RESTRICT'), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    motion_id = Column(Uuid(as_uuid=True), ForeignKey('motion_assets.id', ondelete='SET NULL'), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    started_at = Column(DateTime(timezone=True), nullable=True)
    finished_at = Column(DateTime(timezone=True), nullable=True)
