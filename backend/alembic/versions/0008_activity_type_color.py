"""add color column to activity_types

Revision ID: 0008_activity_type_color
Revises: 0007_routine_rules
Create Date: 2026-12-18 02:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0008_activity_type_color"
down_revision: str | Sequence[str] | None = "0007_routine_rules"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add nullable color preset column to activity_types."""
    op.add_column(
        "activity_types",
        sa.Column("color", sa.String(length=32), nullable=True),
    )


def downgrade() -> None:
    """Remove color column from activity_types."""
    op.drop_column("activity_types", "color")
