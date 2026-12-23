"""create workout_muscle_groups table and activity_types.muscle_group_id

Revision ID: 0029_workout_muscle_groups
Revises: 0028_oauth_2_1_tables
Create Date: 2026-12-23 06:35:00.000000

"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0029_workout_muscle_groups"
down_revision: str | Sequence[str] | None = "0028_oauth_2_1_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

DEFAULT_WORKOUT_MUSCLE_GROUPS: tuple[tuple[str, str], ...] = (
    ("가슴", "rose"),
    ("등", "sky"),
    ("하체", "emerald"),
    ("어깨", "amber"),
    ("팔", "violet"),
    ("코어", "teal"),
    ("유산소", "orange"),
)


def upgrade() -> None:
    """Create workout_muscle_groups table, add activity_types.muscle_group_id, and seed workout trackers."""
    op.create_table(
        "workout_muscle_groups",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=40), nullable=False),
        sa.Column("color", sa.String(length=32), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tracker_id", "name", name="uq_workout_muscle_groups_tracker_name"),
    )
    op.create_index(
        "ix_workout_muscle_groups_tracker_id", "workout_muscle_groups", ["tracker_id"]
    )

    with op.batch_alter_table("activity_types") as batch_op:
        batch_op.add_column(sa.Column("muscle_group_id", sa.Integer(), nullable=True))
        batch_op.create_index("ix_activity_types_muscle_group_id", ["muscle_group_id"])
        batch_op.create_foreign_key(
            "fk_activity_types_muscle_group_id",
            "workout_muscle_groups",
            ["muscle_group_id"],
            ["id"],
            ondelete="SET NULL",
        )

    conn = op.get_bind()
    workout_tracker_ids = conn.execute(
        sa.text("SELECT id FROM trackers WHERE category = 'workout'")
    ).scalars().all()
    if workout_tracker_ids:
        now = datetime.now(UTC)
        mg_table = sa.table(
            "workout_muscle_groups",
            sa.column("tracker_id", sa.Integer),
            sa.column("name", sa.String),
            sa.column("color", sa.String),
            sa.column("display_order", sa.Integer),
            sa.column("created_at", sa.DateTime(timezone=True)),
            sa.column("updated_at", sa.DateTime(timezone=True)),
        )
        rows = [
            {
                "tracker_id": tracker_id,
                "name": name,
                "color": color,
                "display_order": order,
                "created_at": now,
                "updated_at": now,
            }
            for tracker_id in workout_tracker_ids
            for order, (name, color) in enumerate(DEFAULT_WORKOUT_MUSCLE_GROUPS)
        ]
        op.bulk_insert(mg_table, rows)


def downgrade() -> None:
    """Drop activity_types.muscle_group_id and workout_muscle_groups table."""
    with op.batch_alter_table("activity_types") as batch_op:
        batch_op.drop_constraint("fk_activity_types_muscle_group_id", type_="foreignkey")
        batch_op.drop_index("ix_activity_types_muscle_group_id")
        batch_op.drop_column("muscle_group_id")

    op.drop_index("ix_workout_muscle_groups_tracker_id", table_name="workout_muscle_groups")
    op.drop_table("workout_muscle_groups")
