"""add max_consecutive_days and rest_days columns to routine_rules

Revision ID: 0019_routine_rule_consecutive_days
Revises: 0018_tracker_activity_overrides_and_copy_previous
Create Date: 2026-12-20 02:35:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0019_routine_rule_consecutive_days"
down_revision: str | Sequence[str] | None = "0018_tracker_activity_overrides_and_copy_previous"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add nullable max_consecutive_days and rest_days columns to routine_rules."""
    op.add_column(
        "routine_rules",
        sa.Column("max_consecutive_days", sa.Integer(), nullable=True),
    )
    op.add_column(
        "routine_rules",
        sa.Column("rest_days", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    """Remove max_consecutive_days and rest_days columns from routine_rules."""
    with op.batch_alter_table("routine_rules") as batch_op:
        batch_op.drop_column("rest_days")
        batch_op.drop_column("max_consecutive_days")
