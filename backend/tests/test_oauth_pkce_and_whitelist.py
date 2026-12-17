import base64
import hashlib
from collections.abc import Generator
from pathlib import Path
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.oauth import GoogleUserInfo, get_google_oauth_client
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import AuthAccessLog, Member


class FakeGoogleOAuthClient:
    def __init__(self, user_info: GoogleUserInfo) -> None:
        self.user_info = user_info
        self.calls: list[dict[str, str]] = []

    def exchange_code_for_userinfo(
        self,
        *,
        code: str,
        code_verifier: str,
        redirect_uri: str,
    ) -> GoogleUserInfo:
        self.calls.append(
            {
                "code": code,
                "code_verifier": code_verifier,
                "redirect_uri": redirect_uri,
            }
        )
        return self.user_info


def _make_oauth_client(
    db_session: Session,
    tmp_path: Path,
    fake_google: FakeGoogleOAuthClient,
) -> Generator[TestClient, None, None]:
    settings = Settings(
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        google_client_id="test-google-client-id",
        google_client_secret="test-google-client-secret",
        google_redirect_uri="https://testserver/auth/google/callback",
        oauth_state_secret="test-oauth-state-secret",
        session_cookie_secure=True,
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    app.dependency_overrides[get_google_oauth_client] = lambda: fake_google

    with TestClient(app, base_url="https://testserver") as test_client:
        yield test_client


def _pkce_s256(verifier: str) -> str:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")


def test_unauthenticated_me_returns_401_without_leaking_family_data(
    db_session: Session, tmp_path: Path
) -> None:
    db_session.add(
        Member(
            email="secret.mom@family.org",
            display_name="장현엄마",
            is_active=True,
            is_system_admin=True,
        )
    )
    db_session.commit()

    fake_google = FakeGoogleOAuthClient(
        GoogleUserInfo(email="secret.mom@family.org", email_verified=True)
    )
    for client in _make_oauth_client(db_session, tmp_path, fake_google):
        res = client.get("/api/me")
        assert res.status_code == 401
        assert "secret.mom" not in res.text
        assert "장현엄마" not in res.text
        assert "Subject" not in res.text
        assert "Tracker" not in res.text


def test_oauth_pkce_login_and_callback_issues_secure_httponly_cookie(
    db_session: Session, tmp_path: Path
) -> None:
    db_session.add(
        Member(
            email="mom@family.org",
            display_name="엄마",
            is_active=True,
            is_system_admin=False,
        )
    )
    db_session.commit()

    fake_google = FakeGoogleOAuthClient(
        GoogleUserInfo(email="Mom@Family.org", email_verified=True, name="Mom")
    )

    for client in _make_oauth_client(db_session, tmp_path, fake_google):
        login_res = client.get("/auth/google/login", follow_redirects=False)
        assert login_res.status_code == 302

        location = urlparse(login_res.headers["location"])
        assert location.netloc == "accounts.google.com"
        params = parse_qs(location.query)
        assert params["client_id"] == ["test-google-client-id"]
        assert params["response_type"] == ["code"]
        assert params["code_challenge_method"] == ["S256"]
        state = params["state"][0]
        code_challenge = params["code_challenge"][0]

        callback_res = client.get(
            "/auth/google/callback",
            params={"code": "google-auth-code-123", "state": state},
            follow_redirects=False,
        )
        assert callback_res.status_code == 302
        assert callback_res.headers["location"] == "/"
        assert "google-auth-code-123" not in callback_res.headers["location"]

        assert len(fake_google.calls) == 1
        assert fake_google.calls[0]["code"] == "google-auth-code-123"
        assert _pkce_s256(fake_google.calls[0]["code_verifier"]) == code_challenge

        set_cookies = callback_res.headers.get_list("set-cookie")
        session_cookie_header = next(c for c in set_cookies if "familytime_session=" in c)
        lower_header = session_cookie_header.lower()
        assert "httponly" in lower_header
        assert "secure" in lower_header
        assert "samesite=lax" in lower_header

        me_res = client.get("/api/me")
        assert me_res.status_code == 200
        assert me_res.json()["email"] == "mom@family.org"
        assert me_res.json()["display_name"] == "엄마"
        assert me_res.json()["is_system_admin"] is False


def test_oauth_callback_rejects_mismatched_state(db_session: Session, tmp_path: Path) -> None:
    fake_google = FakeGoogleOAuthClient(
        GoogleUserInfo(email="mom@family.org", email_verified=True)
    )
    for client in _make_oauth_client(db_session, tmp_path, fake_google):
        client.get("/auth/google/login", follow_redirects=False)
        res = client.get(
            "/auth/google/callback",
            params={"code": "code-1", "state": "wrong-state"},
            follow_redirects=False,
        )
        assert res.status_code == 400
        assert len(fake_google.calls) == 0


@pytest.mark.parametrize("inactive_member", [False, True])
def test_non_whitelisted_or_inactive_google_account_returns_403_and_logs_attempt(
    db_session: Session, tmp_path: Path, inactive_member: bool
) -> None:
    if inactive_member:
        db_session.add(
            Member(
                email="blocked@family.org",
                display_name="비활성가족",
                is_active=False,
                is_system_admin=False,
            )
        )
        db_session.commit()
        target_email = "blocked@family.org"
    else:
        target_email = "stranger@example.com"

    fake_google = FakeGoogleOAuthClient(
        GoogleUserInfo(email=target_email, email_verified=True)
    )
    for client in _make_oauth_client(db_session, tmp_path, fake_google):
        login_res = client.get("/auth/google/login", follow_redirects=False)
        state = parse_qs(urlparse(login_res.headers["location"]).query)["state"][0]

        res = client.get(
            "/auth/google/callback",
            params={"code": "code-403", "state": state},
            follow_redirects=False,
        )
        assert res.status_code == 403
        assert "등록되지 않은 가족 계정입니다" in res.text
        assert "비활성가족" not in res.text
        assert not any("familytime_session=" in c for c in res.headers.get_list("set-cookie"))

        logs = db_session.scalars(select(AuthAccessLog)).all()
        assert len(logs) == 1
        assert logs[0].email == target_email
        assert logs[0].ip_address
        assert logs[0].attempted_at is not None
