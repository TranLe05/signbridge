import uuid

from sqlalchemy import (
    Boolean, CheckConstraint, Column, DateTime, Float, ForeignKey, String, UniqueConstraint, Uuid,
)
from sqlalchemy.sql import func

from app.db.database import Base


class RecognitionFeedback(Base):
    __tablename__ = "recognition_feedback"

    __table_args__ = (
        UniqueConstraint("user_id", "prediction_id", name="uq_recognition_feedback_user_prediction"),
        CheckConstraint("confidence IS NULL OR (confidence >= 0 AND confidence <= 1)",
                        name="ck_recognition_feedback_confidence"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    prediction_id = Column(String(100), nullable=False)          # FE/model sinh, dùng để retry không tạo trùng
    predicted_sign_id = Column(Uuid(as_uuid=True), ForeignKey("signs.id", ondelete="SET NULL"), nullable=True)

    label = Column(String(150), nullable=False)                  # nhãn model dự đoán
    confidence = Column(Float, nullable=True)
    is_correct = Column(Boolean, nullable=False)                 # người dùng xác nhận đúng/sai
    corrected_label = Column(String(150), nullable=True)         # nhãn đúng nếu người dùng sửa

    model_version = Column(String(50), nullable=True)            # chuỗi tự do, khớp artifact (hỏi Nghĩa)
    preprocessing_version = Column(String(50), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)