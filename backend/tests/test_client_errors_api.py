import json
from datetime import timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import Member, utcnow


def _create_app_client(
    db_session: Session,
    tmp_path: Path,
    *,
    client_error_rate_limit_max_requests: int = 30,
    client_error_rate_limit_window_seconds: int = 60,
) -> TestClient:
    settings = Settings(
        _env_file=None,
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        session_cookie_secure=True,
        initial_admin_emails="root@family.org",
        log_dir=tmp_path / "logs",
        log_retention_days=30,
        logging_config_path=tmp_path / "logging_config.json",
        client_error_rate_limit_max_requests=client_error_rate_limit_max_requests,
        client_error_rate_limit_window_seconds=client_error_rate_limit_window_seconds,
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, base_url="https://testserver")


def _read_frontend_events(client: TestClient, tmp_path: Path) -> list[dict]:
    client.app.state.logging_manager.flush()
    log_file = tmp_path / "logs" / "app.log"
    assert log_file.is_file()
    events = [json.loads(line) for line in log_file.read_text(encoding="utf-8").splitlines()]
    return [e for e in events if e["source"] == "frontend"]


def test_post_client_error_records_frontend_jsonl_event(
    db_session: Session, tmp_path: Path
) -> None:
    """POST /api/client-errors logs source=frontend, level=ERROR with client_meta and member_id=None."""
    with _create_app_client(db_session, tmp_path) as client:
        response = client.post(
            "/api/client-errors",
            json={
                "error_id": "err-abc123",
                "message": "Cannot read properties of undefined",
                "error_type": "TypeError",
                "traceback": "TypeError: Cannot read properties of undefined\n    at App.tsx:42:10",
                "request_id": "req-from-failed-api",
                "client_meta": {
                    "url": "https://family.example.com/trackers/1",
                    "app_version": "1.2.0",
                    "platform": "iPhone",
                    "is_standalone_pwa": True,
                    "online": True,
                },
            },
        )
        assert response.status_code == 202
        body = response.json()
        assert body["status"] == "accepted"
        assert body["error_id"] == "err-abc123"

        frontend_events = _read_frontend_events(client, tmp_path)
        assert len(frontend_events) == 1

        event = frontend_events[0]
        assert event["level"] == "ERROR"
        assert event["source"] == "frontend"
        assert event["error_id"] == "err-abc123"
        assert event["message"] == "Cannot read properties of undefined"
        assert event["error_type"] == "TypeError"
        assert "at App.tsx:42:10" in event["traceback"]
        assert event["request_id"] == "req-from-failed-api"
        assert event["member_id"] is None
        assert event["client_meta"] == {
            "url": "https://family.example.com/trackers/1",
            "app_version": "1.2.0",
            "platform": "iPhone",
            "is_standalone_pwa": True,
            "online": True,
        }


def test_post_client_error_extracts_member_id_from_valid_session_and_allows_invalid(
    db_session: Session, tmp_path: Path
) -> None:
    """Valid session attaches member_id; expired/unknown/inactive sessions still log with member_id=None."""
    active_member = Member(
        email="member@family.org",
        display_name="장현",
        is_active=True,
        is_system_admin=False,
    )
    inactive_member = Member(
        email="inactive@family.org",
        display_name="비활성",
        is_active=False,
        is_system_admin=False,
    )
    db_session.add_all([active_member, inactive_member])
    db_session.commit()

    valid_session = create_db_session(db_session, active_member, ttl_days=30)
    expired_session = create_db_session(db_session, active_member, ttl_days=30)
    expired_session.expires_at = utcnow() - timedelta(days=1)
    inactive_session = create_db_session(db_session, inactive_member, ttl_days=30)
    db_session.commit()

    with _create_app_client(db_session, tmp_path) as client:
        # 1. Valid session -> member_id populated
        client.cookies.set("familytime_session", valid_session.id)
        resp_valid = client.post(
            "/api/client-errors",
            json={"error_id": "err-valid", "message": "Boom while logged in"},
        )
        assert resp_valid.status_code == 202

        # 2. Invalid/expired/inactive sessions -> still 202 with member_id=None
        for idx, cookie_val in enumerate(
            ["nonexistent-token", expired_session.id, inactive_session.id]
        ):
            client.cookies.set("familytime_session", cookie_val)
            resp = client.post(
                "/api/client-errors",
                json={"error_id": f"err-anon-{idx}", "message": f"Crash {idx}"},
            )
            assert resp.status_code == 202

        by_id = {e["error_id"]: e for e in _read_frontend_events(client, tmp_path)}

        assert by_id["err-valid"]["member_id"] == active_member.id
        assert by_id["err-anon-0"]["member_id"] is None
        assert by_id["err-anon-1"]["member_id"] is None
        assert by_id["err-anon-2"]["member_id"] is None


def test_post_client_error_enforces_payload_size_limit_and_field_truncation(
    db_session: Session, tmp_path: Path
) -> None:
    """Oversized payloads return 413; within-limit payloads truncate overly long fields."""
    with _create_app_client(db_session, tmp_path) as client:
        oversized_resp = client.post(
            "/api/client-errors",
            json={
                "error_id": "err-too-big",
                "message": "x" * 40_000,
            },
        )
        assert oversized_resp.status_code == 413

        long_message = "M" * 1500
        long_traceback = "T" * 10_000
        long_error_type = "E" * 300
        long_url = "https://family.example.com/" + ("a" * 1500)
        trunc_resp = client.post(
            "/api/client-errors",
            json={
                "error_id": "err-trunc",
                "message": long_message,
                "error_type": long_error_type,
                "traceback": long_traceback,
                "client_meta": {
                    "url": long_url,
                    "app_version": "v" * 200,
                    "platform": "p" * 200,
                },
            },
        )
        assert trunc_resp.status_code == 202

        frontend_events = _read_frontend_events(client, tmp_path)
        assert len(frontend_events) == 1

        event = frontend_events[0]
        assert event["error_id"] == "err-trunc"
        assert len(event["message"]) <= 1000
        assert event["message"].endswith("...[truncated]")
        assert len(event["traceback"]) <= 8000
        assert event["traceback"].endswith("...[truncated]")
        assert len(event["error_type"]) <= 200
        assert len(event["client_meta"]["url"]) <= 1000
        assert len(event["client_meta"]["app_version"]) <= 128
        assert len(event["client_meta"]["platform"]) <= 128


def test_post_client_error_enforces_ip_rate_limit(
    db_session: Session, tmp_path: Path
) -> None:
    """Exceeding IP rate limit on POST /api/client-errors returns 429 and does not write extra logs."""
    with _create_app_client(
        db_session,
        tmp_path,
        client_error_rate_limit_max_requests=2,
        client_error_rate_limit_window_seconds=60,
    ) as client:
        for idx in range(2):
            resp = client.post(
                "/api/client-errors",
                json={"error_id": f"err-ok-{idx}", "message": f"Error {idx}"},
                headers={"X-Forwarded-For": "203.0.113.10"},
            )
            assert resp.status_code == 202

        blocked = client.post(
            "/api/client-errors",
            json={"error_id": "err-blocked", "message": "Spam error"},
            headers={"X-Forwarded-For": "203.0.113.10"},
        )
        assert blocked.status_code == 429
        assert blocked.headers["Retry-After"] == "60"

        # Different client IP is not affected
        other_ip = client.post(
            "/api/client-errors",
            json={"error_id": "err-other-ip", "message": "Other IP error"},
            headers={"X-Forwarded-For": "203.0.113.11"},
        )
        assert other_ip.status_code == 202

        frontend_ids = [e["error_id"] for e in _read_frontend_events(client, tmp_path)]
        assert frontend_ids == ["err-ok-0", "err-ok-1", "err-other-ip"]


def test_post_client_error_scrubs_pii_in_message_traceback_error_type_and_url(
    db_session: Session, tmp_path: Path
) -> None:
    """Cookies, tokens, emails, and secrets in message, traceback, error_type, and URL are scrubbed."""
    with _create_app_client(db_session, tmp_path) as client:
        resp = client.post(
            "/api/client-errors",
            json={
                "error_id": "err-pii",
                "message": (
                    "Auth failed for mom@family.org; Authorization: Bearer tok-secret-999; "
                    "familytime_session=sess-secret-123"
                ),
                "error_type": "Error(mom@family.org)",
                "traceback": (
                    "at fetch (https://family.example.com/cb?access_token=abc&token=xyz)\n"
                    "Cookie: familytime_session=sess-secret-123; other=1"
                ),
                "client_meta": {
                    "url": "https://family.example.com/auth?token=url-tok-1&code=oauth-code-2&email=dad@family.org",
                    "app_version": "1.2.0",
                },
            },
        )
        assert resp.status_code == 202

        client.app.state.logging_manager.flush()
        raw_log = (tmp_path / "logs" / "app.log").read_text(encoding="utf-8")
        for secret in (
            "mom@family.org",
            "dad@family.org",
            "tok-secret-999",
            "sess-secret-123",
            "url-tok-1",
            "oauth-code-2",
        ):
            assert secret not in raw_log

        events = [json.loads(line) for line in raw_log.splitlines()]
        frontend_events = [e for e in events if e["source"] == "frontend"]
        assert len(frontend_events) == 1
        event = frontend_events[0]
        assert "[REDACTED_EMAIL]" in event["message"]
        assert "[REDACTED]" in event["client_meta"]["url"]
