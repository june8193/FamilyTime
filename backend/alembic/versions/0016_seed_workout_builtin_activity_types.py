"""seed built-in workout activity types

Revision ID: 0016_seed_workout_builtin_activity_types
Revises: 0015_tracker_categories_and_remove_subjects
Create Date: 2026-12-19 13:02:00.000000

"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0016_seed_workout_builtin_activity_types"
down_revision: str | Sequence[str] | None = "0015_tracker_categories_and_remove_subjects"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BUILTIN_WORKOUT_ACTIVITY_TYPES = (
    ("strength", "근력 운동", True, 1),
    ("cardio", "유산소", True, 2),
    ("mobility", "스트레칭/회복", True, 3),
)


def upgrade() -> None:
    """Seed built-in workout Activity Types (strength, cardio, mobility)."""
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
                "category": "workout",
                "code": code,
                "name": name,
                "source_type": "built-in",
                "supports_timer": supports_timer,
                "is_active": True,
                "display_order": display_order,
                "color": None,
                "field_schema": None,
                "created_at": now,
                "updated_at": now,
            }
            for code, name, supports_timer, display_order in BUILTIN_WORKOUT_ACTIVITY_TYPES
        ],
    )


def downgrade() -> None:
    """Remove built-in workout Activity Types."""
    op.execute(
        sa.text(
            "DELETE FROM activity_types "
            "WHERE tracker_id IS NULL AND category = 'workout' "
            "AND code IN ('strength', 'cardio', 'mobility')"
        )
    )
