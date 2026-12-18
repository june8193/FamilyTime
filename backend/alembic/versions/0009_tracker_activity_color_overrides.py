"""create tracker_activity_color_overrides table

Revision ID: 0009_tracker_activity_color_overrides
Revises: 0008_activity_type_color
Create Date: 2026-12-18 03:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0009_tracker_activity_color_overrides"
down_revision: str | Sequence[str] | None = "0008_activity_type_color"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create tracker_activity_color_overrides table for per-Tracker color overrides."""
    op.create_table(
        "tracker_activity_color_overrides",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("activity_type_id", sa.Integer(), nullable=False),
        sa.Column("subtype_key", sa.String(length=64), server_default=sa.text("''"), nullable=False),
        sa.Column("color", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["activity_type_id"], ["activity_types.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "tracker_id",
            "activity_type_id",
            "subtype_key",
            name="uq_tracker_activity_color_overrides_key",
        ),
    )
    op.create_index(
        op.f("ix_tracker_activity_color_overrides_activity_type_id"),
        "tracker_activity_color_overrides",
        ["activity_type_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_tracker_activity_color_overrides_tracker_id"),
        "tracker_activity_color_overrides",
        ["tracker_id"],
        unique=False,
    )


def downgrade() -> None:
    """Drop tracker_activity_color_overrides table."""
    op.drop_index(
        op.f("ix_tracker_activity_color_overrides_tracker_id"),
        table_name="tracker_activity_color_overrides",
    )
    op.drop_index(
        op.f("ix_tracker_activity_color_overrides_activity_type_id"),
        table_name="tracker_activity_color_overrides",
    )
    op.drop_table("tracker_activity_color_overrides")
