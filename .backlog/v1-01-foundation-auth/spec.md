# Spec: v1-01 기반 스택 · Google OAuth 인증 · 가족 화이트리스트

## Problem Statement (문제 정의)

가족 구성원(본인, 아내, 조부모님, 고모 등)이 데스크톱과 모바일(iOS Safari 및 홈 화면 추가 PWA)에서 `FamilyTime`을 함께 사용하려면, 동일 호스트에서 운영 중인 `AssetManager`와 포트 충돌 없이 공존하는 단일 포트 웹 서버 기반이 필요합니다. 또한 외부 인터넷(`tailscale funnel --https=8443`)에 공개되는 환경에서 별도 PAT 토큰 입력 없이 Google 계정으로 간편하게 로그인하면서도, 화이트리스트에 없는 외부 접근을 즉시 차단하고 명절 등 간헐 방문 가족의 장기 로그인 유지와 기기 분실 시 즉각적인 세션 회수를 보장해야 합니다.

## Solution (해결 방안)

`FastAPI(Python, uv) + SQLite(WAL 모드, Alembic) + React(Vite, Tailwind CSS, TypeScript, pnpm)` 기반의 단일 포트 통합 서빙(`8100`) 및 경량 PWA 셸을 구축합니다. 인증은 서버 사이드 Google OAuth 2.0 Authorization Code + PKCE 플로우와 DB 기반 180일 슬라이딩 세션(`HttpOnly; Secure; SameSite=Lax` 쿠키)으로 처리하며, `.env`의 `INITIAL_ADMIN_EMAILS`로 부트스트랩된 `System Admin`이 앱 내 관리자 UI에서 가족 `Member` 화이트리스트와 활성 상태를 동적으로 관리하고 0초 지연으로 세션을 무효화할 수 있게 합니다.

## User Stories (사용자 스토리)

1. As a `System Admin`, I want the server to serve both API/auth routes and the React SPA from a single port (`8100`) with WAL-mode SQLite and `/api/health`, so that `FamilyTime` coexists with `AssetManager` behind `tailscale funnel --https=8443` without port or CORS conflicts.
2. As a `Member`, I want to add `FamilyTime` to my mobile home screen as a lightweight PWA and sign in with my whitelisted Google account via redirect-based OAuth PKCE, so that I can use it smoothly on iOS Safari without popup blockers or token exposure.
3. As a `Member` who visits infrequently (e.g., holidays), I want my authenticated session to slide for 180 days on each visit, so that I do not have to re-authenticate repeatedly.
4. As a `System Admin`, I want non-whitelisted Google accounts to see only a simple 403 block screen while recording the failed attempt (email, timestamp, IP) and hiding all family/`Subject`/`Tracker` data when unauthenticated, so that public exposure remains secure.
5. As a `System Admin`, I want initial `System Admin` emails bootstrapped from `.env` (`INITIAL_ADMIN_EMAILS`) and protected from deletion/deactivation, while managing additional family `Member` emails, `display_name`, active status, and `System Admin` privileges in an admin UI without restarting the server.
6. As a `System Admin`, I want deactivating a `Member` or revoking their sessions to block subsequent requests immediately (0-second delay), so that lost devices or revoked access are secured right away.
7. As a developer, I want a local-only one-click role-switching login bypass enabled strictly when both `APP_ENV=development` and `DEV_AUTH_BYPASS=true` are set (and unregistered in production), so that multi-device and role-based testing is fast without exposing any bypass in production.

## Implementation Decisions (구현 결정사항)

- **참조 아키텍처 및 용어**:
  - 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 엄격히 준수합니다 (`Member`, `System Admin`, `Subject`, `Tracker`, `Tracker Role`).
  - 서빙 토폴로지는 [`0002-single-port-fastapi-sse-sync.md`](../../docs/adr/0002-single-port-fastapi-sse-sync.md), 인증·세션 정책은 [`0003-oauth-pkce-and-db-sliding-sessions.md`](../../docs/adr/0003-oauth-pkce-and-db-sliding-sessions.md)를 따릅니다.
- **단일 포트 서빙 및 경량 PWA**:
  - 운영(`APP_ENV=production`)에서는 FastAPI 단일 포트(`8100`)가 `/api/*`, `/auth/*`와 정적 SPA 빌드(`dist/`, SPA fallback)를 통합 서빙합니다. SPA fallback은 `/api/*` 및 `/auth/*` 경로를 가로채지 않고 404를 유지합니다.
  - 개발(`APP_ENV=development`)에서는 백엔드 `8101` / 프론트엔드 Vite `5174`(API·Auth 프록시)로 분리 실행합니다.
  - 경량 PWA는 Web App Manifest와 앱 아이콘만 포함하며, Service Worker 및 오프라인 캐싱은 구현하지 않습니다.
- **데이터 모델 (`members`, `sessions`, `auth_access_logs`)**:
  - `members`: 이메일(유니크), `display_name`(가족 호칭), `is_active`, `is_system_admin`, `is_initial_admin`(초기 부트스트랩 보호 플래그), 생성/수정 시각.
  - `sessions`: 불투명 세션 ID(PK/인덱스), `member_id`(FK), `expires_at`(접속 시 180일 슬라이딩 연장), `created_at`, `last_seen_at`.
  - `auth_access_logs`: 미승인 이메일, 시도 시각, 클라이언트 IP.
- **인증·인가 및 보안 불변식**:
  - 서버 사이드 Google OAuth 2.0 Authorization Code + PKCE (`/auth/google/login`, `/auth/google/callback`, `/auth/logout`, `/api/me`)를 구현하며, OAuth `state` 및 PKCE `code_verifier`로 CSRF·토큰 가로채기를 방어합니다. 프론트엔드 JS에 OAuth 토큰을 노출하지 않습니다.
  - 세션 쿠키는 `HttpOnly; Secure; SameSite=Lax` 속성을 사용합니다(`Secure` 플래그는 로컬 `http://localhost` 개발 환경에서만 설정으로 비활성화 가능).
  - `/auth/*` 엔드포인트에 IP 기반 Rate Limit을 적용합니다.
  - 미인증 상태의 모든 엔드포인트 및 HTML/API 응답에는 가족 이름, `Subject`, `Tracker` 등 내부 정보를 일절 포함하지 않습니다.
  - 매 인증 요청 시 DB의 `sessions` 만료 여부와 `members.is_active`를 함께 조회하여 비활성화/세션 삭제 시 0초 지연으로 즉시 `401`/`403` 차단합니다.
  - 초기 `System Admin`(`INITIAL_ADMIN_EMAILS`)은 삭제하거나 비활성화(`is_active=false`) 또는 관리자 권한 해제할 수 없습니다.
  - 로컬 개발 전용 우회 라우트는 `APP_ENV=development`와 `DEV_AUTH_BYPASS=true`가 모두 참일 때만 애플리케이션 라우터에 등록하며, 그 외 환경에서는 라우트 자체를 등록하지 않습니다(`404`).

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부가 아니라 HTTP 요청/응답, 쿠키/세션 상태, DB 영속 상태 및 UI 사용자 흐름을 외부 관찰 가능한 동작 기준으로 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API boundary (TestClient/AsyncClient + in-memory SQLite ':memory:' with Alembic migrations + faked Google OAuth HTTP client)`: Catches routing, SPA fallback, OAuth PKCE/state verification, sliding session expiry, rate limiting, 403 access attempt logging, dev bypass guard, and instant revocation / Misses real Google OAuth network behavior and browser cookie storage quirks.
  - `Frontend App/Page boundary (Vitest + React Testing Library with mocked HTTP boundary)`: Catches login/403 screen rendering, unauthenticated info hiding, dev role switcher UX, and `System Admin` whitelist CRUD flows / Misses real browser visual layout and PWA install prompts.
- **참고 패턴**: 백엔드는 `:memory:` SQLite에 실제 Alembic 마이그레이션을 적용한 격리 픽스처를 사용하고, 프론트엔드는 Vitest + React Testing Library로 페이지 단위 사용자 상호작용을 검증합니다.

## Out of Scope (범위 제외 사항)

- `Subject`, `Tracker`, `Entry`, `Active Timer`, `SSE` 등 육아 도메인 기능 (`v1-02-babycare-logging-timers`에서 구현)
- 맥북 실서버의 Tailscale Funnel(`:8443`) 영속 등록 및 Google Cloud Console OAuth 클라이언트 수동 발급
- Service Worker 기반 오프라인 캐싱 및 오프라인 큐잉
- 미승인 Google 계정의 자가 승인 요청 대기 큐 UI

## Further Notes (기타 참고사항)

- 본 feature(`v1-01-foundation-auth`)는 후속 feature들(`v1-02`, `v1-03`, `v1-04`)의 선행 기반입니다.
- 로컬 테스트 시 `GEMINI.md` TDD 규칙에 따라 `:memory:` DB 등 격리된 환경만 사용하며 실제 작업 DB 파일을 생성하거나 변경하지 않습니다.
