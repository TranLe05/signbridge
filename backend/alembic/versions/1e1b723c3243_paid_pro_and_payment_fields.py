"""paid pro and payment fields"""
from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision = "1e1b723c3243"
down_revision = "5fa6c5cf3a58"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Các dòng cũ (đơn test) cần giá trị tạm để thêm được cột NOT NULL.
    op.add_column("payment_transactions", sa.Column("plan_id", sa.String(length=30), nullable=False, server_default="legacy"))
    op.add_column("payment_transactions", sa.Column("grant_days", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("payment_transactions", sa.Column("vnp_transaction_no", sa.String(length=30), nullable=True))
    op.add_column("payment_transactions", sa.Column("vnp_response_code", sa.String(length=5), nullable=True))
    op.add_column("payment_transactions", sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True))

    # Bỏ default tạm: từ nay mọi đơn mới bắt buộc phải khai báo plan_id và grant_days.
    op.alter_column("payment_transactions", "plan_id", server_default=None)
    op.alter_column("payment_transactions", "grant_days", server_default=None)

    op.add_column("users", sa.Column("paid_pro_until", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "paid_pro_until")
    op.drop_column("payment_transactions", "paid_at")
    op.drop_column("payment_transactions", "vnp_response_code")
    op.drop_column("payment_transactions", "vnp_transaction_no")
    op.drop_column("payment_transactions", "grant_days")
    op.drop_column("payment_transactions", "plan_id")