"""Authenticated translation, self-service history and community suggestions.

Privacy: No text is sent to an LLM; requests belong to the JWT user; raw
history is never returned to another user. No automated training.
"""
import uuid
from typing import Literal
from collections import Counter

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import delete, distinct, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.envelope import success
from app.core.errors import AppError, ErrorCode, NotFoundError
from app.core.rate_limit import RateLimiter
from app.db.database import get_db
from app.models.translation import TranslationHistory, TranslationProposal, TranslationVote, ReviewedTranslation
from app.models.user import User
from app.schemas.common import CamelModel
from app.services.text_to_sign import normalize as catalog_normalize, resolve_text
from app.services.translation_rules import normalize_key, rank_proposals, resolve_rule, standard_from_gloss

from app.services.reviewed_translations import resolve_translation, standard_from_reviewed_gloss

router = APIRouter(prefix='/translations', tags=['translations'])
limit_translate = RateLimiter('translations:resolve', 40, 60)
limit_vote = RateLimiter('translations:vote', 30, 60)


class TranslateIn(CamelModel):
    text: str = Field(min_length=1, max_length=200)
    client_request_id: uuid.UUID
    region: str | None = Field(default=None, max_length=20)


class CorrectionIn(CamelModel):
    gloss: str = Field(min_length=1, max_length=200)


class TextModesIn(CamelModel):
    text: str = Field(min_length=1, max_length=200)
    input_mode: Literal['standard', 'gloss'] = 'standard'


@router.post('/text-modes', dependencies=[Depends(limit_translate)])
def text_modes(body: TextModesIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Stateless: viewing a recognition result must not silently create history.
    text = body.text.strip()
    if not text:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, 'Text must not be blank')
    if body.input_mode == 'gloss':
        standard, gloss = standard_from_reviewed_gloss(db, text), text
    else:
        standard, gloss = text, resolve_translation(db, text).gloss
        if gloss is None:
            candidate = resolve_text(db, text)
            if len(candidate) == 1 and candidate[0].sign:
                sign = candidate[0].sign
                if catalog_normalize(sign.word) == catalog_normalize(text) or candidate[0].match_type == 'alias':
                    gloss = sign.word
    return success({'textStandard': standard, 'textVsl': gloss})


def _history(row: TranslationHistory) -> dict:
    return {
        'id': str(row.id), 'sourceText': row.source_text,
        'gloss': row.gloss, 'matchKind': row.match_kind,
        'ruleVersion': row.rule_version, 'complete': bool(row.complete),
        'missingTokens': row.missing_tokens, 'createdAt': row.created_at,
    }


def _my_history(db: Session, user: User, history_id: uuid.UUID) -> TranslationHistory:
    row = db.scalar(select(TranslationHistory).where(
        TranslationHistory.id == history_id, TranslationHistory.user_id == user.id))
    if not row:
        raise NotFoundError('Translation history item not found')
    return row


def _ranking(db: Session, source_key: str) -> dict:
    # Rule is authoritative only after language review; dataset currently labelled draft.
    proposals = db.scalars(select(TranslationProposal).where(
        TranslationProposal.source_key == source_key).order_by(TranslationProposal.created_at, TranslationProposal.id)).all()
    counts = dict(db.execute(select(TranslationVote.proposal_id, func.count(TranslationVote.id)).where(
        TranslationVote.source_key == source_key).group_by(TranslationVote.proposal_id)).all())
    payload = [{'id': str(p.id), 'gloss': p.proposed_gloss, 'status': p.status,
                'votes': counts.get(p.id, 0)} for p in proposals]
    reference = resolve_rule(source_key)
    rule_reference = reference.gloss if reference.match_kind in ('dataset', 'dataset-particle') else None
    return rank_proposals(payload, rule_reference)


@router.post('/resolve', dependencies=[Depends(limit_translate)])
def translate(body: TranslateIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    text = body.text.strip()
    if not text:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, 'Text must not be blank')
    if body.region:
        from app.core.config import settings
        if body.region not in settings.supported_regions:
            raise AppError(422, ErrorCode.VALIDATION_ERROR, 'Unsupported region')

    earlier = db.scalar(select(TranslationHistory).where(
        TranslationHistory.user_id == user.id, TranslationHistory.client_request_id == body.client_request_id))
    if earlier:
        if earlier.source_text != text:
            raise AppError(409, ErrorCode.CONFLICT, 'Request id belongs to another translation')
        return success(_history(earlier))

    match = resolve_translation(db, text)
    gloss = match.gloss
    kind = match.match_kind
    tokens = []
    if gloss is None:
        # Existing dictionary term with an exact approved label can be previewed;
        # never map unrestricted text directly into a sequence.
        candidate = resolve_text(db, text, body.region)
        if len(candidate) == 1 and candidate[0].sign and (catalog_normalize(candidate[0].sign.word) == catalog_normalize(text) or candidate[0].match_type == 'alias'):
            gloss, kind = candidate[0].sign.word, 'catalog-term'
            tokens = candidate
    if gloss and not tokens:
        tokens = resolve_text(db, gloss, body.region)

    missing = [{'token': x.text, 'status': x.status} for x in tokens if x.status != 'resolved']
    complete = bool(tokens) and not missing
    row = TranslationHistory(user_id=user.id, client_request_id=body.client_request_id,
                             source_text=text, source_key=normalize_key(text), gloss=gloss,
                             match_kind=kind, rule_version=match.rule_version,
                             complete=int(complete), missing_tokens=missing)
    db.add(row)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        earlier = db.scalar(select(TranslationHistory).where(
            TranslationHistory.user_id == user.id, TranslationHistory.client_request_id == body.client_request_id))
        if earlier and earlier.source_text == text:
            return success(_history(earlier))
        raise AppError(409, ErrorCode.CONFLICT, 'Request already exists')
    db.refresh(row)
    return success(_history(row), status_code=201)


@router.get('/history')
def history(page: int = Query(1, ge=1, le=100000), page_size: int = Query(15, ge=1, le=50, alias='pageSize'),
            db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    stmt = select(TranslationHistory).where(TranslationHistory.user_id == user.id)
    total = db.scalar(select(func.count()).select_from(TranslationHistory).where(
        TranslationHistory.user_id == user.id)) or 0
    rows = db.scalars(stmt.order_by(TranslationHistory.created_at.desc(), TranslationHistory.id.desc())
                      .offset((page - 1) * page_size).limit(page_size)).all()
    return success({'items': [_history(r) for r in rows], 'page': page, 'pageSize': page_size, 'total': total})


@router.get('/my-stats')
def my_stats(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.scalars(select(TranslationHistory).where(TranslationHistory.user_id == user.id)).all()
    counts = Counter(r.source_key for r in rows)
    missing = Counter(x['token'] for r in rows for x in (r.missing_tokens or []))
    return success({'totalRequests': len(rows), 'popularPhrases': [{'text': k, 'count': v} for k, v in counts.most_common(15)],
                    'missingMotionOrSigns': [{'token': k, 'count': v} for k, v in missing.most_common(15)]})


@router.get('/analytics')
def aggregate_analytics(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    if user.role not in ('admin', 'qa'):
        raise AppError(403, ErrorCode.FORBIDDEN, 'Analytics access denied')
    # Only phrases used by >=3 distinct accounts; avoid exposing rare personal text.
    grouped = db.execute(select(TranslationHistory.source_key,
                                func.count(TranslationHistory.id),
                                func.count(distinct(TranslationHistory.user_id))).group_by(
        TranslationHistory.source_key).having(func.count(distinct(TranslationHistory.user_id)) >= 3)
        .order_by(func.count(TranslationHistory.id).desc()).limit(50)).all()
    return success({'popularPhrases': [{'text': text, 'count': n, 'users': users} for text, n, users in grouped]})


@router.get('/history/{history_id}/proposals')
def proposals(history_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = _my_history(db, user, history_id)
    return success(_ranking(db, row.source_key))


@router.post('/history/{history_id}/corrections')
def correct(history_id: uuid.UUID, body: CorrectionIn,
            db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = _my_history(db, user, history_id)
    gloss = body.gloss.strip()
    if not gloss:
        raise AppError(422, ErrorCode.VALIDATION_ERROR, 'Empty correction')
    key = normalize_key(gloss)
    existing = db.scalar(select(TranslationProposal).where(
        TranslationProposal.source_key == row.source_key, TranslationProposal.gloss_key == key))
    if not existing:
        existing = TranslationProposal(source_key=row.source_key, gloss_key=key,
                                       proposed_gloss=gloss, created_by_user_id=user.id)
        db.add(existing)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            existing = db.scalar(select(TranslationProposal).where(
                TranslationProposal.source_key == row.source_key, TranslationProposal.gloss_key == key))
            if not existing:
                raise AppError(409, ErrorCode.CONFLICT, 'Concurrent correction conflict')
    return success({'id': str(existing.id), 'status': existing.status, 'gloss': existing.proposed_gloss})


@router.post('/proposals/{proposal_id}/vote', dependencies=[Depends(limit_vote)])
def vote(proposal_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    proposal = db.get(TranslationProposal, proposal_id)
    if not proposal:
        raise NotFoundError('Proposal not found')
    if not db.scalar(select(TranslationHistory.id).where(
        TranslationHistory.user_id == user.id, TranslationHistory.source_key == proposal.source_key).limit(1)):
        raise AppError(403, ErrorCode.FORBIDDEN, 'Translate this phrase before voting')
    current = db.scalar(select(TranslationVote).where(
        TranslationVote.user_id == user.id, TranslationVote.source_key == proposal.source_key))
    if current:
        current.proposal_id = proposal_id
    else:
        db.add(TranslationVote(user_id=user.id, source_key=proposal.source_key, proposal_id=proposal_id))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, ErrorCode.CONFLICT, 'Vote conflict, please retry')
    return success(_ranking(db, proposal.source_key))


@router.delete('/history/{history_id}')
def delete_history(history_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = _my_history(db, user, history_id)
    db.delete(row)
    db.commit()
    return success({'deleted': True})


@router.delete('/my-data')
def delete_my_data(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Delete votes referencing own proposals first; other users' votes on these
    # proposals cascade at the FK. Existing community ranking will be recomputed.
    db.execute(delete(TranslationVote).where(TranslationVote.user_id == user.id))
    own_ids = select(TranslationProposal.id).where(TranslationProposal.created_by_user_id == user.id)
    db.execute(delete(ReviewedTranslation).where(ReviewedTranslation.proposal_id.in_(own_ids)))
    db.execute(delete(TranslationVote).where(TranslationVote.proposal_id.in_(own_ids)))
    db.execute(delete(TranslationProposal).where(TranslationProposal.created_by_user_id == user.id))
    db.execute(delete(TranslationHistory).where(TranslationHistory.user_id == user.id))
    db.commit()
    return success({'deleted': True})
