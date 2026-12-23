import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.activity_types import (
    get_activity_type_spec,
    get_tracker_activity_type,
    get_tracker_activity_types_by_ids,
    list_tracker_activity_types,
    resolve_activity_type_spec,
)
from app.models import ActivityType, Tracker


def test_builtin_entry_payload_validation_and_normalization():
    sleep_spec = get_activity_type_spec("built-in", "sleep", None)
    details, memo = sleep_spec.validate_entry_payload({"sleep_type": "낮잠"}, "  잘 잤음  ")
    assert details == {"sleep_type": "낮잠"}
    assert memo == "잘 잤음"

    with pytest.raises(ValueError):
        sleep_spec.validate_entry_payload({}, None)

    with pytest.raises(ValueError):
        sleep_spec.validate_entry_payload({"sleep_type": "낮잠", "extra": 1}, None)

    formula_spec = get_activity_type_spec("built-in", "formula", None)
    assert formula_spec.validate_entry_payload({"amount_ml": 160}, "   ") == ({"amount_ml": 160}, None)
    assert formula_spec.validate_entry_payload({}, None) == ({}, None)

    for bad_amount in (0, 2001, True, 120.5):
        with pytest.raises(ValueError):
            formula_spec.validate_entry_payload({"amount_ml": bad_amount}, None)

    med_spec = get_activity_type_spec("built-in", "medication", None)
    assert med_spec.validate_entry_payload(
        {"medicine_name": "  해열제 ", "dosage": "  ", "temperature_c": 37.5}, None
    ) == ({"medicine_name": "해열제", "temperature_c": 37.5}, None)

    for bad_temp in (29.9, 45.1, float("nan"), True):
        with pytest.raises(ValueError):
            med_spec.validate_entry_payload({"temperature_c": bad_temp}, None)

    bath_spec = get_activity_type_spec("built-in", "bath", None)
    assert bath_spec.validate_entry_payload({"bath_type": "물목욕"}, None) == (
        {"bath_type": "물목욕"},
        None,
    )
    assert bath_spec.validate_entry_payload({"bath_type": "거품목욕"}, "  거품 놀이 ") == (
        {"bath_type": "거품목욕"},
        "거품 놀이",
    )
    assert bath_spec.allowed_select_filters() == {
        "bath_type": frozenset({"물목욕", "거품목욕"}),
    }
    assert bath_spec.allowed_subtype_color_keys() == frozenset({"물목욕", "거품목욕"})
    for bad_bath in ({}, {"bath_type": "사우나"}, {"bath_type": "물목욕", "unexpected": True}):
        with pytest.raises(ValueError):
            bath_spec.validate_entry_payload(bad_bath, None)


def test_custom_entry_payload_validation_and_normalization():
    field_schema = [
        {"key": "weight", "label": "체중", "type": "number", "required": True},
        {"key": "reaction", "label": "반응", "type": "text", "required": False},
        {"key": "mat", "label": "매트", "type": "select", "required": True, "options": ["거실", "침실"]},
        {"key": "happy", "label": "기분 좋음", "type": "boolean", "required": True},
    ]
    custom_spec = get_activity_type_spec("custom", "custom_tummy", field_schema)

    # Relaxed required validation for custom Activity Types
    assert custom_spec.validate_entry_payload({}, None) == ({}, None)

    details, memo = custom_spec.validate_entry_payload(
        {"weight": 7.2, "reaction": "  잘 버팀 ", "mat": "거실", "happy": False},
        "  메모 ",
    )
    assert details == {"weight": 7.2, "reaction": "잘 버팀", "mat": "거실", "happy": False}
    assert memo == "메모"

    # Blank text is omitted
    assert custom_spec.validate_entry_payload({"reaction": "   "}, None) == ({}, None)

    # Invalid types / unknown keys / invalid select option
    with pytest.raises(ValueError):
        custom_spec.validate_entry_payload({"weight": True}, None)
    with pytest.raises(ValueError):
        custom_spec.validate_entry_payload({"weight": float("inf")}, None)
    with pytest.raises(ValueError):
        custom_spec.validate_entry_payload({"mat": "주방"}, None)
    with pytest.raises(ValueError):
        custom_spec.validate_entry_payload({"happy": "yes"}, None)
    with pytest.raises(ValueError):
        custom_spec.validate_entry_payload({"unknown": "x"}, None)


def test_preset_supported_fields_and_boundary_validation():
    formula_spec = get_activity_type_spec("built-in", "formula", None)
    assert set(formula_spec.supported_preset_fields()) == {"memo", "amount_ml"}
    assert formula_spec.validate_preset_value("amount_ml", " 160 ") == "160"
    assert formula_spec.validate_preset_value("memo", "  밤수유 ") == "밤수유"
    for bad in ("0", "2001", "120.5", "abc", ""):
        with pytest.raises(ValueError):
            formula_spec.validate_preset_value("amount_ml", bad)

    med_spec = get_activity_type_spec("built-in", "medication", None)
    assert set(med_spec.supported_preset_fields()) == {
        "memo",
        "medicine_name",
        "dosage",
        "temperature_c",
    }
    assert med_spec.validate_preset_value("temperature_c", " 37.5 ") == "37.5"
    for bad in ("29.9", "45.1", "nan", "inf", "abc"):
        with pytest.raises(ValueError):
            med_spec.validate_preset_value("temperature_c", bad)

    sleep_spec = get_activity_type_spec("built-in", "sleep", None)
    assert set(sleep_spec.supported_preset_fields()) == {"memo"}
    with pytest.raises(ValueError):
        sleep_spec.validate_preset_value("sleep_type", "낮잠")

    custom_spec = get_activity_type_spec(
        "custom",
        "custom_tummy",
        [
            {"key": "weight", "label": "체중", "type": "number"},
            {"key": "note", "label": "메모", "type": "text"},
            {"key": "mat", "label": "매트", "type": "select", "options": ["거실"]},
            {"key": "happy", "label": "기분", "type": "boolean"},
        ],
    )
    assert set(custom_spec.supported_preset_fields()) == {"memo", "weight", "note"}
    assert custom_spec.validate_preset_value("weight", " 7.25 ") == "7.25"
    with pytest.raises(ValueError):
        custom_spec.validate_preset_value("weight", "NaN")
    with pytest.raises(ValueError):
        custom_spec.validate_preset_value("mat", "거실")
    with pytest.raises(ValueError):
        custom_spec.validate_preset_value("happy", "true")


def test_allowed_select_filters_and_subtype_color_keys_derived_from_spec():
    sleep_spec = get_activity_type_spec("built-in", "sleep", None)
    assert sleep_spec.allowed_select_filters() == {"sleep_type": frozenset({"낮잠", "밤잠"})}
    assert sleep_spec.allowed_subtype_color_keys() == frozenset({"낮잠", "밤잠"})

    diaper_spec = get_activity_type_spec("built-in", "diaper", None)
    assert diaper_spec.allowed_select_filters() == {"diaper_type": frozenset({"소변", "대변", "혼합"})}
    assert diaper_spec.allowed_subtype_color_keys() == frozenset({"소변", "대변", "혼합"})

    breastfeeding_spec = get_activity_type_spec("built-in", "breastfeeding", None)
    assert breastfeeding_spec.allowed_select_filters() == {"side": frozenset({"좌", "우"})}
    assert breastfeeding_spec.allowed_subtype_color_keys() == frozenset({"좌", "우"})

    formula_spec = get_activity_type_spec("built-in", "formula", None)
    assert formula_spec.allowed_select_filters() == {}
    assert formula_spec.allowed_subtype_color_keys() == frozenset()

    alcohol_spec = get_activity_type_spec("built-in", "alcohol", None)
    assert alcohol_spec.allowed_select_filters() == {
        "drink_type": frozenset({"맥주", "소주", "와인", "위스키", "기타"})
    }
    assert alcohol_spec.allowed_subtype_color_keys() == frozenset()

    custom_spec = get_activity_type_spec(
        "custom",
        "custom_play",
        [
            {"key": "zone", "label": "장소", "type": "select", "options": ["거실", "방"]},
            {"key": "mood", "label": "기분", "type": "select", "options": ["좋음", "보통"]},
            {"key": "minutes", "label": "시간", "type": "number"},
        ],
    )
    assert custom_spec.allowed_select_filters() == {
        "zone": frozenset({"거실", "방"}),
        "mood": frozenset({"좋음", "보통"}),
    }
    assert custom_spec.allowed_subtype_color_keys() == frozenset({"거실", "방", "좋음", "보통"})


def test_tracker_scoped_activity_type_lookup_and_isolation(db_session: Session):
    tracker_a = Tracker(category="babycare", name="장현 육아")
    tracker_b = Tracker(category="babycare", name="다른 육아")
    tracker_other_cat = Tracker(category="diet", name="장현 식단")
    db_session.add_all([tracker_a, tracker_b, tracker_other_cat])
    db_session.flush()

    builtin_sleep = db_session.scalar(
        select(ActivityType).where(
            ActivityType.tracker_id.is_(None),
            ActivityType.category == "babycare",
            ActivityType.code == "sleep",
        )
    )
    assert builtin_sleep is not None

    custom_a_active = ActivityType(
        tracker_id=tracker_a.id,
        category="babycare",
        code="custom_a_active",
        name="트래커A 활성",
        source_type="custom",
        is_active=True,
        display_order=100,
        field_schema=[{"key": "zone", "label": "장소", "type": "select", "options": ["거실"]}],
    )
    custom_a_inactive = ActivityType(
        tracker_id=tracker_a.id,
        category="babycare",
        code="custom_a_inactive",
        name="트래커A 비활성",
        source_type="custom",
        is_active=False,
        display_order=101,
        field_schema=[],
    )
    custom_b_active = ActivityType(
        tracker_id=tracker_b.id,
        category="babycare",
        code="custom_b_active",
        name="트래커B 활성",
        source_type="custom",
        is_active=True,
        display_order=100,
        field_schema=[],
    )
    builtin_other_cat = ActivityType(
        tracker_id=None,
        category="hobby",
        code="reading",
        name="독서",
        source_type="built-in",
        is_active=True,
        display_order=1,
    )
    db_session.add_all([custom_a_active, custom_a_inactive, custom_b_active, builtin_other_cat])
    db_session.flush()

    # Single lookup: active_only=True excludes inactive, other tracker, and other category
    sleep_resolved = get_tracker_activity_type(db_session, tracker_a, builtin_sleep.id)
    assert sleep_resolved is not None and sleep_resolved.id == builtin_sleep.id
    custom_resolved = get_tracker_activity_type(db_session, tracker_a, custom_a_active.id)
    assert custom_resolved is not None and custom_resolved.id == custom_a_active.id
    assert get_tracker_activity_type(db_session, tracker_a, custom_a_inactive.id) is None
    inactive_resolved = get_tracker_activity_type(
        db_session, tracker_a, custom_a_inactive.id, active_only=False
    )
    assert inactive_resolved is not None and inactive_resolved.id == custom_a_inactive.id
    assert get_tracker_activity_type(db_session, tracker_a, custom_b_active.id) is None
    assert get_tracker_activity_type(db_session, tracker_a, builtin_other_cat.id) is None

    # List lookup: active vs include_inactive
    active_ids = {at.id for at in list_tracker_activity_types(db_session, tracker_a)}
    assert builtin_sleep.id in active_ids
    assert custom_a_active.id in active_ids
    assert custom_a_inactive.id not in active_ids
    assert custom_b_active.id not in active_ids
    assert builtin_other_cat.id not in active_ids

    all_ids = {
        at.id for at in list_tracker_activity_types(db_session, tracker_a, include_inactive=True)
    }
    assert custom_a_inactive.id in all_ids

    # Multi-ID lookup
    assert get_tracker_activity_types_by_ids(db_session, tracker_a, []) == {}
    by_id = get_tracker_activity_types_by_ids(
        db_session,
        tracker_a,
        [builtin_sleep.id, custom_a_active.id, custom_a_inactive.id, custom_b_active.id],
    )
    assert set(by_id) == {builtin_sleep.id, custom_a_active.id}

    # ORM instance -> spec resolution
    assert resolve_activity_type_spec(custom_a_active).allowed_subtype_color_keys() == frozenset(
        {"거실"}
    )
