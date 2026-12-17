# Spec: v1-04 SQLite 자동 백업·마이그레이션 보호 · 배포/릴리즈 운영

## Problem Statement (문제 정의)

가족의 소중한 육아 `Entry` 데이터가 단일 SQLite DB에 누적되므로, 스키마 마이그레이션 중 장애나 파일 손상에 대비한 WAL 안전 백업 및 보존 정책이 필수적입니다. 또한 맥북 서버에서 기존 `AssetManager`와 충돌 없이 `master` push 시 테스트 게이트를 통과한 뒤에만 안전하게 `pm2 reload`되고, 일관된 6단계 SemVer 릴리즈 프로세스로 운영할 수 있어야 합니다.

## Solution (해결 방안)

환경별 DB 경로 분리(운영/개발/`:memory:`)와 앱 기동 시 미적용 Alembic 마이그레이션 감지 시 SQLite WAL 안전 온라인 `.backup()` 사전 백업 + 설정 가능한 일간 정기 백업(`BACKUP_DIR`, `BACKUP_SCHEDULE_TIME`, `BACKUP_MAX_COUNT`)을 구현합니다. 아울러 PM2 `ecosystem.config.js`(`family-time-prod`, 포트 `8100`), `master` push 기반 GitHub Actions 배포 워크플로우(풀스택 테스트 게이트 → `pm2 startOrReload` → `/api/health`·`tailscale funnel status` 점검), `.env.example`, 그리고 `AssetManager`에서 이식한 6단계 `release-familytime` 스킬을 구성합니다.

## User Stories (사용자 스토리)

1. As a `System Admin`, I want production, development, and `pytest` (`:memory:`) databases strictly separated, so that testing or local development never touches real family data.
2. As a `System Admin`, I want the server to detect pending Alembic migrations at startup and create a WAL-safe `.backup()` timestamped snapshot before applying `upgrade head`, so that schema upgrades are always recoverable.
3. As a `System Admin`, I want configurable daily scheduled backups (`BACKUP_DIR` outside repo, `BACKUP_SCHEDULE_TIME` default `04:00`, `BACKUP_MAX_COUNT` default `30`), so that backup retention and storage location can be tuned via `.env`.
4. As a `System Admin`, I want pushing to `master` to run backend and frontend builds/tests on `family-time-gh-runner` and reload `family-time-prod` via PM2 plus verify `/api/health` and `tailscale funnel status` only when all tests pass, so that broken builds never reach production.
5. As a maintainer, I want a 6-step `release-familytime` skill ported for the `master` branch, so that SemVer releases, `CHANGELOG.md`, and tags follow a consistent gated workflow.

## Implementation Decisions (구현 결정사항)

- **참조 용어**: 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`System Admin`, `Member`, `Entry`).
- **환경별 DB 경로 분리**:
  - `APP_ENV=production`: `.env` 기반 설정 경로(기본 `data/familytime.db`, `.gitignore` 제외).
  - `APP_ENV=development`: 개발 전용 DB 경로(기본 `data/familytime_dev.db`).
  - `pytest`: 인메모리 DB(`:memory:`)로 완전 격리.
- **WAL 안전 백업 및 마이그레이션 가드**:
  - 앱 기동 시 현재 DB 리비전과 Alembic `head`를 비교해 미적용 마이그레이션이 감지되면 `sqlite3.Connection.backup()` API로 타임스탬프 백업 파일을 먼저 생성한 뒤 `upgrade head`를 적용합니다.
  - 일간 정기 백업 스케줄러를 함께 운영하며, 백업 저장 경로(`BACKUP_DIR`, 레포 외부 별도 경로 지정 가능), 실행 시각(`BACKUP_SCHEDULE_TIME`, 기본 `04:00`), 최대 보존 개수(`BACKUP_MAX_COUNT`, 기본 `30`, 초과 시 가장 오래된 백업부터 정리)를 `.env` 환경변수로 설정합니다.
- **PM2 & `master` 기준 GitHub Actions 배포**:
  - PM2 앱명: `family-time-prod` (단일 포트 `8100`, `AssetManager`의 `8000`/`5173`과 무충돌).
  - GitHub Actions: `master` 브랜치 push 시 전용 self-hosted runner(`family-time-gh-runner`, `concurrency.group: family-time-production-deploy`)에서 `git reset --hard origin/master` → `uv sync` & `pnpm install` → 프론트엔드 빌드(`pnpm build`) + 백엔드(`pytest`) & 프론트엔드 테스트 실행 → **모든 테스트 통과 시에만** `pm2 startOrReload ecosystem.config.js --only family-time-prod` 실행 → `/api/health` 및 `tailscale funnel status` 점검.
- **6단계 `release-familytime` 스킬 이식**:
  - (1) 워킹 트리 클린 검증 → (2) 직전 `release:` 커밋 이후 변경 및 `.backlog/done/` 매핑 → (3) SemVer 버전·`CHANGELOG.md` 초안 사용자 승인 게이트 → (4) 버전 범프 및 `CHANGELOG.md` 반영 → (5) 풀스택 테스트 게이트(`pytest` + 프론트엔드 빌드·테스트) → (6) `release: vX.Y.Z` 커밋 및 태그(`vX.Y.Z`) `master` 푸시.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 격리된 임시 SQLite 파일(`tmp_path`)에서 실제 Alembic 마이그레이션, WAL 백업 데이터 무결성, 보존 개수 정리를 검증하고, 배포/릴리즈 설정 파일의 구조적 유효성을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Backup & Migration Runner integration seam (pytest + tmp_path isolated SQLite files + real Alembic)`: Catches pending migration detection, WAL-safe `.backup()` data integrity, backup filename/timestamping, external `BACKUP_DIR` support, and `BACKUP_MAX_COUNT` pruning / Misses real wall-clock cron triggering across days.
  - `Config & Workflow validation seam (unit/schema checks on PM2 config, GitHub Actions YAML, and release skill structure)`: Catches syntax and required-key regressions / Misses real macOS PM2 daemon and Tailscale Funnel runtime.
- **참고 패턴**: `pytest` `tmp_path` 픽스처로 실제 WAL 모드 SQLite 파일을 생성·백업·마이그레이션하여 실운영 DB에 전혀 영향을 주지 않고 검증합니다.

## Out of Scope (범위 제외 사항)

- 맥북 실서버에서의 수동 초기 세팅 (`.env` 시크릿 값 입력, `tailscale funnel --bg --https=8443 http://127.0.0.1:8100` 초기 1회 영속 등록, GitHub self-hosted runner 등록)

## Further Notes (기타 참고사항)

- **선행 Feature**: `v1-01-foundation-auth` (단, 배포 워크플로우의 풀스택 테스트 게이트 검증을 위해 `v1-01`~`v1-03` 구현 완료 후 마지막 순서로 실행합니다).
