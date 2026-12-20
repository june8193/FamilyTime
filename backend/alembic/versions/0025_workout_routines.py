"""create workout_routines and workout_routine_items tables

Revision ID: 0025_workout_routines
Revises: 0024_workout_activity_templates
Create Date: 2026-12-20 09:42:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0025_workout_routines"
down_revision: str | Sequence[str] | None = "0024_workout_activity_templates"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create workout_routines and workout_routine_items tables."""
    op.create_table(
        "workout_routines",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("routine_type", sa.String(length=20), nullable=False),
        sa.Column("color", sa.String(length=32), nullable=True),
        sa.Column("memo", sa.Text(), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("activated_date", sa.String(length=10), nullable=True),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["members.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by"], ["members.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_workout_routines_tracker_id", "workout_routines", ["tracker_id"])

    op.create_table(
        "workout_routine_items",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("routine_id", sa.Integer(), nullable=False),
        sa.Column("activity_type_id", sa.Integer(), nullable=False),
        sa.Column("goal_type", sa.String(length=20), nullable=True),
        sa.Column("goal_value", sa.Integer(), nullable=True),
        sa.Column("metric_unit", sa.String(length=16), nullable=True),
        sa.Column("note", sa.String(length=160), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["activity_type_id"], ["activity_types.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["routine_id"], ["workout_routines.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_workout_routine_items_routine_id", "workout_routine_items", ["routine_id"]
    )
    op.create_index(
        "ix_workout_routine_items_activity_type_id",
        "workout_routine_items",
        ["activity_type_id"],
    )


def downgrade() -> None:
    """Drop workout_routine_items and workout_routines tables."""
    op.drop_index("ix_workout_routine_items_activity_type_id", table_name="workout_routine_items")
    op.drop_index("ix_workout_routine_items_routine_id", table_name="workout_routine_items")
    op.drop_table("workout_routine_items")
    op.drop_index("ix_workout_routines_tracker_id", table_name="workout_routines")
    op.drop_table("workout_routines")
