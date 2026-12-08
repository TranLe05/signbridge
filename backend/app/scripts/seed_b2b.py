"""Seed hai trung tâm A và B để thử đa tenant. Chạy lại nhiều lần không tạo trùng.

    $env:SEED_PASSWORD = "mat-khau-thu-nghiem-1"
    python -m scripts.seed_b2b
"""
import os
import sys
import uuid
from datetime import timedelta

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password, now_utc
from app.db.database import SessionLocal
from app.models.classroom import ClassEnrollment, Classroom
from app.models.organization import Organization, OrganizationMember, OrgSubscription
from app.models.user import User

CENTERS = {
    "A": {"name": "Trung tâm A", "domain": "a.example", "seats": 10},
    "B": {"name": "Trung tâm B", "domain": "b.example", "seats": 5},
}


def get_user(db, email: str, password_hash: str) -> User:
    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(email=email, password_hash=password_hash, display_name=email.split("@")[0])
        db.add(user)
        db.flush()
    return user


def get_member(db, org, email, role, user=None) -> OrganizationMember:
    m = db.scalar(select(OrganizationMember).where(
        OrganizationMember.organization_id == org.id, OrganizationMember.email == email))
    if m is None:
        m = OrganizationMember(organization_id=org.id, user_id=user.id if user else None,
                               email=email, role=role, status="active")
        db.add(m)
        db.flush()
    return m


def seed_center(db, key: str, cfg: dict, password_hash: str) -> None:
    d = cfg["domain"]
    owner = get_user(db, f"admin@{d}", password_hash)
    org = db.scalar(select(Organization).where(Organization.owner_user_id == owner.id))
    if org is None:
        org = Organization(name=cfg["name"], contact_email=f"admin@{d}", owner_user_id=owner.id)
        db.add(org)
        db.flush()
    get_member(db, org, f"admin@{d}", "owner", owner)

    if db.scalar(select(OrgSubscription.id).where(OrgSubscription.organization_id == org.id)) is None:
        now = now_utc()
        db.add(OrgSubscription(organization_id=org.id, plan_id="b2b_pilot", seat_limit=cfg["seats"],
                               starts_at=now, ends_at=now + timedelta(days=30), status="active",
                               amount=0, proposal_ref=f"seed-{key}"))

    teacher = get_member(db, org, f"teacher@{d}", "teacher", get_user(db, f"teacher@{d}", password_hash))
    learners = [get_member(db, org, f"learner{i}@{d}", "learner",
                           get_user(db, f"learner{i}@{d}", password_hash)) for i in (1, 2)]
    # học viên chưa có tài khoản: chỉ có email, chiếm suất
    learners.append(get_member(db, org, f"pending@{d}", "learner"))

    cls = db.scalar(select(Classroom).where(Classroom.organization_id == org.id, Classroom.name == f"Lớp {key}1"))
    if cls is None:
        cls = Classroom(organization_id=org.id, name=f"Lớp {key}1", teacher_member_id=teacher.id)
        db.add(cls)
        db.flush()
    for m in learners[:2]:
        if db.scalar(select(ClassEnrollment.id).where(
                ClassEnrollment.class_id == cls.id, ClassEnrollment.member_id == m.id)) is None:
            db.add(ClassEnrollment(organization_id=org.id, class_id=cls.id, member_id=m.id))


def main() -> None:
    if settings.ENV == "production":
        sys.exit("Refusing to seed in production")
    password = os.environ.get("SEED_PASSWORD")
    if not password or len(password) < 10:
        sys.exit("Set SEED_PASSWORD (>= 10 ký tự) trước khi chạy")
    password_hash = hash_password(password)
    with SessionLocal() as db:
        for key, cfg in CENTERS.items():
            seed_center(db, key, cfg, password_hash)
        db.commit()
    print("Seed xong: trung tâm A và B")


if __name__ == "__main__":
    main()


"""
$env:SEED_PASSWORD = "mat-khau-thu-nghiem-1"
python -m scripts.seed_b2b
"""