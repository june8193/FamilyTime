"""add is_active column to activity_types

Revision ID: 0005_activity_type_is_active
Revises: 0004_entries_table
Create Date: 2026-12-17 05:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0005_activity_type_is_active"
down_revision: str | Sequence[str] | None = "0004_entries_table"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add is_active flag to activity_types for soft deactivation of custom types."""
    op.add_column(
        "activity_types",
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default=sa.true(),
            nullable=False,
        ),
    )


def downgrade() -> None:
    """Remove is_active column from activity_types."""
    op.drop_column("activity_types", "is_active")
