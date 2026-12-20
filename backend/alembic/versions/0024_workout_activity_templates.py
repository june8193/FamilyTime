"""add standalone and template_fields columns to activity_types

Revision ID: 0024_workout_activity_templates
Revises: 0023_member_api_keys
Create Date: 2026-12-20 09:32:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0024_workout_activity_templates"
down_revision: str | Sequence[str] | None = "0023_member_api_keys"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add standalone and template_fields columns to activity_types."""
    with op.batch_alter_table("activity_types") as batch_op:
        batch_op.add_column(
            sa.Column(
                "standalone",
                sa.Boolean(),
                server_default=sa.text("0"),
                nullable=False,
            )
        )
        batch_op.add_column(
            sa.Column(
                "template_fields",
                sa.JSON(),
                nullable=True,
            )
        )


def downgrade() -> None:
    """Drop standalone and template_fields columns from activity_types."""
    with op.batch_alter_table("activity_types") as batch_op:
        batch_op.drop_column("template_fields")
        batch_op.drop_column("standalone")
