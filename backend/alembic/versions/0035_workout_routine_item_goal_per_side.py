"""add goal_per_side column to workout_routine_items

Revision ID: 0035_workout_routine_item_goal_per_side
Revises: 0034_seed_diet_sleep_and_default_window
Create Date: 2026-12-25 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0035_workout_routine_item_goal_per_side"
down_revision: str | Sequence[str] | None = "0034_seed_diet_sleep_and_default_window"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add NOT NULL goal_per_side boolean column (default 0) to workout_routine_items."""
    op.add_column(
        "workout_routine_items",
        sa.Column(
            "goal_per_side",
            sa.Boolean(),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    """Remove goal_per_side column from workout_routine_items."""
    with op.batch_alter_table("workout_routine_items") as batch_op:
        batch_op.drop_column("goal_per_side")
