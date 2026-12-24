"""add dismissed_at column to routine_rules

Revision ID: 0032_routine_rule_dismissed_at
Revises: 0031_tracker_activity_core_field_options
Create Date: 2026-12-25 08:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0032_routine_rule_dismissed_at"
down_revision: str | Sequence[str] | None = "0031_tracker_activity_core_field_options"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add nullable dismissed_at column to routine_rules."""
    op.add_column(
        "routine_rules",
        sa.Column("dismissed_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    """Remove dismissed_at column from routine_rules."""
    with op.batch_alter_table("routine_rules") as batch_op:
        batch_op.drop_column("dismissed_at")
