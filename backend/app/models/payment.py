import uuid
from sqlalchemy import Column, String, Integer, DateTime, ForeignKey, Uuid
from sqlalchemy.sql import func
from app.db.database import Base

class PaymentTransaction(Base):
    __tablename__ = "payment_transactions"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    order_id = Column(String(64), unique=True, nullable=False, index=True)
    plan_id = Column(String(30), nullable=False)
    amount = Column(Integer, nullable=False)
    grant_days = Column(Integer, nullable=False)          # chụp lại lúc tạo đơn
    status = Column(String(20), default="pending", nullable=False)   # pending|success|failed
    vnp_transaction_no = Column(String(30), nullable=True)
    vnp_response_code = Column(String(5), nullable=True)
    paid_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)
    organization_id = Column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="RESTRICT"), nullable=True)

