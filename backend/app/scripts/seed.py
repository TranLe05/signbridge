"""Seed demo B2B: 2 trung tam, giao vien, hoc vien, lop, bai tap, diem.
Dung lai app/scripts/seed_b2b.py. Chay nhieu lan khong tao trung.

Tren EC2 API:
  read -rs SEED_PASSWORD; export SEED_PASSWORD
  sudo --preserve-env=SEED_PASSWORD docker exec -i -e SEED_PASSWORD signbridge-api python - < seed.py
"""
import os
import sys
from datetime import timedelta

from sqlalchemy import select

import app.models  # noqa: F401  (nap du cac bang)
from app.core.config import settings
from app.core.security import hash_password, now_utc
from app.db.database import SessionLocal, engine
from app.models.catalog import SignCategory
from app.models.classroom import Assignment, Classroom, Submission
from app.models.organization import Organization, OrganizationMember
from app.models.user import User
from app.scripts.seed_b2b import CENTERS, seed_center
from app.services import assignments as svc

# so cau dung (ti le) cua learner1, learner2
SCORES = {1: 0.9, 2: 0.6}


def member(db, org_id, email):
    return db.scalar(select(OrganizationMember).where(
        OrganizationMember.organization_id == org_id, OrganizationMember.email == email))


def playable_category(db):
    for cat in db.scalars(select(SignCategory).order_by(SignCategory.sort_order)):
        if len(svc._playable_signs(db, cat.id)) >= svc.MIN_ITEMS:
            return cat
    return None


def seed_homework(db, key, cfg, cat):
    d = cfg["domain"]
    owner = db.scalar(select(User).where(User.email == f"admin@{d}"))
    org = db.scalar(select(Organization).where(Organization.owner_user_id == owner.id))
    cls = db.scalar(select(Classroom).where(
        Classroom.organization_id == org.id, Classroom.name == f"Lớp {key}1"))
    title = f"Bài tập demo: {cat.name}"[:200]
    a = db.scalar(select(Assignment).where(Assignment.class_id == cls.id, Assignment.title == title))
    if a is None:
        teacher = member(db, org.id, f"teacher@{d}")
        a = svc.create_assignment(db, teacher, cls.id, cat.id, title, now_utc() + timedelta(days=14), 3)

    # learner1, learner2 da nop 1 lan
    for i, ratio in SCORES.items():
        learner = member(db, org.id, f"learner{i}@{d}")
        if db.scalar(select(Submission.id).where(
                Submission.assignment_id == a.id, Submission.member_id == learner.id)):
            continue
        questions = svc._build_questions(db, a)
        right = round(len(questions) * ratio)
        answers = []
        for n, q in enumerate(questions):
            choice = q["_correct"]
            if n >= right:  # chon sai co chu y
                wrong = next(o["signId"] for o in q["options"] if o["signId"] != str(choice))
                choice = type(choice)(wrong)
            answers.append((q["itemId"], choice))
        svc.submit(db, learner, a.id, 1, answers)
        db.commit()


def main():
    if settings.ENV == "production":
        sys.exit("Khong seed tren production")
    password = os.environ.get("SEED_PASSWORD", "")
    if len(password) < 10:
        sys.exit("Dat SEED_PASSWORD it nhat 10 ky tu")
    print("Database:", engine.url.database)
    password_hash = hash_password(password)
    with SessionLocal() as db:
        for key, cfg in CENTERS.items():
            seed_center(db, key, cfg, password_hash)
        db.commit()
        print("Da tao trung tam, tai khoan, lop")

        cat = playable_category(db)
        if cat is None:
            print("BO QUA bai tap: chua co chu de nao du 4 ky hieu co video/motion")
        else:
            for key, cfg in CENTERS.items():
                seed_homework(db, key, cfg, cat)
            print("Da tao bai tap va diem, chu de:", cat.name)

    for cfg in CENTERS.values():
        d = cfg["domain"]
        print(f"  admin@{d}  teacher@{d}  learner1@{d}  learner2@{d}")
    print("XONG")


if __name__ == "__main__":
    main()
