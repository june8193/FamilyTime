from datetime import timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import AuthSession, Member, ensure_utc, utcnow


def _create_test_client(
    db_session: Session,
    tmp_path: Path,
    *,
    rate_limit_max: int = 20,
    rate_limit_window: int = 60,
) -> TestClient:
    settings = Settings(
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        session_cookie_secure=True,
        auth_rate_limit_max_requests=rate_limit_max,
        auth_rate_limit_window_seconds=rate_limit_window,
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, base_url="https://testserver")


def test_sliding_session_extends_180_days_and_rejects_expired(
    db_session: Session, tmp_path: Path
) -> None:
    member = Member(
        email="grandma@family.org",
        display_name="할머니",
        is_active=True,
        is_system_admin=False,
    )
    db_session.add(member)
    db_session.commit()

    now = utcnow()
    old_expires = now + timedelta(days=80)
    sliding_session = AuthSession(
        id="sliding-session-id",
        member_id=member.id,
        created_at=now - timedelta(days=100),
        last_seen_at=now - timedelta(days=100),
        expires_at=old_expires,
    )
    expired_session = AuthSession(
        id="expired-session-id",
        member_id=member.id,
        created_at=now - timedelta(days=200),
        last_seen_at=now - timedelta(days=200),
        expires_at=now - timedelta(minutes=1),
    )
    db_session.add_all([sliding_session, expired_session])
    db_session.commit()

    with _create_test_client(db_session, tmp_path) as client:
        client.cookies.set("familytime_session", "sliding-session-id")
        res = client.get("/api/me")
        assert res.status_code == 200

        db_session.refresh(sliding_session)
        assert ensure_utc(sliding_session.expires_at) > now + timedelta(days=179)

        client.cookies.clear()
        client.cookies.set("familytime_session", "expired-session-id")
        expired_res = client.get("/api/me")
        assert expired_res.status_code == 401
        assert db_session.scalar(select(AuthSession).where(AuthSession.id == "expired-session-id")) is None


def test_logout_deletes_db_session_and_expires_cookie(
    db_session: Session, tmp_path: Path
) -> None:
    member = Member(
        email="dad@family.org",
        display_name="아빠",
        is_active=True,
        is_system_admin=True,
    )
    db_session.add(member)
    db_session.commit()

    now = utcnow()
    db_session.add(
        AuthSession(
            id="logout-session-id",
            member_id=member.id,
            created_at=now,
            last_seen_at=now,
            expires_at=now + timedelta(days=180),
        )
    )
    db_session.commit()

    with _create_test_client(db_session, tmp_path) as client:
        client.cookies.set("familytime_session", "logout-session-id")
        assert client.get("/api/me").status_code == 200

        logout_res = client.post("/auth/logout")
        assert logout_res.status_code == 200
        assert db_session.scalar(select(AuthSession).where(AuthSession.id == "logout-session-id")) is None

        set_cookies = logout_res.headers.get_list("set-cookie")
        assert any("familytime_session=" in c and "max-age=0" in c.lower() for c in set_cookies)

        assert client.get("/api/me").status_code == 401


def test_deactivating_member_blocks_immediately(db_session: Session, tmp_path: Path) -> None:
    member = Member(
        email="aunt@family.org",
        display_name="고모",
        is_active=True,
        is_system_admin=False,
    )
    db_session.add(member)
    db_session.commit()

    now = utcnow()
    db_session.add(
        AuthSession(
            id="active-session-id",
            member_id=member.id,
            created_at=now,
            last_seen_at=now,
            expires_at=now + timedelta(days=180),
        )
    )
    db_session.commit()

    with _create_test_client(db_session, tmp_path) as client:
        client.cookies.set("familytime_session", "active-session-id")
        assert client.get("/api/me").status_code == 200

        member.is_active = False
        db_session.commit()

        assert client.get("/api/me").status_code == 403


def test_auth_endpoints_are_rate_limited_per_ip(db_session: Session, tmp_path: Path) -> None:
    with _create_test_client(
        db_session, tmp_path, rate_limit_max=3, rate_limit_window=60
    ) as client:
        headers_ip1 = {"X-Forwarded-For": "203.0.113.10"}
        for _ in range(3):
            res = client.get("/auth/google/login", headers=headers_ip1, follow_redirects=False)
            assert res.status_code == 302

        limited = client.get("/auth/google/login", headers=headers_ip1, follow_redirects=False)
        assert limited.status_code == 429

        headers_ip2 = {"X-Forwarded-For": "203.0.113.11"}
        other_ip = client.get("/auth/google/login", headers=headers_ip2, follow_redirects=False)
        assert other_ip.status_code == 302

        health = client.get("/api/health", headers=headers_ip1)
        assert health.status_code == 200
