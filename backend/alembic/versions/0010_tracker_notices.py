"""create tracker_notices table

Revision ID: 0010_tracker_notices
Revises: 0009_routine_rule_source_filters
Create Date: 2026-12-18 02:55:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0010_tracker_notices"
down_revision: str | Sequence[str] | None = "0009_routine_rule_source_filters"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create tracker_notices table for per-Tracker pinned notices."""
    op.create_table(
        "tracker_notices",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column(
            "level",
            sa.String(length=16),
            nullable=False,
            server_default=sa.text("'normal'"),
        ),
        sa.Column(
            "display_order",
            sa.Integer(),
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["members.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["updated_by"], ["members.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_tracker_notices_tracker_id", "tracker_notices", ["tracker_id"], unique=False)


def downgrade() -> None:
    """Drop tracker_notices table."""
    op.drop_index("ix_tracker_notices_tracker_id", table_name="tracker_notices")
    op.drop_table("tracker_notices")
