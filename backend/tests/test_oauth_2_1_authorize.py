import hashlib
import re
from datetime import timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.oauth import GoogleUserInfo, get_google_oauth_client
from app.auth.sessions import create_db_session
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import Member, OAuthAuthorizationCode, ensure_utc
from app.oauth.service import register_dcr_client

VALID_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
VALID_REDIRECT_URI = "https://gemini.google.com/oauth/callback"


def _make_client(
    db_session: Session,
    tmp_path: Path,
    *,
    app_env: str = "production",
    dev_auth_bypass: bool = False,
    public_base_url: str = "https://family.ts.net:8443",
) -> TestClient:
    settings = Settings(
        app_env=app_env,  # type: ignore[arg-type]
        dev_auth_bypass=dev_auth_bypass,
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        public_base_url=public_base_url,
        google_client_id="test-google-client-id",
        google_client_secret="test-google-client-secret",
        google_redirect_uri=f"{public_base_url}/auth/google/callback",
        session_cookie_secure=False,
        oauth_state_secret="test-oauth-state-secret",
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app)


def _seed_client_and_member(db_session: Session) -> tuple[str, Member]:
    oauth_client, _ = register_dcr_client(
        db_session,
        client_name="Gemini App",
        redirect_uris=[VALID_REDIRECT_URI],
        token_endpoint_auth_method="none",
        ttl_hours=24,
    )
    member = Member(email="mom@family.org", display_name="엄마", is_active=True)
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)
    return oauth_client.client_id, member


@pytest.mark.parametrize(
    "override_params",
    [
        {"client_id": "unknown_client"},
        {"redirect_uri": "https://evil.example.com/callback"},
        {"redirect_uri": "https://gemini.google.com/oauth/callback?extra=1"},
        {"response_type": "token"},
        {"code_challenge_method": "plain"},
        {"code_challenge_method": ""},
        {"code_challenge": "too_short"},
        {"code_challenge": "invalid!chars!" + "a" * 35},
        {"scope": "mcp:write"},
        {"resource": "https://other.example.com/mcp"},
    ],
)
def test_authorize_rejects_invalid_requests_without_redirecting(
    db_session: Session,
    tmp_path: Path,
    override_params: dict[str, str],
) -> None:
    """GET /oauth/authorize rejects invalid client, redirect_uri, PKCE, scope, or resource."""
    client_id, member = _seed_client_and_member(db_session)
    auth_session = create_db_session(db_session, member, ttl_days=180)

    params = {
        "client_id": client_id,
        "redirect_uri": VALID_REDIRECT_URI,
        "response_type": "code",
        "code_challenge": VALID_CHALLENGE,
        "code_challenge_method": "S256",
        "scope": "mcp:read",
        "state": "xyz-123",
        "resource": "https://family.ts.net:8443/mcp",
    }
    params.update(override_params)

    with _make_client(db_session, tmp_path) as client:
        client.cookies.set("familytime_session", auth_session.id)
        res = client.get("/oauth/authorize", params=params, follow_redirects=False)

    assert res.status_code == 400
    assert "location" not in res.headers


class _FakeGoogleOAuthClient:
    def __init__(self, email: str) -> None:
        self._email = email

    def exchange_code_for_userinfo(
        self,
        *,
        code: str,
        code_verifier: str,
        redirect_uri: str,
    ) -> GoogleUserInfo:
        return GoogleUserInfo(email=self._email, email_verified=True, name="엄마")


def test_authorize_unauthenticated_redirects_to_google_login_and_returns_safely(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """Unauthenticated /oauth/authorize redirects to Google login and returns to /oauth/authorize."""
    client_id, member = _seed_client_and_member(db_session)
    params = {
        "client_id": client_id,
        "redirect_uri": VALID_REDIRECT_URI,
        "response_type": "code",
        "code_challenge": VALID_CHALLENGE,
        "code_challenge_method": "S256",
        "scope": "mcp:read",
        "state": "state-abc",
    }

    with _make_client(db_session, tmp_path) as client:
        client.app.dependency_overrides[get_google_oauth_client] = lambda: _FakeGoogleOAuthClient(
            member.email
        )
        res = client.get("/oauth/authorize", params=params, follow_redirects=False)
        assert res.status_code == 302
        location = urlsplit(res.headers["location"])
        assert location.path == "/auth/google/login"
        next_param = parse_qs(location.query)["next"][0]
        assert next_param.startswith("/oauth/authorize?")

        google_login_res = client.get(res.headers["location"], follow_redirects=False)
        assert google_login_res.status_code == 302
        google_state = parse_qs(urlsplit(google_login_res.headers["location"]).query)["state"][0]

        callback_res = client.get(
            "/auth/google/callback",
            params={"code": "google-code", "state": google_state},
            follow_redirects=False,
        )
        assert callback_res.status_code == 302
        assert callback_res.headers["location"] == next_param

        consent_res = client.get(callback_res.headers["location"], follow_redirects=False)
        assert consent_res.status_code == 200


@pytest.mark.parametrize(
    "malicious_next",
    [
        "https://evil.com/steal",
        "http://evil.com/steal",
        "//evil.com/steal",
        "/\\evil.com/steal",
        "javascript:alert(1)",
        "/api/members",
        "oauth/authorize?client_id=abc",
        "/oauth/authorize\r\nLocation: https://evil.com",
    ],
)
def test_google_login_blocks_open_redirect_next_urls(
    db_session: Session,
    tmp_path: Path,
    malicious_next: str,
) -> None:
    """Google OAuth login/callback blocks external, protocol-relative, and non-authorize next URLs."""
    _, member = _seed_client_and_member(db_session)

    with _make_client(db_session, tmp_path) as client:
        client.app.dependency_overrides[get_google_oauth_client] = lambda: _FakeGoogleOAuthClient(
            member.email
        )
        login_res = client.get(
            "/auth/google/login",
            params={"next": malicious_next},
            follow_redirects=False,
        )
        assert login_res.status_code == 302
        google_state = parse_qs(urlsplit(login_res.headers["location"]).query)["state"][0]

        callback_res = client.get(
            "/auth/google/callback",
            params={"code": "google-code", "state": google_state},
            follow_redirects=False,
        )
        assert callback_res.status_code == 302
        assert callback_res.headers["location"] == "/"


def test_authorize_unauthenticated_with_dev_auth_bypass_redirects_to_dev_login_and_returns(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """In development + DEV_AUTH_BYPASS, unauthenticated /oauth/authorize uses dev login and returns."""
    client_id, _ = _seed_client_and_member(db_session)
    params = {
        "client_id": client_id,
        "redirect_uri": VALID_REDIRECT_URI,
        "response_type": "code",
        "code_challenge": VALID_CHALLENGE,
        "code_challenge_method": "S256",
        "state": "dev-state",
    }

    with _make_client(
        db_session, tmp_path, app_env="development", dev_auth_bypass=True
    ) as client:
        res = client.get("/oauth/authorize", params=params, follow_redirects=False)
        assert res.status_code == 302
        location = urlsplit(res.headers["location"])
        assert location.path == "/auth/dev/login"
        next_param = parse_qs(location.query)["next"][0]
        assert next_param.startswith("/oauth/authorize?")

        dev_page = client.get(res.headers["location"], follow_redirects=False)
        assert dev_page.status_code == 200
        assert "owner" in dev_page.text

        select_res = client.post(
            "/auth/dev/login/select",
            data={"persona": "owner", "next": next_param},
            follow_redirects=False,
        )
        assert select_res.status_code == 302
        assert select_res.headers["location"] == next_param

        consent_res = client.get(select_res.headers["location"], follow_redirects=False)
        assert consent_res.status_code == 200

        blocked_res = client.post(
            "/auth/dev/login/select",
            data={"persona": "owner", "next": "https://evil.com/phish"},
            follow_redirects=False,
        )
        assert blocked_res.status_code == 302
        assert blocked_res.headers["location"] == "/"


def _extract_csrf_token(html_text: str) -> str:
    match = re.search(r'name="csrf_token"\s+value="([^"]+)"', html_text)
    assert match is not None, "csrf_token hidden input not found"
    return match.group(1)


def test_authorize_renders_consent_screen_with_escaped_client_name_host_scope_and_csrf(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """Authenticated GET /oauth/authorize renders HTML consent screen with escaped client name."""
    oauth_client, _ = register_dcr_client(
        db_session,
        client_name="<script>alert(1)</script> Gemini",
        redirect_uris=[VALID_REDIRECT_URI],
        token_endpoint_auth_method="none",
        ttl_hours=24,
    )
    member = Member(email="mom@family.org", display_name="엄마", is_active=True)
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)
    auth_session = create_db_session(db_session, member, ttl_days=180)

    params = {
        "client_id": oauth_client.client_id,
        "redirect_uri": VALID_REDIRECT_URI,
        "response_type": "code",
        "code_challenge": VALID_CHALLENGE,
        "code_challenge_method": "S256",
        "scope": "mcp:read",
        "state": "consent-state",
    }

    with _make_client(db_session, tmp_path) as client:
        client.cookies.set("familytime_session", auth_session.id)
        res = client.get("/oauth/authorize", params=params, follow_redirects=False)

    assert res.status_code == 200
    assert res.headers.get("cache-control") == "no-store"
    assert "<script>alert(1)</script>" not in res.text
    assert "&lt;script&gt;alert(1)&lt;/script&gt; Gemini" in res.text
    assert "gemini.google.com" in res.text
    assert "mcp:read" in res.text
    assert "mom@family.org" in res.text
    assert _extract_csrf_token(res.text)
    assert "familytime_oauth_csrf" in res.cookies


def test_authorize_post_rejects_missing_tampered_or_cross_member_csrf(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """POST /oauth/authorize rejects missing, tampered, cookie-less, or cross-member CSRF tokens."""
    client_id, member_a = _seed_client_and_member(db_session)
    member_b = Member(email="dad@family.org", display_name="아빠", is_active=True)
    db_session.add(member_b)
    db_session.commit()
    db_session.refresh(member_b)

    session_a = create_db_session(db_session, member_a, ttl_days=180)
    session_b = create_db_session(db_session, member_b, ttl_days=180)

    params = {
        "client_id": client_id,
        "redirect_uri": VALID_REDIRECT_URI,
        "response_type": "code",
        "code_challenge": VALID_CHALLENGE,
        "code_challenge_method": "S256",
        "scope": "mcp:read",
        "state": "csrf-state",
    }

    with _make_client(db_session, tmp_path) as client:
        client.cookies.set("familytime_session", session_a.id)
        get_res = client.get("/oauth/authorize", params=params, follow_redirects=False)
        csrf_token = _extract_csrf_token(get_res.text)

        base_form = {
            "client_id": client_id,
            "redirect_uri": VALID_REDIRECT_URI,
            "response_type": "code",
            "code_challenge": VALID_CHALLENGE,
            "code_challenge_method": "S256",
            "scope": "mcp:read",
            "state": "csrf-state",
            "decision": "approve",
        }

        missing_res = client.post("/oauth/authorize", data=base_form, follow_redirects=False)
        assert missing_res.status_code == 403

        tampered_res = client.post(
            "/oauth/authorize",
            data={**base_form, "csrf_token": f"{csrf_token}tampered"},
            follow_redirects=False,
        )
        assert tampered_res.status_code == 403

        # Cross-member attempt: Member B uses Member A's CSRF token + cookie
        client.cookies.set("familytime_session", session_b.id)
        cross_res = client.post(
            "/oauth/authorize",
            data={**base_form, "csrf_token": csrf_token},
            follow_redirects=False,
        )
        assert cross_res.status_code == 403

        # Missing CSRF cookie
        client.cookies.set("familytime_session", session_a.id)
        client.cookies.delete("familytime_oauth_csrf")
        no_cookie_res = client.post(
            "/oauth/authorize",
            data={**base_form, "csrf_token": csrf_token},
            follow_redirects=False,
        )
        assert no_cookie_res.status_code == 403


def test_authorize_approve_issues_one_time_hashed_code_and_redirects(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """Approving consent creates a 5-min SHA-256 hashed authorization code and redirects with code+state."""
    client_id, member = _seed_client_and_member(db_session)
    auth_session = create_db_session(db_session, member, ttl_days=180)
    params = {
        "client_id": client_id,
        "redirect_uri": VALID_REDIRECT_URI,
        "response_type": "code",
        "code_challenge": VALID_CHALLENGE,
        "code_challenge_method": "S256",
        "scope": "mcp:read",
        "state": "approve-state-99",
        "resource": "https://family.ts.net:8443/mcp",
    }

    with _make_client(db_session, tmp_path) as client:
        client.cookies.set("familytime_session", auth_session.id)
        get_res = client.get("/oauth/authorize", params=params, follow_redirects=False)
        csrf_token = _extract_csrf_token(get_res.text)

        post_res = client.post(
            "/oauth/authorize",
            data={
                **params,
                "csrf_token": csrf_token,
                "decision": "approve",
            },
            follow_redirects=False,
        )

    assert post_res.status_code == 302
    redirected = urlsplit(post_res.headers["location"])
    assert f"{redirected.scheme}://{redirected.netloc}{redirected.path}" == VALID_REDIRECT_URI
    query = parse_qs(redirected.query)
    raw_code = query["code"][0]
    assert raw_code
    assert query["state"] == ["approve-state-99"]

    code_rows = list(db_session.scalars(select(OAuthAuthorizationCode)).all())
    assert len(code_rows) == 1
    row = code_rows[0]
    assert row.code_hash == hashlib.sha256(raw_code.encode("utf-8")).hexdigest()
    assert row.code_hash != raw_code
    assert row.member_id == member.id
    assert row.redirect_uri == VALID_REDIRECT_URI
    assert row.code_challenge == VALID_CHALLENGE
    assert row.code_challenge_method == "S256"
    assert row.scope == "mcp:read"
    assert row.resource == "https://family.ts.net:8443/mcp"
    assert row.used_at is None
    assert ensure_utc(row.expires_at) - ensure_utc(row.created_at) == timedelta(minutes=5)


def test_authorize_deny_redirects_with_access_denied_and_creates_no_code(
    db_session: Session,
    tmp_path: Path,
) -> None:
    """Denying consent redirects with error=access_denied and state without issuing a code."""
    client_id, member = _seed_client_and_member(db_session)
    auth_session = create_db_session(db_session, member, ttl_days=180)
    params = {
        "client_id": client_id,
        "redirect_uri": VALID_REDIRECT_URI,
        "response_type": "code",
        "code_challenge": VALID_CHALLENGE,
        "code_challenge_method": "S256",
        "scope": "mcp:read",
        "state": "deny-state-42",
    }

    with _make_client(db_session, tmp_path) as client:
        client.cookies.set("familytime_session", auth_session.id)
        get_res = client.get("/oauth/authorize", params=params, follow_redirects=False)
        csrf_token = _extract_csrf_token(get_res.text)

        post_res = client.post(
            "/oauth/authorize",
            data={
                **params,
                "csrf_token": csrf_token,
                "decision": "deny",
            },
            follow_redirects=False,
        )

    assert post_res.status_code == 302
    redirected = urlsplit(post_res.headers["location"])
    assert f"{redirected.scheme}://{redirected.netloc}{redirected.path}" == VALID_REDIRECT_URI
    query = parse_qs(redirected.query)
    assert query["error"] == ["access_denied"]
    assert query["state"] == ["deny-state-42"]
    assert "code" not in query
    assert db_session.scalars(select(OAuthAuthorizationCode)).all() == []
