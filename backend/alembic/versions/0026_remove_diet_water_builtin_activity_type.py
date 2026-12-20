"""remove built-in diet water activity type and related records

Revision ID: 0026_remove_diet_water_builtin_activity_type
Revises: 0025_workout_routines
Create Date: 2026-12-20 22:00:00.000000

"""

import json
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0026_remove_diet_water_builtin_activity_type"
down_revision: str | Sequence[str] | None = "0025_workout_routines"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _parse_json(value: Any, default: Any) -> Any:
    if value is None:
        return default
    if isinstance(value, str):
        return json.loads(value)
    return value


def upgrade() -> None:
    """Remove built-in diet 'water' Activity Type and clean up all referencing rows."""
    conn = op.get_bind()
    water_id = conn.execute(
        sa.text(
            "SELECT id FROM activity_types "
            "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'water'"
        )
    ).scalar()

    if water_id is not None:
        params = {"water_id": water_id}
        conn.execute(sa.text("DELETE FROM entries WHERE activity_type_id = :water_id"), params)
        conn.execute(
            sa.text("DELETE FROM entry_field_presets WHERE activity_type_id = :water_id"),
            params,
        )
        conn.execute(
            sa.text(
                "DELETE FROM tracker_activity_color_overrides WHERE activity_type_id = :water_id"
            ),
            params,
        )
        conn.execute(
            sa.text("DELETE FROM tracker_activity_overrides WHERE activity_type_id = :water_id"),
            params,
        )

        water_id_str = str(water_id)
        rule_rows = conn.execute(
            sa.text(
                "SELECT id, source_activity_type_ids, source_activity_filters, "
                "target_activity_type_ids, target_activity_filters FROM routine_rules"
            )
        ).mappings()
        for row in rule_rows:
            src_ids: list[int] = list(_parse_json(row["source_activity_type_ids"], []))
            src_filters: dict[str, Any] = dict(_parse_json(row["source_activity_filters"], {}))
            tgt_ids: list[int] = list(_parse_json(row["target_activity_type_ids"], []))
            tgt_filters: dict[str, Any] = dict(_parse_json(row["target_activity_filters"], {}))

            had_water_target = water_id in tgt_ids
            new_src_ids = [aid for aid in src_ids if aid != water_id]
            new_tgt_ids = [aid for aid in tgt_ids if aid != water_id]
            new_src_filters = {k: v for k, v in src_filters.items() if k != water_id_str}
            new_tgt_filters = {k: v for k, v in tgt_filters.items() if k != water_id_str}

            if had_water_target and not new_tgt_ids:
                conn.execute(
                    sa.text("DELETE FROM routine_rules WHERE id = :rule_id"),
                    {"rule_id": row["id"]},
                )
                continue

            if (
                new_src_ids != src_ids
                or new_tgt_ids != tgt_ids
                or new_src_filters != src_filters
                or new_tgt_filters != tgt_filters
            ):
                conn.execute(
                    sa.text(
                        "UPDATE routine_rules SET "
                        "source_activity_type_ids = :src_ids, "
                        "source_activity_filters = :src_filters, "
                        "target_activity_type_ids = :tgt_ids, "
                        "target_activity_filters = :tgt_filters "
                        "WHERE id = :rule_id"
                    ),
                    {
                        "rule_id": row["id"],
                        "src_ids": json.dumps(new_src_ids),
                        "src_filters": json.dumps(new_src_filters),
                        "tgt_ids": json.dumps(new_tgt_ids),
                        "tgt_filters": json.dumps(new_tgt_filters),
                    },
                )

        tracker_rows = conn.execute(
            sa.text(
                "SELECT id, elapsed_summary_keys FROM trackers "
                "WHERE category = 'diet' AND elapsed_summary_keys IS NOT NULL"
            )
        ).mappings()
        for row in tracker_rows:
            keys: list[str] = list(_parse_json(row["elapsed_summary_keys"], []))
            if "water" in keys:
                new_keys = [k for k in keys if k != "water"]
                conn.execute(
                    sa.text(
                        "UPDATE trackers SET elapsed_summary_keys = :keys WHERE id = :tracker_id"
                    ),
                    {"tracker_id": row["id"], "keys": json.dumps(new_keys)},
                )

        conn.execute(sa.text("DELETE FROM activity_types WHERE id = :water_id"), params)

    conn.execute(
        sa.text(
            "UPDATE activity_types SET display_order = 3 "
            "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'alcohol'"
        )
    )


def downgrade() -> None:
    """Restore built-in diet 'water' Activity Type."""
    conn = op.get_bind()
    conn.execute(
        sa.text(
            "UPDATE activity_types SET display_order = 4 "
            "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'alcohol'"
        )
    )
    existing_id = conn.execute(
        sa.text(
            "SELECT id FROM activity_types "
            "WHERE tracker_id IS NULL AND category = 'diet' AND code = 'water'"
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
                    "code": "water",
                    "name": "수분",
                    "source_type": "built-in",
                    "supports_timer": False,
                    "is_active": True,
                    "display_order": 3,
                    "color": None,
                    "field_schema": None,
                    "created_at": now,
                    "updated_at": now,
                }
            ],
        )
