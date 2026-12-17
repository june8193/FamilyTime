# 01 — 환경별 DB 분리 · 마이그레이션 사전 WAL 백업 · 일간 정기 백업

**Spec:** [spec.md](../spec.md)

**What to build:** 환경별 DB 경로 분리(`production`, `development`, `pytest` `:memory:`), 앱 기동 시 미적용 Alembic 마이그레이션 감지 및 WAL 안전 `.backup()` 사전 백업 후 `upgrade head` 실행, 그리고 설정 가능한 일간 정기 백업(`BACKUP_DIR`, `BACKUP_SCHEDULE_TIME`, `BACKUP_MAX_COUNT` 보존 개수 정리) 및 `tmp_path` 통합 테스트를 구축합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `APP_ENV`에 따라 운영 DB(`data/familytime.db` 또는 `.env` 지정 경로), 개발 DB(`data/familytime_dev.db`), 테스트 DB(`:memory:`) 경로가 명확히 분리된다.
- [ ] 앱 기동 시 미적용 Alembic 마이그레이션이 감지되면 `sqlite3` 온라인 `.backup()` API로 타임스탬프 백업을 먼저 생성한 뒤 `upgrade head`가 적용된다(미적용 마이그레이션이 없으면 불필요한 마이그레이션 전 백업을 생략한다).
- [ ] 일간 정기 백업 스케줄러가 `BACKUP_DIR`(레포 외부 경로 포함), `BACKUP_SCHEDULE_TIME`(기본 `04:00`), `BACKUP_MAX_COUNT`(기본 `30`) 설정을 반영하여 동작하며, 최대 보존 개수 초과 시 가장 오래된 백업부터 정리한다.
- [ ] `tmp_path` 격리 SQLite 파일 + 실제 Alembic 리비전을 사용한 `pytest` 통합 테스트에서 WAL 백업 무결성, 마이그레이션 전 백업, 외부 `BACKUP_DIR`, 보존 개수 정리가 모두 통과한다.
