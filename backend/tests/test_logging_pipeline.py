import json
import logging
from datetime import date, timedelta
from pathlib import Path

from app.config import REPO_ROOT, Settings
from app.logging_config import LoggingManager, emit_structured_log


def test_jsonl_file_output_and_dev_console_text_format(tmp_path: Path) -> None:
    """File output writes 1-line-per-JSON LogEvent; development console writes readable text."""
    log_dir = tmp_path / "logs"
    settings = Settings(
        _env_file=None,
        app_env="development",
        log_dir=log_dir,
        log_retention_days=30,
    )
    assert settings.log_dir == log_dir
    assert settings.log_retention_days == 30

    manager = LoggingManager(
        log_dir=settings.log_dir,
        retention_days=settings.log_retention_days,
        default_log_dir=tmp_path / "default_logs",
        app_env=settings.app_env,
    )
    try:
        emit_structured_log(
            level="ERROR",
            source="backend",
            message="Database query failed",
            request_id="req-123",
            member_id=7,
            path="/api/entries",
            method="POST",
            status_code=500,
            duration_ms=42.5,
            error_type="RuntimeError",
            traceback="Traceback (most recent call last):\nRuntimeError: boom",
        )
        manager.flush()

        log_file = log_dir / "app.log"
        assert log_file.is_file()
        lines = log_file.read_text(encoding="utf-8").splitlines()
        assert len(lines) == 1

        event = json.loads(lines[0])
        assert event["level"] == "ERROR"
        assert event["source"] == "backend"
        assert event["message"] == "Database query failed"
        assert event["request_id"] == "req-123"
        assert event["member_id"] == 7
        assert event["path"] == "/api/entries"
        assert event["method"] == "POST"
        assert event["status_code"] == 500
        assert event["duration_ms"] == 42.5
        assert event["error_type"] == "RuntimeError"
        assert "RuntimeError: boom" in event["traceback"]
        assert event["ts"].endswith("Z") or "+" in event["ts"]

        # Development console formatter produces human-readable text (not JSON)
        record = logging.LogRecord(
            name="app.test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="Server started",
            args=(),
            exc_info=None,
        )
        console_output = manager.console_formatter.format(record)
        assert "INFO" in console_output
        assert "Server started" in console_output
        assert not console_output.lstrip().startswith("{")
    finally:
        manager.close()


def test_daily_rotation_and_pattern_restricted_prune(tmp_path: Path) -> None:
    """Pruning removes only app.log.YYYY-MM-DD files beyond retention_days and preserves others."""
    log_dir = tmp_path / "logs"
    log_dir.mkdir(parents=True)

    today = date.today()
    # Create rotated log files (oldest -> newest)
    old_1 = log_dir / f"app.log.{(today - timedelta(days=10)).isoformat()}"
    old_2 = log_dir / f"app.log.{(today - timedelta(days=9)).isoformat()}"
    recent_1 = log_dir / f"app.log.{(today - timedelta(days=1)).isoformat()}"
    recent_2 = log_dir / f"app.log.{today.isoformat()}"
    # Non-matching adjacent files that must NEVER be deleted
    pm2_log = log_dir / "pm2.log"
    bak_file = log_dir / "app.log.bak"
    notes_file = log_dir / "notes.txt"
    invalid_date = log_dir / "app.log.9999-99-99"

    for f in (old_1, old_2, recent_1, recent_2, pm2_log, bak_file, notes_file, invalid_date):
        f.write_text("data\n", encoding="utf-8")

    manager = LoggingManager(
        log_dir=log_dir,
        retention_days=2,
        default_log_dir=tmp_path / "default_logs",
    )
    try:
        removed = manager.prune_old_logs()
        assert set(removed) == {old_1, old_2}
        assert not old_1.exists()
        assert not old_2.exists()
        assert recent_1.exists()
        assert recent_2.exists()
        assert (log_dir / "app.log").exists()
        assert pm2_log.exists()
        assert bak_file.exists()
        assert notes_file.exists()
        assert invalid_date.exists()
    finally:
        manager.close()


def test_fallback_to_default_log_dir_on_creation_or_write_failure(tmp_path: Path) -> None:
    """When target log_dir cannot be created/written, falls back to default_log_dir with WARNING."""
    blocked_path = tmp_path / "not_a_dir"
    blocked_path.write_text("blocking file", encoding="utf-8")
    default_dir = tmp_path / "default_logs"

    manager = LoggingManager(
        log_dir=blocked_path,
        retention_days=30,
        default_log_dir=default_dir,
    )
    try:
        assert manager.is_fallback is True
        assert manager.active_log_dir == default_dir.resolve()
        manager.flush()

        fallback_log = default_dir / "app.log"
        assert fallback_log.is_file()
        events = [json.loads(line) for line in fallback_log.read_text(encoding="utf-8").splitlines()]
        assert any(e["level"] == "WARNING" and "fallback" in e["message"].lower() for e in events)
    finally:
        manager.close()


def test_ops_events_for_backup_migration_and_app_lifespan(tmp_path: Path) -> None:
    """Backup, Alembic migration, and app startup/shutdown emit structured ops events."""
    import sqlite3

    import pytest
    from fastapi.testclient import TestClient

    from app.backup import create_sqlite_backup
    from app.main import create_app
    from app.migrations import run_startup_migrations_with_backup

    log_dir = tmp_path / "logs"
    backup_dir = tmp_path / "backups"
    db_path = tmp_path / "test.db"

    manager = LoggingManager(
        log_dir=log_dir,
        retention_days=30,
        default_log_dir=tmp_path / "default_logs",
    )
    try:
        # 1. Migration on fresh DB -> INFO ops event
        run_startup_migrations_with_backup(
            database_url=f"sqlite:///{db_path}",
            backup_dir=backup_dir,
            max_count=5,
        )

        # 2. Backup success -> INFO ops event
        conn = sqlite3.connect(db_path)
        conn.close()
        create_sqlite_backup(source_db_path=db_path, backup_dir=backup_dir, max_count=5)

        # 3. Backup failure -> ERROR ops event
        with pytest.raises(FileNotFoundError):
            create_sqlite_backup(
                source_db_path=tmp_path / "missing.db",
                backup_dir=backup_dir,
                max_count=5,
            )

        manager.flush()
        events = [
            json.loads(line)
            for line in (log_dir / "app.log").read_text(encoding="utf-8").splitlines()
        ]
        assert any(
            e["level"] == "INFO" and e["source"] == "ops" and "migration" in e["message"].lower()
            for e in events
        )
        assert any(
            e["level"] == "INFO" and e["source"] == "ops" and "backup" in e["message"].lower()
            for e in events
        )
        assert any(
            e["level"] == "ERROR"
            and e["source"] == "ops"
            and e["error_type"] == "FileNotFoundError"
            and e["traceback"]
            for e in events
        )
    finally:
        manager.close()

    # 4. App lifespan startup and shutdown -> INFO ops events
    app_log_dir = tmp_path / "app_logs"
    settings = Settings(
        _env_file=None,
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=tmp_path / "dist-not-built",
        backup_dir=tmp_path / "app_backups",
        log_dir=app_log_dir,
        logging_config_path=tmp_path / "app_logging_config.json",
    )
    app = create_app(settings=settings)
    with TestClient(app):
        pass

    app_events = [
        json.loads(line)
        for line in (app_log_dir / "app.log").read_text(encoding="utf-8").splitlines()
    ]
    assert any(
        e["level"] == "INFO" and e["source"] == "ops" and "start" in e["message"].lower()
        for e in app_events
    )
    assert any(
        e["level"] == "INFO" and e["source"] == "ops" and "shut" in e["message"].lower()
        for e in app_events
    )


def test_http_request_tracing_noise_filtering_and_pii_protection(tmp_path: Path) -> None:
    """HTTP middleware traces X-Request-ID, filters noise, logs 4xx/5xx/slow, and scrubs PII."""
    import time
    from typing import Annotated

    from fastapi import Depends
    from fastapi.testclient import TestClient
    from sqlalchemy.orm import sessionmaker

    from app.auth.sessions import create_db_session, get_current_member
    from app.db import create_db_engine, get_db
    from app.main import create_app
    from app.models import Member
    from tests.conftest import run_migrations_on_connection

    dist_dir = tmp_path / "dist"
    (dist_dir / "assets").mkdir(parents=True)
    (dist_dir / "index.html").write_text("<html>ok</html>", encoding="utf-8")
    (dist_dir / "assets" / "app.js").write_text("console.log(1);", encoding="utf-8")

    log_dir = tmp_path / "http_logs"
    engine = create_db_engine("sqlite:///:memory:")
    with engine.begin() as conn:
        run_migrations_on_connection(conn)
    testing_session_local = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    settings = Settings(
        _env_file=None,
        app_env="production",
        database_url="sqlite:///:memory:",
        frontend_dist_dir=dist_dir,
        backup_dir=tmp_path / "backups",
        log_dir=log_dir,
        logging_config_path=tmp_path / "http_logging_config.json",
        slow_request_threshold_ms=25.0,
    )
    app = create_app(settings=settings)

    def _override_get_db():
        db = testing_session_local()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db

    # Keep the catch-all SPA route at the end when adding test-only API routes
    spa_route = app.router.routes.pop()

    @app.get("/api/test-slow")
    def _slow_route():
        time.sleep(0.04)
        return {"ok": True}

    @app.post("/api/test-crash")
    def _crash_route():
        raise RuntimeError(
            "Crash for parent@example.com with Authorization: Bearer secret-token-xyz"
        )

    @app.get("/api/test-auth-crash")
    def _auth_crash_route(_member: Annotated[Member, Depends(get_current_member)]):
        raise RuntimeError("authenticated boom")

    app.router.routes.append(spa_route)

    with testing_session_local() as db:
        member = Member(
            email="parent@example.com",
            display_name="Parent",
            is_active=True,
            is_system_admin=False,
        )
        db.add(member)
        db.commit()
        db.refresh(member)
        auth_session = create_db_session(db, member, ttl_days=7)
        member_id = member.id
        session_id = auth_session.id

    try:
        with TestClient(app) as client:
            # 1. Health check & static assets & normal 2xx -> NOT logged
            health_res = client.get("/api/health")
            assert health_res.status_code == 200
            assert health_res.headers.get("X-Request-ID")

            static_res = client.get("/assets/app.js")
            assert static_res.status_code == 200

            client.cookies.set(settings.session_cookie_name, session_id)
            trackers_res = client.get("/api/trackers")
            assert trackers_res.status_code == 200

            # 2. Safe X-Request-ID reuse on 4xx -> WARNING
            r_404 = client.get("/api/does-not-exist", headers={"X-Request-ID": "trace-abc_123"})
            assert r_404.status_code == 404
            assert r_404.headers.get("X-Request-ID") == "trace-abc_123"

            # 3. Unsafe X-Request-ID rejected and replaced
            r_unsafe = client.get("/api/does-not-exist", headers={"X-Request-ID": "bad id!@#"})
            assert r_unsafe.status_code == 404
            assert r_unsafe.headers.get("X-Request-ID") not in (None, "", "bad id!@#")

            # 4. Slow 2xx request -> WARNING
            r_slow = client.get("/api/test-slow", headers={"X-Request-ID": "slow-req-1"})
            assert r_slow.status_code == 200

            # 5. Unhandled exception (500) with sensitive body, cookie, auth header, email -> ERROR + PII scrubbed
            r_500 = client.post(
                "/api/test-crash",
                headers={
                    "X-Request-ID": "crash-req-1",
                    "Authorization": "Bearer top-secret-oauth-jwt",
                },
                json={"note": "PRIVATE_ENTRY_BODY_CONTENT"},
            )
            assert r_500.status_code == 500
            assert r_500.headers.get("X-Request-ID") == "crash-req-1"

            # 6. Authenticated crash records member_id
            r_auth_500 = client.get(
                "/api/test-auth-crash",
                headers={"X-Request-ID": "auth-crash-1"},
            )
            assert r_auth_500.status_code == 500
    finally:
        engine.dispose()

    raw_log = (log_dir / "app.log").read_text(encoding="utf-8")
    events = [json.loads(line) for line in raw_log.splitlines()]

    # Noise excluded
    assert not any(e.get("path") == "/api/health" for e in events)
    assert not any(e.get("path") == "/assets/app.js" for e in events)
    assert not any(e.get("path") == "/api/trackers" for e in events)

    # 4xx logged as WARNING with request_id
    assert any(
        e["level"] == "WARNING"
        and e["path"] == "/api/does-not-exist"
        and e["status_code"] == 404
        and e["request_id"] == "trace-abc_123"
        for e in events
    )

    # Slow request logged as WARNING
    assert any(
        e["level"] == "WARNING"
        and e["path"] == "/api/test-slow"
        and e["request_id"] == "slow-req-1"
        and (e.get("duration_ms") or 0) >= 25.0
        for e in events
    )

    # 500 logged as ERROR with traceback, error_type, request_id, and NO PII
    crash_events = [
        e for e in events if e["level"] == "ERROR" and e.get("request_id") == "crash-req-1"
    ]
    assert len(crash_events) == 1
    crash = crash_events[0]
    assert crash["status_code"] == 500
    assert crash["error_type"] == "RuntimeError"
    assert "RuntimeError" in (crash["traceback"] or "")

    # Authenticated request recorded member_id only, and NO PII anywhere in log file
    assert "PRIVATE_ENTRY_BODY_CONTENT" not in raw_log
    assert session_id not in raw_log
    assert "top-secret-oauth-jwt" not in raw_log
    assert "secret-token-xyz" not in raw_log
    assert "parent@example.com" not in raw_log
    assert "[REDACTED_EMAIL]" in raw_log

    # Check member_id recorded on authenticated crash
    auth_crash_events = [
        e for e in events if e["level"] == "ERROR" and e.get("request_id") == "auth-crash-1"
    ]
    assert len(auth_crash_events) == 1
    assert auth_crash_events[0]["member_id"] == member_id


def test_pytest_isolates_default_logging_paths_from_repo_data(tmp_path: Path) -> None:
    """Default Settings under pytest must not point at repo data/ logging paths."""
    settings = Settings(_env_file=None)
    assert settings.logging_config_path != REPO_ROOT / "data" / "logging_config.json"
    assert settings.log_dir != REPO_ROOT / "data" / "logs"
    assert settings.logging_config_path.is_relative_to(tmp_path)
    assert settings.log_dir.is_relative_to(tmp_path)




