"""add reviewed_translations and motion_jobs tables

Revision ID: d1ce6f376bc8
Revises: 49a8a2f1693a
Create Date: 2026-12-03 00:00:33.014052

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd1ce6f376bc8'
down_revision: Union[str, Sequence[str], None] = '49a8a2f1693a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    existing = set(sa.inspect(op.get_bind()).get_table_names())

    if 'reviewed_translations' not in existing:
        op.create_table(
            'reviewed_translations',
            sa.Column('source_key', sa.String(length=500), nullable=False),
            sa.Column('source_text', sa.Text(), nullable=False),
            sa.Column('gloss', sa.Text(), nullable=False),
            sa.Column('gloss_key', sa.String(length=500), nullable=False),
            sa.Column('proposal_id', sa.Uuid(), nullable=True),
            sa.Column('reviewed_by', sa.Uuid(), nullable=False),
            sa.Column(
                'reviewed_at',
                sa.DateTime(timezone=True),
                server_default=sa.text('now()'),
                nullable=False,
            ),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.ForeignKeyConstraint(
                ['proposal_id'], ['translation_proposals.id'], ondelete='SET NULL'
            ),
            sa.ForeignKeyConstraint(
                ['reviewed_by'], ['users.id'], ondelete='RESTRICT'
            ),
            sa.PrimaryKeyConstraint('source_key'),
        )
        op.create_index(
            op.f('ix_reviewed_translations_gloss_key'),
            'reviewed_translations',
            ['gloss_key'],
            unique=False,
        )

    if 'motion_jobs' not in existing:
        op.create_table(
            'motion_jobs',
            sa.Column('id', sa.Uuid(), nullable=False),
            sa.Column('contribution_id', sa.Uuid(), nullable=False),
            sa.Column('source_media_id', sa.Uuid(), nullable=False),
            sa.Column('requested_by', sa.Uuid(), nullable=False),
            sa.Column('client_request_id', sa.String(length=64), nullable=False),
            sa.Column('region', sa.String(length=20), nullable=False),
            sa.Column('pipeline_version', sa.String(length=30), nullable=False),
            sa.Column('status', sa.String(length=20), nullable=False),
            sa.Column('attempts', sa.Integer(), nullable=False),
            sa.Column('lease_token', sa.Uuid(), nullable=True),
            sa.Column('lease_until', sa.DateTime(timezone=True), nullable=True),
            sa.Column('output_key', sa.String(length=500), nullable=True),
            sa.Column('stats', sa.JSON(), nullable=True),
            sa.Column('warnings', sa.JSON(), nullable=False),
            sa.Column('error_code', sa.String(length=100), nullable=True),
            sa.Column('reviewed_by', sa.Uuid(), nullable=True),
            sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
            sa.Column('motion_id', sa.Uuid(), nullable=True),
            sa.Column(
                'created_at',
                sa.DateTime(timezone=True),
                server_default=sa.text('now()'),
                nullable=False,
            ),
            sa.Column('started_at', sa.DateTime(timezone=True), nullable=True),
            sa.Column('finished_at', sa.DateTime(timezone=True), nullable=True),
            sa.CheckConstraint(
                "status IN ('queued','running','ready','published','failed','cancelled')",
                name='ck_motion_jobs_status',
            ),
            sa.ForeignKeyConstraint(
                ['contribution_id'], ['contributions.id'], ondelete='RESTRICT'
            ),
            sa.ForeignKeyConstraint(
                ['motion_id'], ['motion_assets.id'], ondelete='SET NULL'
            ),
            sa.ForeignKeyConstraint(
                ['requested_by'], ['users.id'], ondelete='RESTRICT'
            ),
            sa.ForeignKeyConstraint(
                ['reviewed_by'], ['users.id'], ondelete='RESTRICT'
            ),
            sa.ForeignKeyConstraint(
                ['source_media_id'], ['contribution_media.id'], ondelete='RESTRICT'
            ),
            sa.PrimaryKeyConstraint('id'),
            sa.UniqueConstraint('contribution_id', name='uq_motion_jobs_contribution'),
            sa.UniqueConstraint(
                'requested_by', 'client_request_id', name='uq_motion_jobs_request'
            ),
        )
        op.create_index(
            op.f('ix_motion_jobs_contribution_id'),
            'motion_jobs',
            ['contribution_id'],
            unique=False,
        )
        op.create_index(
            op.f('ix_motion_jobs_status'),
            'motion_jobs',
            ['status'],
            unique=False,
        )


def downgrade() -> None:
    """Downgrade schema."""
    inspector = sa.inspect(op.get_bind())

    if inspector.has_table('motion_jobs'):
        op.drop_index(op.f('ix_motion_jobs_status'), table_name='motion_jobs')
        op.drop_index(op.f('ix_motion_jobs_contribution_id'), table_name='motion_jobs')
        op.drop_table('motion_jobs')

    if inspector.has_table('reviewed_translations'):
        op.drop_index(
            op.f('ix_reviewed_translations_gloss_key'),
            table_name='reviewed_translations',
        )
        op.drop_table('reviewed_translations')