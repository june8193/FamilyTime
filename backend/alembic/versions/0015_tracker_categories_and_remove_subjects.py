"""add birth_date to trackers, migrate subjects.birth_date, and remove subjects

Revision ID: 0015_tracker_categories_and_remove_subjects
Revises: 0014_normalize_non_timer_entries_ended_at
Create Date: 2026-12-19 12:40:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0015_tracker_categories_and_remove_subjects"
down_revision: str | Sequence[str] | None = "0014_normalize_non_timer_entries_ended_at"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Move birth_date onto trackers for babycare and drop subject_id + subjects."""
    op.add_column("trackers", sa.Column("birth_date", sa.Date(), nullable=True))

    op.execute(
        sa.text(
            """
            UPDATE trackers
            SET birth_date = (
                SELECT subjects.birth_date
                FROM subjects
                WHERE subjects.id = trackers.subject_id
            )
            WHERE category = 'babycare'
            """
        )
    )

    with op.batch_alter_table("trackers") as batch_op:
        batch_op.drop_index("ix_trackers_subject_id")
        batch_op.drop_column("subject_id")

    op.drop_table("subjects")


def downgrade() -> None:
    """No-op: removing subjects relies on pre-migration WAL backup for rollback."""
