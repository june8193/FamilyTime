"""make workout_routine_items.activity_type_id nullable and add muscle_group_id

Revision ID: 0030_workout_routine_item_muscle_group
Revises: 0029_workout_muscle_groups
Create Date: 2026-12-23 06:46:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0030_workout_routine_item_muscle_group"
down_revision: str | Sequence[str] | None = "0029_workout_muscle_groups"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Relax workout_routine_items.activity_type_id to nullable and add muscle_group_id."""
    with op.batch_alter_table("workout_routine_items") as batch_op:
        batch_op.alter_column("activity_type_id", existing_type=sa.Integer(), nullable=True)
        batch_op.add_column(sa.Column("muscle_group_id", sa.Integer(), nullable=True))
        batch_op.create_index("ix_workout_routine_items_muscle_group_id", ["muscle_group_id"])
        batch_op.create_foreign_key(
            "fk_workout_routine_items_muscle_group_id",
            "workout_muscle_groups",
            ["muscle_group_id"],
            ["id"],
            ondelete="CASCADE",
        )


def downgrade() -> None:
    """Remove workout_routine_items.muscle_group_id and restore activity_type_id NOT NULL."""
    with op.batch_alter_table("workout_routine_items") as batch_op:
        batch_op.drop_constraint("fk_workout_routine_items_muscle_group_id", type_="foreignkey")
        batch_op.drop_index("ix_workout_routine_items_muscle_group_id")
        batch_op.drop_column("muscle_group_id")
        batch_op.alter_column("activity_type_id", existing_type=sa.Integer(), nullable=False)
