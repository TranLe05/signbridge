import random
import uuid
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.security import as_utc, now_utc
from app.models.catalog import MotionAsset, Sign, SignCategory
from app.models.classroom import (
    Assignment, AssignmentItem, ClassEnrollment, Classroom, Submission, SubmissionAnswer,
)
from app.models.organization import OrganizationMember
from app.services.catalog_media import catalog_motion, catalog_video
from app.services.org_access import get_class_for
from app.services.organizations import active_subscription

MIN_ITEMS = 4  # 1 đáp án đúng + 3 đáp án nhiễu
MAX_ITEMS = 20
OPTIONS_PER_QUESTION = 4


def _plan_active(db: Session, org_id) -> bool:
    return active_subscription(db, org_id) is not None


# ---------- giao bài ----------
def _playable_signs(db: Session, category_id) -> list[Sign]:
    signs = list(db.scalars(select(Sign).where(Sign.category_id == category_id).order_by(Sign.word, Sign.id)))
    if not signs:
        return []
    with_motion = set(db.scalars(select(MotionAsset.sign_id).where(MotionAsset.sign_id.in_([s.id for s in signs]))))
    return [s for s in signs if s.id in with_motion or catalog_video(s) is not None]


def create_assignment(db: Session, actor: OrganizationMember, class_id, category_id, title, due_at, max_attempts) -> Assignment:
    cls = get_class_for(db, actor, class_id, owner_allowed=False)  # chỉ giáo viên phụ trách giao bài
    if not _plan_active(db, actor.organization_id):
        raise AppError(403, ErrorCode.SUBSCRIPTION_INACTIVE, "This organization has no active plan")
    if db.get(SignCategory, category_id) is None:
        raise NotFoundError("Category not found")

    signs = _playable_signs(db, category_id)
    if len(signs) < MIN_ITEMS:
        raise AppError(
            422, ErrorCode.CATEGORY_NOT_ASSIGNABLE,
            "Category does not have enough signs with video or motion",
            {"required": MIN_ITEMS, "available": len(signs)},
        )
    assignment = Assignment(
        organization_id=actor.organization_id, class_id=cls.id, category_id=category_id,
        title=title.strip(), due_at=due_at, max_attempts=max_attempts,
    )
    db.add(assignment)
    db.flush()
    # Chụp lại danh sách ký hiệu tại thời điểm giao: sửa chủ đề sau này không đổi bài đã giao
    for pos, sign in enumerate(signs[:MAX_ITEMS], start=1):
        db.add(AssignmentItem(assignment_id=assignment.id, sign_id=sign.id, position=pos))
    db.commit()
    db.refresh(assignment)
    return assignment


# ---------- truy cập của học viên ----------
def _assignment_for_learner(db: Session, member: OrganizationMember, assignment_id) -> Assignment:
    """Chỉ học viên đang ghi danh trong lớp mới thấy bài; ngoài ra 404."""
    assignment = db.scalar(
        select(Assignment)
        .join(ClassEnrollment, ClassEnrollment.class_id == Assignment.class_id)
        .where(
            Assignment.id == assignment_id,
            Assignment.organization_id == member.organization_id,
            ClassEnrollment.member_id == member.id,
            ClassEnrollment.removed_at.is_(None),
        )
    )
    if assignment is None:
        raise NotFoundError("Assignment not found")
    return assignment


def _items(db: Session, assignment_id) -> list[AssignmentItem]:
    return list(db.scalars(select(AssignmentItem).where(AssignmentItem.assignment_id == assignment_id).order_by(AssignmentItem.position)))


def _attempt_stats(db: Session, assignment_id, member_id) -> tuple[int, int | None]:
    used, best = db.execute(
        select(func.count(), func.max(Submission.score)).where(
            Submission.assignment_id == assignment_id, Submission.member_id == member_id
        )
    ).one()
    return used, best


def _is_closed(a: Assignment) -> bool:
    return a.due_at is not None and as_utc(a.due_at) < now_utc()


def _status(a: Assignment, used: int) -> str:
    if used > 0:
        return "completed"
    return "closed" if _is_closed(a) else "todo"


def _build_questions(db: Session, assignment: Assignment) -> list[dict]:
    """Mỗi câu: ký hiệu đúng + 3 đáp án nhiễu lấy từ các ký hiệu còn lại của bài.
    Thứ tự xáo trộn theo hạt giống cố định (assignment, item) nên các lần mở bài đều giống nhau."""
    items = _items(db, assignment.id)
    sign_ids = [i.sign_id for i in items]
    signs = {s.id: s for s in db.scalars(select(Sign).where(Sign.id.in_(sign_ids)))}
    motions: dict = {}
    for m in db.scalars(select(MotionAsset).where(MotionAsset.sign_id.in_(sign_ids))):
        motions.setdefault(m.sign_id, []).append(m)

    questions = []
    for item in items:
        sign = signs[item.sign_id]
        rng = random.Random(f"{assignment.id}:{item.id}")
        others = [i.sign_id for i in items if i.sign_id != item.sign_id]
        chosen = [item.sign_id] + rng.sample(others, min(OPTIONS_PER_QUESTION - 1, len(others)))
        rng.shuffle(chosen)
        video = catalog_video(sign)
        motion = catalog_motion(motions.get(sign.id, []), sign.region)
        questions.append(
            {
                "itemId": str(item.id),
                "videoUrl": video["videoUrl"] if video else None,
                "motionUrl": motion.asset_uri if motion else None,
                "options": [{"signId": str(sid), "word": signs[sid].word} for sid in chosen],
                "_correct": item.sign_id,  # chỉ dùng trong server, bị loại trước khi trả về
            }
        )
    return questions


def _public(questions: list[dict]) -> list[dict]:
    return [{k: v for k, v in q.items() if not k.startswith("_")} for q in questions]


def list_my_classes(db: Session, member: OrganizationMember) -> list[dict]:
    rows = db.execute(
        select(Classroom)
        .join(ClassEnrollment, ClassEnrollment.class_id == Classroom.id)
        .where(ClassEnrollment.member_id == member.id, ClassEnrollment.removed_at.is_(None))
        .order_by(Classroom.name)
    ).scalars().all()
    from app.services.classes import teacher_info

    counts = dict(
        db.execute(select(Assignment.class_id, func.count()).where(Assignment.class_id.in_([c.id for c in rows])).group_by(Assignment.class_id)).all()
    ) if rows else {}
    out = []
    for c in rows:
        t = teacher_info(db, c.teacher_member_id)
        out.append(
            {
                "classId": str(c.id),
                "name": c.name,
                "teacher": {"email": t["email"], "displayName": t["displayName"]} if t else None,
                "assignmentCount": counts.get(c.id, 0),
            }
        )
    return out


def list_my_assignments(db: Session, member: OrganizationMember, class_id=None) -> list[dict]:
    stmt = (
        select(Assignment)
        .join(ClassEnrollment, ClassEnrollment.class_id == Assignment.class_id)
        .where(ClassEnrollment.member_id == member.id, ClassEnrollment.removed_at.is_(None))
        .order_by(Assignment.created_at.desc())
    )
    if class_id is not None:
        enrolled = db.scalar(
            select(ClassEnrollment.id).where(
                ClassEnrollment.class_id == class_id,
                ClassEnrollment.member_id == member.id,
                ClassEnrollment.removed_at.is_(None),
            )
        )
        if enrolled is None:
            raise NotFoundError("Class not found")  # lớp công ty khác hoặc chưa được xếp: 404
        stmt = stmt.where(Assignment.class_id == class_id)
    out = []
    for a in db.scalars(stmt):
        used, best = _attempt_stats(db, a.id, member.id)
        out.append(
            {
                "assignmentId": str(a.id), "classId": str(a.class_id), "title": a.title,
                "dueAt": a.due_at, "status": _status(a, used),
                "attemptsUsed": used, "maxAttempts": a.max_attempts, "bestScore": best,
            }
        )
    return out


def open_assignment(db: Session, member: OrganizationMember, assignment_id) -> dict:
    a = _assignment_for_learner(db, member, assignment_id)
    used, best = _attempt_stats(db, a.id, member.id)
    plan_ok = _plan_active(db, member.organization_id)
    if used == 0 and not plan_ok:
        raise AppError(403, ErrorCode.SUBSCRIPTION_INACTIVE, "This organization has no active plan")
    can_retry = plan_ok and used < a.max_attempts and not _is_closed(a)
    return {
        "assignmentId": str(a.id), "title": a.title, "dueAt": a.due_at,
        "attemptsUsed": used, "maxAttempts": a.max_attempts, "bestScore": best, "canRetry": can_retry,
        "questions": _public(_build_questions(db, a)),
    }


# ---------- nộp bài ----------
def submit(db: Session, member: OrganizationMember, assignment_id, attempt_no: int, answers: list[tuple]) -> dict:
    a = _assignment_for_learner(db, member, assignment_id)
    if not _plan_active(db, member.organization_id):
        raise AppError(403, ErrorCode.SUBSCRIPTION_INACTIVE, "This organization has no active plan")
    if _is_closed(a):
        raise AppError(409, ErrorCode.ASSIGNMENT_CLOSED, "The due date has passed")

    used, _ = _attempt_stats(db, a.id, member.id)
    if used >= a.max_attempts:
        raise AppError(409, ErrorCode.ATTEMPT_LIMIT_REACHED, "No attempts left", {"maxAttempts": a.max_attempts, "used": used})
    if attempt_no != used + 1:
        raise AppError(409, ErrorCode.CONFLICT, "attemptNo must be the next attempt", {"expectedAttemptNo": used + 1})

    questions = {q["itemId"]: q for q in _build_questions(db, a)}
    given = {}
    for item_id, selected in answers:
        key = str(item_id)
        if key in given:
            raise AppError(422, ErrorCode.VALIDATION_ERROR, "Duplicate answer for an item")
        given[key] = selected
    if set(given) != set(questions):
        raise AppError(422, ErrorCode.VALIDATION_ERROR, "Answers must cover every question exactly once")
    for key, selected in given.items():
        if str(selected) not in {o["signId"] for o in questions[key]["options"]}:
            raise AppError(422, ErrorCode.VALIDATION_ERROR, "Selected sign is not one of the options")

    score = sum(1 for key, selected in given.items() if selected == questions[key]["_correct"])
    sub = Submission(assignment_id=a.id, member_id=member.id, attempt_no=attempt_no, score=score)
    db.add(sub)
    try:
        db.flush()
        for key, selected in given.items():
            db.add(
                SubmissionAnswer(
                    submission_id=sub.id, item_id=uuid.UUID(key), selected_sign_id=selected,
                    correct=selected == questions[key]["_correct"],
                )
            )
        db.commit()
    except IntegrityError:  # hai request cùng nộp một lượt
        db.rollback()
        raise AppError(409, ErrorCode.CONFLICT, "This attempt was already submitted")
    db.refresh(sub)
    used_now, best = _attempt_stats(db, a.id, member.id)
    return {
        "attemptNo": attempt_no, "score": score, "bestScore": best, "total": len(questions),
        "attemptsLeft": a.max_attempts - used_now, "completedAt": sub.completed_at,
    }


def my_results(db: Session, member: OrganizationMember) -> list[dict]:
    """Còn xem được khi gói hết hạn (chỉ đọc)."""
    rows = db.execute(
        select(Assignment, func.count(Submission.id), func.max(Submission.score), func.min(Submission.completed_at))
        .join(Submission, Submission.assignment_id == Assignment.id)
        .where(Submission.member_id == member.id)
        .group_by(Assignment.id)
        .order_by(func.min(Submission.completed_at).desc())
    ).all()
    out = []
    for a, used, best, first in rows:
        total = db.scalar(select(func.count()).select_from(AssignmentItem).where(AssignmentItem.assignment_id == a.id))
        out.append(
            {"assignmentId": str(a.id), "title": a.title, "bestScore": best, "total": total,
             "attemptsUsed": used, "completedAt": first}
        )
    return out
