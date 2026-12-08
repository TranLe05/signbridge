import uuid

from sqlalchemy import (
    CheckConstraint, Column, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint,
    Uuid, text,
)
from sqlalchemy.sql import func

from app.db.database import Base


class Organization(Base):
    __tablename__ = "organizations"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    name = Column(String(200), nullable=False)
    contact_email = Column(String(255), nullable=True)
    # Đổi nullable=True vì đã bỏ luồng join bằng mã 
    join_code = Column(String(16), unique=True, nullable=True)
    owner_user_id = Column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False, index=True,
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class OrganizationMember(Base):
    __tablename__ = "organization_members"
    __table_args__ = (
        UniqueConstraint("organization_id", "email", name="uq_org_member_email"),
        UniqueConstraint("id", "organization_id", name="uq_org_member_id_org"),
        CheckConstraint("role IN ('owner','teacher','learner')", name="ck_org_member_role"),
        CheckConstraint("status IN ('invited','active','inactive')", name="ck_org_member_status"),
        Index("uq_member_active_user", "user_id", unique=True,
            postgresql_where=text("status = 'active'"), sqlite_where=text("status = 'active'")),
        Index("uq_member_active_email", "email", unique=True,
            postgresql_where=text("status = 'active'"), sqlite_where=text("status = 'active'")),
    )

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    organization_id = Column(
        Uuid(as_uuid=True), ForeignKey("organizations.id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    # Cho phép trống khi mời giáo viên / thêm học viên bằng email trước khi họ tạo tài khoản
    user_id = Column(
        Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"),
        nullable=True, index=True,
    )
    email = Column(String(255), nullable=True, index=True)
    role = Column(String(20), nullable=False, default="learner")  # owner = Admin công ty
    status = Column(String(20), nullable=False, default="active")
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