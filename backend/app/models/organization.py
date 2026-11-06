import uuid

from sqlalchemy import (
    CheckConstraint, Column, DateTime, ForeignKey, Integer, String, Text,
    UniqueConstraint, Uuid,
)
from sqlalchemy.sql import func

from app.db.database import Base


class Organization(Base):
    __tablename__ = "organizations"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(200), nullable=False)
    contact_email = Column(String(255), nullable=True)
    join_code = Column(String(16), unique=True, nullable=False)   # học viên nhập để tham gia
    owner_user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"),
                           nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class OrganizationMember(Base):
    __tablename__ = "organization_members"
    __table_args__ = (
        UniqueConstraint("user_id", name="uq_org_member_user"),     # mỗi người 1 tổ chức
        CheckConstraint("role IN ('owner', 'learner')", name="ck_org_member_role"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id = Column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(10), nullable=False, default="learner")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class OrgSubscription(Base):
    __tablename__ = "org_subscriptions"
    __table_args__ = (
        CheckConstraint("seat_limit > 0", name="ck_org_sub_seats"),
        CheckConstraint("status IN ('active', 'cancelled')", name="ck_org_sub_status"),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id = Column(Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
                             nullable=False, index=True)
    plan_id = Column(String(30), nullable=False)                 # b2b_pilot | b2b_annual
    seat_limit = Column(Integer, nullable=False)                 # chụp lại lúc cấp
    starts_at = Column(DateTime(timezone=True), nullable=False)
    ends_at = Column(DateTime(timezone=True), nullable=False)
    status = Column(String(20), nullable=False, default="active")
    amount = Column(Integer, nullable=False)
    payment_order_id = Column(String(64), unique=True, nullable=True)  # có nếu mua qua VNPay
    proposal_ref = Column(String(100), nullable=True)            # mã đề xuất dịch vụ / hợp đồng
    scope_notes = Column(Text, nullable=True)                    # phạm vi học viên, nội dung, hỗ trợ
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)