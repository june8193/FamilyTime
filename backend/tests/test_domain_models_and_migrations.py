from sqlalchemy import inspect, select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.models import ActivityType


def test_domain_hierarchy_tables_exist_after_migration(db_engine: Engine) -> None:
    inspector = inspect(db_engine)
    table_names = set(inspector.get_table_names())

    assert "subjects" in table_names
    assert "trackers" in table_names
    assert "tracker_memberships" in table_names
    assert "activity_types" in table_names


def test_builtin_nine_babycare_activity_types_are_seeded(db_session: Session) -> None:
    types = list(
        db_session.scalars(
            select(ActivityType)
            .where(ActivityType.category == "babycare", ActivityType.source_type == "built-in")
            .order_by(ActivityType.display_order.asc())
        )
    )

    assert len(types) == 9
    assert [t.name for t in types] == [
        "수면",
        "모유수유",
        "분유",
        "이유식",
        "기저귀",
        "투약",
        "병원",
        "목욕",
        "메모",
    ]
    assert [t.code for t in types] == [
        "sleep",
        "breastfeeding",
        "formula",
        "baby_food",
        "diaper",
        "medication",
        "hospital",
        "bath",
        "memo",
    ]
    timer_supported = {t.code for t in types if t.supports_timer}
    assert timer_supported == {"sleep", "breastfeeding"}
    assert all(t.tracker_id is None for t in types)
