import uuid
from sqlalchemy import Column, String, Text, Integer, Boolean, ForeignKey, Uuid, DateTime, JSON
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship
from sqlalchemy.dialects.postgresql import JSONB
from app.db.database import Base


class SignCategory(Base):
    __tablename__ = "sign_categories"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    slug = Column(String(100), unique=True, nullable=False)  
    name = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)
    sort_order = Column(Integer, default=0, nullable=False)  

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class Sign(Base):
    __tablename__ = "signs"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    key = Column(String(150), unique=True, nullable=False) 
    word = Column(String(150), nullable=False, index=True)
    gloss = Column(String(150), nullable=False)
    description = Column(Text, nullable=True)

    category_id = Column(
        Uuid(as_uuid=True), ForeignKey("sign_categories.id", ondelete="RESTRICT"), nullable=False, index=True
    )

    region = Column(String(20), default="", nullable=False)  
    has_regional_variant = Column(Boolean, default=False, nullable=False)

    source = Column(String(30), default="seed", nullable=False) 
    validation_status = Column(String(30), default="pending", nullable=False)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    category = relationship("SignCategory", lazy="joined")


class MotionAsset(Base):
    __tablename__ = "motion_assets"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    sign_id = Column(Uuid(as_uuid=True), ForeignKey("signs.id", ondelete="CASCADE"), nullable=False, index=True)
    region = Column(String(20), default="", nullable=False)

    skeleton_version = Column(String(30), nullable=False)
    motion_version = Column(String(30), nullable=False)

    asset_uri = Column(String(500), nullable=False) 
    clip_name = Column(String(150), nullable=False)
    duration_ms = Column(Integer, nullable=False)
    sample_rate = Column(Integer, nullable=False)

    entry_pose_key = Column(String(100), nullable=True)
    exit_pose_key = Column(String(100), nullable=True)
    face_track = Column(Boolean, default=False, nullable=False)

    validation_status = Column(String(30), default="pending", nullable=False)

    format_meta = Column(JSON, nullable=True, server_default='{}')

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)


class SignAlias(Base):
    __tablename__ = "sign_aliases"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    alias = Column(String(150), unique=True, nullable=False)   # đã normalize
    sign_key = Column(String(150), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)