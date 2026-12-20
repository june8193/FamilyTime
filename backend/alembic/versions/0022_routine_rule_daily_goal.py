"""add target_unit and activated_date columns to routine_rules

Revision ID: 0022_routine_rule_daily_goal
Revises: 0021_seed_workout_benchmark_activity_type
Create Date: 2026-12-20 06:20:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0022_routine_rule_daily_goal"
down_revision: str | Sequence[str] | None = "0021_seed_workout_benchmark_activity_type"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add nullable target_unit and activated_date columns to routine_rules."""
    op.add_column(
        "routine_rules",
        sa.Column("target_unit", sa.String(length=20), nullable=True),
    )
    op.add_column(
        "routine_rules",
        sa.Column("activated_date", sa.String(length=10), nullable=True),
    )


def downgrade() -> None:
    """Remove target_unit and activated_date columns from routine_rules."""
    with op.batch_alter_table("routine_rules") as batch_op:
        batch_op.drop_column("activated_date")
        batch_op.drop_column("target_unit")
