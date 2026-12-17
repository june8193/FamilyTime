"""create subjects, trackers, tracker_memberships, and activity_types tables

Revision ID: 0003_domain_hierarchy_tables
Revises: 0002_auth_tables
Create Date: 2026-12-17 04:30:00.000000

"""

from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0003_domain_hierarchy_tables"
down_revision: str | Sequence[str] | None = "0002_auth_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

BUILTIN_BABYCARE_ACTIVITY_TYPES = (
    ("sleep", "수면", True, 1),
    ("breastfeeding", "모유수유", True, 2),
    ("formula", "분유", False, 3),
    ("baby_food", "이유식", False, 4),
    ("diaper", "기저귀", False, 5),
    ("medication", "투약", False, 6),
    ("hospital", "병원", False, 7),
    ("bath", "목욕", False, 8),
    ("memo", "메모", False, 9),
)


def upgrade() -> None:
    """Create domain hierarchy tables and seed built-in babycare Activity Types."""
    op.create_table(
        "subjects",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("birth_date", sa.Date(), nullable=True),
        sa.Column("created_by", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["created_by"], ["members.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "trackers",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("subject_id", sa.Integer(), nullable=False),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["subject_id"], ["subjects.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_trackers_subject_id", "trackers", ["subject_id"], unique=False)

    op.create_table(
        "tracker_memberships",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=False),
        sa.Column("member_id", sa.Integer(), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["member_id"], ["members.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("tracker_id", "member_id", name="uq_tracker_memberships_tracker_member"),
    )
    op.create_index(
        "ix_tracker_memberships_member_id", "tracker_memberships", ["member_id"], unique=False
    )
    op.create_index(
        "ix_tracker_memberships_tracker_id", "tracker_memberships", ["tracker_id"], unique=False
    )

    op.create_table(
        "activity_types",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("tracker_id", sa.Integer(), nullable=True),
        sa.Column("category", sa.String(length=50), nullable=False),
        sa.Column("code", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("source_type", sa.String(length=20), nullable=False),
        sa.Column("supports_timer", sa.Boolean(), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False),
        sa.Column("field_schema", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["tracker_id"], ["trackers.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_activity_types_tracker_id", "activity_types", ["tracker_id"], unique=False)
    op.create_index(
        "uq_activity_types_builtin_category_code",
        "activity_types",
        ["category", "code"],
        unique=True,
        sqlite_where=sa.text("tracker_id IS NULL"),
    )
    op.create_index(
        "uq_activity_types_tracker_code",
        "activity_types",
        ["tracker_id", "code"],
        unique=True,
        sqlite_where=sa.text("tracker_id IS NOT NULL"),
    )

    now = datetime.now(UTC)
    activity_types_table = sa.table(
        "activity_types",
        sa.column("tracker_id", sa.Integer),
        sa.column("category", sa.String),
        sa.column("code", sa.String),
        sa.column("name", sa.String),
        sa.column("source_type", sa.String),
        sa.column("supports_timer", sa.Boolean),
        sa.column("display_order", sa.Integer),
        sa.column("field_schema", sa.JSON),
        sa.column("created_at", sa.DateTime(timezone=True)),
        sa.column("updated_at", sa.DateTime(timezone=True)),
    )
    op.bulk_insert(
        activity_types_table,
        [
            {
                "tracker_id": None,
                "category": "babycare",
                "code": code,
                "name": name,
                "source_type": "built-in",
                "supports_timer": supports_timer,
                "display_order": display_order,
                "field_schema": None,
                "created_at": now,
                "updated_at": now,
            }
            for code, name, supports_timer, display_order in BUILTIN_BABYCARE_ACTIVITY_TYPES
        ],
    )


def downgrade() -> None:
    """Drop domain hierarchy tables."""
    op.drop_index("uq_activity_types_tracker_code", table_name="activity_types")
    op.drop_index("uq_activity_types_builtin_category_code", table_name="activity_types")
    op.drop_index("ix_activity_types_tracker_id", table_name="activity_types")
    op.drop_table("activity_types")
    op.drop_index("ix_tracker_memberships_tracker_id", table_name="tracker_memberships")
    op.drop_index("ix_tracker_memberships_member_id", table_name="tracker_memberships")
    op.drop_table("tracker_memberships")
    op.drop_index("ix_trackers_subject_id", table_name="trackers")
    op.drop_table("trackers")
    op.drop_table("subjects")
