import uuid
from sqlalchemy import Column, String, Boolean, DateTime, ForeignKey, Uuid
from sqlalchemy.sql import func
from sqlalchemy.orm import relationship

from app.db.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=True)  # Null cho user Google
    display_name = Column(String(120), nullable=True)

    preferred_region = Column(String(20), nullable=True)
    user_mode = Column(String(30), nullable=True)

    account_type = Column(String(20), default="personal", server_default="personal", nullable=False)
    billing_cycle = Column(String(20), default="monthly", server_default="monthly", nullable=False)
    organization_name = Column(String(150), nullable=True)
    paid_plan_id = Column(String(30), nullable=True)

    auth_provider = Column(String(20), default="password", nullable=False)
    google_sub = Column(String(255), unique=True, index=True, nullable=True)

    is_active = Column(Boolean, default=True, nullable=False)
    
    role = Column(String(20), default="user", nullable=False)
    email_verified_at = Column(DateTime(timezone=True), default=func.now(), server_default=func.now(), nullable=True)
    
    last_login_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    reward_pro_until = Column(DateTime(timezone=True), nullable=True)
    paid_pro_until = Column(DateTime(timezone=True), nullable=True)
    # Quan he 1-N: 1 user co nhieu phien dang nhap
    sessions = relationship("AuthSession", back_populates="user", cascade="all, delete-orphan")

    @property
    def is_email_verified(self) -> bool:
        return self.email_verified_at is not None


class AuthSession(Base):
    __tablename__ = "auth_sessions"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    refresh_token_hash = Column(String(64), unique=True, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    user_agent = Column(String(255), nullable=True)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", back_populates="sessions")


class UserToken(Base):
    __tablename__ = "user_tokens"

    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    purpose = Column(String(32), nullable=False)  # 'email_verification' hoac 'password_reset'
    token_hash = Column(String(64), unique=True, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    consumed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
