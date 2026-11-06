import uuid
import hashlib
from typing import Literal
from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import select, func, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.api.deps import get_current_user
from app.core.envelope import success, paginated
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.security import now_utc
from app.db.database import get_db
from app.models.user import User
from app.models.translation import TranslationProposal, TranslationVote, ReviewedTranslation
from app.schemas.common import CamelModel
from app.services.translation_rules import normalize_key

router = APIRouter(prefix='/review', tags=['translation-review'])


def reviewer(user: User = Depends(get_current_user)):
    if user.role not in ('qa', 'admin'):
        raise AppError(403, ErrorCode.FORBIDDEN, 'Translation review permission required')
    return user


class Decision(CamelModel):
    decision: Literal['approved', 'rejected']
    gloss: str | None = Field(default=None, max_length=200)
    notes: str | None = Field(default=None, max_length=2000)
    confirmed: bool = False


@router.get('/translation-proposals')
def proposals(status: Literal['pending', 'approved', 'rejected'] = 'pending',
        page: int = Query(default=1, ge=1), db: Session = Depends(get_db), user: User = Depends(reviewer)):
    stmt = select(TranslationProposal).where(TranslationProposal.status == status)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(stmt.order_by(TranslationProposal.created_at.desc()).offset((page - 1) * 20).limit(20)).all()
    items = []
    for row in rows:
        ref = db.get(ReviewedTranslation, row.source_key)
        votes = db.scalar(select(func.count()).select_from(TranslationVote).where(TranslationVote.proposal_id == row.id)) or 0
        items.append({'id': str(row.id), 'sourceText': row.source_key, 'proposedGloss': row.proposed_gloss,
            'status': row.status, 'ownProposal': row.created_by_user_id == user.id, 'votes': votes, 'reviewedGloss': ref.gloss if ref else None})
    return paginated(items, page, 20, total)


@router.post('/translation-proposals/{proposal_id}/review')
def decide(proposal_id: uuid.UUID, body: Decision, db: Session = Depends(get_db), user: User = Depends(reviewer)):
    proposal = db.get(TranslationProposal, proposal_id)
    if not proposal: raise NotFoundError('Proposal not found')
    if db.bind.dialect.name == 'postgresql':
        lock_key = int.from_bytes(hashlib.sha256(proposal.source_key.encode()).digest()[:8], 'big', signed=True)
        db.execute(select(func.pg_advisory_xact_lock(lock_key)))
    proposal = db.scalar(select(TranslationProposal).where(TranslationProposal.id == proposal_id).with_for_update())
    if not proposal: raise NotFoundError('Proposal not found')
    if body.decision == 'approved' and proposal.created_by_user_id == user.id:
        raise AppError(403, ErrorCode.FORBIDDEN, 'Another reviewer must approve your proposal')
    if not body.confirmed:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, 'Explicit language review confirmation required')
    reference = db.scalar(select(ReviewedTranslation).where(ReviewedTranslation.source_key == proposal.source_key).with_for_update())
    if body.decision == 'approved':
        gloss = (body.gloss or proposal.proposed_gloss).strip()
        if not gloss: raise AppError(422, ErrorCode.VALIDATION_ERROR, 'Reviewed gloss must not be blank')
        if not reference:
            reference = ReviewedTranslation(source_key=proposal.source_key)
            db.add(reference)
        reference.source_text = proposal.source_key; reference.gloss = gloss; reference.gloss_key = normalize_key(gloss)
        reference.proposal_id = proposal.id; reference.reviewed_by = user.id; reference.reviewed_at = now_utc(); reference.notes = body.notes
        db.execute(update(TranslationProposal).where(TranslationProposal.source_key == proposal.source_key,
            TranslationProposal.id != proposal.id, TranslationProposal.status == 'approved').values(status='rejected'))
    elif reference and reference.proposal_id == proposal.id:
        db.delete(reference)
    proposal.status = body.decision
    try: db.commit()
    except IntegrityError:
        db.rollback(); raise AppError(409, ErrorCode.CONFLICT, 'Another reviewer updated this phrase; reload before retrying')
    return success({'id': str(proposal.id), 'status': proposal.status})
