import uuid

from sqlalchemy import (
    BigInteger, CheckConstraint, Column, DateTime, ForeignKey, Integer, String,
    Text, UniqueConstraint, Uuid,
)
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from app.db.database import Base



# Sổ cái GIAO DỊCH. Số dư = SUM(delta). Không có cột total_points.
class PointLedger(Base):
    __tablename__ = "point_ledger"
    
    __table_args__ = (
        CheckConstraint("delta <> 0", name="ck_point_ledger_delta_nonzero"),
        # Chống ghi trùng: 1 contribution chỉ được cộng điểm 1 lần cho mỗi lý do.
        UniqueConstraint("contribution_id", "reason", name="uq_point_ledger_contribution_reason"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    contribution_id = Column(Uuid(as_uuid=True), ForeignKey("contributions.id", ondelete="SET NULL"), nullable=True)
    
    delta = Column(Integer, nullable=False)  # + khi được thưởng, - khi đổi thưởng
    reason = Column(String(40), nullable=False)  # 'qa_accepted', 'redeem_reward_pro'
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Quan he
    redemption = relationship("RewardRedemption", back_populates="ledger", uselist=False)


class RewardRedemption(Base):
    __tablename__ = "reward_redemptions"

    __table_args__ = (
        UniqueConstraint("user_id", "client_request_id", name="uq_reward_redemptions_user_client_request"),
    )

    client_request_id = Column(String(64), nullable=True)
    balance_after = Column(Integer, nullable=True)   # số dư sau lần đổi, để trả lại y nguyên khi retry

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    ledger_id = Column(Uuid(as_uuid=True), ForeignKey("point_ledger.id", ondelete="RESTRICT"), nullable=False, unique=True)
    
    points_spent = Column(Integer, nullable=False)
    grant_days = Column(Integer, nullable=False)
    starts_at = Column(DateTime(timezone=True), nullable=False)
    ends_at = Column(DateTime(timezone=True), nullable=False)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Quan he
    ledger = relationship("PointLedger", back_populates="redemption")


class PreprocessingVersion(Base):
    __tablename__ = "preprocessing_versions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    version = Column(String(50), unique=True, nullable=False)
    description = Column(Text, nullable=True)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Quan he
    dataset_items = relationship("DatasetItem", back_populates="preprocessing_version")
    model_versions = relationship("ModelVersion", back_populates="preprocessing_version")


class DatasetVersion(Base):
    __tablename__ = "dataset_versions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    
    name = Column(String(100), unique=True, nullable=False)
    description = Column(Text, nullable=True)
    frozen_at = Column(DateTime(timezone=True), nullable=True)  # có giá trị = bất biến, không thêm/xóa item
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Quan he
    items = relationship("DatasetItem", back_populates="dataset_version", cascade="all, delete-orphan")
    models = relationship("ModelVersion", back_populates="dataset_version")


class DatasetItem(Base):
    __tablename__ = "dataset_items"
    
    __table_args__ = (
        UniqueConstraint("dataset_version_id", "contribution_media_id", name="uq_dataset_item_media"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    dataset_version_id = Column(Uuid(as_uuid=True), ForeignKey("dataset_versions.id", ondelete="CASCADE"), nullable=False, index=True)
    contribution_media_id = Column(Uuid(as_uuid=True), ForeignKey("contribution_media.id", ondelete="RESTRICT"), nullable=False, index=True)
    preprocessing_version_id = Column(Uuid(as_uuid=True), ForeignKey("preprocessing_versions.id", ondelete="SET NULL"), nullable=True)
    
    # Bản chụp lúc đóng băng dataset
    object_key = Column(String(500), nullable=False)
    sha256 = Column(String(64), nullable=True)
    size_bytes = Column(BigInteger, nullable=True)
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Quan he
    dataset_version = relationship("DatasetVersion", back_populates="items")
    preprocessing_version = relationship("PreprocessingVersion", back_populates="dataset_items")


class ModelVersion(Base):
    __tablename__ = "model_versions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    dataset_version_id = Column(Uuid(as_uuid=True), ForeignKey("dataset_versions.id", ondelete="RESTRICT"), nullable=True)
    preprocessing_version_id = Column(Uuid(as_uuid=True), ForeignKey("preprocessing_versions.id", ondelete="RESTRICT"), nullable=True)
    
    version = Column(String(50), unique=True, nullable=False)
    artifact_object_key = Column(String(500), nullable=True)  # file model nằm trên Object Storage
    
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Quan he
    dataset_version = relationship("DatasetVersion", back_populates="models")
    preprocessing_version = relationship("PreprocessingVersion", back_populates="model_versions")