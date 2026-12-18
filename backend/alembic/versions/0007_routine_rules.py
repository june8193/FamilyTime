"""create routine_rules table

Revision ID: 0007_routine_rules
Revises: 0006_entry_field_presets
Create Date: 2026-12-18 01:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0007_routine_rules"
down_revision: str | Sequence[str] | None = "0006_entry_field_presets"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create routine_rules table for per-Tracker routine guidance and restriction rules."""
    op.create_table(
        "routine_rules",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("intent", sa.String(length=20), nullable=False),
        sa.Column("rule_type", sa.String(length=20), nullable=False),
        sa.Column("source_activity_type_ids", sa.JSON(), nullable=False),
        sa.Column("target_activity_type_ids", sa.JSON(), nullable=False),
        sa.Column("anchor", sa.String(length=20), nullable=True),
        sa.Column("min_minutes", sa.Integer(), nullable=True),
        sa.Column("max_minutes", sa.Integer(), nullable=True),
        sa.Column("active_window_start", sa.String(length=5), nullable=True),
        sa.Column("active_window_end", sa.String(length=5), nullable=True),
        sa.Column("daily_start", sa.String(length=5), nullable=True),
        sa.Column("daily_end", sa.String(length=5), nullable=True),
        sa.Column("message", sa.String(length=160), nullable=True),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("1")),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["members.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by"], ["members.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_routine_rules_tracker_id", "routine_rules", ["tracker_id"], unique=False)


def downgrade() -> None:
    """Drop routine_rules table."""
    op.drop_index("ix_routine_rules_tracker_id", table_name="routine_rules")
    op.drop_table("routine_rules")
