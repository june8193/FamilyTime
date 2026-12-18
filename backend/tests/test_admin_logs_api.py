import json
from datetime import UTC, datetime
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.auth.sessions import create_db_session
from app.config import Settings
from app.db import get_db
from app.logging_config import RuntimeLogConfig, emit_structured_log, save_runtime_log_config
from app.main import create_app
from app.models import Member


def _create_app_client(
    db_session: Session,
    tmp_path: Path,
    *,
    log_dir: Path | None = None,
    retention_days: int = 30,
    config_path: Path | None = None,
) -> TestClient:
    settings = Settings(
        _env_file=None,
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        session_cookie_secure=True,
        initial_admin_emails="root@family.org",
        log_dir=log_dir or (tmp_path / "env_logs"),
        log_retention_days=retention_days,
        logging_config_path=config_path or (tmp_path / "logging_config.json"),
    )
    app = create_app(settings=settings)
    app.dependency_overrides[get_db] = lambda: db_session
    return TestClient(app, base_url="https://testserver")


def test_runtime_log_config_overrides_env_defaults_on_startup(
    db_session: Session, tmp_path: Path
) -> None:
    """Saved logging_config.json takes precedence over .env/Settings defaults on startup."""
    env_log_dir = tmp_path / "env_logs"
    persisted_log_dir = tmp_path / "persisted_logs"
    config_path = tmp_path / "logging_config.json"

    save_runtime_log_config(
        config_path,
        RuntimeLogConfig(
            log_dir=str(persisted_log_dir),
            retention_days=14,
            last_acknowledged_at="2026-12-18T00:00:00Z",
        ),
    )

    with _create_app_client(
        db_session,
        tmp_path,
        log_dir=env_log_dir,
        retention_days=30,
        config_path=config_path,
    ) as client:
        manager = client.app.state.logging_manager
        assert manager.active_log_dir == persisted_log_dir.resolve()
        assert manager.retention_days == 14
        assert manager.last_acknowledged_at == datetime(2026, 12, 18, 0, 0, 0, tzinfo=UTC)
        assert (persisted_log_dir / "app.log").is_file()
        assert not (env_log_dir / "app.log").exists()


def _seed_admin_and_regular(db_session: Session) -> tuple[Member, Member]:
    admin = Member(
        email="root@family.org",
        display_name="시스템 관리자",
        is_active=True,
        is_system_admin=True,
        is_initial_admin=True,
    )
    regular = Member(
        email="member@family.org",
        display_name="가족 구성원",
        is_active=True,
        is_system_admin=False,
        is_initial_admin=False,
    )
    db_session.add_all([admin, regular])
    db_session.commit()
    return admin, regular


def _login_as(client: TestClient, db_session: Session, member: Member) -> None:
    session = create_db_session(db_session, member, ttl_days=180)
    client.cookies.set("familytime_session", session.id)


def test_admin_log_settings_auth_validation_and_live_switch(
    db_session: Session, tmp_path: Path
) -> None:
    """Only System Admin can read/update log settings; valid updates switch handler live."""
    admin, regular = _seed_admin_and_regular(db_session)
    initial_dir = tmp_path / "initial_logs"
    new_dir = tmp_path / "custom_drive_logs"
    config_path = tmp_path / "logging_config.json"

    with _create_app_client(
        db_session, tmp_path, log_dir=initial_dir, retention_days=30, config_path=config_path
    ) as client:
        # Unauthenticated -> 401
        assert client.get("/api/admin/logs/settings").status_code == 401
        assert (
            client.put(
                "/api/admin/logs/settings",
                json={"log_dir": str(new_dir), "retention_days": 10},
            ).status_code
            == 401
        )

        # Non-admin Member -> 403
        _login_as(client, db_session, regular)
        assert client.get("/api/admin/logs/settings").status_code == 403
        assert (
            client.put(
                "/api/admin/logs/settings",
                json={"log_dir": str(new_dir), "retention_days": 10},
            ).status_code
            == 403
        )

        # System Admin GET
        _login_as(client, db_session, admin)
        get_res = client.get("/api/admin/logs/settings")
        assert get_res.status_code == 200
        body = get_res.json()
        assert body["log_dir"] == str(initial_dir.resolve())
        assert body["active_log_dir"] == str(initial_dir.resolve())
        assert body["retention_days"] == 30
        assert body["is_fallback"] is False
        assert body["fallback_reason"] is None

        # Validation: relative path rejected
        rel_res = client.put(
            "/api/admin/logs/settings",
            json={"log_dir": "relative/logs", "retention_days": 15},
        )
        assert rel_res.status_code == 422

        # Validation: retention_days < 1 rejected
        ret_res = client.put(
            "/api/admin/logs/settings",
            json={"log_dir": str(new_dir), "retention_days": 0},
        )
        assert ret_res.status_code == 422

        # Valid update switches active handler immediately without restart
        put_res = client.put(
            "/api/admin/logs/settings",
            json={"log_dir": str(new_dir), "retention_days": 15},
        )
        assert put_res.status_code == 200
        updated = put_res.json()
        assert updated["log_dir"] == str(new_dir.resolve())
        assert updated["active_log_dir"] == str(new_dir.resolve())
        assert updated["retention_days"] == 15
        assert updated["is_fallback"] is False

        # Persisted to logging_config.json
        persisted = json.loads(config_path.read_text(encoding="utf-8"))
        assert persisted["log_dir"] == str(new_dir.resolve())
        assert persisted["retention_days"] == 15

        # Subsequent log goes to new_dir, and settings change INFO event was recorded
        emit_structured_log(level="WARNING", source="ops", message="post-switch check")
        client.app.state.logging_manager.flush()

        new_log_lines = [
            json.loads(line)
            for line in (new_dir / "app.log").read_text(encoding="utf-8").splitlines()
        ]
        assert any(
            e["level"] == "INFO" and e["source"] == "ops" and "settings" in e["message"].lower()
            for e in new_log_lines
        )
        assert any(e["message"] == "post-switch check" for e in new_log_lines)

        old_log_lines = [
            json.loads(line)
            for line in (initial_dir / "app.log").read_text(encoding="utf-8").splitlines()
        ]
        assert not any(e["message"] == "post-switch check" for e in old_log_lines)


def test_unwritable_path_preserves_existing_settings_and_runtime_fallback_recovers(
    db_session: Session, tmp_path: Path, monkeypatch
) -> None:
    """Unwritable update returns 400 and preserves state; runtime OSError triggers fallback."""
    admin, _ = _seed_admin_and_regular(db_session)
    valid_dir = tmp_path / "valid_logs"
    default_dir = tmp_path / "default_fallback_logs"
    config_path = tmp_path / "logging_config.json"

    # Point to an existing file so mkdir/open fails deterministically across OSes
    blocking_file = tmp_path / "not_a_directory"
    blocking_file.write_text("occupied", encoding="utf-8")

    with _create_app_client(
        db_session, tmp_path, log_dir=valid_dir, retention_days=20, config_path=config_path
    ) as client:
        manager = client.app.state.logging_manager
        manager.default_log_dir = default_dir.resolve()
        _login_as(client, db_session, admin)

        # Save valid initial config so we can verify it's preserved on failed PUT
        manager.save_config()

        bad_res = client.put(
            "/api/admin/logs/settings",
            json={"log_dir": str(blocking_file), "retention_days": 99},
        )
        assert bad_res.status_code == 400
        assert "not writable" in bad_res.json()["detail"].lower()

        # Existing settings preserved
        current = client.get("/api/admin/logs/settings").json()
        assert current["active_log_dir"] == str(valid_dir.resolve())
        assert current["retention_days"] == 20
        assert current["is_fallback"] is False
        persisted = json.loads(config_path.read_text(encoding="utf-8"))
        assert persisted["retention_days"] == 20

        # Simulate runtime write failure on underlying TimedRotatingFileHandler.emit
        from logging.handlers import TimedRotatingFileHandler

        original_base_emit = TimedRotatingFileHandler.emit

        def _failing_base_emit(self, record):
            if manager.active_log_dir == valid_dir.resolve():
                raise OSError("Simulated drive disconnect")
            return original_base_emit(self, record)

        monkeypatch.setattr(TimedRotatingFileHandler, "emit", _failing_base_emit)

        emit_structured_log(level="ERROR", source="backend", message="after drive disconnect")
        manager.flush()

        status_after = client.get("/api/admin/logs/settings").json()
        assert status_after["is_fallback"] is True
        assert "Simulated drive disconnect" in (status_after["fallback_reason"] or "")
        assert status_after["active_log_dir"] == str(default_dir.resolve())
        assert status_after["log_dir"] == str(valid_dir.resolve())

        fallback_lines = [
            json.loads(line)
            for line in (default_dir / "app.log").read_text(encoding="utf-8").splitlines()
        ]
        assert any(e["level"] == "WARNING" and e["source"] == "ops" for e in fallback_lines)
        assert any(e["message"] == "after drive disconnect" for e in fallback_lines)


def test_admin_log_query_filtering_sorting_and_pagination(
    db_session: Session, tmp_path: Path
) -> None:
    """GET /api/admin/logs filters across active & rotated files, newest first, with auth guard."""
    admin, regular = _seed_admin_and_regular(db_session)
    log_dir = tmp_path / "query_logs"
    log_dir.mkdir(parents=True)

    # Seed a rotated file, active file, malformed line, and unrelated file
    rotated = log_dir / "app.log.2026-12-17"
    rotated.write_text(
        "\n".join(
            [
                json.dumps(
                    {
                        "ts": "2026-12-17T08:00:00Z",
                        "level": "ERROR",
                        "source": "backend",
                        "message": "Database timeout on /api/entries",
                        "request_id": "req-old-1",
                        "error_type": "TimeoutError",
                    }
                ),
                json.dumps(
                    {
                        "ts": "2026-12-17T09:30:00Z",
                        "level": "INFO",
                        "source": "ops",
                        "message": "Daily backup completed",
                    }
                ),
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    active = log_dir / "app.log"
    active.write_text(
        "\n".join(
            [
                "not-valid-json-line",
                json.dumps(
                    {
                        "ts": "2026-12-18T01:00:00Z",
                        "level": "WARNING",
                        "source": "backend",
                        "message": "HTTP 404 on GET /api/missing",
                        "request_id": "req-cur-1",
                    }
                ),
                json.dumps(
                    {
                        "ts": "2026-12-18T02:00:00Z",
                        "level": "ERROR",
                        "source": "frontend",
                        "message": "TypeError: Cannot read properties of null",
                        "request_id": "req-cur-2",
                        "error_id": "ERR-FE-99",
                    }
                ),
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    # Unrelated file in same directory must be ignored
    (log_dir / "pm2.log").write_text(
        json.dumps({"ts": "2026-12-18T03:00:00Z", "level": "ERROR", "source": "ops", "message": "ignore me"})
        + "\n",
        encoding="utf-8",
    )

    with _create_app_client(
        db_session, tmp_path, log_dir=log_dir, config_path=tmp_path / "logging_config.json"
    ) as client:
        assert client.get("/api/admin/logs").status_code == 401
        _login_as(client, db_session, regular)
        assert client.get("/api/admin/logs").status_code == 403

        _login_as(client, db_session, admin)

        # Unfiltered: newest first, ignores pm2.log and malformed line
        res_all = client.get("/api/admin/logs")
        assert res_all.status_code == 200
        body_all = res_all.json()
        messages_all = [item["message"] for item in body_all["items"]]
        assert not any("ignore me" in m for m in messages_all)
        timestamps = [item["ts"] for item in body_all["items"]]
        assert timestamps == sorted(timestamps, reverse=True)

        # Filter by level=ERROR & source=frontend
        res_fe_err = client.get("/api/admin/logs", params={"level": "ERROR", "source": "frontend"})
        assert res_fe_err.status_code == 200
        assert res_fe_err.json()["total"] == 1
        assert res_fe_err.json()["items"][0]["error_id"] == "ERR-FE-99"

        # Filter by date=2026-12-17
        res_date = client.get("/api/admin/logs", params={"date": "2026-12-17"})
        assert res_date.status_code == 200
        assert res_date.json()["total"] == 2
        assert [i["message"] for i in res_date.json()["items"]] == [
            "Daily backup completed",
            "Database timeout on /api/entries",
        ]

        # Filter by request_id
        res_req = client.get("/api/admin/logs", params={"request_id": "req-old-1"})
        assert res_req.status_code == 200
        assert res_req.json()["total"] == 1
        assert res_req.json()["items"][0]["error_type"] == "TimeoutError"

        # Filter by keyword q (case-insensitive)
        res_q = client.get("/api/admin/logs", params={"q": "timeout"})
        assert res_q.status_code == 200
        assert res_q.json()["total"] == 1
        assert res_q.json()["items"][0]["request_id"] == "req-old-1"

        # Pagination: limit=1, offset=1 on 2026-12-17
        res_page = client.get(
            "/api/admin/logs", params={"date": "2026-12-17", "limit": 1, "offset": 1}
        )
        assert res_page.status_code == 200
        page_body = res_page.json()
        assert page_body["total"] == 2
        assert page_body["limit"] == 1
        assert page_body["offset"] == 1
        assert len(page_body["items"]) == 1
        assert page_body["items"][0]["message"] == "Database timeout on /api/entries"


def test_admin_log_summary_and_ack_resets_and_persists(
    db_session: Session, tmp_path: Path
) -> None:
    """Summary counts unacknowledged ERRORs; ack resets count to 0 and persists across restart."""
    admin, regular = _seed_admin_and_regular(db_session)
    log_dir = tmp_path / "ack_logs"
    log_dir.mkdir(parents=True)
    config_path = tmp_path / "logging_config.json"

    (log_dir / "app.log.2026-12-17").write_text(
        json.dumps(
            {
                "ts": "2026-12-17T10:00:00Z",
                "level": "ERROR",
                "source": "backend",
                "message": "Old error",
            }
        )
        + "\n",
        encoding="utf-8",
    )
    (log_dir / "app.log").write_text(
        "\n".join(
            [
                json.dumps(
                    {
                        "ts": "2026-12-18T00:00:01Z",
                        "level": "WARNING",
                        "source": "backend",
                        "message": "Warning should not count",
                    }
                ),
                json.dumps(
                    {
                        "ts": "2026-12-18T00:00:02Z",
                        "level": "ERROR",
                        "source": "frontend",
                        "message": "Current error",
                    }
                ),
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    with _create_app_client(
        db_session, tmp_path, log_dir=log_dir, config_path=config_path
    ) as client:
        assert client.get("/api/admin/logs/summary").status_code == 401
        assert client.post("/api/admin/logs/ack").status_code == 401

        _login_as(client, db_session, regular)
        assert client.get("/api/admin/logs/summary").status_code == 403
        assert client.post("/api/admin/logs/ack").status_code == 403

        _login_as(client, db_session, admin)
        summary_before = client.get("/api/admin/logs/summary")
        assert summary_before.status_code == 200
        assert summary_before.json()["unacknowledged_error_count"] == 2
        assert summary_before.json()["last_acknowledged_at"] is None

        ack_res = client.post("/api/admin/logs/ack")
        assert ack_res.status_code == 200
        ack_body = ack_res.json()
        assert ack_body["status"] == "ok"
        assert ack_body["unacknowledged_error_count"] == 0
        ack_ts = ack_body["last_acknowledged_at"]
        assert ack_ts is not None

        summary_after_ack = client.get("/api/admin/logs/summary")
        assert summary_after_ack.status_code == 200
        assert summary_after_ack.json()["unacknowledged_error_count"] == 0
        assert summary_after_ack.json()["last_acknowledged_at"] == ack_ts

        # New ERROR after ack increments count to 1
        emit_structured_log(level="ERROR", source="backend", message="New error after ack")
        client.app.state.logging_manager.flush()
        summary_new_err = client.get("/api/admin/logs/summary")
        assert summary_new_err.json()["unacknowledged_error_count"] == 1

    # Simulated restart: last_acknowledged_at and count=1 persist
    with _create_app_client(
        db_session, tmp_path, log_dir=log_dir, config_path=config_path
    ) as restarted:
        _login_as(restarted, db_session, admin)
        summary_restarted = restarted.get("/api/admin/logs/summary")
        assert summary_restarted.status_code == 200
        assert summary_restarted.json()["last_acknowledged_at"] == ack_ts
        assert summary_restarted.json()["unacknowledged_error_count"] == 1
