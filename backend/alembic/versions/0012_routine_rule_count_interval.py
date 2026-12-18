"""add target_activity_filters and target_count columns to routine_rules

Revision ID: 0012_routine_rule_count_interval
Revises: 0011_tracker_activity_color_overrides
Create Date: 2026-12-18 11:45:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0012_routine_rule_count_interval"
down_revision: str | Sequence[str] | None = "0011_tracker_activity_color_overrides"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add target_activity_filters and target_count columns to routine_rules."""
    op.add_column(
        "routine_rules",
        sa.Column(
            "target_activity_filters",
            sa.JSON(),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
    )
    op.add_column(
        "routine_rules",
        sa.Column("target_count", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    """Remove target_count and target_activity_filters columns from routine_rules."""
    op.drop_column("routine_rules", "target_count")
    op.drop_column("routine_rules", "target_activity_filters")
