"""Per-user translation history and separate community suggestions.

Translations are NOT automatically training examples. Unreviewed suggestions
never replace an SME-approved rule in the translation response.
"""
import uuid
from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, Uuid
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from app.db.database import Base


class TranslationHistory(Base):
    __tablename__ = 'translation_history'
    __table_args__ = (
        UniqueConstraint('user_id', 'client_request_id', name='uq_translation_history_request'),
        Index('ix_translation_history_user_time', 'user_id', 'created_at'),
        Index('ix_translation_history_source', 'source_key'),
    )
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    client_request_id = Column(Uuid(as_uuid=True), nullable=False)
    source_text = Column(Text, nullable=False)
    source_key = Column(String(500), nullable=False)
    gloss = Column(Text, nullable=True)
    match_kind = Column(String(30), nullable=False)
    rule_version = Column(String(50), nullable=False)
    complete = Column(Integer, nullable=False, default=0)
    missing_tokens = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TranslationProposal(Base):
    __tablename__ = 'translation_proposals'
    __table_args__ = (UniqueConstraint('source_key', 'gloss_key', name='uq_translation_proposal_source_gloss'),)
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_key = Column(String(500), nullable=False, index=True)
    gloss_key = Column(String(500), nullable=False)
    proposed_gloss = Column(Text, nullable=False)
    created_by_user_id = Column(Uuid(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    status = Column(String(20), nullable=False, default='pending')
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class TranslationVote(Base):
    __tablename__ = 'translation_votes'
    __table_args__ = (UniqueConstraint('user_id', 'source_key', name='uq_translation_vote_user_source'),)
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey('users.id', ondelete='CASCADE'), nullable=False)
    source_key = Column(String(500), nullable=False, index=True)
    proposal_id = Column(Uuid(as_uuid=True), ForeignKey('translation_proposals.id', ondelete='CASCADE'), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ReviewedTranslation(Base):
    __tablename__ = 'reviewed_translations'
    source_key = Column(String(500), primary_key=True)
    source_text = Column(Text, nullable=False)
    gloss = Column(Text, nullable=False)
    gloss_key = Column(String(500), nullable=False, index=True)
    proposal_id = Column(Uuid(as_uuid=True), ForeignKey('translation_proposals.id', ondelete='SET NULL'), nullable=True)
    reviewed_by = Column(Uuid(as_uuid=True), ForeignKey('users.id', ondelete='RESTRICT'), nullable=False)
    reviewed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    notes = Column(Text, nullable=True)
