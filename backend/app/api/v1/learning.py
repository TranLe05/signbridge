import random
import uuid
from collections import defaultdict

from fastapi import APIRouter, Depends, Query
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.api.v1.catalog import _to_motion_out
from app.core.envelope import success
from app.core.errors import NotFoundError
from app.core.security import now_utc
from app.db.database import get_db
from app.models.catalog import MotionAsset, Sign
from app.models.learning import LearningProgress
from app.models.user import User
from app.services.catalog_media import catalog_video, catalog_motion
from app.schemas.learning import (
    AnswerOut, AnswerReq, LearningOption, LearningQuestion,
    ProgressItem, ProgressSummary, ReviewOut, ReviewReq,
)

router = APIRouter(prefix="/learning", tags=["learning"])


def _require_sign(db: Session, sign_id: uuid.UUID) -> None:
    if db.scalar(select(Sign.id).where(Sign.id == sign_id)) is None:
        raise NotFoundError("Sign not found")


def _lock_progress(db: Session, user_id: uuid.UUID, sign_id: uuid.UUID) -> LearningProgress:
    stmt = select(LearningProgress).where(
        LearningProgress.user_id == user_id, LearningProgress.sign_id == sign_id
    )
    progress = db.scalar(stmt.with_for_update())
    if progress is None:
        progress = LearningProgress(
            user_id=user_id, sign_id=sign_id, correct_count=0, incorrect_count=0, remembered=False
        )
        db.add(progress)
        try:
            db.flush()
        except IntegrityError:  
            db.rollback()
            progress = db.scalar(stmt.with_for_update())
    return progress


def _catalog_learning_media(db: Session, signs: list[Sign]) -> dict:
    by_sign = defaultdict(list)
    for motion in db.scalars(select(MotionAsset)).all():
        by_sign[motion.sign_id].append(motion)
    return {
        sign.id: (catalog_motion(by_sign[sign.id], sign.region), catalog_video(sign))
        for sign in signs
    }


@router.get("/deck")
def get_deck(
    limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_id = current_user.id

    pool = db.scalars(select(Sign)).all()  # same catalog as Dictionary
    media = _catalog_learning_media(db, pool)
    remembered = set(db.scalars(
        select(LearningProgress.sign_id).where(
            LearningProgress.user_id == user_id, LearningProgress.remembered.is_(True)
        )
    ).all())

    # Both avatar and real-person Dictionary videos can be studied.
    targets = [s for s in pool if media[s.id][0] or media[s.id][1]]
    random.shuffle(targets)
    targets.sort(key=lambda s: s.id in remembered)  # sort ổn định
    targets = targets[:limit]

    questions: list[LearningQuestion] = []
    for t in targets:
        others = [p for p in pool if p.id != t.id and p.word.strip().lower() != t.word.strip().lower()]
        same_category = [p for p in others if p.category_id == t.category_id]
        candidates = same_category or others
        if not candidates:
            continue  # catalog quá nhỏ để ra 2 lựa chọn khác nhau
        distractor = random.choice(candidates)

        options = [
            LearningOption(sign_id=str(t.id), word=t.word),
            LearningOption(sign_id=str(distractor.id), word=distractor.word),
        ]
        random.shuffle(options)

        motion, video = media[t.id]

        questions.append(LearningQuestion(
            sign_id=str(t.id),
            motion=_to_motion_out(motion) if motion else None,
            video=video,
            options=options,
        ))
    return success(questions)


@router.post("/answers")
def submit_answer(
    req: AnswerReq,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_id = current_user.id
    _require_sign(db, req.sign_id)
    _require_sign(db, req.selected_sign_id)

    correct = req.sign_id == req.selected_sign_id  # server chấm, FE không tự chấm
    progress = _lock_progress(db, user_id, req.sign_id)
    if correct:
        progress.correct_count += 1
    else:
        progress.incorrect_count += 1
    progress.last_reviewed_at = now_utc()
    out = AnswerOut(
        correct=correct,
        correct_sign_id=str(req.sign_id),
        correct_count=progress.correct_count,
        incorrect_count=progress.incorrect_count,
    )
    db.commit()
    return success(out)


@router.post("/reviews")
def submit_review(
    req: ReviewReq,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_id = current_user.id
    _require_sign(db, req.sign_id)

    progress = _lock_progress(db, user_id, req.sign_id)
    progress.remembered = req.remembered
    progress.last_reviewed_at = now_utc()
    out = ReviewOut(
        sign_id=str(req.sign_id), remembered=req.remembered, last_reviewed_at=progress.last_reviewed_at
    )
    db.commit()
    return success(out)


@router.get("/progress")
def get_progress(
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    mine = LearningProgress.user_id == current_user.id

    agg = db.execute(
        select(
            func.count(LearningProgress.id),
            func.coalesce(func.sum(case((LearningProgress.remembered.is_(True), 1), else_=0)), 0),
            func.coalesce(func.sum(LearningProgress.correct_count), 0),
            func.coalesce(func.sum(LearningProgress.incorrect_count), 0),
        ).where(mine)
    ).one()
    pool = db.scalars(select(Sign)).all()
    media = _catalog_learning_media(db, pool)
    # The same eligibility as deck, including enough distinct answer labels.
    labels = {s.word.strip().casefold() for s in pool}
    total_signs = sum(bool(motion or video) for motion, video in media.values()) if len(labels) > 1 else 0

    rows = db.execute(
        select(LearningProgress, Sign.word)
        .join(Sign, Sign.id == LearningProgress.sign_id)
        .where(mine)
        .order_by(LearningProgress.last_reviewed_at.desc())
        .limit(limit)
    ).all()

    return success({
        "summary": ProgressSummary(
            total_signs=total_signs, studied_signs=agg[0], remembered_signs=agg[1],
            correct_answers=agg[2], incorrect_answers=agg[3],
        ),
        "items": [
            ProgressItem(
                sign_id=str(p.sign_id), word=word, correct_count=p.correct_count,
                incorrect_count=p.incorrect_count, remembered=p.remembered,
                last_reviewed_at=p.last_reviewed_at,
            )
            for p, word in rows
        ],
    })