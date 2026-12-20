import hashlib
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.api_keys import authenticate_mcp_authorization_header, authenticate_mcp_bearer_token
from app.auth.sessions import create_db_session
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import Member, MemberApiKey


def _create_test_client(db_session: Session, tmp_path: Path) -> TestClient:
    settings = Settings(
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        session_cookie_secure=True,
        initial_admin_emails="root@family.org",
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, base_url="https://testserver")


def _login_as(client: TestClient, db_session: Session, member: Member) -> None:
    session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.clear()
    client.cookies.set("familytime_session", session.id)


def test_member_can_issue_api_key_and_only_hash_is_stored(
    db_session: Session, tmp_path: Path
) -> None:
    member = Member(
        email="mom@family.org",
        display_name="엄마",
        is_active=True,
        is_system_admin=False,
    )
    db_session.add(member)
    db_session.commit()

    with _create_test_client(db_session, tmp_path) as client:
        unauth = client.post("/api/api-keys", json={"name": "Antigravity"})
        assert unauth.status_code == 401

        _login_as(client, db_session, member)
        res = client.post("/api/api-keys", json={"name": "  Antigravity Diet  "})
        assert res.status_code == 201
        body = res.json()
        raw_key = body["api_key"]
        assert raw_key.startswith("ft_")
        assert len(raw_key) >= 20
        assert body["name"] == "Antigravity Diet"
        assert body["key_prefix"] == raw_key[:11]
        assert body["last_used_at"] is None
        assert body["revoked_at"] is None

        stored = db_session.scalar(select(MemberApiKey).where(MemberApiKey.id == body["id"]))
        assert stored is not None
        assert stored.member_id == member.id
        assert stored.name == "Antigravity Diet"
        assert stored.key_prefix == raw_key[:11]
        assert stored.key_hash == hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
        assert raw_key not in stored.key_hash


def test_member_can_list_multiple_keys_and_revoke_own_only(
    db_session: Session, tmp_path: Path
) -> None:
    mom = Member(email="mom@family.org", display_name="엄마", is_active=True)
    dad = Member(email="dad@family.org", display_name="아빠", is_active=True)
    db_session.add_all([mom, dad])
    db_session.commit()

    with _create_test_client(db_session, tmp_path) as client:
        _login_as(client, db_session, mom)
        assert client.post("/api/api-keys", json={"name": "   "}).status_code == 422
        assert client.post("/api/api-keys", json={"name": "x" * 121}).status_code == 422

        k1 = client.post("/api/api-keys", json={"name": "Laptop"}).json()
        k2 = client.post("/api/api-keys", json={"name": "Desktop"}).json()

        listed = client.get("/api/api-keys")
        assert listed.status_code == 200
        items = listed.json()
        assert len(items) == 2
        assert {item["name"] for item in items} == {"Laptop", "Desktop"}
        for item in items:
            assert "api_key" not in item
            assert "key_hash" not in item
            assert item["key_prefix"].startswith("ft_")

        _login_as(client, db_session, dad)
        dad_key = client.post("/api/api-keys", json={"name": "Dad MCP"}).json()
        dad_list = client.get("/api/api-keys").json()
        assert [item["id"] for item in dad_list] == [dad_key["id"]]

        # Dad cannot revoke Mom's key
        assert client.post(f"/api/api-keys/{k1['id']}/revoke").status_code == 404
        assert client.post("/api/api-keys/999999/revoke").status_code == 404

        # Mom can revoke her own key
        _login_as(client, db_session, mom)
        revoked = client.post(f"/api/api-keys/{k1['id']}/revoke")
        assert revoked.status_code == 200
        revoked_body = revoked.json()
        assert revoked_body["id"] == k1["id"]
        assert revoked_body["revoked_at"] is not None
        assert "api_key" not in revoked_body

        # Idempotent re-revoke preserves original revoked_at
        revoked_again = client.post(f"/api/api-keys/{k1['id']}/revoke")
        assert revoked_again.status_code == 200
        assert revoked_again.json()["revoked_at"] == revoked_body["revoked_at"]

        # k2 remains unrevoked
        mom_list = client.get("/api/api-keys").json()
        by_id = {item["id"]: item for item in mom_list}
        assert by_id[k1["id"]]["revoked_at"] is not None
        assert by_id[k2["id"]]["revoked_at"] is None


def test_admin_can_list_all_api_keys_and_force_revoke_while_non_admin_is_rejected(
    db_session: Session, tmp_path: Path
) -> None:
    admin = Member(
        email="root@family.org",
        display_name="관리자",
        is_active=True,
        is_system_admin=True,
        is_initial_admin=True,
    )
    mom = Member(
        email="mom@family.org",
        display_name="엄마",
        is_active=True,
        is_system_admin=False,
    )
    db_session.add_all([admin, mom])
    db_session.commit()

    with _create_test_client(db_session, tmp_path) as client:
        _login_as(client, db_session, mom)
        mom_key = client.post("/api/api-keys", json={"name": "Mom Key"}).json()

        # Non-admin cannot access admin API key endpoints
        assert client.get("/api/admin/api-keys").status_code == 403
        assert client.post(f"/api/admin/api-keys/{mom_key['id']}/revoke").status_code == 403

        # Unauthenticated is rejected with 401
        client.cookies.clear()
        assert client.get("/api/admin/api-keys").status_code == 401
        assert client.post(f"/api/admin/api-keys/{mom_key['id']}/revoke").status_code == 401

        # Admin can list all keys and force-revoke any key
        _login_as(client, db_session, admin)
        admin_key = client.post("/api/api-keys", json={"name": "Admin Key"}).json()

        listed = client.get("/api/admin/api-keys")
        assert listed.status_code == 200
        items = listed.json()
        assert len(items) == 2
        by_id = {item["id"]: item for item in items}
        assert by_id[mom_key["id"]]["member_email"] == "mom@family.org"
        assert by_id[mom_key["id"]]["member_display_name"] == "엄마"
        assert by_id[mom_key["id"]]["member_is_active"] is True
        assert by_id[admin_key["id"]]["member_email"] == "root@family.org"
        for item in items:
            assert "api_key" not in item
            assert "key_hash" not in item

        revoked = client.post(f"/api/admin/api-keys/{mom_key['id']}/revoke")
        assert revoked.status_code == 200
        assert revoked.json()["revoked_at"] is not None
        assert revoked.json()["member_email"] == "mom@family.org"

        assert client.post("/api/admin/api-keys/999999/revoke").status_code == 404


def test_mcp_bearer_auth_service_and_rest_api_isolation(
    db_session: Session, tmp_path: Path
) -> None:
    admin = Member(
        email="root@family.org",
        display_name="관리자",
        is_active=True,
        is_system_admin=True,
        is_initial_admin=True,
    )
    mom = Member(
        email="mom@family.org",
        display_name="엄마",
        is_active=True,
        is_system_admin=False,
    )
    db_session.add_all([admin, mom])
    db_session.commit()

    with _create_test_client(db_session, tmp_path) as client:
        _login_as(client, db_session, mom)
        issued = client.post("/api/api-keys", json={"name": "MCP Client"}).json()
        raw_key = issued["api_key"]

        # Valid key authenticates active Member and updates last_used_at
        authenticated = authenticate_mcp_authorization_header(db_session, f"Bearer {raw_key}")
        assert authenticated is not None
        assert authenticated.id == mom.id

        listed = client.get("/api/api-keys").json()
        assert listed[0]["last_used_at"] is not None

        # Invalid / missing / wrong-scheme headers are rejected
        assert authenticate_mcp_authorization_header(db_session, None) is None
        assert authenticate_mcp_authorization_header(db_session, "") is None
        assert authenticate_mcp_authorization_header(db_session, f"Basic {raw_key}") is None
        assert authenticate_mcp_bearer_token(db_session, "ft_nonexistent_token_value") is None
        assert authenticate_mcp_bearer_token(db_session, "invalid_prefix_token") is None

        # Valid API key MUST NOT authenticate existing REST /api/... routes
        client.cookies.clear()
        headers = {"Authorization": f"Bearer {raw_key}"}
        assert client.get("/api/trackers", headers=headers).status_code == 401
        assert client.get("/api/api-keys", headers=headers).status_code == 401
        assert client.get("/api/admin/members", headers=headers).status_code == 401
        assert client.get("/api/admin/api-keys", headers=headers).status_code == 401

        # Inactive Member's key is rejected immediately
        mom.is_active = False
        db_session.commit()
        assert authenticate_mcp_bearer_token(db_session, raw_key) is None

        # Re-activating Member restores access, until key is revoked
        mom.is_active = True
        db_session.commit()
        assert authenticate_mcp_bearer_token(db_session, raw_key) is not None

        _login_as(client, db_session, mom)
        assert client.post(f"/api/api-keys/{issued['id']}/revoke").status_code == 200
        assert authenticate_mcp_bearer_token(db_session, raw_key) is None



