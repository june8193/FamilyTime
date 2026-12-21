import base64
import hashlib
import re
from datetime import timedelta
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.api_keys import create_member_api_key
from app.auth.sessions import create_db_session
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import (
    Member,
    OAuthAuthorizationCode,
    OAuthGrant,
    OAuthToken,
    Tracker,
    TrackerCategory,
    TrackerMembership,
    TrackerRole,
    ensure_utc,
    utcnow,
)
from app.oauth.service import create_preregistered_client, register_dcr_client

REDIRECT_URI = "https://gemini.google.com/oauth/callback"
PUBLIC_BASE_URL = "https://family.ts.net:8443"


def _pkce_pair(verifier: str = "a" * 43) -> tuple[str, str]:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def _make_client(
    db_session: Session,
    tmp_path: Path,
    *,
    public_base_url: str = PUBLIC_BASE_URL,
) -> TestClient:
    settings = Settings(
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        public_base_url=public_base_url,
        google_client_id="test-google-client-id",
        google_client_secret="test-google-client-secret",
        google_redirect_uri=f"{public_base_url}/auth/google/callback",
        session_cookie_secure=False,
        oauth_state_secret="test-oauth-state-secret",
        log_dir=tmp_path / "logs",
        logging_config_path=tmp_path / "logging_config.json",
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, base_url="https://testserver")


def _issue_auth_code_via_consent(
    client: TestClient,
    db_session: Session,
    *,
    client_id: str,
    member: Member,
    code_challenge: str,
    redirect_uri: str = REDIRECT_URI,
) -> str:
    auth_session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.set("familytime_session", auth_session.id)
    r_get = client.get(
        "/oauth/authorize",
        params={
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "scope": "mcp:read",
            "state": "st-1",
            "resource": f"{PUBLIC_BASE_URL}/mcp",
        },
        follow_redirects=False,
    )
    assert r_get.status_code == 200
    match = re.search(r'name="csrf_token" value="([^"]+)"', r_get.text)
    assert match is not None
    csrf_token = match.group(1)
    r_post = client.post(
        "/oauth/authorize",
        data={
            "csrf_token": csrf_token,
            "decision": "approve",
            "client_id": client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "code_challenge": code_challenge,
            "code_challenge_method": "S256",
            "scope": "mcp:read",
            "state": "st-1",
            "resource": f"{PUBLIC_BASE_URL}/mcp",
        },
        follow_redirects=False,
    )
    assert r_post.status_code == 302
    client.cookies.clear()
    query = parse_qs(urlsplit(r_post.headers["location"]).query)
    return query["code"][0]


def test_token_exchange_authorization_code_public_and_single_use(
    db_session: Session, tmp_path: Path
) -> None:
    """POST /oauth/token exchanges a one-time PKCE code for 1h access & 180d refresh tokens."""
    oauth_client, _ = register_dcr_client(
        db_session,
        client_name="Gemini App",
        redirect_uris=[REDIRECT_URI],
        token_endpoint_auth_method="none",
        ttl_hours=24,
    )
    member = Member(email="mom@family.org", display_name="엄마", is_active=True)
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)

    verifier, challenge = _pkce_pair("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")
    with _make_client(db_session, tmp_path) as client:
        raw_code = _issue_auth_code_via_consent(
            client,
            db_session,
            client_id=oauth_client.client_id,
            member=member,
            code_challenge=challenge,
        )

        # Wrong code_verifier -> 400 invalid_grant (code must remain unused or rejected)
        r_bad_pkce = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "code_verifier": "wrong_" + "b" * 40,
            },
        )
        assert r_bad_pkce.status_code == 400
        assert r_bad_pkce.json()["error"] == "invalid_grant"

        # Wrong redirect_uri -> 400 invalid_grant
        r_bad_uri = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": "https://other.example.com/cb",
                "client_id": oauth_client.client_id,
                "code_verifier": verifier,
            },
        )
        assert r_bad_uri.status_code == 400
        assert r_bad_uri.json()["error"] == "invalid_grant"

        # Valid exchange -> 200 with 1h access token and 180d refresh token
        before = utcnow()
        r_ok = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "code_verifier": verifier,
            },
        )
        assert r_ok.status_code == 200
        assert r_ok.headers.get("cache-control") == "no-store"
        body = r_ok.json()
        assert body["token_type"] == "Bearer"
        assert body["expires_in"] == 3600
        assert body["scope"] == "mcp:read"
        assert body["access_token"]
        assert body["refresh_token"]
        assert not body["access_token"].startswith("ft_")

        # Tokens stored only as SHA-256 hashes in DB
        stored_tokens = list(db_session.scalars(select(OAuthToken)).all())
        assert len(stored_tokens) == 2
        access_row = next(t for t in stored_tokens if t.token_type == "access")
        refresh_row = next(t for t in stored_tokens if t.token_type == "refresh")
        assert access_row.token_hash == hashlib.sha256(body["access_token"].encode()).hexdigest()
        assert refresh_row.token_hash == hashlib.sha256(body["refresh_token"].encode()).hexdigest()
        assert ensure_utc(access_row.expires_at) >= before + timedelta(minutes=59)
        assert ensure_utc(access_row.expires_at) <= utcnow() + timedelta(minutes=61)
        assert ensure_utc(refresh_row.expires_at) >= before + timedelta(days=179)

        # Duplicate use of the same authorization code -> 400 invalid_grant
        r_reuse = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "code_verifier": verifier,
            },
        )
        assert r_reuse.status_code == 400
        assert r_reuse.json()["error"] == "invalid_grant"


def test_token_exchange_confidential_client_secret_and_expired_code(
    db_session: Session, tmp_path: Path
) -> None:
    """Confidential clients require valid client_secret; expired codes are rejected."""
    admin = Member(
        email="admin@family.org", display_name="관리자", is_active=True, is_system_admin=True
    )
    db_session.add(admin)
    db_session.commit()
    db_session.refresh(admin)

    oauth_client, raw_secret = create_preregistered_client(
        db_session, admin=admin, client_name="Manual App", redirect_uris=[REDIRECT_URI]
    )
    verifier, challenge = _pkce_pair("x" * 50)

    with _make_client(db_session, tmp_path) as client:
        raw_code = _issue_auth_code_via_consent(
            client,
            db_session,
            client_id=oauth_client.client_id,
            member=admin,
            code_challenge=challenge,
        )

        # Missing/wrong client_secret -> 401 invalid_client
        r_no_sec = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "code_verifier": verifier,
            },
        )
        assert r_no_sec.status_code == 401
        assert r_no_sec.json()["error"] == "invalid_client"

        # Valid client_secret_post -> 200
        r_ok = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "client_secret": raw_secret,
                "code_verifier": verifier,
            },
        )
        assert r_ok.status_code == 200

        # Expired code -> 400 invalid_grant
        raw_code_2 = _issue_auth_code_via_consent(
            client,
            db_session,
            client_id=oauth_client.client_id,
            member=admin,
            code_challenge=challenge,
        )
        code_row = db_session.scalar(
            select(OAuthAuthorizationCode).where(
                OAuthAuthorizationCode.code_hash
                == hashlib.sha256(raw_code_2.encode()).hexdigest()
            )
        )
        assert code_row is not None
        code_row.expires_at = utcnow() - timedelta(seconds=1)
        db_session.commit()

        r_expired = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code_2,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "client_secret": raw_secret,
                "code_verifier": verifier,
            },
        )
        assert r_expired.status_code == 400
        assert r_expired.json()["error"] == "invalid_grant"


def test_refresh_token_rotation_sliding_expiry_and_reuse_detection(
    db_session: Session, tmp_path: Path
) -> None:
    """Refresh token rotates with 180d sliding expiry; reuse revokes the entire grant."""
    oauth_client, _ = register_dcr_client(
        db_session,
        client_name="Gemini App",
        redirect_uris=[REDIRECT_URI],
        token_endpoint_auth_method="none",
        ttl_hours=24,
    )
    member = Member(email="dad@family.org", display_name="아빠", is_active=True)
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)

    verifier, challenge = _pkce_pair("y" * 50)
    with _make_client(db_session, tmp_path) as client:
        raw_code = _issue_auth_code_via_consent(
            client,
            db_session,
            client_id=oauth_client.client_id,
            member=member,
            code_challenge=challenge,
        )
        r_tok = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "code_verifier": verifier,
            },
        )
        assert r_tok.status_code == 200
        refresh_1 = r_tok.json()["refresh_token"]

        # Simulate 30 days elapsed on the stored refresh_1 so sliding renewal is observable
        r1_row = db_session.scalar(
            select(OAuthToken).where(
                OAuthToken.token_hash == hashlib.sha256(refresh_1.encode()).hexdigest()
            )
        )
        assert r1_row is not None
        r1_row.expires_at = utcnow() + timedelta(days=150)
        db_session.commit()

        # Rotate refresh_1 -> refresh_2
        before_rotate = utcnow()
        r_rot = client.post(
            "/oauth/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_1,
                "client_id": oauth_client.client_id,
            },
        )
        assert r_rot.status_code == 200
        rot_body = r_rot.json()
        refresh_2 = rot_body["refresh_token"]
        access_2 = rot_body["access_token"]
        assert refresh_2 != refresh_1
        assert access_2 != r_tok.json()["access_token"]

        r2_row = db_session.scalar(
            select(OAuthToken).where(
                OAuthToken.token_hash == hashlib.sha256(refresh_2.encode()).hexdigest()
            )
        )
        assert r2_row is not None
        assert ensure_utc(r2_row.expires_at) >= before_rotate + timedelta(days=179)

        # Reuse of already-rotated refresh_1 -> 400 invalid_grant AND entire grant revoked
        r_reuse = client.post(
            "/oauth/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_1,
                "client_id": oauth_client.client_id,
            },
        )
        assert r_reuse.status_code == 400
        assert r_reuse.json()["error"] == "invalid_grant"

        db_session.expire_all()
        grant = db_session.scalar(select(OAuthGrant).where(OAuthGrant.member_id == member.id))
        assert grant is not None
        assert grant.revoked_at is not None

        # Subsequent use of refresh_2 must also fail
        r_after_revoke = client.post(
            "/oauth/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_2,
                "client_id": oauth_client.client_id,
            },
        )
        assert r_after_revoke.status_code == 400
        assert r_after_revoke.json()["error"] == "invalid_grant"

        # Unsupported grant_type -> 400 unsupported_grant_type
        r_unsup = client.post(
            "/oauth/token",
            data={
                "grant_type": "client_credentials",
                "client_id": oauth_client.client_id,
            },
        )
        assert r_unsup.status_code == 400
        assert r_unsup.json()["error"] == "unsupported_grant_type"


def test_revoke_endpoint_rfc7009_revokes_grant_and_all_tokens(
    db_session: Session, tmp_path: Path
) -> None:
    """POST /oauth/revoke revokes the entire grant and returns 200 even for unknown tokens."""
    oauth_client, _ = register_dcr_client(
        db_session,
        client_name="Gemini App",
        redirect_uris=[REDIRECT_URI],
        token_endpoint_auth_method="none",
        ttl_hours=24,
    )
    member = Member(email="sister@family.org", display_name="고모", is_active=True)
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)

    verifier, challenge = _pkce_pair("z" * 50)
    with _make_client(db_session, tmp_path) as client:
        raw_code = _issue_auth_code_via_consent(
            client,
            db_session,
            client_id=oauth_client.client_id,
            member=member,
            code_challenge=challenge,
        )
        r_tok = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "code_verifier": verifier,
            },
        )
        assert r_tok.status_code == 200
        access_token = r_tok.json()["access_token"]
        refresh_token = r_tok.json()["refresh_token"]

        # Revoke via access_token -> 200 OK and grant + refresh_token are also revoked
        r_rev = client.post(
            "/oauth/revoke",
            data={
                "token": access_token,
                "token_type_hint": "access_token",
                "client_id": oauth_client.client_id,
            },
        )
        assert r_rev.status_code == 200

        db_session.expire_all()
        grant = db_session.scalar(select(OAuthGrant).where(OAuthGrant.member_id == member.id))
        assert grant is not None
        assert grant.revoked_at is not None
        tokens = list(db_session.scalars(select(OAuthToken).where(OAuthToken.grant_id == grant.id)))
        assert all(t.revoked_at is not None for t in tokens)

        # Refresh token from the revoked grant can no longer be used
        r_ref_after = client.post(
            "/oauth/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": refresh_token,
                "client_id": oauth_client.client_id,
            },
        )
        assert r_ref_after.status_code == 400
        assert r_ref_after.json()["error"] == "invalid_grant"

        # Unknown / already-revoked token -> still 200 OK per RFC 7009
        r_unknown = client.post(
            "/oauth/revoke",
            data={"token": "oat_nonexistent_token", "client_id": oauth_client.client_id},
        )
        assert r_unknown.status_code == 200


def _mcp_init_payload(request_id: int = 1) -> dict:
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


def _mcp_headers(token: str, session_id: str | None = None) -> dict[str, str]:
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }
    if session_id is not None:
        headers["Mcp-Session-Id"] = session_id
    return headers


def test_mcp_dual_auth_oauth_and_api_key_www_authenticate_and_realtime_permissions(
    db_session: Session, tmp_path: Path
) -> None:
    """/mcp accepts both ft_ API keys and OAuth access tokens, inherits live permissions, and returns resource_metadata 401."""
    oauth_client, _ = register_dcr_client(
        db_session,
        client_name="Gemini App",
        redirect_uris=[REDIRECT_URI],
        token_endpoint_auth_method="none",
        ttl_hours=24,
    )
    member = Member(
        email="mom@family.org", display_name="엄마", is_active=True, is_system_admin=False
    )
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)

    tracker = Tracker(name="장현 육아", category=TrackerCategory.BABYCARE)
    db_session.add(tracker)
    db_session.commit()
    db_session.refresh(tracker)

    _, raw_api_key = create_member_api_key(db_session, member, "Antigravity")
    verifier, challenge = _pkce_pair("m" * 50)

    with _make_client(db_session, tmp_path) as client:
        # Unauthenticated /mcp -> 401 with WWW-Authenticate resource_metadata
        r_unauth = client.post("/mcp", json=_mcp_init_payload())
        assert r_unauth.status_code == 401
        assert (
            r_unauth.headers.get("www-authenticate")
            == f'Bearer resource_metadata="{PUBLIC_BASE_URL}/.well-known/oauth-protected-resource"'
        )

        # Static ft_ API key still works
        r_key = client.post("/mcp", headers=_mcp_headers(raw_api_key), json=_mcp_init_payload(1))
        assert r_key.status_code == 200

        # Obtain OAuth access token
        raw_code = _issue_auth_code_via_consent(
            client,
            db_session,
            client_id=oauth_client.client_id,
            member=member,
            code_challenge=challenge,
        )
        r_tok = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "code_verifier": verifier,
            },
        )
        assert r_tok.status_code == 200
        access_token = r_tok.json()["access_token"]

        grant = db_session.scalar(select(OAuthGrant).where(OAuthGrant.member_id == member.id))
        assert grant is not None
        grant.last_used_at = None
        db_session.commit()

        # Initialize MCP session with OAuth access token
        r_oauth_init = client.post(
            "/mcp", headers=_mcp_headers(access_token), json=_mcp_init_payload(2)
        )
        assert r_oauth_init.status_code == 200
        mcp_session_id = r_oauth_init.headers["mcp-session-id"]

        db_session.expire_all()
        grant = db_session.scalar(select(OAuthGrant).where(OAuthGrant.member_id == member.id))
        assert grant is not None and grant.last_used_at is not None

        # Before TrackerMembership is granted: list_trackers returns empty
        r_list_1 = client.post(
            "/mcp",
            headers=_mcp_headers(access_token, mcp_session_id),
            json={
                "jsonrpc": "2.0",
                "id": 3,
                "method": "tools/call",
                "params": {"name": "list_trackers", "arguments": {}},
            },
        )
        assert r_list_1.status_code == 200
        assert "장현 육아" not in r_list_1.text

        # Grant TrackerRole.VIEWER in real time -> next MCP call sees the tracker
        db_session.add(
            TrackerMembership(tracker_id=tracker.id, member_id=member.id, role=TrackerRole.VIEWER)
        )
        db_session.commit()
        r_list_2 = client.post(
            "/mcp",
            headers=_mcp_headers(access_token, mcp_session_id),
            json={
                "jsonrpc": "2.0",
                "id": 4,
                "method": "tools/call",
                "params": {"name": "list_trackers", "arguments": {}},
            },
        )
        assert r_list_2.status_code == 200
        assert "장현 육아" in r_list_2.text

        # System Admin real-time inheritance: get_system_log_summary denied before, allowed after
        r_logs_denied = client.post(
            "/mcp",
            headers=_mcp_headers(access_token, mcp_session_id),
            json={
                "jsonrpc": "2.0",
                "id": 5,
                "method": "tools/call",
                "params": {"name": "get_system_log_summary", "arguments": {}},
            },
        )
        assert r_logs_denied.status_code == 200
        assert r_logs_denied.json()["result"]["isError"] is True

        member.is_system_admin = True
        db_session.commit()
        r_logs_allowed = client.post(
            "/mcp",
            headers=_mcp_headers(access_token, mcp_session_id),
            json={
                "jsonrpc": "2.0",
                "id": 6,
                "method": "tools/call",
                "params": {"name": "get_system_log_summary", "arguments": {}},
            },
        )
        assert r_logs_allowed.status_code == 200
        assert r_logs_allowed.json()["result"].get("isError") is not True

        # Deactivating member immediately blocks /mcp with 401 + WWW-Authenticate
        member.is_active = False
        db_session.commit()
        r_inactive = client.post(
            "/mcp", headers=_mcp_headers(access_token), json=_mcp_init_payload(7)
        )
        assert r_inactive.status_code == 401
        assert "resource_metadata=" in (r_inactive.headers.get("www-authenticate") or "")

        # Reactivate member, then expire access token -> 401
        member.is_active = True
        acc_row = db_session.scalar(
            select(OAuthToken).where(
                OAuthToken.token_hash == hashlib.sha256(access_token.encode()).hexdigest()
            )
        )
        assert acc_row is not None
        acc_row.expires_at = utcnow() - timedelta(seconds=1)
        db_session.commit()
        r_expired = client.post(
            "/mcp", headers=_mcp_headers(access_token), json=_mcp_init_payload(8)
        )
        assert r_expired.status_code == 401


def test_oauth_access_token_is_rejected_on_rest_api_routes(
    db_session: Session, tmp_path: Path
) -> None:
    """OAuth access tokens must never authenticate REST /api/... endpoints (cookie-only isolation)."""
    oauth_client, _ = register_dcr_client(
        db_session,
        client_name="Gemini App",
        redirect_uris=[REDIRECT_URI],
        token_endpoint_auth_method="none",
        ttl_hours=24,
    )
    member = Member(email="isolated@family.org", display_name="격리", is_active=True)
    db_session.add(member)
    db_session.commit()
    db_session.refresh(member)

    verifier, challenge = _pkce_pair("r" * 50)
    with _make_client(db_session, tmp_path) as client:
        raw_code = _issue_auth_code_via_consent(
            client,
            db_session,
            client_id=oauth_client.client_id,
            member=member,
            code_challenge=challenge,
        )
        r_tok = client.post(
            "/oauth/token",
            data={
                "grant_type": "authorization_code",
                "code": raw_code,
                "redirect_uri": REDIRECT_URI,
                "client_id": oauth_client.client_id,
                "code_verifier": verifier,
            },
        )
        assert r_tok.status_code == 200
        access_token = r_tok.json()["access_token"]

        for path in ("/api/trackers", "/api/api-keys", "/api/admin/oauth-clients"):
            res = client.get(path, headers={"Authorization": f"Bearer {access_token}"})
            assert res.status_code == 401
