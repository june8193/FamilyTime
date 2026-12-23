from pathlib import Path

from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import Session

from alembic import command
from app.config import BACKEND_DIR
from tests.test_custom_activity_types import _login_as, _setup_tracker_with_roles


def test_migration_adds_tracker_activity_overrides_and_copy_previous_entry(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "migrate_0018.db"
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(alembic_cfg, "head")

    engine = create_engine(f"sqlite:///{db_file}")
    try:
        inspector = inspect(engine)
        assert "tracker_activity_overrides" in inspector.get_table_names()

        override_cols = {
            col["name"] for col in inspector.get_columns("tracker_activity_overrides")
        }
        assert {
            "id",
            "tracker_id",
            "activity_type_id",
            "name",
            "supports_timer",
            "is_active",
            "copy_previous_entry",
            "extra_field_schema",
            "created_at",
            "updated_at",
        }.issubset(override_cols)

        unique_constraints = inspector.get_unique_constraints("tracker_activity_overrides")
        assert any(
            set(uc["column_names"]) == {"tracker_id", "activity_type_id"}
            for uc in unique_constraints
        )

        activity_type_cols = {col["name"] for col in inspector.get_columns("activity_types")}
        assert "copy_previous_entry" in activity_type_cols

        command.downgrade(alembic_cfg, "0017_tracker_elapsed_summary_keys")
        inspector_after_down = inspect(engine)
        assert "tracker_activity_overrides" not in inspector_after_down.get_table_names()
        activity_type_cols_down = {
            col["name"] for col in inspector_after_down.get_columns("activity_types")
        }
        assert "copy_previous_entry" not in activity_type_cols_down

        command.upgrade(alembic_cfg, "head")
    finally:
        engine.dispose()


def test_patch_activity_type_overrides_builtin_and_custom_with_tracker_isolation_and_rbac(
    client: TestClient, db_session: Session
) -> None:
    tracker_a, owner, editor, viewer = _setup_tracker_with_roles(client, db_session)

    # Create a second Tracker B owned by the same owner
    _login_as(client, db_session, owner)
    tr_b_res = client.post("/api/trackers", json={"category": "babycare", "name": "둘째 육아"})
    assert tr_b_res.status_code == 201
    tracker_b = tr_b_res.json()["id"]

    types_res = client.get(f"/api/trackers/{tracker_a}/activity-types")
    assert types_res.status_code == 200
    sleep_type = next(t for t in types_res.json() if t["code"] == "sleep")
    sleep_id = sleep_type["id"]
    assert sleep_type["copy_previous_entry"] is False

    extra_schema = [
        {
            "key": "sleep_place",
            "label": "수면 장소",
            "type": "select",
            "required": False,
            "options": ["아기침대", "안아서"],
            "display_mode": "chip",
        }
    ]
    patch_payload = {
        "name": "아기 수면",
        "supports_timer": False,
        "copy_previous_entry": True,
        "color": "teal",
        "subtype_colors": {"낮잠": "sky", "밤잠": "indigo"},
        "field_schema": extra_schema,
    }

    # Viewer receives 403
    _login_as(client, db_session, viewer)
    assert (
        client.patch(
            f"/api/trackers/{tracker_a}/activity-types/{sleep_id}",
            json=patch_payload,
        ).status_code
        == 403
    )

    # Editor can update built-in Activity Type override on Tracker A
    _login_as(client, db_session, editor)
    patch_res = client.patch(
        f"/api/trackers/{tracker_a}/activity-types/{sleep_id}",
        json=patch_payload,
    )
    assert patch_res.status_code == 200
    updated = patch_res.json()
    assert updated["name"] == "아기 수면"
    assert updated["supports_timer"] is False
    assert updated["is_active"] is True
    assert updated["copy_previous_entry"] is True
    assert updated["color"] == "teal"
    assert updated["subtype_colors"] == {"낮잠": "sky", "밤잠": "indigo"}
    assert len(updated["field_schema"]) == 1
    assert updated["field_schema"][0]["key"] == "sleep_place"

    # GET /trackers/{id} and GET /trackers/{id}/activity-types return merged overrides
    tracker_a_detail = client.get(f"/api/trackers/{tracker_a}")
    assert tracker_a_detail.status_code == 200
    sleep_in_detail = next(
        t for t in tracker_a_detail.json()["activity_types"] if t["id"] == sleep_id
    )
    assert sleep_in_detail["name"] == "아기 수면"
    assert sleep_in_detail["supports_timer"] is False
    assert sleep_in_detail["copy_previous_entry"] is True
    assert sleep_in_detail["field_schema"][0]["key"] == "sleep_place"

    # Tracker B remains completely isolated
    _login_as(client, db_session, owner)
    tracker_b_detail = client.get(f"/api/trackers/{tracker_b}")
    assert tracker_b_detail.status_code == 200
    sleep_in_b = next(t for t in tracker_b_detail.json()["activity_types"] if t["id"] == sleep_id)
    assert sleep_in_b["name"] == "수면"
    assert sleep_in_b["supports_timer"] is True
    assert sleep_in_b["is_active"] is True
    assert sleep_in_b["copy_previous_entry"] is False
    assert sleep_in_b["field_schema"] is None

    # Custom Activity Type supports copy_previous_entry on create & update
    custom_create = client.post(
        f"/api/trackers/{tracker_a}/activity-types",
        json={
            "name": "연고 바르기",
            "supports_timer": False,
            "copy_previous_entry": True,
            "field_schema": [{"key": "medicine", "label": "약 이름", "type": "text"}],
        },
    )
    assert custom_create.status_code == 201
    custom_id = custom_create.json()["id"]
    assert custom_create.json()["copy_previous_entry"] is True

    custom_patch = client.patch(
        f"/api/trackers/{tracker_a}/activity-types/{custom_id}",
        json={"copy_previous_entry": False},
    )
    assert custom_patch.status_code == 200
    assert custom_patch.json()["copy_previous_entry"] is False


def test_builtin_core_field_collision_returns_422(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    types_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    assert types_res.status_code == 200
    sleep_id = next(t["id"] for t in types_res.json() if t["code"] == "sleep")
    formula_id = next(t["id"] for t in types_res.json() if t["code"] == "formula")

    res_sleep = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{sleep_id}",
        json={
            "field_schema": [
                {"key": "sleep_type", "label": "중복 키", "type": "text"},
            ]
        },
    )
    assert res_sleep.status_code == 422

    res_formula = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{formula_id}",
        json={
            "field_schema": [
                {"key": "amount_ml", "label": "중복 수유량", "type": "number"},
            ]
        },
    )
    assert res_formula.status_code == 422


def test_disabling_supports_timer_with_active_timer_returns_409_and_succeeds_after_stop(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    types_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    sleep_id = next(t["id"] for t in types_res.json() if t["code"] == "sleep")

    start_res = client.post(
        f"/api/trackers/{tracker_id}/timers/start",
        json={"activity_type_id": sleep_id, "details": {"sleep_type": "낮잠"}},
    )
    assert start_res.status_code == 201
    timer_id = start_res.json()["id"]

    # Attempting to turn off supports_timer while Active Timer is running -> 409 Conflict
    conflict_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{sleep_id}",
        json={"supports_timer": False},
    )
    assert conflict_res.status_code == 409

    # Stop timer, then turning off supports_timer succeeds
    stop_res = client.post(f"/api/trackers/{tracker_id}/timers/{timer_id}/stop")
    assert stop_res.status_code == 200

    ok_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{sleep_id}",
        json={"supports_timer": False},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["supports_timer"] is False


def test_deactivating_builtin_activity_excludes_new_entries_but_preserves_history_and_stats(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    types_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    formula_id = next(t["id"] for t in types_res.json() if t["code"] == "formula")

    entry_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": formula_id,
            "started_at": "2026-12-19T10:00:00+09:00",
            "ended_at": "2026-12-19T10:00:00+09:00",
            "details": {"amount_ml": 150},
        },
    )
    assert entry_res.status_code == 201

    # Deactivate formula for this Tracker
    deact_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{formula_id}",
        json={"is_active": False},
    )
    assert deact_res.status_code == 200
    assert deact_res.json()["is_active"] is False

    # Excluded from active lists, included with include_inactive=true
    active_list = client.get(f"/api/trackers/{tracker_id}/activity-types").json()
    assert all(t["id"] != formula_id for t in active_list)
    detail_list = client.get(f"/api/trackers/{tracker_id}").json()["activity_types"]
    assert all(t["id"] != formula_id for t in detail_list)
    full_list = client.get(
        f"/api/trackers/{tracker_id}/activity-types?include_inactive=true"
    ).json()
    assert any(t["id"] == formula_id and t["is_active"] is False for t in full_list)

    # New Entry creation is rejected with 422
    new_entry_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": formula_id,
            "started_at": "2026-12-19T12:00:00+09:00",
            "ended_at": "2026-12-19T12:00:00+09:00",
            "details": {"amount_ml": 120},
        },
    )
    assert new_entry_res.status_code == 422

    # Existing Entry timeline and stats are preserved
    entries = client.get(f"/api/trackers/{tracker_id}/entries").json()["items"]
    assert len(entries) == 1
    assert entries[0]["details"]["amount_ml"] == 150

    stats_res = client.get(
        f"/api/trackers/{tracker_id}/stats",
        params={"start_date": "2026-12-19", "end_date": "2026-12-19", "tz_offset_minutes": 540},
    )
    assert stats_res.status_code == 200
    assert stats_res.json()["kpi"]["total_formula_ml"] == 150


def test_merged_spec_validates_entries_presets_routine_rules_and_entry_names(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    types_res = client.get(f"/api/trackers/{tracker_id}/activity-types")
    sleep_id = next(t["id"] for t in types_res.json() if t["code"] == "sleep")
    formula_id = next(t["id"] for t in types_res.json() if t["code"] == "formula")

    patch_res = client.patch(
        f"/api/trackers/{tracker_id}/activity-types/{sleep_id}",
        json={
            "name": "아기 잠",
            "field_schema": [
                {
                    "key": "sleep_place",
                    "label": "수면 장소",
                    "type": "select",
                    "options": ["아기침대", "안아서"],
                },
                {"key": "room_temp", "label": "실내 온도", "type": "number", "unit": "℃"},
            ],
        },
    )
    assert patch_res.status_code == 200

    # Create Entry with core + extra fields
    create_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": sleep_id,
            "started_at": "2026-12-19T14:00:00+09:00",
            "ended_at": "2026-12-19T15:00:00+09:00",
            "details": {"sleep_type": "낮잠", "sleep_place": "아기침대", "room_temp": 22.5},
        },
    )
    assert create_res.status_code == 201
    entry_data = create_res.json()
    assert entry_data["activity_type_name"] == "아기 잠"
    assert entry_data["details"] == {
        "sleep_type": "낮잠",
        "sleep_place": "아기침대",
        "room_temp": 22.5,
    }

    # Update Entry with extra field
    update_res = client.patch(
        f"/api/trackers/{tracker_id}/entries/{entry_data['id']}",
        json={"details": {"sleep_type": "낮잠", "sleep_place": "안아서", "room_temp": 23}},
    )
    assert update_res.status_code == 200
    assert update_res.json()["activity_type_name"] == "아기 잠"
    assert update_res.json()["details"]["room_temp"] == 23

    # List Entries reflects overridden activity_type_name
    list_res = client.get(f"/api/trackers/{tracker_id}/entries")
    assert list_res.status_code == 200
    assert list_res.json()["items"][0]["activity_type_name"] == "아기 잠"

    # Unknown detail field still rejected
    bad_res = client.post(
        f"/api/trackers/{tracker_id}/entries",
        json={
            "activity_type_id": sleep_id,
            "started_at": "2026-12-19T16:00:00+09:00",
            "ended_at": "2026-12-19T16:30:00+09:00",
            "details": {"sleep_type": "낮잠", "unknown_extra": "bad"},
        },
    )
    assert bad_res.status_code == 422

    # Preset for extra number field on built-in Activity Type
    preset_res = client.post(
        f"/api/trackers/{tracker_id}/presets",
        json={"activity_type_id": sleep_id, "field_key": "room_temp", "value": "22.5"},
    )
    assert preset_res.status_code == 201
    assert preset_res.json()["value"] == "22.5"

    # Routine rule with core select filter on overridden built-in Activity Type
    rule_res = client.post(
        f"/api/trackers/{tracker_id}/routine-rules",
        json={
            "name": "낮잠 후 수유",
            "intent": "recommended",
            "rule_type": "elapsed_interval",
            "source_activity_type_ids": [sleep_id],
            "source_activity_filters": {str(sleep_id): {"sleep_type": ["낮잠"]}},
            "target_activity_type_ids": [formula_id],
            "anchor": "end_or_start",
            "min_minutes": 30,
        },
    )
    assert rule_res.status_code == 201


def test_ai_copy_reflects_overridden_names_and_extra_fields_for_babycare_and_workout(
    client: TestClient, db_session: Session
) -> None:
    tracker_id, owner, _editor, _viewer = _setup_tracker_with_roles(client, db_session)
    _login_as(client, db_session, owner)

    types_res = client.get(f"/api/trackers/{tracker_id}/activity-types").json()
    sleep_id = next(t["id"] for t in types_res if t["code"] == "sleep")
    formula_id = next(t["id"] for t in types_res if t["code"] == "formula")

    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{sleep_id}",
            json={
                "name": "아기 잠",
                "field_schema": [{"key": "sleep_place", "label": "수면 장소", "type": "text"}],
            },
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/trackers/{tracker_id}/activity-types/{formula_id}",
            json={
                "name": "특수분유",
                "field_schema": [{"key": "brand", "label": "분유 브랜드", "type": "text"}],
            },
        ).status_code
        == 200
    )

    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": sleep_id,
                "started_at": "2026-12-19T14:00:00+09:00",
                "ended_at": "2026-12-19T15:00:00+09:00",
                "memo": "푹 잠",
                "details": {"sleep_type": "낮잠", "sleep_place": "아기침대"},
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{tracker_id}/entries",
            json={
                "activity_type_id": formula_id,
                "started_at": "2026-12-19T16:00:00+09:00",
                "ended_at": "2026-12-19T16:00:00+09:00",
                "details": {"amount_ml": 160, "brand": "압타밀"},
            },
        ).status_code
        == 201
    )

    ai_res = client.get(
        f"/api/trackers/{tracker_id}/stats/ai-copy",
        params={"preset": "last_24h", "now_iso": "2026-12-19T18:00:00+09:00"},
    )
    assert ai_res.status_code == 200
    md = ai_res.json()["markdown"]
    assert "- 14:00 ~ 15:00 아기 잠 (낮잠, 1시간, 아기침대) — 푹 잠" in md
    assert "- 16:00 특수분유 160ml (압타밀)" in md

    # Workout tracker: override built-in benchmark + custom workout activity
    workout_tr = client.post("/api/trackers", json={"category": "workout", "name": "내 운동"})
    assert workout_tr.status_code == 201
    w_id = workout_tr.json()["id"]
    w_types = client.get(f"/api/trackers/{w_id}/activity-types").json()
    benchmark_id = next(t["id"] for t in w_types if t["code"] == "benchmark")

    assert (
        client.patch(
            f"/api/trackers/{w_id}/activity-types/{benchmark_id}",
            json={
                "name": "PR 측정",
                "field_schema": [{"key": "note", "label": "메모", "type": "text"}],
            },
        ).status_code
        == 200
    )
    bench_custom_res = client.post(
        f"/api/trackers/{w_id}/activity-types",
        json={
            "name": "벤치프레스",
            "supports_timer": True,
            "template_fields": {"sets": True},
            "field_schema": [{"key": "rpe", "label": "RPE", "type": "number"}],
        },
    )
    assert bench_custom_res.status_code == 201
    bench_custom_id = bench_custom_res.json()["id"]

    assert (
        client.post(
            f"/api/trackers/{w_id}/entries",
            json={
                "activity_type_id": benchmark_id,
                "started_at": "2026-12-19T10:00:00+09:00",
                "details": {
                    "exercise_name": "스쿼트",
                    "metric_value": 120,
                    "unit": "kg",
                    "note": "벨트 착용",
                },
            },
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/trackers/{w_id}/entries",
            json={
                "activity_type_id": bench_custom_id,
                "started_at": "2026-12-19T11:00:00+09:00",
                "ended_at": "2026-12-19T11:30:00+09:00",
                "details": {"sets": [{"weight_kg": 60, "reps": 10}], "rpe": 8},
            },
        ).status_code
        == 201
    )

    w_ai_res = client.get(
        f"/api/trackers/{w_id}/stats/ai-copy",
        params={"preset": "last_24h", "now_iso": "2026-12-19T18:00:00+09:00"},
    )
    assert w_ai_res.status_code == 200
    w_md = w_ai_res.json()["markdown"]
    assert "PR 측정 — 스쿼트 (120kg, 벨트 착용)" in w_md
    assert "벤치프레스" in w_md


def test_migration_adds_core_field_options_to_tracker_activity_overrides(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "migrate_0029.db"
    alembic_cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    alembic_cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    alembic_cfg.set_main_option("sqlalchemy.url", f"sqlite:///{db_file}")

    command.upgrade(alembic_cfg, "head")
    engine = create_engine(f"sqlite:///{db_file}")
    try:
        inspector = inspect(engine)
        cols = {col["name"] for col in inspector.get_columns("tracker_activity_overrides")}
        assert "core_field_options" in cols

        command.downgrade(alembic_cfg, "0028_oauth_2_1_tables")
        inspector_down = inspect(engine)
        cols_down = {col["name"] for col in inspector_down.get_columns("tracker_activity_overrides")}
        assert "core_field_options" not in cols_down

        command.upgrade(alembic_cfg, "head")
    finally:
        engine.dispose()


def test_patch_alcohol_core_field_options_normalization_rbac_and_isolation(
    client: TestClient, db_session: Session
) -> None:
    from tests.test_custom_activity_types import _make_member

    owner = _make_member(db_session, "diet_owner@family.org", "오너")
    editor = _make_member(db_session, "diet_editor@family.org", "에디터")
    viewer = _make_member(db_session, "diet_viewer@family.org", "뷰어")
    _login_as(client, db_session, owner)

    tr_a = client.post("/api/trackers", json={"category": "diet", "name": "내 식단"}).json()["id"]
    tr_b = client.post("/api/trackers", json={"category": "diet", "name": "가족 식단"}).json()["id"]
    client.post(f"/api/trackers/{tr_a}/members", json={"member_id": editor.id, "role": "Editor"})
    client.post(f"/api/trackers/{tr_a}/members", json={"member_id": viewer.id, "role": "Viewer"})

    types_a = client.get(f"/api/trackers/{tr_a}/activity-types").json()
    alcohol = next(t for t in types_a if t["code"] == "alcohol")
    assert alcohol.get("core_field_options") is None
    alcohol_id = alcohol["id"]

    # Viewer is forbidden
    _login_as(client, db_session, viewer)
    assert (
        client.patch(
            f"/api/trackers/{tr_a}/activity-types/{alcohol_id}",
            json={"core_field_options": {"drink_type": ["하이볼"]}},
        ).status_code
        == 403
    )

    # Editor can update with trimming, deduplication, and blank removal
    _login_as(client, db_session, editor)
    res = client.patch(
        f"/api/trackers/{tr_a}/activity-types/{alcohol_id}",
        json={"core_field_options": {"drink_type": [" 소주 ", "맥주", "하이볼", "소주", "  ", ""]}},
    )
    assert res.status_code == 200
    assert res.json()["core_field_options"] == {"drink_type": ["소주", "맥주", "하이볼"]}

    # Tracker B remains unaffected (null)
    _login_as(client, db_session, owner)
    types_b = client.get(f"/api/trackers/{tr_b}/activity-types").json()
    alcohol_b = next(t for t in types_b if t["code"] == "alcohol")
    assert alcohol_b["core_field_options"] is None

    # Empty list [] is allowed
    empty_res = client.patch(
        f"/api/trackers/{tr_a}/activity-types/{alcohol_id}",
        json={"core_field_options": {"drink_type": []}},
    )
    assert empty_res.status_code == 200
    assert empty_res.json()["core_field_options"] == {"drink_type": []}

    # Resetting to null restores unset state
    reset_res = client.patch(
        f"/api/trackers/{tr_a}/activity-types/{alcohol_id}",
        json={"core_field_options": None},
    )
    assert reset_res.status_code == 200
    assert reset_res.json()["core_field_options"] is None

    # Non-overridable core field key is rejected with 422
    bad_key_res = client.patch(
        f"/api/trackers/{tr_a}/activity-types/{alcohol_id}",
        json={"core_field_options": {"amount": ["1잔"]}},
    )
    assert bad_key_res.status_code == 422

    # Custom activity type rejects core_field_options with 422
    custom_res = client.post(
        f"/api/trackers/{tr_a}/activity-types",
        json={"name": "커스텀", "supports_timer": False, "field_schema": []},
    )
    custom_id = custom_res.json()["id"]
    bad_custom_res = client.patch(
        f"/api/trackers/{tr_a}/activity-types/{custom_id}",
        json={"core_field_options": {"drink_type": ["소주"]}},
    )
    assert bad_custom_res.status_code == 422

