"""normalize non-timer entries ended_at to started_at

Revision ID: 0012_normalize_non_timer_entries_ended_at
Revises: 0011_tracker_activity_color_overrides
Create Date: 2026-12-19 01:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0012_normalize_non_timer_entries_ended_at"
down_revision: str | Sequence[str] | None = "0011_tracker_activity_color_overrides"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Set ended_at = started_at for all non-timer Entries (including soft-deleted rows)."""
    op.execute(
        sa.text(
            """
            UPDATE entries
            SET ended_at = started_at
            WHERE activity_type_id IN (
                SELECT id FROM activity_types WHERE supports_timer = 0
            )
              AND (ended_at IS NULL OR ended_at != started_at)
            """
        )
    )


def downgrade() -> None:
    """No-op: data normalization relies on pre-migration WAL backup for rollback."""
