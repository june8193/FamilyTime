"""remove built-in workout activity types (strength, cardio, mobility)

Revision ID: 0027_remove_workout_builtin_types
Revises: 0026_remove_diet_water_builtin_activity_type
Create Date: 2026-12-20 12:00:00.000000

"""

import json
from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0027_remove_workout_builtin_types"
down_revision: str | Sequence[str] | None = "0026_remove_diet_water_builtin_activity_type"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BUILTIN_WORKOUT_ACTIVITY_TYPES = (
    ("strength", "근력 운동", True, 1),
    ("cardio", "유산소", True, 2),
    ("mobility", "스트레칭/회복", True, 3),
)
REMOVED_WORKOUT_CODES = tuple(item[0] for item in BUILTIN_WORKOUT_ACTIVITY_TYPES)
_CHILD_TABLES = (
    "workout_routine_items",
    "entries",
    "entry_field_presets",
    "tracker_activity_overrides",
    "tracker_activity_color_overrides",
)


def _parse_json(value: object, default: object) -> object:
    if value is None:
        return default
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return default
    return value


def _references_removed_id(
    removed_ids: set[int],
    removed_id_strs: set[str],
    source_ids: object,
    target_ids: object,
    source_filters: object,
    target_filters: object,
) -> bool:
    for raw_ids in (source_ids, target_ids):
        parsed = _parse_json(raw_ids, [])
        if isinstance(parsed, list) and any(item in removed_ids for item in parsed):
            return True
    for raw_filters in (source_filters, target_filters):
        parsed = _parse_json(raw_filters, {})
        if isinstance(parsed, dict) and any(str(key) in removed_id_strs for key in parsed):
            return True
    return False


def upgrade() -> None:
    """Delete strength, cardio, mobility built-in workout Activity Types and all references."""
    conn = op.get_bind()
    rows = conn.execute(
        sa.text(
            "SELECT id FROM activity_types "
            "WHERE tracker_id IS NULL AND category = 'workout' "
            "AND code IN :codes"
        ).bindparams(sa.bindparam("codes", expanding=True)),
        {"codes": list(REMOVED_WORKOUT_CODES)},
    ).fetchall()
    removed_ids = {int(row[0]) for row in rows}
    if not removed_ids:
        return

    removed_id_list = sorted(removed_ids)
    removed_id_strs = {str(item) for item in removed_ids}

    rule_rows = conn.execute(
        sa.text(
            "SELECT id, source_activity_type_ids, target_activity_type_ids, "
            "source_activity_filters, target_activity_filters "
            "FROM routine_rules"
        )
    ).fetchall()
    rule_ids_to_delete = [
        int(row[0])
        for row in rule_rows
        if _references_removed_id(removed_ids, removed_id_strs, row[1], row[2], row[3], row[4])
    ]
    if rule_ids_to_delete:
        conn.execute(
            sa.text("DELETE FROM routine_rules WHERE id IN :ids").bindparams(
                sa.bindparam("ids", expanding=True)
            ),
            {"ids": rule_ids_to_delete},
        )

    for table in _CHILD_TABLES:
        conn.execute(
            sa.text(f"DELETE FROM {table} WHERE activity_type_id IN :ids").bindparams(
                sa.bindparam("ids", expanding=True)
            ),
            {"ids": removed_id_list},
        )

    conn.execute(
        sa.text("DELETE FROM activity_types WHERE id IN :ids").bindparams(
            sa.bindparam("ids", expanding=True)
        ),
        {"ids": removed_id_list},
    )


def downgrade() -> None:
    """Re-seed built-in workout Activity Types (strength, cardio, mobility)."""
    conn = op.get_bind()
    existing_codes = {
        row[0]
        for row in conn.execute(
            sa.text(
                "SELECT code FROM activity_types "
                "WHERE tracker_id IS NULL AND category = 'workout' "
                "AND code IN :codes"
            ).bindparams(sa.bindparam("codes", expanding=True)),
            {"codes": list(REMOVED_WORKOUT_CODES)},
        ).fetchall()
    }
    missing = [
        item for item in BUILTIN_WORKOUT_ACTIVITY_TYPES if item[0] not in existing_codes
    ]
    if not missing:
        return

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
            for code, name, supports_timer, display_order in missing
        ],
    )
