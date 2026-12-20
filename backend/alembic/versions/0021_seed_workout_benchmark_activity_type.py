"""seed built-in workout benchmark activity type

Revision ID: 0021_seed_workout_benchmark_activity_type
Revises: 0020_seed_diet_builtin_activity_types
Create Date: 2026-12-20 06:00:00.000000

"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0021_seed_workout_benchmark_activity_type"
down_revision: str | Sequence[str] | None = "0020_seed_diet_builtin_activity_types"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Seed built-in workout Activity Type 'benchmark' (기록 측정)."""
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
                "code": "benchmark",
                "name": "기록 측정",
                "source_type": "built-in",
                "supports_timer": False,
                "is_active": True,
                "display_order": 4,
                "color": None,
                "field_schema": None,
                "created_at": now,
                "updated_at": now,
            }
        ],
    )


def downgrade() -> None:
    """Remove built-in workout Activity Type 'benchmark'."""
    op.execute(
        sa.text(
            "DELETE FROM activity_types "
            "WHERE tracker_id IS NULL AND category = 'workout' "
            "AND code = 'benchmark'"
        )
    )
