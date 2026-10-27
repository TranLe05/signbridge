"""Reconcile duplicated foundation migration.

Revision ID: 75bd4e912c7d
Revises: b1a332646027

c20261019fix owns the foundation table creation.
This revision depends on it and validates the shared schema.
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "75bd4e912c7d"
down_revision: Union[str, Sequence[str], None] = "b1a332646027"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = "c20261019fix"

_REQUIRED_TABLES = {
    "dataset_versions",
    "preprocessing_versions",
    "usage_daily",
    "model_versions",
    "contributions",
    "consent_records",
    "contribution_media",
    "contribution_reviews",
    "point_ledger",
    "dataset_items",
    "reward_redemptions",
}


def upgrade() -> None:
    inspector = sa.inspect(op.get_bind())

    existing = set(inspector.get_table_names())
    missing = sorted(_REQUIRED_TABLES - existing)

    if missing:
        raise RuntimeError(
            "Foundation dependency is incomplete. Missing tables: "
            + ", ".join(missing)
        )

    columns = {
        item["name"]
        for item in inspector.get_columns("contributions")
    }

    if "client_request_id" not in columns:
        raise RuntimeError(
            "Expected contributions.client_request_id "
            "from c20261019fix."
        )

    unique_constraints = {
        item["name"]
        for item in inspector.get_unique_constraints("contributions")
    }

    if "uq_contributions_user_client_request" not in unique_constraints:
        raise RuntimeError(
            "Expected contribution idempotency constraint "
            "from c20261019fix."
        )


def downgrade() -> None:
    # Foundation tables belong to c20261019fix.
    # This revision does not create or remove application objects.
    pass
