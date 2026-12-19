"""add night_sleep_start and night_sleep_end to trackers

Revision ID: 0012_tracker_night_sleep_window
Revises: 0011_tracker_activity_color_overrides
Create Date: 2026-12-18 20:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0012_tracker_night_sleep_window"
down_revision: str | Sequence[str] | None = "0011_tracker_activity_color_overrides"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add per-Tracker night sleep window columns with 18:00-05:00 defaults."""
    op.add_column(
        "trackers",
        sa.Column(
            "night_sleep_start",
            sa.String(length=5),
            server_default=sa.text("'18:00'"),
            nullable=False,
        ),
    )
    op.add_column(
        "trackers",
        sa.Column(
            "night_sleep_end",
            sa.String(length=5),
            server_default=sa.text("'05:00'"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    """Drop per-Tracker night sleep window columns."""
    with op.batch_alter_table("trackers") as batch_op:
        batch_op.drop_column("night_sleep_end")
        batch_op.drop_column("night_sleep_start")
