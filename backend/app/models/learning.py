import uuid

from sqlalchemy import (
    Boolean, CheckConstraint, Column, DateTime, ForeignKey, Integer, UniqueConstraint, Uuid,
)
from sqlalchemy.sql import func

from app.db.database import Base


class LearningProgress(Base):
    __tablename__ = "learning_progress"

    __table_args__ = (
        UniqueConstraint("user_id", "sign_id", name="uq_learning_progress_user_sign"),
        CheckConstraint("correct_count >= 0 AND incorrect_count >= 0", name="ck_learning_progress_counts"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    sign_id = Column(Uuid(as_uuid=True), ForeignKey("signs.id", ondelete="CASCADE"), nullable=False)

    correct_count = Column(Integer, default=0, nullable=False)
    incorrect_count = Column(Integer, default=0, nullable=False)
    remembered = Column(Boolean, default=False, nullable=False)
    last_reviewed_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)