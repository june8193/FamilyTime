"""seed built-in diet activity types

Revision ID: 0020_seed_diet_builtin_activity_types
Revises: 0019_routine_rule_consecutive_days
Create Date: 2026-12-20 04:28:00.000000

"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0020_seed_diet_builtin_activity_types"
down_revision: str | Sequence[str] | None = "0019_routine_rule_consecutive_days"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BUILTIN_DIET_ACTIVITY_TYPES = (
    ("meal", "식사", False, 1),
    ("snack", "간식", False, 2),
    ("water", "수분", False, 3),
    ("alcohol", "음주", False, 4),
)


def upgrade() -> None:
    """Seed built-in diet Activity Types (meal, snack, water, alcohol)."""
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
            for code, name, supports_timer, display_order in BUILTIN_DIET_ACTIVITY_TYPES
        ],
    )


def downgrade() -> None:
    """Remove built-in diet Activity Types."""
    op.execute(
        sa.text(
            "DELETE FROM activity_types "
            "WHERE tracker_id IS NULL AND category = 'diet' "
            "AND code IN ('meal', 'snack', 'water', 'alcohol')"
        )
    )
