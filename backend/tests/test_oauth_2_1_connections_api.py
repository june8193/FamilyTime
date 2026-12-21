import base64
import hashlib
import re
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import Member
from app.oauth.service import register_dcr_client

REDIRECT_URI = "https://gemini.google.com/oauth/callback"
PUBLIC_BASE_URL = "https://family.ts.net:8443"


def _pkce_pair(verifier: str = "a" * 43) -> tuple[str, str]:
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


def _make_client(db_session: Session, tmp_path: Path) -> TestClient:
    settings = Settings(
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        public_base_url=PUBLIC_BASE_URL,
        google_client_id="test-google-client-id",
        google_client_secret="test-google-client-secret",
        google_redirect_uri=f"{PUBLIC_BASE_URL}/auth/google/callback",
        session_cookie_secure=False,
        oauth_state_secret="test-oauth-state-secret",
        log_dir=tmp_path / "logs",
        logging_config_path=tmp_path / "logging_config.json",
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, base_url="https://testserver")


def _login_as(client: TestClient, db_session: Session, member: Member) -> None:
    session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.clear()
    client.cookies.set("familytime_session", session.id)


def _mcp_headers(token: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {token}",
        "Accept": "application/json, text/event-stream",
        "Content-Type": "application/json",
    }


def _mcp_init_payload(req_id: int = 1) -> dict[str, object]:
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "method": "initialize",
        "params": {
            "protocolVersion": "2025-03-26",
            "capabilities": {},
            "clientInfo": {"name": "test-client", "version": "1.0.0"},
        },
    }


def _issue_oauth_tokens(
    client: TestClient,
    db_session: Session,
    *,
    member: Member,
    client_name: str,
) -> dict[str, object]:
    oauth_client, _ = register_dcr_client(
        db_session,
        client_name=client_name,
        redirect_uris=[REDIRECT_URI],
        token_endpoint_auth_method="none",
        ttl_hours=24,
    )
    verifier, challenge = _pkce_pair()
    _login_as(client, db_session, member)
    r_get = client.get(
        "/oauth/authorize",
        params={
            "client_id": oauth_client.client_id,
            "redirect_uri": REDIRECT_URI,
            "response_type": "code",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "scope": "mcp:read",
            "state": "st-conn",
            "resource": f"{PUBLIC_BASE_URL}/mcp",
        },
        follow_redirects=False,
    )
    assert r_get.status_code == 200
    match = re.search(r'name="csrf_token" value="([^"]+)"', r_get.text)
    assert match is not None
    r_post = client.post(
        "/oauth/authorize",
        data={
            "csrf_token": match.group(1),
            "decision": "approve",
            "client_id": oauth_client.client_id,
            "redirect_uri": REDIRECT_URI,
            "response_type": "code",
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "scope": "mcp:read",
            "state": "st-conn",
            "resource": f"{PUBLIC_BASE_URL}/mcp",
        },
        follow_redirects=False,
    )
    assert r_post.status_code == 302
    code = r_post.headers["location"].split("code=")[1].split("&")[0]
    r_tok = client.post(
        "/oauth/token",
        data={
            "grant_type": "authorization_code",
            "code": code,
            "redirect_uri": REDIRECT_URI,
            "client_id": oauth_client.client_id,
            "code_verifier": verifier,
        },
    )
    assert r_tok.status_code == 200
    return r_tok.json()


def test_member_lists_own_oauth_connections_and_cannot_revoke_others(
    db_session: Session, tmp_path: Path
) -> None:
    mom = Member(email="mom@family.org", display_name="엄마", is_active=True, is_system_admin=False)
    dad = Member(email="dad@family.org", display_name="아빠", is_active=True, is_system_admin=False)
    db_session.add_all([mom, dad])
    db_session.commit()

    with _make_client(db_session, tmp_path) as client:
        unauth = client.get("/api/oauth-connections")
        assert unauth.status_code == 401

        mom_tokens = _issue_oauth_tokens(client, db_session, member=mom, client_name="Gemini Mom")
        dad_tokens = _issue_oauth_tokens(client, db_session, member=dad, client_name="Gemini Dad")

        # Verify mom's access token works on /mcp before revocation
        mcp_ok = client.post(
            "/mcp",
            headers=_mcp_headers(str(mom_tokens["access_token"])),
            json=_mcp_init_payload(1),
        )
        assert mcp_ok.status_code == 200

        # Mom lists only her own connections
        _login_as(client, db_session, mom)
        r_list_mom = client.get("/api/oauth-connections")
        assert r_list_mom.status_code == 200
        mom_conns = r_list_mom.json()
        assert len(mom_conns) == 1
        assert mom_conns[0]["client_name"] == "Gemini Mom"
        assert mom_conns[0]["registration_type"] == "dcr"
        assert mom_conns[0]["scope"] == "mcp:read"
        assert mom_conns[0]["created_at"] is not None
        assert mom_conns[0]["last_used_at"] is not None
        assert mom_conns[0]["revoked_at"] is None
        mom_grant_id = mom_conns[0]["id"]

        # Dad lists only his own connections
        _login_as(client, db_session, dad)
        r_list_dad = client.get("/api/oauth-connections")
        assert r_list_dad.status_code == 200
        dad_conns = r_list_dad.json()
        assert len(dad_conns) == 1
        assert dad_conns[0]["client_name"] == "Gemini Dad"
        dad_grant_id = dad_conns[0]["id"]

        # Dad cannot revoke Mom's connection
        r_cross = client.post(f"/api/oauth-connections/{mom_grant_id}/revoke")
        assert r_cross.status_code == 404

        # Mom revokes her own connection
        _login_as(client, db_session, mom)
        r_revoke = client.post(f"/api/oauth-connections/{mom_grant_id}/revoke")
        assert r_revoke.status_code == 200
        revoked_body = r_revoke.json()
        assert revoked_body["id"] == mom_grant_id
        assert revoked_body["revoked_at"] is not None

        # Revoked access token is immediately rejected on /mcp
        mcp_revoked = client.post(
            "/mcp",
            headers=_mcp_headers(str(mom_tokens["access_token"])),
            json=_mcp_init_payload(2),
        )
        assert mcp_revoked.status_code == 401
        assert "resource_metadata=" in mcp_revoked.headers.get("www-authenticate", "")

        # Dad's token still works
        mcp_dad = client.post(
            "/mcp",
            headers=_mcp_headers(str(dad_tokens["access_token"])),
            json=_mcp_init_payload(3),
        )
        assert mcp_dad.status_code == 200
        assert dad_grant_id != mom_grant_id


def test_admin_lists_all_oauth_connections_and_force_revokes(
    db_session: Session, tmp_path: Path
) -> None:
    admin = Member(
        email="admin@family.org", display_name="관리자", is_active=True, is_system_admin=True
    )
    mom = Member(
        email="mom@family.org", display_name="엄마", is_active=True, is_system_admin=False
    )
    db_session.add_all([admin, mom])
    db_session.commit()

    with _make_client(db_session, tmp_path) as client:
        mom_tokens = _issue_oauth_tokens(client, db_session, member=mom, client_name="Gemini Mom")
        _issue_oauth_tokens(client, db_session, member=admin, client_name="Gemini Admin")

        # Non-admin Member is rejected with 403
        _login_as(client, db_session, mom)
        assert client.get("/api/admin/oauth-connections").status_code == 403
        assert client.post("/api/admin/oauth-connections/1/revoke").status_code == 403

        # System Admin lists all connections across Members
        _login_as(client, db_session, admin)
        r_list = client.get("/api/admin/oauth-connections")
        assert r_list.status_code == 200
        conns = r_list.json()
        assert len(conns) == 2
        mom_conn = next(c for c in conns if c["member_email"] == "mom@family.org")
        assert mom_conn["member_id"] == mom.id
        assert mom_conn["member_display_name"] == "엄마"
        assert mom_conn["member_is_active"] is True
        assert mom_conn["client_name"] == "Gemini Mom"
        assert mom_conn["revoked_at"] is None

        # Non-existent grant -> 404
        assert client.post("/api/admin/oauth-connections/999999/revoke").status_code == 404

        # Force-revoke Mom's grant
        r_revoke = client.post(f"/api/admin/oauth-connections/{mom_conn['id']}/revoke")
        assert r_revoke.status_code == 200
        revoked_body = r_revoke.json()
        assert revoked_body["id"] == mom_conn["id"]
        assert revoked_body["member_email"] == "mom@family.org"
        assert revoked_body["revoked_at"] is not None

        # Mom's token is immediately rejected on /mcp
        mcp_revoked = client.post(
            "/mcp",
            headers=_mcp_headers(str(mom_tokens["access_token"])),
            json=_mcp_init_payload(1),
        )
        assert mcp_revoked.status_code == 401
