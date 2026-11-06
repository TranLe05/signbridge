import uuid

from sqlalchemy import (
    Column, String, Boolean, DateTime, ForeignKey, Uuid,
    CheckConstraint, Index, BigInteger, Integer, Text, JSON, UniqueConstraint
)
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from app.db.database import Base


class Contribution(Base):
    __tablename__ = "contributions"
    

    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'uploaded', 'in_review', 'accepted', 'rejected')",
            name="ck_contributions_status",
        ),
        Index(
            "ix_contributions_user_status",
            "user_id",
            "status",
        ),
        UniqueConstraint(
            "user_id",
            "client_request_id",
            name="uq_contributions_user_client_request",
        ),
    )


    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    sign_id = Column(Uuid(as_uuid=True), ForeignKey("signs.id", ondelete="RESTRICT"), nullable=False, index=True)

    
    # ID do FE tạo để chống ghi trùng khi request được gửi lại.
    # Nullable để tương thích với đóng góp cũ.
    client_request_id = Column(
        Uuid(as_uuid=True),
        nullable=True,
    )

    status = Column(String(20), default="draft", nullable=False)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    client_request_id = Column(String(64), nullable=True)
    region = Column(String(20), nullable=True)

    # Quan he
    sign = relationship("Sign", lazy="joined")
    media = relationship("ContributionMedia", back_populates="contribution", cascade="all, delete-orphan")
    consents = relationship("ConsentRecord", back_populates="contribution", cascade="all, delete-orphan")
    reviews = relationship("ContributionReview", back_populates="contribution", cascade="all, delete-orphan")


# Metadata của 1 file trên Object Storage. Không lưu nội dung file.
class ContributionMedia(Base):
    __tablename__ = "contribution_media"
    
    __table_args__ = (
        CheckConstraint("kind IN ('raw', 'derived')", name="ck_contribution_media_kind"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    contribution_id = Column(Uuid(as_uuid=True), ForeignKey("contributions.id", ondelete="CASCADE"), nullable=False, index=True)
    
    kind = Column(String(10), default="raw", nullable=False)  # raw = video gốc, derived = landmarks...
    bucket = Column(String(100), nullable=False)
    object_key = Column(String(500), unique=True, nullable=False)
    content_type = Column(String(100), nullable=False)
    size_bytes = Column(BigInteger, nullable=False)
    
    etag = Column(String(100), nullable=True)
    sha256 = Column(String(64), nullable=True)
    upload_completed_at = Column(DateTime(timezone=True), nullable=True)

    source_media_id = Column(Uuid(as_uuid=True), ForeignKey("contribution_media.id", ondelete="SET NULL"), nullable=True)
    preprocessing_version_id = Column(Uuid(as_uuid=True), ForeignKey("preprocessing_versions.id", ondelete="SET NULL"), nullable=True)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    contribution = relationship("Contribution", back_populates="media")



class ConsentRecord(Base):
    __tablename__ = "consent_records"
    
    __table_args__ = (
        CheckConstraint("purpose IN ('storage', 'qa_review', 'training', 'commercial', 'motion_publication')", name="ck_consent_records_purpose"),
        UniqueConstraint("contribution_id", "purpose", "version", name="uq_consent_contribution_purpose_version"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    contribution_id = Column(Uuid(as_uuid=True), ForeignKey("contributions.id", ondelete="CASCADE"), nullable=False, index=True)
    
    purpose = Column(String(20), nullable=False)
    granted = Column(Boolean, nullable=False)
    policy_version = Column(String(30), nullable=False)  # Người dùng đồng ý với bản điều khoản nào
    version = Column(Integer, nullable=False)
    
    decided_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    contribution = relationship("Contribution", back_populates="consents")


# Bằng chứng duyệt: community (cộng đồng) hoặc qa (quyết định cuối).
class ContributionReview(Base):
    __tablename__ = "contribution_reviews"
    
    __table_args__ = (
        CheckConstraint("kind IN ('community', 'qa')", name="ck_contribution_reviews_kind"),
        CheckConstraint("decision IN ('approve', 'reject')", name="ck_contribution_reviews_decision"),
        UniqueConstraint("contribution_id", "reviewer_id", "kind", name="uq_review_contribution_reviewer_kind"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    contribution_id = Column(Uuid(as_uuid=True), ForeignKey("contributions.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)
    
    kind = Column(String(10), nullable=False)
    decision = Column(String(10), nullable=False)
    reason = Column(Text, nullable=True)
    evidence = Column(JSON, nullable=True)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    contribution = relationship("Contribution", back_populates="reviews")