import json
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.api_keys import create_member_api_key, revoke_api_key
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import (
    ActivityType,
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
