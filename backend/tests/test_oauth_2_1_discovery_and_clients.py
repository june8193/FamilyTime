from datetime import timedelta

from sqlalchemy import inspect
from sqlalchemy.orm import Session

from app.models import (
    Member,
    OAuthAuthorizationCode,
    OAuthClient,
    OAuthGrant,
    OAuthToken,
    utcnow,
)


def test_oauth_tables_migrated_and_models_persist(db_session: Session) -> None:
    """Alembic creates OAuth 2.1 tables and models persist client/code/grant/token records."""
    inspector = inspect(db_session.bind)
    table_names = set(inspector.get_table_names())
    assert {
        "oauth_clients",
        "oauth_authorization_codes",
        "oauth_grants",
        "oauth_tokens",
    }.issubset(table_names)

    member = Member(email="mom@family.org", display_name="엄마", is_active=True)
    db_session.add(member)
    db_session.flush()

    now = utcnow()
    oauth_client = OAuthClient(
        client_id="ft_dcr_test_1",
        client_secret_hash="a" * 64,
        client_name="Gemini App",
        redirect_uris=["https://gemini.google.com/oauth/callback"],
        registration_type="dcr",
        token_endpoint_auth_method="none",
        expires_at=now + timedelta(hours=24),
    )
    db_session.add(oauth_client)
    db_session.flush()

    auth_code = OAuthAuthorizationCode(
        code_hash="b" * 64,
        client_id=oauth_client.id,
        member_id=member.id,
        redirect_uri="https://gemini.google.com/oauth/callback",
        code_challenge="challenge123",
        code_challenge_method="S256",
        scope="mcp:read",
        expires_at=now + timedelta(minutes=5),
    )
    grant = OAuthGrant(
        member_id=member.id,
        client_id=oauth_client.id,
        scope="mcp:read",
    )
    db_session.add_all([auth_code, grant])
    db_session.flush()

    token = OAuthToken(
        grant_id=grant.id,
        token_type="access",
        token_hash="c" * 64,
        expires_at=now + timedelta(hours=1),
    )
    db_session.add(token)
    db_session.commit()

    assert oauth_client.id is not None
    assert auth_code.id is not None
    assert grant.id is not None
    assert token.id is not None


def test_discovery_metadata_uses_public_base_url_over_proxy_and_redirect_uri(tmp_path) -> None:
    """PUBLIC_BASE_URL takes precedence over proxy headers and google_redirect_uri."""
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=tmp_path / "dist-not-built",
            public_base_url="https://family.ts.net:8443/",
            google_redirect_uri="https://ignored.example.com/auth/google/callback",
        )
    )
    with TestClient(app) as client:
        headers = {
            "X-Forwarded-Proto": "https",
            "X-Forwarded-Host": "proxy-ignored.example.com",
        }
        pr_res = client.get("/.well-known/oauth-protected-resource", headers=headers)
        assert pr_res.status_code == 200
        assert pr_res.json() == {
            "resource": "https://family.ts.net:8443/mcp",
            "authorization_servers": ["https://family.ts.net:8443"],
            "bearer_methods_supported": ["header"],
            "scopes_supported": ["mcp:read"],
            "resource_name": "FamilyTime MCP",
        }

        as_res = client.get("/.well-known/oauth-authorization-server", headers=headers)
        assert as_res.status_code == 200
        as_body = as_res.json()
        assert as_body["issuer"] == "https://family.ts.net:8443"
        assert as_body["authorization_endpoint"] == "https://family.ts.net:8443/oauth/authorize"
        assert as_body["token_endpoint"] == "https://family.ts.net:8443/oauth/token"
        assert as_body["registration_endpoint"] == "https://family.ts.net:8443/oauth/register"
        assert as_body["revocation_endpoint"] == "https://family.ts.net:8443/oauth/revoke"
        assert as_body["response_types_supported"] == ["code"]
        assert as_body["grant_types_supported"] == ["authorization_code", "refresh_token"]
        assert as_body["code_challenge_methods_supported"] == ["S256"]
        assert "none" in as_body["token_endpoint_auth_methods_supported"]
        assert as_body["scopes_supported"] == ["mcp:read"]


def test_discovery_metadata_falls_back_to_proxy_headers_and_google_redirect_uri(tmp_path) -> None:
    """When PUBLIC_BASE_URL is unset, resolve from X-Forwarded-* headers or google_redirect_uri."""
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=tmp_path / "dist-not-built",
            public_base_url="",
            google_redirect_uri="https://redirect.ts.net:8443/auth/google/callback",
        )
    )
    with TestClient(app) as client:
        no_proxy_pr = client.get("/.well-known/oauth-protected-resource")
        assert no_proxy_pr.status_code == 200
        assert no_proxy_pr.json()["resource"] == "https://redirect.ts.net:8443/mcp"

        proxy_as = client.get(
            "/.well-known/oauth-authorization-server",
            headers={
                "X-Forwarded-Proto": "https",
                "X-Forwarded-Host": "funnel.ts.net:8443",
            },
        )
        assert proxy_as.status_code == 200
        assert proxy_as.json()["issuer"] == "https://funnel.ts.net:8443"


def test_spa_fallback_does_not_intercept_well_known_or_oauth_paths(tmp_path) -> None:
    """Built SPA fallback must not shadow /.well-known/* or /oauth/* routes."""
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app

    dist_dir = tmp_path / "dist"
    dist_dir.mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html><body>FamilyTime SPA</body></html>", encoding="utf-8")

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=dist_dir,
            public_base_url="https://family.ts.net:8443",
        )
    )
    with TestClient(app) as client:
        pr_res = client.get("/.well-known/oauth-protected-resource")
        assert pr_res.status_code == 200
        assert pr_res.json()["resource"] == "https://family.ts.net:8443/mcp"

        as_res = client.get("/.well-known/oauth-authorization-server")
        assert as_res.status_code == 200
        assert as_res.json()["issuer"] == "https://family.ts.net:8443"

        for missing in ("/.well-known/unknown", "/.well-known", "/oauth/unknown", "/oauth"):
            res = client.get(missing)
            assert res.status_code == 404, f"Expected 404 for {missing}, got {res.status_code}"
            assert "FamilyTime SPA" not in res.text


def test_dcr_registers_public_and_confidential_clients_with_hashed_secret(
    db_session: Session, tmp_path
) -> None:
    """POST /oauth/register registers DCR clients and hashes any issued client_secret."""
    import hashlib

    from fastapi.testclient import TestClient
    from sqlalchemy import select

    from app.config import Settings
    from app.db import get_db
    from app.main import create_app

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=tmp_path / "dist-not-built",
        )
    )
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        pub_res = client.post(
            "/oauth/register",
            json={
                "client_name": "Gemini Mobile",
                "redirect_uris": [
                    "https://gemini.google.com/oauth/callback",
                    "http://localhost:3000/callback",
                    "http://127.0.0.1:8080/cb",
                ],
                "token_endpoint_auth_method": "none",
            },
        )
        assert pub_res.status_code == 201
        pub_body = pub_res.json()
        assert pub_body["client_id"]
        assert "client_secret" not in pub_body
        assert pub_body["client_name"] == "Gemini Mobile"
        assert pub_body["token_endpoint_auth_method"] == "none"

        stored_pub = db_session.scalar(
            select(OAuthClient).where(OAuthClient.client_id == pub_body["client_id"])
        )
        assert stored_pub is not None
        assert stored_pub.registration_type == "dcr"
        assert stored_pub.client_secret_hash is None
        assert stored_pub.expires_at is not None

        conf_res = client.post(
            "/oauth/register",
            json={
                "client_name": "Confidential Client",
                "redirect_uris": ["https://client.example.com/cb"],
                "token_endpoint_auth_method": "client_secret_post",
            },
        )
        assert conf_res.status_code == 201
        conf_body = conf_res.json()
        raw_secret = conf_body["client_secret"]
        assert raw_secret
        stored_conf = db_session.scalar(
            select(OAuthClient).where(OAuthClient.client_id == conf_body["client_id"])
        )
        assert stored_conf is not None
        assert stored_conf.client_secret_hash == hashlib.sha256(raw_secret.encode("utf-8")).hexdigest()
        assert raw_secret not in stored_conf.client_secret_hash


def test_dcr_rejects_disallowed_redirect_uris_and_invalid_metadata(
    db_session: Session, tmp_path
) -> None:
    """DCR rejects non-HTTPS/non-localhost redirect_uris and invalid metadata with 400."""
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.db import get_db
    from app.main import create_app

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=tmp_path / "dist-not-built",
        )
    )
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        for bad_uris in (
            [],
            ["http://example.com/callback"],
            ["javascript:alert(1)"],
            ["https://gemini.google.com/callback#frag"],
            ["not-a-url"],
        ):
            res = client.post(
                "/oauth/register",
                json={"client_name": "Bad", "redirect_uris": bad_uris},
            )
            assert res.status_code == 400, f"Expected 400 for {bad_uris}, got {res.status_code}"
            assert res.json()["error"] == "invalid_redirect_uri"

        bad_name = client.post(
            "/oauth/register",
            json={"client_name": "   ", "redirect_uris": ["https://gemini.google.com/cb"]},
        )
        assert bad_name.status_code == 400
        assert bad_name.json()["error"] == "invalid_client_metadata"

        bad_auth = client.post(
            "/oauth/register",
            json={
                "client_name": "Test",
                "redirect_uris": ["https://gemini.google.com/cb"],
                "token_endpoint_auth_method": "private_key_jwt",
            },
        )
        assert bad_auth.status_code == 400
        assert bad_auth.json()["error"] == "invalid_client_metadata"


def test_dcr_enforces_ip_rate_limit(db_session: Session, tmp_path) -> None:
    """POST /oauth/register enforces IP-based rate-limit with 429 and Retry-After."""
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.db import get_db
    from app.main import create_app

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=tmp_path / "dist-not-built",
            auth_rate_limit_max_requests=2,
            auth_rate_limit_window_seconds=60,
        )
    )
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        payload = {"client_name": "RL", "redirect_uris": ["https://gemini.google.com/cb"]}
        assert client.post("/oauth/register", json=payload).status_code == 201
        assert client.post("/oauth/register", json=payload).status_code == 201
        limited = client.post("/oauth/register", json=payload)
        assert limited.status_code == 429
        assert limited.headers.get("retry-after") == "60"


def test_dcr_cleans_up_expired_unused_clients_preserving_active_and_granted(
    db_session: Session, tmp_path
) -> None:
    """Expired DCR clients without grants are purged on registration; granted or fresh ones stay."""
    from fastapi.testclient import TestClient
    from sqlalchemy import select

    from app.config import Settings
    from app.db import get_db
    from app.main import create_app

    now = utcnow()
    member = Member(email="mom@family.org", display_name="엄마", is_active=True)
    db_session.add(member)
    db_session.flush()

    expired_unused = OAuthClient(
        client_id="dcr_expired_unused",
        client_name="Old Unused",
        redirect_uris=["https://example.com/cb"],
        registration_type="dcr",
        token_endpoint_auth_method="none",
        expires_at=now - timedelta(hours=1),
    )
    expired_granted = OAuthClient(
        client_id="dcr_expired_granted",
        client_name="Old Granted",
        redirect_uris=["https://example.com/cb"],
        registration_type="dcr",
        token_endpoint_auth_method="none",
        expires_at=now - timedelta(hours=1),
    )
    fresh_dcr = OAuthClient(
        client_id="dcr_fresh",
        client_name="Fresh DCR",
        redirect_uris=["https://example.com/cb"],
        registration_type="dcr",
        token_endpoint_auth_method="none",
        expires_at=now + timedelta(hours=12),
    )
    db_session.add_all([expired_unused, expired_granted, fresh_dcr])
    db_session.flush()

    db_session.add(OAuthGrant(member_id=member.id, client_id=expired_granted.id, scope="mcp:read"))
    db_session.commit()

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=tmp_path / "dist-not-built",
        )
    )
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app) as client:
        res = client.post(
            "/oauth/register",
            json={"client_name": "New DCR", "redirect_uris": ["https://gemini.google.com/cb"]},
        )
        assert res.status_code == 201

    remaining_ids = set(db_session.scalars(select(OAuthClient.client_id)).all())
    assert "dcr_expired_unused" not in remaining_ids
    assert "dcr_expired_granted" in remaining_ids
    assert "dcr_fresh" in remaining_ids


def test_admin_oauth_clients_requires_system_admin(db_session: Session, tmp_path) -> None:
    """Non-admin Members receive 403 and unauthenticated callers receive 401 on /api/admin/oauth-clients."""
    from fastapi.testclient import TestClient

    from app.auth.sessions import create_db_session
    from app.config import Settings
    from app.db import get_db
    from app.main import create_app

    member = Member(email="mom@family.org", display_name="엄마", is_active=True, is_system_admin=False)
    db_session.add(member)
    db_session.commit()

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=tmp_path / "dist-not-built",
        )
    )
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app, base_url="https://testserver") as client:
        assert client.get("/api/admin/oauth-clients").status_code == 401
        assert (
            client.post(
                "/api/admin/oauth-clients",
                json={"client_name": "App", "redirect_uris": ["https://app.example.com/cb"]},
            ).status_code
            == 401
        )
        assert client.delete("/api/admin/oauth-clients/1").status_code == 401

        session = create_db_session(db_session, member, ttl_days=180)
        client.cookies.set("familytime_session", session.id)
        assert client.get("/api/admin/oauth-clients").status_code == 403
        assert (
            client.post(
                "/api/admin/oauth-clients",
                json={"client_name": "App", "redirect_uris": ["https://app.example.com/cb"]},
            ).status_code
            == 403
        )
        assert client.delete("/api/admin/oauth-clients/1").status_code == 403


def test_admin_can_create_list_and_delete_preregistered_oauth_clients(
    db_session: Session, tmp_path
) -> None:
    """System Admin can create (one-time secret), list (no secret), and delete pre-registered clients."""
    import hashlib

    from fastapi.testclient import TestClient
    from sqlalchemy import select

    from app.auth.sessions import create_db_session
    from app.config import Settings
    from app.db import get_db
    from app.main import create_app

    admin = Member(
        email="admin@family.org",
        display_name="아빠",
        is_active=True,
        is_system_admin=True,
    )
    db_session.add(admin)
    db_session.flush()
    db_session.add(
        OAuthClient(
            client_id="dcr_should_not_appear",
            client_name="DCR Client",
            redirect_uris=["https://dcr.example.com/cb"],
            registration_type="dcr",
            token_endpoint_auth_method="none",
        )
    )
    db_session.commit()

    app = create_app(
        Settings(
            app_env="production",
            database_url="sqlite:///:memory:",
            frontend_dist_dir=tmp_path / "dist-not-built",
        )
    )
    app.dependency_overrides[get_db] = lambda: db_session
    with TestClient(app, base_url="https://testserver") as client:
        session = create_db_session(db_session, admin, ttl_days=180)
        client.cookies.set("familytime_session", session.id)

        assert (
            client.post(
                "/api/admin/oauth-clients",
                json={"client_name": "   ", "redirect_uris": ["https://app.example.com/cb"]},
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/admin/oauth-clients",
                json={"client_name": "App", "redirect_uris": ["http://evil.example.com/cb"]},
            ).status_code
            == 422
        )

        create_res = client.post(
            "/api/admin/oauth-clients",
            json={
                "client_name": "  Custom MCP Connector  ",
                "redirect_uris": [
                    "https://connector.example.com/callback",
                    "http://localhost:8080/callback",
                ],
            },
        )
        assert create_res.status_code == 201
        created = create_res.json()
        raw_secret = created["client_secret"]
        assert raw_secret
        assert created["client_id"]
        assert created["client_name"] == "Custom MCP Connector"
        assert created["redirect_uris"] == [
            "https://connector.example.com/callback",
            "http://localhost:8080/callback",
        ]

        stored = db_session.scalar(select(OAuthClient).where(OAuthClient.id == created["id"]))
        assert stored is not None
        assert stored.registration_type == "pre_registered"
        assert stored.created_by_member_id == admin.id
        assert stored.client_secret_hash == hashlib.sha256(raw_secret.encode("utf-8")).hexdigest()
        assert raw_secret not in stored.client_secret_hash

        list_res = client.get("/api/admin/oauth-clients")
        assert list_res.status_code == 200
        items = list_res.json()
        assert len(items) == 1
        assert items[0]["id"] == created["id"]
        assert items[0]["client_id"] == created["client_id"]
        assert "client_secret" not in items[0]
        assert "client_secret_hash" not in items[0]

        del_res = client.delete(f"/api/admin/oauth-clients/{created['id']}")
        assert del_res.status_code == 204
        assert client.delete(f"/api/admin/oauth-clients/{created['id']}").status_code == 404
        assert client.get("/api/admin/oauth-clients").json() == []



