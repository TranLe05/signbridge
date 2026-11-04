"""merge translation and payment heads

Revision ID: f30e86156251
Revises: 1e1b723c3243, 20261101translation
Create Date: 2026-11-04 05:52:30.709345

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'f30e86156251'
down_revision: Union[str, Sequence[str], None] = ('1e1b723c3243', '20261101translation')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
