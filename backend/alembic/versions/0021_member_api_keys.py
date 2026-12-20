"""create member_api_keys table

Revision ID: 0021_member_api_keys
Revises: 0020_seed_diet_builtin_activity_types
Create Date: 2026-12-20 05:40:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0021_member_api_keys"
down_revision: str | Sequence[str] | None = "0020_seed_diet_builtin_activity_types"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Create member_api_keys table."""
    op.create_table(
        "member_api_keys",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("member_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("key_prefix", sa.String(length=16), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["member_id"], ["members.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_member_api_keys_member_id", "member_api_keys", ["member_id"], unique=False)
    op.create_index("ix_member_api_keys_key_hash", "member_api_keys", ["key_hash"], unique=True)


def downgrade() -> None:
    """Drop member_api_keys table."""
    op.drop_index("ix_member_api_keys_key_hash", table_name="member_api_keys")
    op.drop_index("ix_member_api_keys_member_id", table_name="member_api_keys")
    op.drop_table("member_api_keys")
