"""create entries table with partial unique index for active timers

Revision ID: 0004_entries_table
Revises: 0003_domain_hierarchy_tables
Create Date: 2026-12-17 05:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0004_entries_table"
down_revision: str | Sequence[str] | None = "0003_domain_hierarchy_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create entries table and indexes."""
    op.create_table(
        "entries",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("activity_type_id", sa.Integer(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("memo", sa.Text(), nullable=True),
        sa.Column("details", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("deleted_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["activity_type_id"], ["activity_types.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["members.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["deleted_by"], ["members.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by"], ["members.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_entries_tracker_id", "entries", ["tracker_id"], unique=False)
    op.create_index("ix_entries_activity_type_id", "entries", ["activity_type_id"], unique=False)
    op.create_index(
        "ix_entries_tracker_deleted_started",
        "entries",
        ["tracker_id", "deleted_at", "started_at"],
        unique=False,
    )
    op.create_index(
        "uq_entries_active_timer_per_tracker_type",
        "entries",
        ["tracker_id", "activity_type_id"],
        unique=True,
        sqlite_where=sa.text("ended_at IS NULL AND deleted_at IS NULL"),
    )


def downgrade() -> None:
    """Drop entries table and indexes."""
    op.drop_index("uq_entries_active_timer_per_tracker_type", table_name="entries")
    op.drop_index("ix_entries_tracker_deleted_started", table_name="entries")
    op.drop_index("ix_entries_activity_type_id", table_name="entries")
    op.drop_index("ix_entries_tracker_id", table_name="entries")
    op.drop_table("entries")
