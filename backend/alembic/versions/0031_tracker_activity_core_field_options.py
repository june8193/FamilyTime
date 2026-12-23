"""add core_field_options to tracker_activity_overrides

Revision ID: 0031_tracker_activity_core_field_options
Revises: 0030_workout_routine_item_muscle_group
Create Date: 2026-12-23 06:20:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0031_tracker_activity_core_field_options"
down_revision: str | Sequence[str] | None = "0030_workout_routine_item_muscle_group"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add core_field_options JSON column to tracker_activity_overrides."""
    op.add_column(
        "tracker_activity_overrides",
        sa.Column("core_field_options", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    """Drop core_field_options column from tracker_activity_overrides."""
    with op.batch_alter_table("tracker_activity_overrides") as batch_op:
        batch_op.drop_column("core_field_options")
