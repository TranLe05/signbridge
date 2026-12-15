from datetime import timedelta

from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.core.security import now_utc
from app.models.classroom import Assignment, AssignmentItem, ClassEnrollment, Classroom, Submission
from app.models.organization import OrganizationMember
from app.models.user import User
from app.services.classes import learner_counts, teacher_info
from app.services.org_access import get_class_for


def class_counts(db: Session, org_id, since=None, until=None) -> dict:
    """{class_id: (assigned, completed)}.
    Một lượt giao = 1 bài x 1 học viên đang ghi danh (và active). Hoàn thành = đã nộp >= 1 lần (làm lại không cộng thêm)."""
    a, e, m = Assignment, ClassEnrollment, OrganizationMember
    done = (
        select(1)
        .where(Submission.assignment_id == a.id, Submission.member_id == e.member_id)
        .correlate(a, e)
        .exists()
    )
    stmt = (
        select(a.class_id, func.count(), func.sum(case((done, 1), else_=0)))
        .select_from(a)
        .join(e, e.class_id == a.class_id)
        .join(m, m.id == e.member_id)
        .where(a.organization_id == org_id, e.removed_at.is_(None), m.status == "active", m.role == "learner")
        .group_by(a.class_id)
    )
    if since is not None:
        stmt = stmt.where(a.created_at >= since)
    if until is not None:
        stmt = stmt.where(a.created_at <= until)
    return {cid: (int(n), int(d or 0)) for cid, n, d in db.execute(stmt).all()}


def _class_rows(db: Session, actor: OrganizationMember, since=None, until=None) -> list[dict]:
    stmt = select(Classroom).where(Classroom.organization_id == actor.organization_id).order_by(Classroom.name)
    if actor.role == "teacher":
        stmt = stmt.where(Classroom.teacher_member_id == actor.id)
    classes = list(db.scalars(stmt))
    counts = class_counts(db, actor.organization_id, since, until)
    learners = learner_counts(db, actor.organization_id)
    out = []
    for c in classes:
        assigned, completed = counts.get(c.id, (0, 0))
        out.append(
            {
                "classId": str(c.id), "name": c.name, "teacher": teacher_info(db, c.teacher_member_id),
                "learnerCount": learners.get(c.id, 0), "assignedCount": assigned, "completedCount": completed,
            }
        )
    return out


def list_classes(db: Session, actor: OrganizationMember) -> list[dict]:
    """Tính từ trước đến nay."""
    return _class_rows(db, actor)


def org_progress(db: Session, actor: OrganizationMember, days: int) -> dict:
    """Chỉ xét bài được GIAO trong kỳ; không xét ngày nộp."""
    to = now_utc()
    frm = to - timedelta(days=days)
    rows = _class_rows(db, actor, frm, to)
    assigned = sum(r["assignedCount"] for r in rows)
    completed = sum(r["completedCount"] for r in rows)
    return {
        "days": days, "from": frm, "to": to,
        "assignedCount": assigned, "completedCount": completed,
        "completionRate": round(completed / assigned, 4) if assigned else 0,
        "classes": rows,
    }


def class_results(db: Session, actor: OrganizationMember, class_id) -> dict:
    cls = get_class_for(db, actor, class_id, owner_allowed=False)  # theo R04: giáo viên phụ trách
    learners = db.execute(
        select(OrganizationMember, User.display_name)
        .join(ClassEnrollment, ClassEnrollment.member_id == OrganizationMember.id)
        .outerjoin(User, User.id == OrganizationMember.user_id)
        .where(ClassEnrollment.class_id == cls.id, ClassEnrollment.removed_at.is_(None), OrganizationMember.status == "active")
        .order_by(OrganizationMember.email)
    ).all()
    stats = {
        (aid, mid): (n, best)
        for aid, mid, n, best in db.execute(
            select(Submission.assignment_id, Submission.member_id, func.count(), func.max(Submission.score))
            .join(Assignment, Assignment.id == Submission.assignment_id)
            .where(Assignment.class_id == cls.id)
            .group_by(Submission.assignment_id, Submission.member_id)
        ).all()
    }
    out = []
    for a in db.scalars(select(Assignment).where(Assignment.class_id == cls.id).order_by(Assignment.created_at.desc())):
        total = db.scalar(select(func.count()).select_from(AssignmentItem).where(AssignmentItem.assignment_id == a.id))
        rows = []
        for m, name in learners:
            n, best = stats.get((a.id, m.id), (0, None))
            rows.append(
                {"memberId": str(m.id), "email": m.email, "displayName": name,
                 "status": "completed" if n else "todo", "bestScore": best, "total": total, "attemptsUsed": n}
            )
        out.append({"assignmentId": str(a.id), "title": a.title, "dueAt": a.due_at, "maxAttempts": a.max_attempts, "total": total, "learners": rows})
    return {"classId": str(cls.id), "name": cls.name, "assignments": out}
