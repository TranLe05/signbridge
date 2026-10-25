"""merge_heads

Revision ID: 3c03a5a16e6c
Revises: 75bd4e912c7d, c20261019fix
Create Date: 2026-10-24 01:57:34.367090

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '3c03a5a16e6c'
down_revision: Union[str, Sequence[str], None] = ('75bd4e912c7d', 'c20261019fix')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
