import random
import uuid
import json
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
from app.models.catalog import MotionAsset, Sign, SignCategory
from app.models.learning import LearningProgress
from app.models.user import User
from app.schemas.learning import (
    AnswerOut, AnswerReq, LearningOption, LearningQuestion,
    ProgressItem, ProgressSummary, ReviewOut, ReviewReq,
)
from app.services.access import can_access_learning, is_free_category, raise_paywall
from app.services.catalog_media import catalog_motion, catalog_video
from app.services.organizations import entitlement_for
from app.services.translation_rules import DATASET_PATH, resolve_rule


from app.services.reviewed_translations import resolve_translation

router = APIRouter(prefix="/learning", tags=["learning"])

def _sentence_examples():
    return json.loads(DATASET_PATH.read_text(encoding='utf-8'))['entries']


@router.get('/sentence-topics')
def sentence_topics(user: User = Depends(get_current_user)):
    grouped = defaultdict(int)
    for row in _sentence_examples():
        grouped[(row['domain'], row['topic'])] += 1
    return success([{'domain': domain, 'topic': topic, 'total': total}
                    for (domain, topic), total in sorted(grouped.items())])


@router.get('/sentences')
def sentence_lessons(topic: str = Query(min_length=1, max_length=150),
                     domain: str = Query(min_length=1, max_length=150),
                     page: int = Query(default=1, ge=1, le=10000),
                     user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = [row for row in _sentence_examples() if row['topic'] == topic and row['domain'] == domain]
    if not rows:
        raise NotFoundError('Sentence topic not found')
    return success({'total': len(rows), 'page': page, 'pageSize': 10,
                    'items': [{'text': row['vi'], 'gloss': resolve_translation(db, row['vi']).gloss,
                               'kind': row['kind']} for row in rows[(page-1)*10:page*10]]})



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
    for motion in db.scalars(select(MotionAsset).where(MotionAsset.validation_status != 'revoked')).all():
        by_sign[motion.sign_id].append(motion)
    return {
        sign.id: (catalog_motion(by_sign[sign.id], sign.region), catalog_video(sign))
        for sign in signs
    }


def _is_pro(db: Session, user: User) -> bool:
    return entitlement_for(db, user)["isPro"]


def _require_learnable(db: Session, sign_id: uuid.UUID, is_pro: bool) -> None:
    sign = db.get(Sign, sign_id)          # Sign đã được nạp sẵn category (lazy="joined")
    if sign is None:
        raise NotFoundError("Sign not found")
    if not can_access_learning(sign.category.slug, is_pro):
        raise_paywall(db, "learning")


@router.get("/topics")
def get_topics(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    pool = db.scalars(select(Sign)).all()
    media = _catalog_learning_media(db, pool)
    is_pro = _is_pro(db, user)
    accessible = [s for s in pool if can_access_learning(s.category.slug, is_pro)]
    counts = defaultdict(int)
    distinct_labels = {s.word.strip().casefold() for s in accessible}
    for sign in accessible:
        if len(distinct_labels) > 1 and (media[sign.id][0] or media[sign.id][1]):
            counts[sign.category_id] += 1
    categories = db.scalars(select(SignCategory).order_by(SignCategory.sort_order, SignCategory.name)).all()
    return success([{'slug': c.slug, 'name': c.name, 'totalCards': counts[c.id], 'canPractice': can_access_learning(c.slug, is_pro)} for c in categories])


@router.get("/deck")
def get_deck(
    limit: int = Query(default=10, ge=1, le=50),
    category: str | None = Query(default=None, description="Slug chủ đề muốn học"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    user_id = current_user.id
    is_pro = _is_pro(db, current_user)

    # Chạm đúng chủ đề Pro thì mới gặp paywall; học chủ đề Free không bị chặn.
    if category and not can_access_learning(category, is_pro):
        raise_paywall(db, "learning_category")

    pool = db.scalars(select(Sign)).all()
    if not is_pro:
        pool = [s for s in pool if is_free_category(s.category.slug)]
    media = _catalog_learning_media(db, pool)
    remembered = set(db.scalars(
        select(LearningProgress.sign_id).where(
            LearningProgress.user_id == user_id, LearningProgress.remembered.is_(True)
        )
    ).all())

    targets = [s for s in pool if media[s.id][0] or media[s.id][1]]
    if category:
        targets = [s for s in targets if s.category.slug == category]
    random.shuffle(targets)
    targets.sort(key=lambda s: s.id in remembered)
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
    is_pro = _is_pro(db, current_user)
    
    # Kích hoạt Paywall (chặn 403) nếu User Free đang lách luật gửi đáp án câu hỏi Pro
    _require_learnable(db, req.sign_id, is_pro)
    _require_learnable(db, req.selected_sign_id, is_pro)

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
    is_pro = _is_pro(db, current_user)
    
    # Kích hoạt Paywall (chặn 403) nếu User Free đang cố lưu tiến độ câu hỏi Pro
    _require_learnable(db, req.sign_id, is_pro)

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
    
    is_pro = _is_pro(db, current_user)
    pool = db.scalars(select(Sign)).all()
    if not is_pro:
        pool = [s for s in pool if is_free_category(s.category.slug)]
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