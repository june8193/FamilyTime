"""add expires_at column to routine_rules

Revision ID: 0033_routine_rule_expires_at
Revises: 0032_routine_rule_dismissed_at
Create Date: 2026-12-25 08:45:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0033_routine_rule_expires_at"
down_revision: str | Sequence[str] | None = "0032_routine_rule_dismissed_at"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add nullable expires_at column to routine_rules."""
    op.add_column(
        "routine_rules",
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    """Remove expires_at column from routine_rules."""
    with op.batch_alter_table("routine_rules") as batch_op:
        batch_op.drop_column("expires_at")
