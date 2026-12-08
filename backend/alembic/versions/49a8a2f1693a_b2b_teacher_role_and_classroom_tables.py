"""b2b teacher role and classroom tables"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '49a8a2f1693a'
down_revision: Union[str, Sequence[str], None] = ('20261106motion', 'd203a7db432c')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_MEMBER_COLS = ['id', 'organization_id']


def upgrade() -> None:
    """Upgrade schema."""
    bind = op.get_bind()

    # Báo lỗi rõ ràng nếu dữ liệu cũ vi phạm unique mới (thay vì lỗi khó hiểu giữa chừng).
    dup = bind.execute(sa.text(
        "SELECT organization_id, email, count(*) FROM organization_members "
        "WHERE email IS NOT NULL GROUP BY organization_id, email HAVING count(*) > 1 LIMIT 5"
    )).fetchall()
    if dup:
        raise RuntimeError(f"Duplicate (organization_id, email) in organization_members: {dup}")

    # --- organization_members: cho phép role 'teacher' (autogenerate không thấy check constraint)
    if bind.dialect.name == "postgresql":
        op.execute("ALTER TABLE organization_members DROP CONSTRAINT IF EXISTS ck_org_member_role")
        op.create_check_constraint(
            'ck_org_member_role', 'organization_members',
            "role IN ('owner', 'teacher', 'learner')",
        )

    # --- organization_members: ràng buộc cho khóa ngoại kép (phải có TRƯỚC các bảng con)
    op.create_unique_constraint('uq_org_member_id_org', 'organization_members', _MEMBER_COLS)
    op.create_unique_constraint('uq_org_member_email', 'organization_members', ['organization_id', 'email'])
    op.drop_index(
        'uq_org_member_active_email', table_name='organization_members',
        postgresql_where=sa.text("((email IS NOT NULL) AND ((status)::text = 'active'::text))"),
    )
    op.drop_index(
        'uq_org_member_active_user', table_name='organization_members',
        postgresql_where=sa.text("((user_id IS NOT NULL) AND ((status)::text = 'active'::text))"),
    )
    op.create_index(
        'uq_member_active_email', 'organization_members', ['email'], unique=True,
        postgresql_where=sa.text("status = 'active'"), sqlite_where=sa.text("status = 'active'"),
    )
    op.create_index(
        'uq_member_active_user', 'organization_members', ['user_id'], unique=True,
        postgresql_where=sa.text("status = 'active'"), sqlite_where=sa.text("status = 'active'"),
    )

    # --- 7 bảng mới
    op.create_table(
        'classes',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('organization_id', sa.Uuid(), nullable=False),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('teacher_member_id', sa.Uuid(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['organization_id'], ['organizations.id']),
        sa.ForeignKeyConstraint(
            ['teacher_member_id', 'organization_id'],
            ['organization_members.id', 'organization_members.organization_id'],
        ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('id', 'organization_id', name='uq_class_id_org'),
    )
    op.create_index(op.f('ix_classes_organization_id'), 'classes', ['organization_id'], unique=False)
    op.create_index(op.f('ix_classes_teacher_member_id'), 'classes', ['teacher_member_id'], unique=False)

    op.create_table(
        'organization_invitations',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('organization_id', sa.Uuid(), nullable=False),
        sa.Column('member_id', sa.Uuid(), nullable=False),
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('accepted_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(
            ['member_id', 'organization_id'],
            ['organization_members.id', 'organization_members.organization_id'],
        ),
        sa.ForeignKeyConstraint(['organization_id'], ['organizations.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('token_hash'),
    )
    op.create_index(op.f('ix_organization_invitations_member_id'), 'organization_invitations', ['member_id'], unique=False)
    op.create_index(op.f('ix_organization_invitations_organization_id'), 'organization_invitations', ['organization_id'], unique=False)

    op.create_table(
        'assignments',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('organization_id', sa.Uuid(), nullable=False),
        sa.Column('class_id', sa.Uuid(), nullable=False),
        sa.Column('category_id', sa.Uuid(), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('due_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('max_attempts', sa.Integer(), server_default='3', nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("max_attempts BETWEEN 1 AND 3", name="ck_assignment_max_attempts"),
        sa.ForeignKeyConstraint(['category_id'], ['sign_categories.id']),
        sa.ForeignKeyConstraint(['class_id', 'organization_id'], ['classes.id', 'classes.organization_id']),
        sa.ForeignKeyConstraint(['organization_id'], ['organizations.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_assignments_class_id'), 'assignments', ['class_id'], unique=False)
    op.create_index(op.f('ix_assignments_organization_id'), 'assignments', ['organization_id'], unique=False)

    op.create_table(
        'class_enrollments',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('organization_id', sa.Uuid(), nullable=False),
        sa.Column('class_id', sa.Uuid(), nullable=False),
        sa.Column('member_id', sa.Uuid(), nullable=False),
        sa.Column('removed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['class_id', 'organization_id'], ['classes.id', 'classes.organization_id']),
        sa.ForeignKeyConstraint(
            ['member_id', 'organization_id'],
            ['organization_members.id', 'organization_members.organization_id'],
        ),
        sa.ForeignKeyConstraint(['organization_id'], ['organizations.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('class_id', 'member_id', name='uq_enrollment_class_member'),
    )
    op.create_index(op.f('ix_class_enrollments_member_id'), 'class_enrollments', ['member_id'], unique=False)
    op.create_index(op.f('ix_class_enrollments_organization_id'), 'class_enrollments', ['organization_id'], unique=False)

    op.create_table(
        'assignment_items',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('assignment_id', sa.Uuid(), nullable=False),
        sa.Column('sign_id', sa.Uuid(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(['assignment_id'], ['assignments.id']),
        sa.ForeignKeyConstraint(['sign_id'], ['signs.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('assignment_id', 'sign_id', name='uq_item_assignment_sign'),
    )

    op.create_table(
        'submissions',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('assignment_id', sa.Uuid(), nullable=False),
        sa.Column('member_id', sa.Uuid(), nullable=False),
        sa.Column('attempt_no', sa.Integer(), nullable=False),
        sa.Column('score', sa.Integer(), nullable=False),
        sa.Column('completed_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('attempt_no >= 1', name='ck_submission_attempt_no'),
        sa.ForeignKeyConstraint(['assignment_id'], ['assignments.id']),
        sa.ForeignKeyConstraint(['member_id'], ['organization_members.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('assignment_id', 'member_id', 'attempt_no', name='uq_submission_attempt'),
    )
    op.create_index(op.f('ix_submissions_member_id'), 'submissions', ['member_id'], unique=False)

    op.create_table(
        'submission_answers',
        sa.Column('id', sa.Uuid(), nullable=False),
        sa.Column('submission_id', sa.Uuid(), nullable=False),
        sa.Column('item_id', sa.Uuid(), nullable=False),
        sa.Column('selected_sign_id', sa.Uuid(), nullable=False),
        sa.Column('correct', sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(['item_id'], ['assignment_items.id']),
        sa.ForeignKeyConstraint(['selected_sign_id'], ['signs.id']),
        sa.ForeignKeyConstraint(['submission_id'], ['submissions.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('submission_id', 'item_id', name='uq_answer_submission_item'),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table('submission_answers')
    op.drop_index(op.f('ix_submissions_member_id'), table_name='submissions')
    op.drop_table('submissions')
    op.drop_table('assignment_items')
    op.drop_index(op.f('ix_class_enrollments_organization_id'), table_name='class_enrollments')
    op.drop_index(op.f('ix_class_enrollments_member_id'), table_name='class_enrollments')
    op.drop_table('class_enrollments')
    op.drop_index(op.f('ix_assignments_organization_id'), table_name='assignments')
    op.drop_index(op.f('ix_assignments_class_id'), table_name='assignments')
    op.drop_table('assignments')
    op.drop_index(op.f('ix_organization_invitations_organization_id'), table_name='organization_invitations')
    op.drop_index(op.f('ix_organization_invitations_member_id'), table_name='organization_invitations')
    op.drop_table('organization_invitations')
    op.drop_index(op.f('ix_classes_teacher_member_id'), table_name='classes')
    op.drop_index(op.f('ix_classes_organization_id'), table_name='classes')
    op.drop_table('classes')

    op.drop_index(
        'uq_member_active_user', table_name='organization_members',
        postgresql_where=sa.text("status = 'active'"), sqlite_where=sa.text("status = 'active'"),
    )
    op.drop_index(
        'uq_member_active_email', table_name='organization_members',
        postgresql_where=sa.text("status = 'active'"), sqlite_where=sa.text("status = 'active'"),
    )
    op.create_index(
        'uq_org_member_active_user', 'organization_members', ['user_id'], unique=True,
        postgresql_where=sa.text("((user_id IS NOT NULL) AND ((status)::text = 'active'::text))"),
    )
    op.create_index(
        'uq_org_member_active_email', 'organization_members', ['organization_id', 'email'], unique=True,
        postgresql_where=sa.text("((email IS NOT NULL) AND ((status)::text = 'active'::text))"),
    )
    op.drop_constraint('uq_org_member_email', 'organization_members', type_='unique')
    op.drop_constraint('uq_org_member_id_org', 'organization_members', type_='unique')
    # Không hoàn tác ck_org_member_role: có thể đã có dòng role='teacher'.