from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.config import Settings
from app.db import get_db
from app.main import create_app
from app.models import Member


def _create_admin_test_client(db_session: Session, tmp_path: Path) -> TestClient:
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
    client.cookies.set("familytime_session", session.id)


def test_admin_members_requires_system_admin(db_session: Session, tmp_path: Path) -> None:
    admin = Member(
        email="root@family.org",
        display_name="초기 관리자",
        is_active=True,
        is_system_admin=True,
        is_initial_admin=True,
    )
    regular = Member(
        email="aunt@family.org",
        display_name="고모",
        is_active=True,
        is_system_admin=False,
        is_initial_admin=False,
    )
    db_session.add_all([admin, regular])
    db_session.commit()

    with _create_admin_test_client(db_session, tmp_path) as client:
        assert client.get("/api/admin/members").status_code == 401

        _login_as(client, db_session, regular)
        assert client.get("/api/admin/members").status_code == 403

        _login_as(client, db_session, admin)
        res = client.get("/api/admin/members")
        assert res.status_code == 200
        body = res.json()
        assert len(body) == 2
        assert body[0]["email"] == "root@family.org"
        assert body[0]["is_initial_admin"] is True
        assert body[0]["active_session_count"] == 1
        assert body[1]["email"] == "aunt@family.org"
        assert body[1]["is_initial_admin"] is False
        assert body[1]["active_session_count"] == 1


def test_admin_can_create_member_and_rejects_duplicates_or_invalid_input(
    db_session: Session, tmp_path: Path
) -> None:
    admin = Member(
        email="root@family.org",
        display_name="초기 관리자",
        is_active=True,
        is_system_admin=True,
        is_initial_admin=True,
    )
    regular = Member(
        email="aunt@family.org",
        display_name="고모",
        is_active=True,
        is_system_admin=False,
    )
    db_session.add_all([admin, regular])
    db_session.commit()

    with _create_admin_test_client(db_session, tmp_path) as client:
        _login_as(client, db_session, regular)
        assert (
            client.post(
                "/api/admin/members",
                json={"email": "new@family.org", "display_name": "이모", "is_system_admin": False},
            ).status_code
            == 403
        )

        _login_as(client, db_session, admin)
        created = client.post(
            "/api/admin/members",
            json={"email": "  Grandpa@Family.org ", "display_name": " 할아버지 ", "is_system_admin": True},
        )
        assert created.status_code == 201
        data = created.json()
        assert data["email"] == "grandpa@family.org"
        assert data["display_name"] == "할아버지"
        assert data["is_active"] is True
        assert data["is_system_admin"] is True
        assert data["is_initial_admin"] is False
        assert data["active_session_count"] == 0

        duplicate = client.post(
            "/api/admin/members",
            json={"email": "grandpa@family.org", "display_name": "할아버지2", "is_system_admin": False},
        )
        assert duplicate.status_code == 409

        invalid_email = client.post(
            "/api/admin/members",
            json={"email": "not-an-email", "display_name": "이모", "is_system_admin": False},
        )
        assert invalid_email.status_code == 422

        empty_name = client.post(
            "/api/admin/members",
            json={"email": "aunt2@family.org", "display_name": "   ", "is_system_admin": False},
        )
        assert empty_name.status_code == 422


def test_admin_can_update_and_delete_member_but_initial_admin_is_protected(
    db_session: Session, tmp_path: Path
) -> None:
    initial_admin = Member(
        email="root@family.org",
        display_name="초기 관리자",
        is_active=True,
        is_system_admin=True,
        is_initial_admin=True,
    )
    aunt = Member(
        email="aunt@family.org",
        display_name="고모",
        is_active=True,
        is_system_admin=False,
        is_initial_admin=False,
    )
    db_session.add_all([initial_admin, aunt])
    db_session.commit()

    with _create_admin_test_client(db_session, tmp_path) as client:
        _login_as(client, db_session, initial_admin)

        # Update display_name, is_system_admin, and is_active on regular member
        patch_res = client.patch(
            f"/api/admin/members/{aunt.id}",
            json={"display_name": "큰고모", "is_system_admin": True, "is_active": False},
        )
        assert patch_res.status_code == 200
        patched = patch_res.json()
        assert patched["display_name"] == "큰고모"
        assert patched["is_system_admin"] is True
        assert patched["is_active"] is False

        # Initial admin cannot be deactivated, demoted, or deleted
        assert (
            client.patch(
                f"/api/admin/members/{initial_admin.id}",
                json={"is_active": False},
            ).status_code
            == 403
        )
        assert (
            client.patch(
                f"/api/admin/members/{initial_admin.id}",
                json={"is_system_admin": False},
            ).status_code
            == 403
        )
        assert client.delete(f"/api/admin/members/{initial_admin.id}").status_code == 403

        # Initial admin display_name can still be updated
        rename_admin = client.patch(
            f"/api/admin/members/{initial_admin.id}",
            json={"display_name": "아빠 (관리자)"},
        )
        assert rename_admin.status_code == 200
        assert rename_admin.json()["display_name"] == "아빠 (관리자)"

        # Non-initial member can be deleted
        del_res = client.delete(f"/api/admin/members/{aunt.id}")
        assert del_res.status_code == 204
        assert client.delete(f"/api/admin/members/{aunt.id}").status_code == 404


def test_deactivation_and_session_revocation_block_existing_cookie_immediately(
    db_session: Session, tmp_path: Path
) -> None:
    admin = Member(
        email="root@family.org",
        display_name="초기 관리자",
        is_active=True,
        is_system_admin=True,
        is_initial_admin=True,
    )
    aunt = Member(
        email="aunt@family.org",
        display_name="고모",
        is_active=True,
        is_system_admin=False,
    )
    db_session.add_all([admin, aunt])
    db_session.commit()

    admin_session = create_db_session(db_session, admin, ttl_days=180)
    aunt_session = create_db_session(db_session, aunt, ttl_days=180)

    with _create_admin_test_client(db_session, tmp_path) as admin_client, _create_admin_test_client(
        db_session, tmp_path
    ) as aunt_client:
        admin_client.cookies.set("familytime_session", admin_session.id)
        aunt_client.cookies.set("familytime_session", aunt_session.id)

        assert aunt_client.get("/api/me").status_code == 200

        # 1. Deactivating member blocks existing cookie immediately (0s delay)
        assert (
            admin_client.patch(
                f"/api/admin/members/{aunt.id}",
                json={"is_active": False},
            ).status_code
            == 200
        )
        assert aunt_client.get("/api/me").status_code == 403

        # Re-activate and verify session revocation endpoint
        assert (
            admin_client.patch(
                f"/api/admin/members/{aunt.id}",
                json={"is_active": True},
            ).status_code
            == 200
        )
        assert aunt_client.get("/api/me").status_code == 200

        # 2. Revoking sessions deletes DB sessions and blocks existing cookie immediately
        revoke_res = admin_client.post(f"/api/admin/members/{aunt.id}/revoke-sessions")
        assert revoke_res.status_code == 200
        assert revoke_res.json() == {"status": "ok", "revoked_count": 1}
        assert aunt_client.get("/api/me").status_code == 401
