import json
from datetime import UTC, date, datetime, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.api_keys import create_member_api_key, revoke_api_key
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import (
    ActivityType,
    Entry,
    Member,
    RoutineRule,
    Tracker,
    TrackerCategory,
    TrackerMembership,
    TrackerNotice,
    TrackerRole,
)


def _make_spa_dist(tmp_path: Path) -> Path:
    dist_dir = tmp_path / "dist"
    dist_dir.mkdir(parents=True, exist_ok=True)
    (dist_dir / "index.html").write_text("<html><body>FamilyTime SPA</body></html>", encoding="utf-8")
    return dist_dir


def _create_mcp_test_client(
    db_session: Session,
    tmp_path: Path,
    *,
    with_spa: bool = False,
    rate_limit_max: int = 20,
    rate_limit_window: int = 60,
) -> TestClient:
    dist_dir = _make_spa_dist(tmp_path) if with_spa else tmp_path / "dist-not-built"
    settings = Settings(
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=dist_dir,
        log_dir=tmp_path / "logs",
        logging_config_path=tmp_path / "logging_config.json",
        auth_rate_limit_max_requests=rate_limit_max,
        auth_rate_limit_window_seconds=rate_limit_window,
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, base_url="https://testserver")


def _mcp_initialize_payload(request_id: int = 1) -> dict:
    return {
        "jsonrpc": "2.0",
        "id": request_id,
        "method": "initialize",
        "params": {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "pytest-mcp", "version": "1.0.0"},
        },
    }


def _mcp_headers(raw_key: str, session_id: str | None = None) -> dict[str, str]:
    headers = {
        "Authorization": f"Bearer {raw_key}",
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    if session_id is not None:
        headers["Mcp-Session-Id"] = session_id
    return headers


def test_mcp_requires_bearer_auth_and_logs_failures(
    db_session: Session, tmp_path: Path
) -> None:
    member = Member(email="mom@family.org", display_name="엄마", is_active=True)
    db_session.add(member)
    db_session.commit()
    api_key, raw_key = create_member_api_key(db_session, member, "Antigravity")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        # Missing Authorization header -> 401
        r_missing = client.post("/mcp", json=_mcp_initialize_payload())
        assert r_missing.status_code == 401
        assert r_missing.headers.get("X-Request-ID")

        # Invalid Bearer token -> 401
        r_invalid = client.post(
            "/mcp",
            headers=_mcp_headers("ft_invalid_token_1234567890"),
            json=_mcp_initialize_payload(),
        )
        assert r_invalid.status_code == 401

        # Revoked key -> 401
        revoke_api_key(db_session, api_key)
        r_revoked = client.post(
            "/mcp",
            headers=_mcp_headers(raw_key),
            json=_mcp_initialize_payload(),
        )
        assert r_revoked.status_code == 401

        # Inactive member's active key -> 401
        _, raw_key2 = create_member_api_key(db_session, member, "Second")
        member.is_active = False
        db_session.commit()
        r_inactive = client.post(
            "/mcp",
            headers=_mcp_headers(raw_key2),
            json=_mcp_initialize_payload(),
        )
        assert r_inactive.status_code == 401

    # Structured request logging recorded the 401 responses on /mcp
    log_file = tmp_path / "logs" / "app.log"
    assert log_file.is_file()
    entries = [json.loads(line) for line in log_file.read_text(encoding="utf-8").splitlines() if line]
    mcp_warnings = [e for e in entries if e.get("path") == "/mcp" and e.get("status_code") == 401]
    assert len(mcp_warnings) >= 4


def test_mcp_auth_failure_rate_limit_and_spa_exclusion(
    db_session: Session, tmp_path: Path
) -> None:
    member = Member(email="dad@family.org", display_name="아빠", is_active=True)
    db_session.add(member)
    db_session.commit()
    api_key, raw_key = create_member_api_key(db_session, member, "Antigravity")

    with _create_mcp_test_client(
        db_session, tmp_path, with_spa=True, rate_limit_max=2, rate_limit_window=60
    ) as client:
        # SPA fallback must not intercept /mcp or /mcp/unknown
        spa_root = client.get("/")
        assert spa_root.status_code == 200
        assert "FamilyTime SPA" in spa_root.text

        unknown_sub = client.get("/mcp/unknown")
        assert unknown_sub.status_code == 404
        assert "FamilyTime SPA" not in unknown_sub.text

        # First 2 failed /mcp auth attempts -> 401
        for _ in range(2):
            res = client.post("/mcp", headers=_mcp_headers("ft_wrong"), json=_mcp_initialize_payload())
            assert res.status_code == 401

        # 3rd failed attempt -> 429 Too Many Requests with Retry-After
        limited = client.post("/mcp", headers=_mcp_headers("ft_wrong"), json=_mcp_initialize_payload())
        assert limited.status_code == 429
        assert limited.headers.get("Retry-After") == "60"

    # Valid key in fresh client initializes Streamable HTTP session and updates last_used_at
    assert api_key.last_used_at is None
    with _create_mcp_test_client(db_session, tmp_path, with_spa=True) as client:
        init_res = client.post("/mcp", headers=_mcp_headers(raw_key), json=_mcp_initialize_payload())
        assert init_res.status_code == 200
        assert "FamilyTime SPA" not in init_res.text
        assert init_res.headers.get("Mcp-Session-Id")
        body = init_res.json()
        assert body["result"]["serverInfo"]["name"] == "FamilyTime"

    db_session.refresh(api_key)
    assert api_key.last_used_at is not None


def _initialize_mcp_session(client: TestClient, raw_key: str) -> str:
    init_res = client.post("/mcp", headers=_mcp_headers(raw_key), json=_mcp_initialize_payload())
    assert init_res.status_code == 200
    session_id = init_res.headers["Mcp-Session-Id"]
    ack = client.post(
        "/mcp",
        headers=_mcp_headers(raw_key, session_id=session_id),
        json={"jsonrpc": "2.0", "method": "notifications/initialized"},
    )
    assert ack.status_code == 202
    return session_id


def _call_mcp_tool(
    client: TestClient,
    raw_key: str,
    session_id: str,
    name: str,
    arguments: dict | None = None,
    request_id: int = 2,
) -> dict:
    res = client.post(
        "/mcp",
        headers=_mcp_headers(raw_key, session_id=session_id),
        json={
            "jsonrpc": "2.0",
            "id": request_id,
            "method": "tools/call",
            "params": {"name": name, "arguments": arguments or {}},
        },
    )
    assert res.status_code == 200
    return res.json()["result"]


def test_mcp_list_trackers_returns_only_accessible_trackers(
    db_session: Session, tmp_path: Path
) -> None:
    mom = Member(email="mom@family.org", display_name="엄마", is_active=True)
    dad = Member(email="dad@family.org", display_name="아빠", is_active=True)
    db_session.add_all([mom, dad])
    db_session.flush()

    t_baby = Tracker(
        category=TrackerCategory.BABYCARE.value,
        name="장현 육아",
        birth_date=date(2025, 1, 15),
    )
    t_diet = Tracker(category=TrackerCategory.DIET.value, name="엄마 식단")
    t_private = Tracker(category=TrackerCategory.WORKOUT.value, name="아빠 운동")
    db_session.add_all([t_baby, t_diet, t_private])
    db_session.flush()

    db_session.add_all(
        [
            TrackerMembership(tracker_id=t_baby.id, member_id=mom.id, role=TrackerRole.OWNER.value),
            TrackerMembership(tracker_id=t_diet.id, member_id=mom.id, role=TrackerRole.VIEWER.value),
            TrackerMembership(
                tracker_id=t_private.id, member_id=dad.id, role=TrackerRole.OWNER.value
            ),
        ]
    )
    db_session.commit()
    _, mom_key = create_member_api_key(db_session, mom, "Mom MCP")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        session_id = _initialize_mcp_session(client, mom_key)

        tools_res = client.post(
            "/mcp",
            headers=_mcp_headers(mom_key, session_id=session_id),
            json={"jsonrpc": "2.0", "id": 10, "method": "tools/list"},
        )
        assert tools_res.status_code == 200
        tools = tools_res.json()["result"]["tools"]
        list_tool = next((t for t in tools if t["name"] == "list_trackers"), None)
        assert list_tool is not None
        assert list_tool["annotations"]["readOnlyHint"] is True

        result = _call_mcp_tool(client, mom_key, session_id, "list_trackers")
        assert result["isError"] is False
        payload = json.loads(result["content"][0]["text"])
        trackers = payload["trackers"]
        assert [t["id"] for t in trackers] == [t_baby.id, t_diet.id]
        assert trackers[0]["name"] == "장현 육아"
        assert trackers[0]["category"] == "babycare"
        assert trackers[0]["role"] == "Owner"
        assert trackers[0]["birth_date"] == "2025-01-15"
        assert trackers[1]["name"] == "엄마 식단"
        assert trackers[1]["category"] == "diet"
        assert trackers[1]["role"] == "Viewer"
        assert trackers[1]["birth_date"] is None


def test_mcp_get_tracker_detail_returns_context_and_blocks_unauthorized(
    db_session: Session, tmp_path: Path
) -> None:
    mom = Member(email="mom@family.org", display_name="엄마", is_active=True)
    dad = Member(email="dad@family.org", display_name="아빠", is_active=True)
    db_session.add_all([mom, dad])
    db_session.flush()

    t_baby = Tracker(
        category=TrackerCategory.BABYCARE.value,
        name="장현 육아",
        birth_date=date(2025, 1, 15),
    )
    t_private = Tracker(category=TrackerCategory.WORKOUT.value, name="아빠 비밀 운동")
    db_session.add_all([t_baby, t_private])
    db_session.flush()

    db_session.add_all(
        [
            TrackerMembership(tracker_id=t_baby.id, member_id=mom.id, role=TrackerRole.EDITOR.value),
            TrackerMembership(
                tracker_id=t_private.id, member_id=dad.id, role=TrackerRole.OWNER.value
            ),
        ]
    )
    custom_active = ActivityType(
        tracker_id=t_baby.id,
        category=TrackerCategory.BABYCARE.value,
        code="custom_probiotics",
        name="프로바이오틱스",
        source_type="custom",
        supports_timer=False,
        is_active=True,
        display_order=100,
    )
    custom_inactive = ActivityType(
        tracker_id=t_baby.id,
        category=TrackerCategory.BABYCARE.value,
        code="custom_inactive",
        name="비활성 항목",
        source_type="custom",
        supports_timer=False,
        is_active=False,
        display_order=101,
    )
    notice = TrackerNotice(
        tracker_id=t_baby.id,
        content="분유 160ml",
        level="warn",
        display_order=0,
        created_by=mom.id,
        updated_by=mom.id,
    )
    db_session.add_all([custom_active, custom_inactive, notice])
    db_session.flush()

    rule = RoutineRule(
        tracker_id=t_baby.id,
        name="수유 간격",
        intent="recommended",
        rule_type="elapsed_interval",
        source_activity_type_ids=[custom_active.id],
        source_activity_filters={},
        target_activity_type_ids=[],
        target_activity_filters={},
        anchor="start",
        min_minutes=120,
        max_minutes=240,
        is_enabled=True,
        display_order=0,
        created_by=mom.id,
        updated_by=mom.id,
    )
    db_session.add(rule)
    db_session.commit()
    _, mom_key = create_member_api_key(db_session, mom, "Mom MCP")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        session_id = _initialize_mcp_session(client, mom_key)

        detail_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_detail",
            arguments={"tracker_id": t_baby.id},
            request_id=20,
        )
        assert detail_res["isError"] is False
        detail = json.loads(detail_res["content"][0]["text"])
        assert detail["id"] == t_baby.id
        assert detail["name"] == "장현 육아"
        assert detail["category"] == "babycare"
        assert detail["role"] == "Editor"
        assert detail["birth_date"] == "2025-01-15"

        at_names = [at["name"] for at in detail["activity_types"]]
        assert "프로바이오틱스" in at_names
        assert "비활성 항목" not in at_names
        assert any(at["source_type"] == "built-in" for at in detail["activity_types"])

        assert len(detail["notices"]) == 1
        assert detail["notices"][0]["content"] == "분유 160ml"
        assert detail["notices"][0]["level"] == "warn"

        assert len(detail["routine_rules"]) == 1
        assert detail["routine_rules"][0]["name"] == "수유 간격"
        assert detail["routine_rules"][0]["rule_type"] == "elapsed_interval"

        # Private tracker and non-existent tracker return tool error without leaking details
        for forbidden_id in (t_private.id, 999999):
            err_res = _call_mcp_tool(
                client,
                mom_key,
                session_id,
                "get_tracker_detail",
                arguments={"tracker_id": forbidden_id},
                request_id=21,
            )
            assert err_res["isError"] is True
            err_text = err_res["content"][0]["text"]
            assert "아빠 비밀 운동" not in err_text


def _seed_mcp_four_category_context(
    db_session: Session,
) -> tuple[Member, Member, dict[str, Tracker], ActivityType]:
    mom = Member(email="mom@family.org", display_name="엄마", is_active=True)
    dad = Member(email="dad@family.org", display_name="아빠", is_active=True)
    db_session.add_all([mom, dad])
    db_session.flush()

    trackers = {
        "babycare": Tracker(
            category=TrackerCategory.BABYCARE.value,
            name="장현 육아",
            birth_date=date(2025, 1, 15),
        ),
        "diet": Tracker(category=TrackerCategory.DIET.value, name="엄마 식단"),
        "workout": Tracker(category=TrackerCategory.WORKOUT.value, name="엄마 운동"),
        "general": Tracker(category=TrackerCategory.GENERAL.value, name="가족 일상"),
        "private": Tracker(category=TrackerCategory.WORKOUT.value, name="아빠 비공개"),
    }
    db_session.add_all(list(trackers.values()))
    db_session.flush()
    db_session.add_all(
        [
            TrackerMembership(
                tracker_id=trackers["babycare"].id,
                member_id=mom.id,
                role=TrackerRole.OWNER.value,
            ),
            TrackerMembership(
                tracker_id=trackers["diet"].id,
                member_id=mom.id,
                role=TrackerRole.VIEWER.value,
            ),
            TrackerMembership(
                tracker_id=trackers["workout"].id,
                member_id=mom.id,
                role=TrackerRole.EDITOR.value,
            ),
            TrackerMembership(
                tracker_id=trackers["general"].id,
                member_id=mom.id,
                role=TrackerRole.VIEWER.value,
            ),
            TrackerMembership(
                tracker_id=trackers["private"].id,
                member_id=dad.id,
                role=TrackerRole.OWNER.value,
            ),
        ]
    )
    general_at = ActivityType(
        tracker_id=trackers["general"].id,
        category=TrackerCategory.GENERAL.value,
        code="reading",
        name="독서",
        source_type="custom",
        supports_timer=True,
        is_active=True,
        display_order=10,
    )
    db_session.add(general_at)
    db_session.commit()
    return mom, dad, trackers, general_at


def _builtin_activity(db_session: Session, category: str, code: str) -> ActivityType:
    at = db_session.scalar(
        select(ActivityType).where(
            ActivityType.tracker_id.is_(None),
            ActivityType.category == category,
            ActivityType.code == code,
        )
    )
    assert at is not None
    return at


def _custom_workout_activity(
    db_session: Session,
    tracker_id: int,
    code: str,
    name: str,
    *,
    template_fields: dict[str, bool] | None = None,
) -> ActivityType:
    at = ActivityType(
        tracker_id=tracker_id,
        category=TrackerCategory.WORKOUT.value,
        code=code,
        name=name,
        source_type="custom",
        supports_timer=True,
        is_active=True,
        display_order=10,
        template_fields=template_fields,
    )
    db_session.add(at)
    db_session.commit()
    db_session.refresh(at)
    return at


def test_mcp_list_entries_filters_paginates_and_enforces_access(
    db_session: Session, tmp_path: Path
) -> None:
    mom, _, trackers, general_at = _seed_mcp_four_category_context(db_session)
    meal_at = _builtin_activity(db_session, "diet", "meal")
    snack_at = _builtin_activity(db_session, "diet", "snack")
    squat_at = _custom_workout_activity(
        db_session, trackers["workout"].id, "strength", "스쿼트", template_fields={"sets": True}
    )
    formula_at = _builtin_activity(db_session, "babycare", "formula")

    # Diet entries: 2026-12-01 (KST) and 2026-12-02 (KST), plus 1 soft-deleted
    db_session.add_all(
        [
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=meal_at.id,
                started_at=datetime(2026, 12, 1, 3, 0, tzinfo=UTC),  # 12:00 KST
                ended_at=datetime(2026, 12, 1, 3, 0, tzinfo=UTC),
                details={"meal_type": "점심", "calories_kcal": 650},
                memo="닭가슴살 샐러드",
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=snack_at.id,
                started_at=datetime(2026, 12, 2, 1, 0, tzinfo=UTC),  # 10:00 KST
                ended_at=datetime(2026, 12, 2, 1, 0, tzinfo=UTC),
                details={"menu": "아몬드"},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=meal_at.id,
                started_at=datetime(2026, 12, 2, 9, 0, tzinfo=UTC),  # 18:00 KST
                ended_at=datetime(2026, 12, 2, 9, 0, tzinfo=UTC),
                details={"meal_type": "저녁", "calories_kcal": 700},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=meal_at.id,
                started_at=datetime(2026, 12, 2, 10, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 10, 0, tzinfo=UTC),
                details={"meal_type": "간식"},
                deleted_at=datetime(2026, 12, 2, 11, 0, tzinfo=UTC),
                deleted_by=mom.id,
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["workout"].id,
                activity_type_id=squat_at.id,
                started_at=datetime(2026, 12, 2, 5, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 6, 0, tzinfo=UTC),
                details={"sets": [{"weight_kg": 80, "reps": 8}]},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["babycare"].id,
                activity_type_id=formula_at.id,
                started_at=datetime(2026, 12, 2, 4, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 4, 0, tzinfo=UTC),
                details={"amount_ml": 160},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["general"].id,
                activity_type_id=general_at.id,
                started_at=datetime(2026, 12, 2, 12, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 12, 30, tzinfo=UTC),
                details={},
                created_by=mom.id,
                updated_by=mom.id,
            ),
        ]
    )
    db_session.commit()
    _, mom_key = create_member_api_key(db_session, mom, "Mom MCP")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        session_id = _initialize_mcp_session(client, mom_key)

        # Pagination across non-deleted diet entries
        page1_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "list_entries",
            arguments={"tracker_id": trackers["diet"].id, "limit": 2},
            request_id=30,
        )
        assert page1_res["isError"] is False
        page1 = json.loads(page1_res["content"][0]["text"])
        assert len(page1["items"]) == 2
        assert page1["has_more"] is True
        assert page1["next_cursor"] is not None

        page2_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "list_entries",
            arguments={
                "tracker_id": trackers["diet"].id,
                "limit": 2,
                "cursor": page1["next_cursor"],
            },
            request_id=31,
        )
        assert page2_res["isError"] is False
        page2 = json.loads(page2_res["content"][0]["text"])
        assert len(page2["items"]) == 1
        assert page2["has_more"] is False
        assert page2["items"][0]["memo"] == "닭가슴살 샐러드"

        # Filter by date range and activity_type_code
        filtered_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "list_entries",
            arguments={
                "tracker_id": trackers["diet"].id,
                "start_date": "2026-12-02",
                "end_date": "2026-12-02",
                "activity_type_code": "snack",
                "time_zone": "Asia/Seoul",
            },
            request_id=32,
        )
        assert filtered_res["isError"] is False
        filtered = json.loads(filtered_res["content"][0]["text"])
        assert [item["activity_type_code"] for item in filtered["items"]] == ["snack"]

        # Works for workout, babycare, general trackers as well
        for key in ("workout", "babycare", "general"):
            res = _call_mcp_tool(
                client,
                mom_key,
                session_id,
                "list_entries",
                arguments={"tracker_id": trackers[key].id},
                request_id=33,
            )
            assert res["isError"] is False
            assert len(json.loads(res["content"][0]["text"])["items"]) == 1

        # Rejects private tracker, invalid date range, and invalid time_zone
        for bad_args in (
            {"tracker_id": trackers["private"].id},
            {"tracker_id": trackers["diet"].id, "start_date": "2026-12-05", "end_date": "2026-12-01"},
            {"tracker_id": trackers["diet"].id, "start_date": "2026-12-01", "time_zone": "Invalid/Zone"},
        ):
            err_res = _call_mcp_tool(
                client,
                mom_key,
                session_id,
                "list_entries",
                arguments=bad_args,
                request_id=34,
            )
            assert err_res["isError"] is True


def test_mcp_list_active_timers_returns_running_timers_and_enforces_access(
    db_session: Session, tmp_path: Path
) -> None:
    mom, _, trackers, _ = _seed_mcp_four_category_context(db_session)
    sleep_at = _builtin_activity(db_session, "babycare", "sleep")
    run_at = _custom_workout_activity(db_session, trackers["workout"].id, "running", "러닝")

    db_session.add_all(
        [
            # Running active timer
            Entry(
                tracker_id=trackers["babycare"].id,
                activity_type_id=sleep_at.id,
                started_at=datetime(2026, 12, 2, 13, 0, tzinfo=UTC),
                ended_at=None,
                details={"sleep_type": "밤잠"},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Completed entry (must not appear)
            Entry(
                tracker_id=trackers["workout"].id,
                activity_type_id=run_at.id,
                started_at=datetime(2026, 12, 2, 10, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 10, 30, tzinfo=UTC),
                details={},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Cancelled active timer (must not appear)
            Entry(
                tracker_id=trackers["workout"].id,
                activity_type_id=run_at.id,
                started_at=datetime(2026, 12, 2, 11, 0, tzinfo=UTC),
                ended_at=None,
                deleted_at=datetime(2026, 12, 2, 11, 5, tzinfo=UTC),
                deleted_by=mom.id,
                details={},
                created_by=mom.id,
                updated_by=mom.id,
            ),
        ]
    )
    db_session.commit()
    _, mom_key = create_member_api_key(db_session, mom, "Mom MCP")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        session_id = _initialize_mcp_session(client, mom_key)

        baby_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "list_active_timers",
            arguments={"tracker_id": trackers["babycare"].id},
            request_id=40,
        )
        assert baby_res["isError"] is False
        baby_timers = json.loads(baby_res["content"][0]["text"])["timers"]
        assert len(baby_timers) == 1
        assert baby_timers[0]["activity_type_code"] == "sleep"
        assert baby_timers[0]["ended_at"] is None

        workout_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "list_active_timers",
            arguments={"tracker_id": trackers["workout"].id},
            request_id=41,
        )
        assert workout_res["isError"] is False
        assert json.loads(workout_res["content"][0]["text"])["timers"] == []

        err_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "list_active_timers",
            arguments={"tracker_id": trackers["private"].id},
            request_id=42,
        )
        assert err_res["isError"] is True


def test_mcp_get_tracker_stats_supports_all_categories_and_validates_inputs(
    db_session: Session, tmp_path: Path
) -> None:
    mom, _, trackers, general_at = _seed_mcp_four_category_context(db_session)
    meal_at = _builtin_activity(db_session, "diet", "meal")
    snack_at = _builtin_activity(db_session, "diet", "snack")
    diet_sleep_at = _builtin_activity(db_session, "diet", "sleep")
    squat_at = _custom_workout_activity(
        db_session, trackers["workout"].id, "strength", "스쿼트", template_fields={"sets": True}
    )
    formula_at = _builtin_activity(db_session, "babycare", "formula")

    db_session.add_all(
        [
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=meal_at.id,
                started_at=datetime(2026, 12, 2, 3, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 3, 0, tzinfo=UTC),
                details={"meal_type": "점심", "calories_kcal": 650},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=snack_at.id,
                started_at=datetime(2026, 12, 2, 4, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 4, 0, tzinfo=UTC),
                details={"menu": "견과류"},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Overnight night sleep: 2026-12-01 23:00 KST ~ 2026-12-02 06:30 KST
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=diet_sleep_at.id,
                started_at=datetime(2026, 12, 1, 14, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 1, 21, 30, tzinfo=UTC),
                details={"sleep_type": "밤잠"},
                memo="숙면",
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Nap: 2026-12-02 13:00 KST ~ 2026-12-02 13:45 KST
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=diet_sleep_at.id,
                started_at=datetime(2026, 12, 2, 4, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 4, 45, tzinfo=UTC),
                details={"sleep_type": "낮잠"},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["workout"].id,
                activity_type_id=squat_at.id,
                started_at=datetime(2026, 12, 2, 5, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 6, 0, tzinfo=UTC),
                details={
                    "sets": [{"weight_kg": 80, "reps": 10}],
                },
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["babycare"].id,
                activity_type_id=formula_at.id,
                started_at=datetime(2026, 12, 2, 6, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 6, 0, tzinfo=UTC),
                details={"amount_ml": 180},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["general"].id,
                activity_type_id=general_at.id,
                started_at=datetime(2026, 12, 2, 12, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 12, 45, tzinfo=UTC),
                details={},
                created_by=mom.id,
                updated_by=mom.id,
            ),
        ]
    )
    db_session.commit()
    _, mom_key = create_member_api_key(db_session, mom, "Mom MCP")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        session_id = _initialize_mcp_session(client, mom_key)

        diet_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_stats",
            arguments={
                "tracker_id": trackers["diet"].id,
                "start_date": "2026-12-01",
                "end_date": "2026-12-02",
                "time_zone": "Asia/Seoul",
            },
            request_id=50,
        )
        assert diet_res["isError"] is False
        diet_stats = json.loads(diet_res["content"][0]["text"])
        assert diet_stats["category"] == "diet"
        assert diet_stats["diet"]["kpi"]["total_meals"] == 1
        assert diet_stats["diet"]["kpi"]["total_snacks"] == 1
        assert diet_stats["diet"]["kpi"]["total_calories_kcal"] == 650
        assert diet_stats["diet"]["kpi"]["total_night_sleep_minutes"] == 450
        assert diet_stats["diet"]["kpi"]["total_nap_sleep_minutes"] == 45
        assert diet_stats["diet"]["kpi"]["total_sleep_minutes"] == 495
        assert diet_stats["diet"]["kpi"]["sleep_days"] == 2
        assert diet_stats["diet"]["kpi"]["avg_daily_sleep_minutes"] == 248
        assert diet_stats["diet"]["kpi"]["avg_night_bedtime"] == "23:00"
        assert diet_stats["diet"]["kpi"]["avg_night_waketime"] == "06:30"
        diet_by_date = {d["date"]: d for d in diet_stats["diet"]["daily"]}
        assert diet_by_date["2026-12-01"]["night_sleep_minutes"] == 60
        assert diet_by_date["2026-12-01"]["nap_sleep_minutes"] == 0
        assert diet_by_date["2026-12-01"]["sleep_segments"] == [
            {
                "sleep_type": "밤잠",
                "name": "수면",
                "start_minute": 1380,
                "end_minute": 1440,
                "duration_minutes": 60,
                "memo": "숙면",
            }
        ]
        assert diet_by_date["2026-12-02"]["night_sleep_minutes"] == 390
        assert diet_by_date["2026-12-02"]["nap_sleep_minutes"] == 45
        assert diet_by_date["2026-12-02"]["sleep_segments"] == [
            {
                "sleep_type": "밤잠",
                "name": "수면",
                "start_minute": 0,
                "end_minute": 390,
                "duration_minutes": 390,
                "memo": "숙면",
            },
            {
                "sleep_type": "낮잠",
                "name": "수면",
                "start_minute": 780,
                "end_minute": 825,
                "duration_minutes": 45,
                "memo": None,
            },
        ]

        workout_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_stats",
            arguments={
                "tracker_id": trackers["workout"].id,
                "start_date": "2026-12-02",
                "end_date": "2026-12-02",
                "time_zone": "Asia/Seoul",
            },
            request_id=51,
        )
        assert workout_res["isError"] is False
        workout_stats = json.loads(workout_res["content"][0]["text"])
        assert workout_stats["category"] == "workout"
        assert workout_stats["workout"]["kpi"]["total_workouts"] == 1
        assert workout_stats["workout"]["kpi"]["total_volume_kg"] == 800.0

        baby_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_stats",
            arguments={
                "tracker_id": trackers["babycare"].id,
                "start_date": "2026-12-02",
                "end_date": "2026-12-02",
            },
            request_id=52,
        )
        assert baby_res["isError"] is False
        assert json.loads(baby_res["content"][0]["text"])["kpi"]["total_formula_ml"] == 180

        gen_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_stats",
            arguments={
                "tracker_id": trackers["general"].id,
                "start_date": "2026-12-02",
                "end_date": "2026-12-02",
            },
            request_id=53,
        )
        assert gen_res["isError"] is False
        assert json.loads(gen_res["content"][0]["text"])["general"]["kpi"]["total_duration_minutes"] == 45

        # Unauthorized & invalid inputs
        for bad_args in (
            {"tracker_id": trackers["private"].id},
            {"tracker_id": trackers["diet"].id, "days": 0},
            {"tracker_id": trackers["diet"].id, "start_date": "2026-12-05", "end_date": "2026-12-01"},
            {"tracker_id": trackers["diet"].id, "time_zone": "Invalid/Zone"},
        ):
            err_res = _call_mcp_tool(
                client,
                mom_key,
                session_id,
                "get_tracker_stats",
                arguments=bad_args,
                request_id=54,
            )
            assert err_res["isError"] is True


def test_mcp_get_tracker_ai_copy_supports_presets_custom_and_validates_inputs(
    db_session: Session, tmp_path: Path
) -> None:
    mom, _, trackers, general_at = _seed_mcp_four_category_context(db_session)
    meal_at = _builtin_activity(db_session, "diet", "meal")
    lat_at = _custom_workout_activity(
        db_session, trackers["workout"].id, "lat_pulldown", "렛풀다운", template_fields={"sets": True}
    )
    formula_at = _builtin_activity(db_session, "babycare", "formula")

    db_session.add_all(
        [
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=meal_at.id,
                started_at=datetime(2026, 12, 2, 3, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 3, 0, tzinfo=UTC),
                details={"meal_type": "점심", "calories_kcal": 600},
                memo="연어 포케",
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["workout"].id,
                activity_type_id=lat_at.id,
                started_at=datetime(2026, 12, 2, 5, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 5, 40, tzinfo=UTC),
                details={
                    "sets": [{"weight_kg": 50, "reps": 12}],
                },
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["babycare"].id,
                activity_type_id=formula_at.id,
                started_at=datetime(2026, 12, 2, 6, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 6, 0, tzinfo=UTC),
                details={"amount_ml": 160},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            Entry(
                tracker_id=trackers["general"].id,
                activity_type_id=general_at.id,
                started_at=datetime(2026, 12, 2, 12, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 2, 12, 30, tzinfo=UTC),
                details={},
                created_by=mom.id,
                updated_by=mom.id,
            ),
        ]
    )
    db_session.commit()
    _, mom_key = create_member_api_key(db_session, mom, "Mom MCP")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        session_id = _initialize_mcp_session(client, mom_key)

        # Custom range on diet tracker
        diet_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_ai_copy",
            arguments={
                "tracker_id": trackers["diet"].id,
                "preset": "custom",
                "start_date": "2026-12-02",
                "end_date": "2026-12-02",
                "time_zone": "Asia/Seoul",
            },
            request_id=60,
        )
        assert diet_res["isError"] is False
        diet_copy = json.loads(diet_res["content"][0]["text"])
        assert diet_copy["preset"] == "custom"
        assert "엄마 식단" in diet_copy["markdown"]
        assert "연어 포케" in diet_copy["markdown"]

        # get_tracker_detail on diet tracker includes built-in sleep and sleep window fields
        diet_detail_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_detail",
            arguments={"tracker_id": trackers["diet"].id},
            request_id=61,
        )
        assert diet_detail_res["isError"] is False
        diet_detail = json.loads(diet_detail_res["content"][0]["text"])
        assert diet_detail["category"] == "diet"
        assert diet_detail["night_sleep_start"] == "21:00"
        assert diet_detail["night_sleep_end"] == "06:00"
        diet_sleep = next(
            (at for at in diet_detail["activity_types"] if at["code"] == "sleep"), None
        )
        assert diet_sleep is not None
        assert diet_sleep["name"] == "수면"
        assert diet_sleep["source_type"] == "built-in"
        assert diet_sleep["supports_timer"] is True

        # Preset last_24h on workout, babycare, general
        for key, expected_text in (
            ("workout", "렛풀다운"),
            ("babycare", "장현 육아"),
            ("general", "독서"),
        ):
            res = _call_mcp_tool(
                client,
                mom_key,
                session_id,
                "get_tracker_ai_copy",
                arguments={
                    "tracker_id": trackers[key].id,
                    "preset": "last_24h",
                    "now_iso": "2026-12-02T15:00:00Z",
                    "time_zone": "Asia/Seoul",
                },
                request_id=61,
            )
            assert res["isError"] is False
            payload = json.loads(res["content"][0]["text"])
            assert expected_text in payload["markdown"]

        # Unauthorized & invalid inputs
        for bad_args in (
            {"tracker_id": trackers["private"].id},
            {"tracker_id": trackers["diet"].id, "preset": "custom"},
            {"tracker_id": trackers["diet"].id, "time_zone": "Invalid/Zone"},
        ):
            err_res = _call_mcp_tool(
                client,
                mom_key,
                session_id,
                "get_tracker_ai_copy",
                arguments=bad_args,
                request_id=62,
            )
            assert err_res["isError"] is True


def test_mcp_get_tracker_ai_copy_includes_active_timer(
    db_session: Session, tmp_path: Path
) -> None:
    mom, _, trackers, _general_at = _seed_mcp_four_category_context(db_session)
    sleep_at = _builtin_activity(db_session, "babycare", "sleep")
    db_session.add(
        Entry(
            tracker_id=trackers["babycare"].id,
            activity_type_id=sleep_at.id,
            started_at=datetime(2026, 12, 16, 12, 30, tzinfo=UTC),  # 21:30 KST
            ended_at=None,
            details={"sleep_type": "밤잠"},
            created_by=mom.id,
            updated_by=mom.id,
        )
    )
    db_session.commit()
    _, mom_key = create_member_api_key(db_session, mom, "Mom MCP")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        session_id = _initialize_mcp_session(client, mom_key)
        res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_ai_copy",
            arguments={
                "tracker_id": trackers["babycare"].id,
                "preset": "last_24h",
                "now_iso": "2026-12-16T21:30:00Z",  # 2026-12-17 06:30 KST
                "time_zone": "Asia/Seoul",
            },
            request_id=63,
        )
        assert res["isError"] is False
        payload = json.loads(res["content"][0]["text"])
        md = payload["markdown"]
        assert "- 진행 중: 수면 (밤잠, 21:30~, 9시간 경과)" in md
        assert "## 2026-12-16\n- 21:30 ~ 24:00 수면 (밤잠, 2시간 30분)" in md
        assert "## 2026-12-17\n- 00:00 ~ 진행 중 수면 (밤잠, 6시간 30분 경과)" in md


def test_mcp_get_tracker_ai_copy_diet_sleep_summary_timeline_and_active_timer(
    db_session: Session, tmp_path: Path
) -> None:
    mom, _, trackers, _general_at = _seed_mcp_four_category_context(db_session)
    meal_at = _builtin_activity(db_session, "diet", "meal")
    snack_at = _builtin_activity(db_session, "diet", "snack")
    alcohol_at = _builtin_activity(db_session, "diet", "alcohol")
    diet_sleep_at = _builtin_activity(db_session, "diet", "sleep")

    db_session.add_all(
        [
            # Completed overnight night sleep: 2026-12-15 23:00 KST ~ 2026-12-16 06:30 KST (60m + 390m = 450m)
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=diet_sleep_at.id,
                started_at=datetime(2026, 12, 15, 14, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 15, 21, 30, tzinfo=UTC),
                details={"sleep_type": "밤잠"},
                memo="숙면",
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Meal at 08:00 KST
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=meal_at.id,
                started_at=datetime(2026, 12, 15, 23, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 15, 23, 0, tzinfo=UTC),
                details={"meal_type": "아침", "menu": "오트밀"},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Nap: 2026-12-16 13:00 KST ~ 13:45 KST (45m)
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=diet_sleep_at.id,
                started_at=datetime(2026, 12, 16, 4, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 16, 4, 45, tzinfo=UTC),
                details={"sleep_type": "낮잠"},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Snack at 15:00 KST
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=snack_at.id,
                started_at=datetime(2026, 12, 16, 6, 0, tzinfo=UTC),
                ended_at=datetime(2026, 12, 16, 6, 0, tzinfo=UTC),
                details={"menu": "아몬드"},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Alcohol at 19:30 KST
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=alcohol_at.id,
                started_at=datetime(2026, 12, 16, 10, 30, tzinfo=UTC),
                ended_at=datetime(2026, 12, 16, 10, 30, tzinfo=UTC),
                details={"drink_type": "맥주", "amount": "1캔"},
                created_by=mom.id,
                updated_by=mom.id,
            ),
            # Ongoing overnight sleep active timer: 2026-12-16 21:30 KST ~ ongoing
            Entry(
                tracker_id=trackers["diet"].id,
                activity_type_id=diet_sleep_at.id,
                started_at=datetime(2026, 12, 16, 12, 30, tzinfo=UTC),
                ended_at=None,
                details={"sleep_type": "밤잠"},
                memo="야간 수면 중",
                created_by=mom.id,
                updated_by=mom.id,
            ),
        ]
    )
    db_session.commit()
    _, mom_key = create_member_api_key(db_session, mom, "Mom MCP")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        session_id = _initialize_mcp_session(client, mom_key)

        res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_ai_copy",
            arguments={
                "tracker_id": trackers["diet"].id,
                "preset": "last_3d",
                "now_iso": "2026-12-16T21:30:00Z",  # 2026-12-17 06:30 KST
                "time_zone": "Asia/Seoul",
            },
            request_id=64,
        )
        assert res["isError"] is False
        md = json.loads(res["content"][0]["text"])["markdown"]
        assert "# 엄마 식단 식단/수면 일지" in md
        assert "- 총 수면시간: 8시간 15분 (밤잠 7시간 30분 / 낮잠 45분)" in md
        assert "- 진행 중: 수면 (밤잠, 21:30~, 9시간 경과)" in md
        assert "## 2026-12-15\n- 23:00 ~ 24:00 수면 (밤잠, 1시간) — 숙면" in md
        assert (
            "## 2026-12-16\n"
            "- 00:00 ~ 06:30 수면 (밤잠, 6시간 30분) — 숙면\n"
            "- 08:00 식사 (아침, 오트밀)\n"
            "- 13:00 ~ 13:45 수면 (낮잠, 45분)\n"
            "- 15:00 간식 (아몬드)\n"
            "- 19:30 음주 (맥주, 1캔)\n"
            "- 21:30 ~ 24:00 수면 (밤잠, 2시간 30분) — 야간 수면 중"
        ) in md
        assert "## 2026-12-17\n- 00:00 ~ 진행 중 수면 (밤잠, 6시간 30분 경과) — 야간 수면 중" in md

        # Empty custom range without overlapping entries or active timers
        empty_res = _call_mcp_tool(
            client,
            mom_key,
            session_id,
            "get_tracker_ai_copy",
            arguments={
                "tracker_id": trackers["diet"].id,
                "preset": "custom",
                "start_date": "2026-12-10",
                "end_date": "2026-12-11",
                "now_iso": "2026-12-16T21:30:00Z",
                "time_zone": "Asia/Seoul",
            },
            request_id=65,
        )
        assert empty_res["isError"] is False
        empty_md = json.loads(empty_res["content"][0]["text"])["markdown"]
        assert "# 엄마 식단 식단/수면 일지" in empty_md
        assert "- 총 수면시간: 0분 (밤잠 0분 / 낮잠 0분)" in empty_md
        assert "- 기록된 식단·수면 내역이 없습니다." in empty_md


def _seed_admin_and_regular_mcp_keys(
    db_session: Session, tmp_path: Path
) -> tuple[Member, str, Member, str, Path]:
    admin = Member(
        email="admin@family.org",
        display_name="관리자",
        is_active=True,
        is_system_admin=True,
    )
    regular = Member(
        email="regular@family.org",
        display_name="일반구성원",
        is_active=True,
        is_system_admin=False,
    )
    db_session.add_all([admin, regular])
    db_session.commit()

    _, admin_key = create_member_api_key(db_session, admin, "Admin MCP")
    _, regular_key = create_member_api_key(db_session, regular, "Regular MCP")

    log_dir = tmp_path / "logs"
    log_dir.mkdir(parents=True, exist_ok=True)
    return admin, admin_key, regular, regular_key, log_dir


def test_mcp_query_system_logs_requires_admin_and_filters_events(
    db_session: Session, tmp_path: Path
) -> None:
    admin, admin_key, _regular, regular_key, log_dir = _seed_admin_and_regular_mcp_keys(
        db_session, tmp_path
    )
    events = [
        {
            "ts": "2026-12-19T10:00:00Z",
            "level": "INFO",
            "source": "backend",
            "event": "http_request",
            "message": "GET /api/trackers",
            "request_id": "req-1",
        },
        {
            "ts": "2026-12-20T01:00:00Z",
            "level": "ERROR",
            "source": "backend",
            "event": "unhandled_exception",
            "message": "Database timeout on entries",
            "request_id": "req-2",
            "error_type": "TimeoutError",
        },
        {
            "ts": "2026-12-20T02:00:00Z",
            "level": "ERROR",
            "source": "frontend",
            "event": "client_error",
            "message": "TypeError in React component",
            "request_id": "req-3",
        },
    ]
    (log_dir / "app.log").write_text(
        "\n".join(json.dumps(e) for e in events) + "\n", encoding="utf-8"
    )

    with _create_mcp_test_client(db_session, tmp_path) as client:
        admin_session = _initialize_mcp_session(client, admin_key)
        regular_session = _initialize_mcp_session(client, regular_key)

        # Non-admin Member is rejected
        denied = _call_mcp_tool(
            client,
            regular_key,
            regular_session,
            "query_system_logs",
            arguments={},
            request_id=70,
        )
        assert denied["isError"] is True

        # Admin queries all logs in reverse chronological order
        res_all = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "query_system_logs",
            arguments={},
            request_id=71,
        )
        assert res_all["isError"] is False
        all_payload = json.loads(res_all["content"][0]["text"])
        assert all_payload["total"] >= 3
        returned_ids = [item.get("request_id") for item in all_payload["items"] if item.get("request_id")]
        assert returned_ids == ["req-3", "req-2", "req-1"]

        # Filter by level, source, date, request_id, q, limit, offset
        res_filtered = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "query_system_logs",
            arguments={
                "level": "ERROR",
                "source": "backend",
                "date": "2026-12-20",
                "request_id": "req-2",
                "q": "timeout",
                "limit": 10,
                "offset": 0,
            },
            request_id=72,
        )
        assert res_filtered["isError"] is False
        filtered_payload = json.loads(res_filtered["content"][0]["text"])
        assert filtered_payload["total"] == 1
        assert len(filtered_payload["items"]) == 1
        assert filtered_payload["items"][0]["request_id"] == "req-2"

        # Invalid limit / offset rejected
        for bad_args in ({"limit": 0}, {"limit": 201}, {"offset": -1}):
            bad_res = _call_mcp_tool(
                client,
                admin_key,
                admin_session,
                "query_system_logs",
                arguments=bad_args,
                request_id=73,
            )
            assert bad_res["isError"] is True

        # Revoking System Admin privilege immediately blocks subsequent calls
        admin.is_system_admin = False
        db_session.commit()
        revoked_res = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "query_system_logs",
            arguments={},
            request_id=74,
        )
        assert revoked_res["isError"] is True


def test_mcp_get_system_log_summary_requires_admin_and_returns_status(
    db_session: Session, tmp_path: Path
) -> None:
    admin, admin_key, _regular, regular_key, log_dir = _seed_admin_and_regular_mcp_keys(
        db_session, tmp_path
    )
    events = [
        {"ts": "2026-12-19T10:00:00Z", "level": "INFO", "source": "backend", "message": "ok"},
        {"ts": "2026-12-20T01:00:00Z", "level": "ERROR", "source": "backend", "message": "err1"},
        {"ts": "2026-12-20T02:00:00Z", "level": "ERROR", "source": "frontend", "message": "err2"},
    ]
    (log_dir / "app.log").write_text(
        "\n".join(json.dumps(e) for e in events) + "\n", encoding="utf-8"
    )

    with _create_mcp_test_client(db_session, tmp_path) as client:
        admin_session = _initialize_mcp_session(client, admin_key)
        regular_session = _initialize_mcp_session(client, regular_key)

        denied = _call_mcp_tool(
            client,
            regular_key,
            regular_session,
            "get_system_log_summary",
            arguments={},
            request_id=80,
        )
        assert denied["isError"] is True

        res = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "get_system_log_summary",
            arguments={},
            request_id=81,
        )
        assert res["isError"] is False
        summary = json.loads(res["content"][0]["text"])
        assert summary["unacknowledged_error_count"] == 2
        assert summary["last_acknowledged_at"] is None
        assert summary["is_fallback"] is False
        assert summary["fallback_reason"] is None

        # After acknowledging errors, unacknowledged_error_count becomes 0
        client.app.state.logging_manager.acknowledge_errors()
        res_acked = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "get_system_log_summary",
            arguments={},
            request_id=82,
        )
        assert res_acked["isError"] is False
        acked_summary = json.loads(res_acked["content"][0]["text"])
        assert acked_summary["unacknowledged_error_count"] == 0
        assert acked_summary["last_acknowledged_at"] is not None

        # Revoked admin is rejected
        admin.is_system_admin = False
        db_session.commit()
        revoked = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "get_system_log_summary",
            arguments={},
            request_id=83,
        )
        assert revoked["isError"] is True


def test_mcp_read_pm2_logs_enforces_admin_whitelist_tail_cap_and_missing_file_safety(
    db_session: Session, tmp_path: Path
) -> None:
    admin, admin_key, _regular, regular_key, log_dir = _seed_admin_and_regular_mcp_keys(
        db_session, tmp_path
    )
    (log_dir / "runner-out.log").write_text("runner secret\n", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("outside secret\n", encoding="utf-8")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        admin_session = _initialize_mcp_session(client, admin_key)
        regular_session = _initialize_mcp_session(client, regular_key)

        # Non-admin Member is rejected
        denied = _call_mcp_tool(
            client,
            regular_key,
            regular_session,
            "read_pm2_logs",
            arguments={"target": "err", "lines": 10},
            request_id=90,
        )
        assert denied["isError"] is True

        # Missing PM2 log files return empty result + status without crashing
        missing_out = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "read_pm2_logs",
            arguments={"target": "out", "lines": 20},
            request_id=91,
        )
        assert missing_out["isError"] is False
        missing_payload = json.loads(missing_out["content"][0]["text"])
        assert missing_payload == {
            "target": "out",
            "file_name": "pm2-out.log",
            "exists": False,
            "status": "not_found",
            "lines_requested": 20,
            "line_count": 0,
            "lines": [],
        }

        # Populate pm2-out.log and pm2-err.log
        (log_dir / "pm2-out.log").write_text(
            "\n".join(f"out-{i}" for i in range(1, 11)) + "\n", encoding="utf-8"
        )
        (log_dir / "pm2-err.log").write_text(
            "\n".join(f"err-{i}" for i in range(1, 6)) + "\n", encoding="utf-8"
        )

        res_out = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "read_pm2_logs",
            arguments={"target": "out", "lines": 3},
            request_id=92,
        )
        assert res_out["isError"] is False
        out_payload = json.loads(res_out["content"][0]["text"])
        assert out_payload["exists"] is True
        assert out_payload["status"] == "ok"
        assert out_payload["file_name"] == "pm2-out.log"
        assert out_payload["line_count"] == 3
        assert out_payload["lines"] == ["out-8", "out-9", "out-10"]

        res_err = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "read_pm2_logs",
            arguments={"target": "err", "lines": 10},
            request_id=93,
        )
        assert res_err["isError"] is False
        err_payload = json.loads(res_err["content"][0]["text"])
        assert err_payload["exists"] is True
        assert err_payload["status"] == "ok"
        assert err_payload["file_name"] == "pm2-err.log"
        assert err_payload["line_count"] == 5
        assert err_payload["lines"] == ["err-1", "err-2", "err-3", "err-4", "err-5"]

        # Tail line cap & invalid targets are blocked
        for bad_args in (
            {"target": "out", "lines": 0},
            {"target": "out", "lines": 501},
            {"target": "runner-out", "lines": 10},
            {"target": "app.log", "lines": 10},
            {"target": "../secret.txt", "lines": 10},
            {"target": "pm2-out.log", "lines": 10},
        ):
            bad_res = _call_mcp_tool(
                client,
                admin_key,
                admin_session,
                "read_pm2_logs",
                arguments=bad_args,
                request_id=94,
            )
            assert bad_res["isError"] is True

        # Revoked admin is rejected
        admin.is_system_admin = False
        db_session.commit()
        revoked = _call_mcp_tool(
            client,
            admin_key,
            admin_session,
            "read_pm2_logs",
            arguments={"target": "err", "lines": 5},
            request_id=95,
        )
        assert revoked["isError"] is True


def test_mcp_all_tool_parameters_have_descriptions() -> None:
    import asyncio

    from app.mcp.server import create_mcp_server

    srv = create_mcp_server()
    tools = asyncio.run(srv.list_tools())
    assert len(tools) == 15
    for tool in tools:
        props = tool.input_schema.get("properties", {})
        for param_name, schema in props.items():
            desc = schema.get("description")
            assert isinstance(desc, str) and desc.strip(), (
                f"{tool.name}.{param_name} is missing a parameter description"
            )
            if "default" in schema and schema["default"] is None and schema.get("type") not in (None, "null"):
                raise AssertionError(
                    f"{tool.name}.{param_name} has null default incompatible with type={schema.get('type')}"
                )


def _seed_routine_rules_mcp_context(db_session: Session) -> dict:
    owner = Member(email="owner@family.org", display_name="아빠", is_active=True)
    editor = Member(email="editor@family.org", display_name="엄마", is_active=True)
    viewer = Member(email="viewer@family.org", display_name="고모", is_active=True)
    outsider = Member(email="outsider@family.org", display_name="외부인", is_active=True)
    db_session.add_all([owner, editor, viewer, outsider])
    db_session.flush()

    tracker = Tracker(
        category=TrackerCategory.BABYCARE.value,
        name="장현 육아",
        birth_date=date(2025, 1, 15),
    )
    db_session.add(tracker)
    db_session.flush()
    db_session.add_all(
        [
            TrackerMembership(
                tracker_id=tracker.id, member_id=owner.id, role=TrackerRole.OWNER.value
            ),
            TrackerMembership(
                tracker_id=tracker.id, member_id=editor.id, role=TrackerRole.EDITOR.value
            ),
            TrackerMembership(
                tracker_id=tracker.id, member_id=viewer.id, role=TrackerRole.VIEWER.value
            ),
        ]
    )
    formula_at = _builtin_activity(db_session, "babycare", "formula")
    db_session.commit()

    _, owner_key = create_member_api_key(db_session, owner, "Owner MCP")
    _, editor_key = create_member_api_key(db_session, editor, "Editor MCP")
    _, viewer_key = create_member_api_key(db_session, viewer, "Viewer MCP")
    _, outsider_key = create_member_api_key(db_session, outsider, "Outsider MCP")

    return {
        "owner": owner,
        "editor": editor,
        "viewer": viewer,
        "outsider": outsider,
        "tracker": tracker,
        "formula_at": formula_at,
        "owner_key": owner_key,
        "editor_key": editor_key,
        "viewer_key": viewer_key,
        "outsider_key": outsider_key,
    }


def _make_routine_rule(
    tracker_id: int,
    actor_id: int,
    *,
    name: str,
    intent: str = "recommended",
    rule_type: str = "temporary_guide",
    source_activity_type_ids: list[int] | None = None,
    target_activity_type_ids: list[int] | None = None,
    anchor: str | None = None,
    min_minutes: int | None = None,
    active_window_start: str | None = None,
    active_window_end: str | None = None,
    message: str | None = None,
    dismissed_at: datetime | None = None,
    expires_at: datetime | None = None,
    display_order: int = 0,
) -> RoutineRule:
    return RoutineRule(
        tracker_id=tracker_id,
        name=name,
        intent=intent,
        rule_type=rule_type,
        source_activity_type_ids=source_activity_type_ids or [],
        source_activity_filters={},
        target_activity_type_ids=target_activity_type_ids or [],
        target_activity_filters={},
        anchor=anchor,
        min_minutes=min_minutes,
        active_window_start=active_window_start,
        active_window_end=active_window_end,
        message=message,
        dismissed_at=dismissed_at,
        expires_at=expires_at,
        is_enabled=True,
        display_order=display_order,
        created_by=actor_id,
        updated_by=actor_id,
    )


def test_mcp_list_routine_rules_and_tracker_detail_include_status_fields(
    db_session: Session, tmp_path: Path
) -> None:
    ctx_data = _seed_routine_rules_mcp_context(db_session)
    tracker = ctx_data["tracker"]
    owner = ctx_data["owner"]
    formula_at = ctx_data["formula_at"]
    now = datetime.now(UTC)
    future_exp = now + timedelta(hours=6)
    past_exp = now - timedelta(hours=2)
    dismissed_at = now - timedelta(minutes=15)

    permanent_rule = _make_routine_rule(
        tracker.id,
        owner.id,
        name="정규 수유 간격",
        rule_type="elapsed_interval",
        source_activity_type_ids=[formula_at.id],
        target_activity_type_ids=[formula_at.id],
        anchor="start",
        min_minutes=180,
        dismissed_at=dismissed_at,
        display_order=0,
    )
    active_temp = _make_routine_rule(
        tracker.id,
        owner.id,
        name="진료 안내",
        expires_at=future_exp,
        message="오후 2시 소아과",
        display_order=1,
    )
    expired_temp = _make_routine_rule(
        tracker.id,
        owner.id,
        name="지난 임시 안내",
        intent="restricted",
        expires_at=past_exp,
        display_order=2,
    )
    db_session.add_all([permanent_rule, active_temp, expired_temp])
    db_session.commit()

    with _create_mcp_test_client(db_session, tmp_path) as client:
        init_res = client.post(
            "/mcp",
            headers=_mcp_headers(ctx_data["viewer_key"]),
            json=_mcp_initialize_payload(),
        )
        assert init_res.status_code == 200
        instructions = init_res.json()["result"]["instructions"]
        assert "read-only" not in instructions.lower()
        assert "temporary" in instructions.lower()
        assert "dismiss" in instructions.lower()

        viewer_session = init_res.headers["Mcp-Session-Id"]
        client.post(
            "/mcp",
            headers=_mcp_headers(ctx_data["viewer_key"], session_id=viewer_session),
            json={"jsonrpc": "2.0", "method": "notifications/initialized"},
        )

        # list_routine_rules tool is annotated readOnlyHint=True
        tools_res = client.post(
            "/mcp",
            headers=_mcp_headers(ctx_data["viewer_key"], session_id=viewer_session),
            json={"jsonrpc": "2.0", "id": 100, "method": "tools/list"},
        )
        tools = {t["name"]: t for t in tools_res.json()["result"]["tools"]}
        assert tools["list_routine_rules"]["annotations"]["readOnlyHint"] is True

        # Viewer can read list_routine_rules and get_tracker_detail with status fields
        for tool_name in ("list_routine_rules", "get_tracker_detail"):
            res = _call_mcp_tool(
                client,
                ctx_data["viewer_key"],
                viewer_session,
                tool_name,
                arguments={"tracker_id": tracker.id},
                request_id=101,
            )
            assert res["isError"] is False
            rules = json.loads(res["content"][0]["text"])["routine_rules"]
            assert [r["name"] for r in rules] == ["정규 수유 간격", "진료 안내", "지난 임시 안내"]

            perm, active, expired = rules
            assert perm["dismissed_at"] is not None
            assert perm["expires_at"] is None
            assert perm["is_temporary"] is False
            assert perm["is_expired"] is False

            assert active["dismissed_at"] is None
            assert active["expires_at"] is not None
            assert active["is_temporary"] is True
            assert active["is_expired"] is False

            assert expired["expires_at"] is not None
            assert expired["is_temporary"] is True
            assert expired["is_expired"] is True

        # Outsider is rejected
        outsider_session = _initialize_mcp_session(client, ctx_data["outsider_key"])
        denied = _call_mcp_tool(
            client,
            ctx_data["outsider_key"],
            outsider_session,
            "list_routine_rules",
            arguments={"tracker_id": tracker.id},
            request_id=102,
        )
        assert denied["isError"] is True


def _run_with_sse_events(client: TestClient, db_session: Session, tracker_id: int, viewer: Member, action):
    import threading
    from concurrent.futures import ThreadPoolExecutor

    from app.auth.sessions import create_db_session

    viewer_session = create_db_session(db_session, viewer, ttl_days=180)
    viewer_client = TestClient(client.app)
    viewer_client.cookies.set("familytime_session", viewer_session.id)
    connected = threading.Event()
    received_lines: list[str] = []

    def _consume() -> None:
        with viewer_client.stream("GET", f"/api/trackers/{tracker_id}/events") as response:
            assert response.status_code == 200
            for line in response.iter_lines():
                received_lines.append(line)
                if line.startswith("event: connected"):
                    connected.set()

    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(_consume)
        try:
            assert connected.wait(timeout=3.0), "SSE stream did not emit connected event"
            result = action()
        finally:
            client.app.state.sse_broker.disconnect_member(viewer.id)
            future.result(timeout=3.0)

    event_count = sum(1 for line in received_lines if line == "event: routine_rules_updated")
    data_lines = [line[len("data: ") :] for line in received_lines if line.startswith("data: ")]
    payloads = [json.loads(dl) for dl in data_lines if dl.strip()]
    rule_events = [p for p in payloads if "reason" in p]
    return result, event_count, rule_events


def test_mcp_create_temporary_routine_guide_crud_validation_rbac_and_sse(
    db_session: Session, tmp_path: Path
) -> None:
    ctx_data = _seed_routine_rules_mcp_context(db_session)
    tracker = ctx_data["tracker"]
    formula_at = ctx_data["formula_at"]
    future_exp = (datetime.now(UTC) + timedelta(hours=12)).isoformat().replace("+00:00", "Z")
    past_exp = (datetime.now(UTC) - timedelta(hours=1)).isoformat().replace("+00:00", "Z")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        owner_session = _initialize_mcp_session(client, ctx_data["owner_key"])
        editor_session = _initialize_mcp_session(client, ctx_data["editor_key"])
        viewer_session = _initialize_mcp_session(client, ctx_data["viewer_key"])
        outsider_session = _initialize_mcp_session(client, ctx_data["outsider_key"])

        tools_res = client.post(
            "/mcp",
            headers=_mcp_headers(ctx_data["editor_key"], session_id=editor_session),
            json={"jsonrpc": "2.0", "id": 200, "method": "tools/list"},
        )
        tools = {t["name"]: t for t in tools_res.json()["result"]["tools"]}
        assert tools["create_temporary_routine_guide"]["annotations"]["readOnlyHint"] is False

        # Viewer and outsider rejected
        for key, sid in (
            (ctx_data["viewer_key"], viewer_session),
            (ctx_data["outsider_key"], outsider_session),
        ):
            denied = _call_mcp_tool(
                client,
                key,
                sid,
                "create_temporary_routine_guide",
                arguments={
                    "tracker_id": tracker.id,
                    "name": "권한 없음",
                    "intent": "recommended",
                    "expires_at": future_exp,
                },
                request_id=201,
            )
            assert denied["isError"] is True

        # Missing, null, past expires_at and invalid cross-field payload rejected
        for bad_args in (
            {"tracker_id": tracker.id, "name": "만료 없음", "intent": "recommended"},
            {
                "tracker_id": tracker.id,
                "name": "만료 null",
                "intent": "recommended",
                "expires_at": None,
            },
            {
                "tracker_id": tracker.id,
                "name": "과거 만료",
                "intent": "recommended",
                "expires_at": past_exp,
            },
            {
                "tracker_id": tracker.id,
                "name": "잘못된 임시안내",
                "intent": "recommended",
                "rule_type": "temporary_guide",
                "source_activity_type_ids": [formula_at.id],
                "expires_at": future_exp,
            },
        ):
            bad_res = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "create_temporary_routine_guide",
                arguments=bad_args,
                request_id=202,
            )
            assert bad_res["isError"] is True

        # Editor creates temporary_guide & Owner creates temporary elapsed_interval with SSE broadcast
        def _create_both():
            r1 = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "create_temporary_routine_guide",
                arguments={
                    "tracker_id": tracker.id,
                    "name": "소아과 방문",
                    "intent": "recommended",
                    "message": "오후 3시 진료",
                    "active_window_start": "09:00",
                    "active_window_end": "18:00",
                    "expires_at": future_exp,
                },
                request_id=203,
            )
            r2 = _call_mcp_tool(
                client,
                ctx_data["owner_key"],
                owner_session,
                "create_temporary_routine_guide",
                arguments={
                    "tracker_id": tracker.id,
                    "name": "임시 수유 간격",
                    "intent": "recommended",
                    "rule_type": "elapsed_interval",
                    "source_activity_type_ids": [formula_at.id],
                    "target_activity_type_ids": [formula_at.id],
                    "anchor": "start",
                    "min_minutes": 150,
                    "expires_at": future_exp,
                },
                request_id=204,
            )
            return r1, r2

        (res1, res2), event_count, rule_events = _run_with_sse_events(
            client, db_session, tracker.id, ctx_data["viewer"], _create_both
        )
        assert res1["isError"] is False
        assert res2["isError"] is False

        created1 = json.loads(res1["content"][0]["text"])
        created2 = json.loads(res2["content"][0]["text"])
        assert created1["rule_type"] == "temporary_guide"
        assert created1["is_temporary"] is True
        assert created1["is_expired"] is False
        assert created1["message"] == "오후 3시 진료"
        assert created1["created_by"] == ctx_data["editor"].id

        assert created2["rule_type"] == "elapsed_interval"
        assert created2["is_temporary"] is True
        assert created2["min_minutes"] == 150
        assert created2["created_by"] == ctx_data["owner"].id

        assert event_count == 2
        assert rule_events == [
            {"tracker_id": tracker.id, "reason": "rule_created", "rule_id": created1["id"]},
            {"tracker_id": tracker.id, "reason": "rule_created", "rule_id": created2["id"]},
        ]

        # Enforce 30 non-expired rule cap via shared service
        for idx in range(28):
            db_session.add(
                _make_routine_rule(
                    tracker.id,
                    ctx_data["owner"].id,
                    name=f"규칙 {idx}",
                    expires_at=datetime.now(UTC) + timedelta(hours=12),
                    display_order=idx + 2,
                )
            )
        db_session.commit()
        cap_res = _call_mcp_tool(
            client,
            ctx_data["owner_key"],
            owner_session,
            "create_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "name": "상한 초과",
                "intent": "recommended",
                "expires_at": future_exp,
            },
            request_id=205,
        )
        assert cap_res["isError"] is True


def test_mcp_update_and_delete_temporary_guide_protect_permanent_rules_and_emit_sse(
    db_session: Session, tmp_path: Path
) -> None:
    ctx_data = _seed_routine_rules_mcp_context(db_session)
    tracker = ctx_data["tracker"]
    owner = ctx_data["owner"]
    formula_at = ctx_data["formula_at"]
    now = datetime.now(UTC)
    future_exp_dt = now + timedelta(hours=10)
    renewed_exp_dt = now + timedelta(days=2)
    future_exp = future_exp_dt.isoformat().replace("+00:00", "Z")
    renewed_exp = renewed_exp_dt.isoformat().replace("+00:00", "Z")
    past_exp = (now - timedelta(hours=1)).isoformat().replace("+00:00", "Z")

    permanent_rule = _make_routine_rule(
        tracker.id,
        owner.id,
        name="정규 수유 간격",
        rule_type="elapsed_interval",
        source_activity_type_ids=[formula_at.id],
        target_activity_type_ids=[formula_at.id],
        anchor="start",
        min_minutes=180,
        message="유지되어야 함",
        display_order=0,
    )
    temp_rule = _make_routine_rule(
        tracker.id,
        owner.id,
        name="임시 투약 안내",
        expires_at=future_exp_dt,
        active_window_start="09:00",
        active_window_end="18:00",
        message="초기 안내",
        display_order=1,
    )
    temp_interval = _make_routine_rule(
        tracker.id,
        owner.id,
        name="임시 간격 규칙",
        rule_type="elapsed_interval",
        source_activity_type_ids=[formula_at.id],
        target_activity_type_ids=[formula_at.id],
        anchor="start",
        min_minutes=120,
        expires_at=future_exp_dt,
        display_order=2,
    )
    expired_temp = _make_routine_rule(
        tracker.id,
        owner.id,
        name="만료된 임시 안내",
        intent="restricted",
        expires_at=now - timedelta(hours=3),
        display_order=3,
    )
    db_session.add_all([permanent_rule, temp_rule, temp_interval, expired_temp])
    db_session.commit()

    with _create_mcp_test_client(db_session, tmp_path) as client:
        editor_session = _initialize_mcp_session(client, ctx_data["editor_key"])
        viewer_session = _initialize_mcp_session(client, ctx_data["viewer_key"])
        outsider_session = _initialize_mcp_session(client, ctx_data["outsider_key"])

        tools_res = client.post(
            "/mcp",
            headers=_mcp_headers(ctx_data["editor_key"], session_id=editor_session),
            json={"jsonrpc": "2.0", "id": 300, "method": "tools/list"},
        )
        tools = {t["name"]: t for t in tools_res.json()["result"]["tools"]}
        assert tools["update_temporary_routine_guide"]["annotations"]["readOnlyHint"] is False
        assert tools["delete_temporary_routine_guide"]["annotations"]["readOnlyHint"] is False

        # Viewer & outsider rejected on both update and delete
        for key, sid in (
            (ctx_data["viewer_key"], viewer_session),
            (ctx_data["outsider_key"], outsider_session),
        ):
            u_denied = _call_mcp_tool(
                client,
                key,
                sid,
                "update_temporary_routine_guide",
                arguments={"tracker_id": tracker.id, "rule_id": temp_rule.id, "name": "불가"},
                request_id=301,
            )
            d_denied = _call_mcp_tool(
                client,
                key,
                sid,
                "delete_temporary_routine_guide",
                arguments={"tracker_id": tracker.id, "rule_id": temp_rule.id},
                request_id=302,
            )
            assert u_denied["isError"] is True
            assert d_denied["isError"] is True

        # Safety boundary: permanent rule (expires_at IS NULL) cannot be updated or deleted
        perm_update = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "update_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "rule_id": permanent_rule.id,
                "name": "변경 시도",
                "expires_at": future_exp,
            },
            request_id=303,
        )
        perm_delete = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "delete_temporary_routine_guide",
            arguments={"tracker_id": tracker.id, "rule_id": permanent_rule.id},
            request_id=304,
        )
        assert perm_update["isError"] is True
        assert perm_delete["isError"] is True

        db_session.refresh(permanent_rule)
        assert permanent_rule.name == "정규 수유 간격"
        assert permanent_rule.expires_at is None
        assert permanent_rule.message == "유지되어야 함"

        # Temporary rule cannot drop expires_at (null) or move it into the past
        for bad_update in (
            {"tracker_id": tracker.id, "rule_id": temp_rule.id, "expires_at": None},
            {"tracker_id": tracker.id, "rule_id": temp_rule.id, "expires_at": past_exp},
            {"tracker_id": tracker.id, "rule_id": 999999, "name": "없음"},
        ):
            bad_res = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "update_temporary_routine_guide",
                arguments=bad_update,
                request_id=305,
            )
            assert bad_res["isError"] is True

        db_session.refresh(temp_rule)
        assert temp_rule.message == "초기 안내"
        assert temp_rule.expires_at is not None

        # Explicit null clears nullable fields (message, active_window) and enables rule_type switching
        clear_res = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "update_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "rule_id": temp_rule.id,
                "message": None,
                "active_window_start": None,
                "active_window_end": None,
            },
            request_id=310,
        )
        assert clear_res["isError"] is False
        cleared = json.loads(clear_res["content"][0]["text"])
        assert cleared["message"] is None
        assert cleared["active_window_start"] is None
        assert cleared["active_window_end"] is None

        switch_res = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "update_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "rule_id": temp_interval.id,
                "rule_type": "temporary_guide",
                "source_activity_type_ids": [],
                "target_activity_type_ids": [],
                "anchor": None,
                "min_minutes": None,
            },
            request_id=311,
        )
        assert switch_res["isError"] is False
        switched = json.loads(switch_res["content"][0]["text"])
        assert switched["rule_type"] == "temporary_guide"
        assert switched["anchor"] is None
        assert switched["min_minutes"] is None

        # Update (omitting expires_at preserves it), renew expired temp rule, and delete with SSE
        def _mutate_all():
            u1 = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "update_temporary_routine_guide",
                arguments={
                    "tracker_id": tracker.id,
                    "rule_id": temp_rule.id,
                    "name": "수정된 투약 안내",
                    "message": "식후 30분 복용",
                    "is_enabled": False,
                },
                request_id=306,
            )
            u2 = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "update_temporary_routine_guide",
                arguments={
                    "tracker_id": tracker.id,
                    "rule_id": expired_temp.id,
                    "expires_at": renewed_exp,
                },
                request_id=307,
            )
            d1 = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "delete_temporary_routine_guide",
                arguments={"tracker_id": tracker.id, "rule_id": temp_rule.id},
                request_id=308,
            )
            return u1, u2, d1

        (u1_res, u2_res, d1_res), event_count, rule_events = _run_with_sse_events(
            client, db_session, tracker.id, ctx_data["viewer"], _mutate_all
        )
        assert u1_res["isError"] is False
        assert u2_res["isError"] is False
        assert d1_res["isError"] is False

        u1 = json.loads(u1_res["content"][0]["text"])
        assert u1["name"] == "수정된 투약 안내"
        assert u1["message"] == "식후 30분 복용"
        assert u1["is_enabled"] is False
        assert u1["expires_at"] is not None
        assert u1["is_temporary"] is True

        u2 = json.loads(u2_res["content"][0]["text"])
        assert u2["id"] == expired_temp.id
        assert u2["is_expired"] is False
        assert u2["is_temporary"] is True

        d1 = json.loads(d1_res["content"][0]["text"])
        assert d1 == {"deleted": True, "rule_id": temp_rule.id, "tracker_id": tracker.id}
        assert db_session.get(RoutineRule, temp_rule.id) is None

        assert event_count == 3
        assert rule_events == [
            {"tracker_id": tracker.id, "reason": "rule_updated", "rule_id": temp_rule.id},
            {"tracker_id": tracker.id, "reason": "rule_updated", "rule_id": expired_temp.id},
            {"tracker_id": tracker.id, "reason": "rule_deleted", "rule_id": temp_rule.id},
        ]

        # Re-deleting deleted rule returns error
        missing_del = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "delete_temporary_routine_guide",
            arguments={"tracker_id": tracker.id, "rule_id": temp_rule.id},
            request_id=309,
        )
        assert missing_del["isError"] is True

        # Renewing an expired temporary rule is rejected when 30 non-expired rules already exist
        expired_cap_candidate = _make_routine_rule(
            tracker.id,
            owner.id,
            name="부활 불가",
            expires_at=now - timedelta(hours=1),
            display_order=99,
        )
        db_session.add(expired_cap_candidate)
        for idx in range(27):
            db_session.add(
                _make_routine_rule(
                    tracker.id,
                    owner.id,
                    name=f"채우기 {idx}",
                    expires_at=future_exp_dt,
                    display_order=10 + idx,
                )
            )
        db_session.commit()
        revive_cap_res = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "update_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "rule_id": expired_cap_candidate.id,
                "expires_at": renewed_exp,
            },
            request_id=312,
        )
        assert revive_cap_res["isError"] is True


def test_mcp_dismiss_and_restore_routine_rule_for_permanent_and_temp_rules_and_sse(
    db_session: Session, tmp_path: Path
) -> None:
    ctx_data = _seed_routine_rules_mcp_context(db_session)
    tracker = ctx_data["tracker"]
    owner = ctx_data["owner"]
    formula_at = ctx_data["formula_at"]
    other_tracker = Tracker(category=TrackerCategory.GENERAL.value, name="다른 트래커")
    db_session.add(other_tracker)
    db_session.flush()

    permanent_rule = _make_routine_rule(
        tracker.id,
        owner.id,
        name="정규 수유 간격",
        rule_type="elapsed_interval",
        source_activity_type_ids=[formula_at.id],
        target_activity_type_ids=[formula_at.id],
        anchor="start",
        min_minutes=180,
        display_order=0,
    )
    temp_rule = _make_routine_rule(
        tracker.id,
        owner.id,
        name="임시 주의 안내",
        intent="restricted",
        expires_at=datetime.now(UTC) + timedelta(hours=8),
        display_order=1,
    )
    other_rule = _make_routine_rule(
        other_tracker.id,
        owner.id,
        name="타 트래커 안내",
        expires_at=datetime.now(UTC) + timedelta(hours=8),
        display_order=0,
    )
    db_session.add_all([permanent_rule, temp_rule, other_rule])
    db_session.commit()

    with _create_mcp_test_client(db_session, tmp_path) as client:
        owner_session = _initialize_mcp_session(client, ctx_data["owner_key"])
        editor_session = _initialize_mcp_session(client, ctx_data["editor_key"])
        viewer_session = _initialize_mcp_session(client, ctx_data["viewer_key"])
        outsider_session = _initialize_mcp_session(client, ctx_data["outsider_key"])

        tools_res = client.post(
            "/mcp",
            headers=_mcp_headers(ctx_data["editor_key"], session_id=editor_session),
            json={"jsonrpc": "2.0", "id": 400, "method": "tools/list"},
        )
        tools = {t["name"]: t for t in tools_res.json()["result"]["tools"]}
        assert tools["dismiss_routine_rule"]["annotations"]["readOnlyHint"] is False
        assert tools["restore_routine_rule"]["annotations"]["readOnlyHint"] is False

        # Viewer & outsider rejected on both dismiss and restore
        for key, sid in (
            (ctx_data["viewer_key"], viewer_session),
            (ctx_data["outsider_key"], outsider_session),
        ):
            for tool_name in ("dismiss_routine_rule", "restore_routine_rule"):
                denied = _call_mcp_tool(
                    client,
                    key,
                    sid,
                    tool_name,
                    arguments={"tracker_id": tracker.id, "rule_id": permanent_rule.id},
                    request_id=401,
                )
                assert denied["isError"] is True

        # Cross-tracker / nonexistent rule_id rejected
        for bad_rule_id in (other_rule.id, 999999):
            bad_res = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "dismiss_routine_rule",
                arguments={"tracker_id": tracker.id, "rule_id": bad_rule_id},
                request_id=402,
            )
            assert bad_res["isError"] is True

        # Dismiss & restore both permanent and temporary rules with SSE events
        def _dismiss_and_restore():
            d_perm = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "dismiss_routine_rule",
                arguments={"tracker_id": tracker.id, "rule_id": permanent_rule.id},
                request_id=403,
            )
            d_temp = _call_mcp_tool(
                client,
                ctx_data["owner_key"],
                owner_session,
                "dismiss_routine_rule",
                arguments={"tracker_id": tracker.id, "rule_id": temp_rule.id},
                request_id=404,
            )
            r_perm = _call_mcp_tool(
                client,
                ctx_data["owner_key"],
                owner_session,
                "restore_routine_rule",
                arguments={"tracker_id": tracker.id, "rule_id": permanent_rule.id},
                request_id=405,
            )
            r_temp = _call_mcp_tool(
                client,
                ctx_data["editor_key"],
                editor_session,
                "restore_routine_rule",
                arguments={"tracker_id": tracker.id, "rule_id": temp_rule.id},
                request_id=406,
            )
            return d_perm, d_temp, r_perm, r_temp

        (d_perm_res, d_temp_res, r_perm_res, r_temp_res), event_count, rule_events = (
            _run_with_sse_events(
                client, db_session, tracker.id, ctx_data["viewer"], _dismiss_and_restore
            )
        )
        for res in (d_perm_res, d_temp_res, r_perm_res, r_temp_res):
            assert res["isError"] is False

        d_perm = json.loads(d_perm_res["content"][0]["text"])
        d_temp = json.loads(d_temp_res["content"][0]["text"])
        r_perm = json.loads(r_perm_res["content"][0]["text"])
        r_temp = json.loads(r_temp_res["content"][0]["text"])

        assert d_perm["dismissed_at"] is not None
        assert d_perm["is_temporary"] is False
        assert d_temp["dismissed_at"] is not None
        assert d_temp["is_temporary"] is True
        assert r_perm["dismissed_at"] is None
        assert r_temp["dismissed_at"] is None

        assert event_count == 4
        assert rule_events == [
            {"tracker_id": tracker.id, "reason": "rule_dismissed", "rule_id": permanent_rule.id},
            {"tracker_id": tracker.id, "reason": "rule_dismissed", "rule_id": temp_rule.id},
            {"tracker_id": tracker.id, "reason": "rule_restored", "rule_id": permanent_rule.id},
            {"tracker_id": tracker.id, "reason": "rule_restored", "rule_id": temp_rule.id},
        ]


def test_mcp_daily_window_target_activity_filters_validation(
    db_session: Session, tmp_path: Path
) -> None:
    ctx_data = _seed_routine_rules_mcp_context(db_session)
    tracker = ctx_data["tracker"]
    sleep_at = _builtin_activity(db_session, "babycare", "sleep")
    db_session.commit()
    future_exp = (datetime.now(UTC) + timedelta(hours=12)).isoformat().replace("+00:00", "Z")

    with _create_mcp_test_client(db_session, tmp_path) as client:
        editor_session = _initialize_mcp_session(client, ctx_data["editor_key"])

        # Valid create with target_activity_filters
        created_res = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "create_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "name": "오후 낮잠 제한",
                "intent": "restricted",
                "rule_type": "daily_window",
                "target_activity_type_ids": [sleep_at.id],
                "target_activity_filters": {str(sleep_at.id): {"sleep_type": [" 낮잠 ", "낮잠"]}},
                "daily_start": "14:30",
                "daily_end": "21:00",
                "expires_at": future_exp,
            },
            request_id=501,
        )
        assert created_res["isError"] is False, created_res
        created = json.loads(created_res["content"][0]["text"])
        assert created["target_activity_filters"] == {str(sleep_at.id): {"sleep_type": ["낮잠"]}}
        rule_id = created["id"]

        # Invalid create with bad option -> ToolError
        bad_create = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "create_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "name": "잘못된 필터",
                "intent": "restricted",
                "rule_type": "daily_window",
                "target_activity_type_ids": [sleep_at.id],
                "target_activity_filters": {str(sleep_at.id): {"sleep_type": ["쪽잠"]}},
                "daily_start": "14:30",
                "daily_end": "21:00",
                "expires_at": future_exp,
            },
            request_id=502,
        )
        assert bad_create["isError"] is True

        # Invalid partial update clearing target_activity_type_ids while filter remains -> ToolError
        bad_update_ids = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "update_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "rule_id": rule_id,
                "target_activity_type_ids": [],
            },
            request_id=503,
        )
        assert bad_update_ids["isError"] is True

        # Valid partial update replacing target_activity_filters
        good_update = _call_mcp_tool(
            client,
            ctx_data["editor_key"],
            editor_session,
            "update_temporary_routine_guide",
            arguments={
                "tracker_id": tracker.id,
                "rule_id": rule_id,
                "target_activity_filters": {str(sleep_at.id): {"sleep_type": ["밤잠"]}},
            },
            request_id=504,
        )
        assert good_update["isError"] is False, good_update
        updated = json.loads(good_update["content"][0]["text"])
        assert updated["target_activity_filters"] == {str(sleep_at.id): {"sleep_type": ["밤잠"]}}

