"""seed built-in diet sleep activity type and update default diet night sleep window

Revision ID: 0032_seed_diet_sleep_and_default_window
Revises: 0031_tracker_activity_core_field_options
Create Date: 2026-12-25 00:00:00.000000

"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0032_seed_diet_sleep_and_default_window"
down_revision: str | Sequence[str] | None = "0031_tracker_activity_core_field_options"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Seed built-in diet 'sleep' Activity Type and move default diet windows to 21:00-06:00."""
    conn = op.get_bind()
    existing_id = conn.execute(
        sa.text(
            "SELECT id FROM activity_types "
            "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'sleep'"
        )
    ).scalar()
    if existing_id is None:
        now = datetime.now(UTC)
        activity_types_table = sa.table(
            "activity_types",
            sa.column("tracker_id", sa.Integer),
            sa.column("category", sa.String),
            sa.column("code", sa.String),
            sa.column("name", sa.String),
            sa.column("source_type", sa.String),
            sa.column("supports_timer", sa.Boolean),
            sa.column("is_active", sa.Boolean),
            sa.column("display_order", sa.Integer),
            sa.column("color", sa.String),
            sa.column("field_schema", sa.JSON),
            sa.column("created_at", sa.DateTime(timezone=True)),
            sa.column("updated_at", sa.DateTime(timezone=True)),
        )
        op.bulk_insert(
            activity_types_table,
            [
                {
                    "tracker_id": None,
                    "category": "diet",
                    "code": "sleep",
                    "name": "수면",
                    "source_type": "built-in",
                    "supports_timer": True,
                    "is_active": True,
                    "display_order": 4,
                    "color": None,
                    "field_schema": None,
                    "created_at": now,
                    "updated_at": now,
                }
            ],
        )

    op.execute(
        sa.text(
            "UPDATE trackers "
            "SET night_sleep_start = '21:00', night_sleep_end = '06:00' "
            "WHERE category = 'diet' "
            "AND night_sleep_start = '18:00' "
            "AND night_sleep_end = '05:00'"
        )
    )


def downgrade() -> None:
    """Revert default diet night sleep windows and remove built-in diet 'sleep' Activity Type."""
    op.execute(
        sa.text(
            "UPDATE trackers "
            "SET night_sleep_start = '18:00', night_sleep_end = '05:00' "
            "WHERE category = 'diet' "
            "AND night_sleep_start = '21:00' "
            "AND night_sleep_end = '06:00'"
        )
    )
    op.execute(
        sa.text(
            "DELETE FROM activity_types "
            "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'sleep'"
        )
    )
