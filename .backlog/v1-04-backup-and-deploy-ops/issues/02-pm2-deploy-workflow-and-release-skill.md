# 02 — PM2 · master 기준 GitHub Actions 배포 · release-familytime 스킬

**Spec:** [spec.md](../spec.md)

**What to build:** 맥북 공존용 PM2 설정(`ecosystem.config.js`, `family-time-prod`, 포트 `8100`), `master` 브랜치 push 기반 GitHub Actions 배포 워크플로우(`family-time-gh-runner`, 풀스택 테스트 게이트 통과 시에만 `pm2 startOrReload` 및 `/api/health`·`tailscale funnel status` 점검), `.env.example`, 그리고 `master` 기준 6단계 `release-familytime` 스킬을 구축합니다.

**Blocked by:** 01-sqlite-backup-and-migration-guard

**Status:** ready-for-agent

- [ ] PM2 `ecosystem.config.js`가 `family-time-prod` 앱을 `APP_ENV=production` 단일 포트(`8100`)로 실행하도록 구성되어 `AssetManager`(`8000`/`5173`)와 충돌하지 않는다.
- [ ] `.github/workflows/` 배포 워크플로우가 `master` push 시 `family-time-gh-runner`(`concurrency.group: family-time-production-deploy`)에서 `git reset --hard origin/master` → `uv sync` & `pnpm install` → `pnpm build` + `pytest` & 프론트엔드 테스트를 수행하고, 모든 테스트 통과 시에만 `pm2 startOrReload` 및 `/api/health`·`tailscale funnel status` 점검을 실행한다.
- [ ] `.env.example`에 `APP_ENV`, `INITIAL_ADMIN_EMAILS`, Google OAuth 설정, `DEV_AUTH_BYPASS`, DB 경로, `BACKUP_DIR`/`BACKUP_SCHEDULE_TIME`/`BACKUP_MAX_COUNT` 등 모든 환경변수가 문서화된다.
- [ ] `release-familytime` 스킬이 `master` 브랜치 기준 6단계(클린 트리 검증 → 변경/.backlog/done 매핑 → SemVer/CHANGELOG 승인 게이트 → 버전 범프/CHANGELOG 반영 → 풀스택 테스트 게이트 → `release: vX.Y.Z` 커밋·태그·푸시)로 작성된다.
- [ ] 설정/워크플로우/스킬 구조 검증 테스트 및 전체 풀스택 테스트 수트가 모두 통과한다.
