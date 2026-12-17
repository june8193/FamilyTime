# 01 — 프로젝트 부트스트랩 및 단일 포트 서빙 기반 구축

**Spec:** [spec.md](../spec.md)

**What to build:** `FastAPI(uv) + SQLite(WAL/Alembic) + React(Vite, Tailwind CSS, TypeScript, pnpm)` 풀스택 프로젝트를 초기화하고, 운영 단일 포트(`8100`) 정적 SPA 서빙(SPA fallback 포함), 개발 포트(`8101`/`5174`), `/api/health` 헬스체크, 경량 PWA 매니페스트·아이콘, 그리고 격리된 백엔드(`pytest` `:memory:`)·프론트엔드(`vitest` + RTL) 테스트 하네스를 구축합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `uv` 기반 Python/FastAPI 백엔드와 `pnpm` 기반 React/Vite/Tailwind/TypeScript 프론트엔드 프로젝트가 초기화되고, 개발 환경(`8101`/`5174` 프록시)과 운영 단일 포트(`8100`) 실행 설정이 동작한다.
- [ ] `GET /api/health`가 DB 연결 상태를 점검하여 `200 OK`를 반환한다.
- [ ] 파일 기반 SQLite 연결 시 `PRAGMA journal_mode=WAL`이 활성화되며, Alembic 초기 마이그레이션 환경이 구성되어 `pytest`에서는 `:memory:` SQLite에 마이그레이션이 적용된 격리 DB로 테스트된다.
- [ ] 운영 단일 포트 서빙 시 비-API 경로는 정적 React SPA(`index.html`)로 fallback되되, `/api/*` 및 `/auth/*` 미존재 경로는 SPA로 빠지지 않고 `404`를 반환한다.
- [ ] Web App Manifest와 앱 아이콘이 제공되어 경량 PWA 메타데이터가 유효하며, Service Worker는 등록하지 않는다.
- [ ] 백엔드(`pytest`), 프론트엔드(`vitest` + React Testing Library), 타입체크 및 프로덕션 빌드(`pnpm build`)가 모두 통과한다.
