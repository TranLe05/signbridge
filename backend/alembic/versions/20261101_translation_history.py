"""Translation history and community correction voting.

Revision ID: 20261101translation
Revises: 5ac8b28af5d3
"""
from alembic import op
import sqlalchemy as sa
revision = '20261101translation'
down_revision = '5ac8b28af5d3'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('translation_history',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('user_id', sa.Uuid(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('client_request_id', sa.Uuid(), nullable=False),
        sa.Column('source_text', sa.Text(), nullable=False),
        sa.Column('source_key', sa.String(500), nullable=False),
        sa.Column('gloss', sa.Text()), sa.Column('match_kind', sa.String(30), nullable=False),
        sa.Column('rule_version', sa.String(50), nullable=False),
        sa.Column('complete', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('missing_tokens', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('user_id', 'client_request_id', name='uq_translation_history_request'))
    op.create_index('ix_translation_history_user_time', 'translation_history', ['user_id', 'created_at'])
    op.create_index('ix_translation_history_source', 'translation_history', ['source_key'])
    op.create_table('translation_proposals',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('source_key', sa.String(500), nullable=False),
        sa.Column('gloss_key', sa.String(500), nullable=False),
        sa.Column('proposed_gloss', sa.Text(), nullable=False),
        sa.Column('created_by_user_id', sa.Uuid(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('status', sa.String(20), nullable=False, server_default='pending'),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('source_key', 'gloss_key', name='uq_translation_proposal_source_gloss'))
    op.create_index('ix_translation_proposals_source_key', 'translation_proposals', ['source_key'])
    op.create_table('translation_votes',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('user_id', sa.Uuid(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('source_key', sa.String(500), nullable=False),
        sa.Column('proposal_id', sa.Uuid(), sa.ForeignKey('translation_proposals.id', ondelete='CASCADE'), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint('user_id', 'source_key', name='uq_translation_vote_user_source'))
    op.create_index('ix_translation_votes_source_key', 'translation_votes', ['source_key'])


def downgrade():
    op.drop_index('ix_translation_votes_source_key', table_name='translation_votes')
    op.drop_table('translation_votes')
    op.drop_index('ix_translation_proposals_source_key', table_name='translation_proposals')
    op.drop_table('translation_proposals')
    op.drop_index('ix_translation_history_source', table_name='translation_history')
    op.drop_index('ix_translation_history_user_time', table_name='translation_history')
    op.drop_table('translation_history')
