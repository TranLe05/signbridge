"""Explicit motion-publication consent and queued video-to-motion workflow.

Revision ID: 20261106motion
Revises: 943c8a56f777
"""
from alembic import op
import sqlalchemy as sa
revision = '20261106motion'
down_revision = '943c8a56f777'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('reviewed_translations',
        sa.Column('source_key', sa.String(500), primary_key=True), sa.Column('source_text', sa.Text(), nullable=False),
        sa.Column('gloss', sa.Text(), nullable=False), sa.Column('gloss_key', sa.String(500), nullable=False),
        sa.Column('proposal_id', sa.Uuid(), sa.ForeignKey('translation_proposals.id', ondelete='SET NULL')),
        sa.Column('reviewed_by', sa.Uuid(), sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('reviewed_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('notes', sa.Text()))
    op.create_index('ix_reviewed_translations_gloss_key', 'reviewed_translations', ['gloss_key'])
    with op.batch_alter_table('consent_records') as batch:
        batch.drop_constraint('ck_consent_records_purpose', type_='check')
        batch.create_check_constraint('ck_consent_records_purpose', "purpose IN ('storage','qa_review','training','commercial','motion_publication')")
    op.create_table('motion_jobs',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('contribution_id', sa.Uuid(), sa.ForeignKey('contributions.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('source_media_id', sa.Uuid(), sa.ForeignKey('contribution_media.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('requested_by', sa.Uuid(), sa.ForeignKey('users.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('client_request_id', sa.String(64), nullable=False),
        sa.Column('region', sa.String(20), nullable=False),
        sa.Column('pipeline_version', sa.String(30), nullable=False),
        sa.Column('status', sa.String(20), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False),
        sa.Column('lease_token', sa.Uuid()), sa.Column('lease_until', sa.DateTime(timezone=True)),
        sa.Column('output_key', sa.String(500)), sa.Column('stats', sa.JSON()),
        sa.Column('warnings', sa.JSON(), nullable=False), sa.Column('error_code', sa.String(100)),
        sa.Column('reviewed_by', sa.Uuid(), sa.ForeignKey('users.id', ondelete='RESTRICT')),
        sa.Column('reviewed_at', sa.DateTime(timezone=True)),
        sa.Column('motion_id', sa.Uuid(), sa.ForeignKey('motion_assets.id', ondelete='SET NULL')),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column('started_at', sa.DateTime(timezone=True)), sa.Column('finished_at', sa.DateTime(timezone=True)),
        sa.CheckConstraint("status IN ('queued','running','ready','published','failed','cancelled')", name='ck_motion_jobs_status'),
        sa.UniqueConstraint('contribution_id', name='uq_motion_jobs_contribution'),
        sa.UniqueConstraint('requested_by', 'client_request_id', name='uq_motion_jobs_request'))
    op.create_index('ix_motion_jobs_status', 'motion_jobs', ['status'])
    op.create_index('ix_motion_jobs_contribution_id', 'motion_jobs', ['contribution_id'])


def downgrade():
    # Do not silently discard published assets or a person's consent history.
    if op.get_bind().execute(sa.text('SELECT count(*) FROM reviewed_translations')).scalar():
        raise RuntimeError('Reviewed translations exist; export them before downgrade')
    if op.get_bind().execute(sa.text('SELECT count(*) FROM motion_jobs')).scalar():
        raise RuntimeError('Motion jobs exist; export/reconcile workflow data before downgrade')
    if op.get_bind().execute(sa.text("SELECT count(*) FROM consent_records WHERE purpose='motion_publication'")).scalar():
        raise RuntimeError('Motion publication consent history exists; do not discard it automatically')
    op.drop_index('ix_reviewed_translations_gloss_key', table_name='reviewed_translations')
    op.drop_table('reviewed_translations')
    op.drop_index('ix_motion_jobs_status', table_name='motion_jobs')
    op.drop_index('ix_motion_jobs_contribution_id', table_name='motion_jobs')
    op.drop_table('motion_jobs')
    with op.batch_alter_table('consent_records') as batch:
        batch.drop_constraint('ck_consent_records_purpose', type_='check')
        batch.create_check_constraint('ck_consent_records_purpose', "purpose IN ('storage','qa_review','training','commercial')")
