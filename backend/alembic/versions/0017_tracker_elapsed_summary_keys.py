"""add elapsed_summary_keys to trackers

Revision ID: 0017_tracker_elapsed_summary_keys
Revises: 0016_seed_workout_builtin_activity_types
Create Date: 2026-12-20 01:20:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0017_tracker_elapsed_summary_keys"
down_revision: str | Sequence[str] | None = "0016_seed_workout_builtin_activity_types"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add nullable elapsed_summary_keys JSON column to trackers."""
    op.add_column(
        "trackers",
        sa.Column("elapsed_summary_keys", sa.JSON(), nullable=True),
    )


def downgrade() -> None:
    """Drop elapsed_summary_keys column from trackers."""
    with op.batch_alter_table("trackers") as batch_op:
        batch_op.drop_column("elapsed_summary_keys")
