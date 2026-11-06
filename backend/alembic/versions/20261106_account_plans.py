"""Store account preferences separately from verified paid entitlement."""
from alembic import op
import sqlalchemy as sa

revision = '20261106accountplans'
down_revision = 'f30e86156251'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('users', sa.Column('account_type', sa.String(20), nullable=False, server_default='personal'))
    op.add_column('users', sa.Column('billing_cycle', sa.String(20), nullable=False, server_default='monthly'))
    op.add_column('users', sa.Column('organization_name', sa.String(150), nullable=True))
    op.add_column('users', sa.Column('paid_plan_id', sa.String(30), nullable=True))


def downgrade():
    for column in ('paid_plan_id', 'organization_name', 'billing_cycle', 'account_type'):
        op.drop_column('users', column)
