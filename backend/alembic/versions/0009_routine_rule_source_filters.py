"""add source_activity_filters column to routine_rules

Revision ID: 0009_routine_rule_source_filters
Revises: 0008_activity_type_color
Create Date: 2026-12-18 02:45:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0009_routine_rule_source_filters"
down_revision: str | Sequence[str] | None = "0008_activity_type_color"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add source_activity_filters JSON column defaulting to '{}' on routine_rules."""
    op.add_column(
        "routine_rules",
        sa.Column(
            "source_activity_filters",
            sa.JSON(),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    """Remove source_activity_filters column from routine_rules."""
    op.drop_column("routine_rules", "source_activity_filters")
