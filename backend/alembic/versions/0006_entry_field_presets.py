"""create entry_field_presets table

Revision ID: 0006_entry_field_presets
Revises: 0005_activity_type_is_active
Create Date: 2026-12-17 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0006_entry_field_presets"
down_revision: str | Sequence[str] | None = "0005_activity_type_is_active"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create entry_field_presets table for shared per-field quick-entry presets."""
    op.create_table(
        "entry_field_presets",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("activity_type_id", sa.Integer(), nullable=False),
        sa.Column("field_key", sa.String(length=64), nullable=False),
        sa.Column("value", sa.String(length=120), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["activity_type_id"], ["activity_types.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by"], ["members.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "tracker_id",
            "activity_type_id",
            "field_key",
            "value",
            name="uq_entry_field_presets_tracker_type_field_value",
        ),
    )
    op.create_index(
        "ix_entry_field_presets_tracker_id",
        "entry_field_presets",
        ["tracker_id"],
        unique=False,
    )
    op.create_index(
        "ix_entry_field_presets_activity_type_id",
        "entry_field_presets",
        ["activity_type_id"],
        unique=False,
    )


def downgrade() -> None:
    """Drop entry_field_presets table."""
    op.drop_index("ix_entry_field_presets_activity_type_id", table_name="entry_field_presets")
    op.drop_index("ix_entry_field_presets_tracker_id", table_name="entry_field_presets")
    op.drop_table("entry_field_presets")
