"""create tracker_activity_overrides and add copy_previous_entry to activity_types

Revision ID: 0018_tracker_activity_overrides_and_copy_previous
Revises: 0017_tracker_elapsed_summary_keys
Create Date: 2026-12-20 02:30:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0018_tracker_activity_overrides_and_copy_previous"
down_revision: str | Sequence[str] | None = "0017_tracker_elapsed_summary_keys"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create tracker_activity_overrides table and add copy_previous_entry to activity_types."""
    op.create_table(
        "tracker_activity_overrides",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("activity_type_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=True),
        sa.Column("supports_timer", sa.Boolean(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=True),
        sa.Column("copy_previous_entry", sa.Boolean(), nullable=True),
        sa.Column("extra_field_schema", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["activity_type_id"], ["activity_types.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "tracker_id",
            "activity_type_id",
            name="uq_tracker_activity_overrides_tracker_activity",
        ),
    )
    op.create_index(
        op.f("ix_tracker_activity_overrides_activity_type_id"),
        "tracker_activity_overrides",
        ["activity_type_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_tracker_activity_overrides_tracker_id"),
        "tracker_activity_overrides",
        ["tracker_id"],
        unique=False,
    )
    op.add_column(
        "activity_types",
        sa.Column(
            "copy_previous_entry",
            sa.Boolean(),
            server_default=sa.text("0"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    """Drop copy_previous_entry from activity_types and drop tracker_activity_overrides table."""
    with op.batch_alter_table("activity_types") as batch_op:
        batch_op.drop_column("copy_previous_entry")

    op.drop_index(
        op.f("ix_tracker_activity_overrides_tracker_id"),
        table_name="tracker_activity_overrides",
    )
    op.drop_index(
        op.f("ix_tracker_activity_overrides_activity_type_id"),
        table_name="tracker_activity_overrides",
    )
    op.drop_table("tracker_activity_overrides")
