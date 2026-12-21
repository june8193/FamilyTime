# Spec: FamilyTime MCP OAuth 2.1 지원 (원격 표준 OAuth & API Key 병행 인증)

## Problem Statement (문제 정의)

1. Gemini 앱 등 클라우드 기반 원격 MCP 클라이언트는 정적 Bearer API Key(`ft_...`) 직접 입력을 지원하지 않고, MCP 공식 표준인 **OAuth 2.1(Discovery + Authorization Code PKCE)** 인증만 허용한다.
2. 현재 FamilyTime의 `/mcp` 엔드포인트는 정적 Bearer API Key 인증만 지원하고 `/.well-known/oauth-*` 메타데이터 및 OAuth 인가·토큰 엔드포인트를 제공하지 않기 때문에, Gemini 앱에서 FamilyTime MCP 서버를 연결할 수 없다.

## Solution (해결 방안)

기존 단일 포트 FastAPI 백엔드(Tailscale Funnel `:8443` 환경 포함)에 **MCP 표준 OAuth 2.1 인증 서버 및 Discovery 메타데이터**를 추가하고, `/mcp` 엔드포인트가 **기존 정적 Bearer API Key(`ft_...`)와 신규 OAuth 2.1 Access Token을 병행 인증**하도록 확장한다.

- **DCR(동적 클라이언트 등록) + 사전 등록 클라이언트 병행**: URL만으로 간편 연결하는 클라이언트(Gemini 앱 등)는 RFC 7591 동적 등록으로 자동 연결되고, 수동 Client ID/Secret 입력이 필요한 클라이언트는 `System Admin`이 앱 설정에서 사전 등록해 발급할 수 있다.
- **기존 연결 무중단 공존**: Antigravity, Cursor 등 기존 `Authorization: Bearer ft_...` 기반 MCP 클라이언트는 설정 변경 없이 그대로 동작한다.

## User Stories (사용자 스토리)

1. As a Member, I want to connect the Gemini app to FamilyTime `/mcp` using only the server URL via Dynamic Client Registration (DCR), Google OAuth login, and an explicit consent screen, so that I can use FamilyTime MCP tools from Gemini without copying static API keys.
2. As a System Admin, I want to pre-register OAuth clients (Client ID, one-time Client Secret, and allowed redirect URIs) in app settings, so that OAuth clients requiring manual credentials can connect securely.
3. As a Member, I want my existing MCP clients (such as Antigravity) using `ft_...` Bearer API Keys to keep working without any configuration changes, so that introducing OAuth 2.1 does not break existing workflows.
4. As a Member, I want my OAuth connection to stay active automatically via Refresh Token sliding renewal (180 days) with token rotation and reuse detection, so that I rarely need to re-login while stolen tokens are immediately blocked.
5. As a Member, I want to view my connected OAuth apps (including client name and `last_used_at`) and disconnect any app in the `화면 · 계정` settings tab, so that I can manage which external apps have access to my account.
6. As a System Admin, I want to view all Members' OAuth connections and force-revoke any connection in the `가족 계정` settings tab, so that I can respond to lost devices or security incidents across the family.
7. As a FamilyTime maintainer, I want OAuth tokens to inherit the approving `Member`'s real-time permissions (`Tracker Role`, `is_system_admin`, `is_active`) on `/mcp` while being completely rejected on REST `/api/...` routes, so that least-privilege and write isolation boundaries hold.

## Implementation Decisions (구현 결정사항)

- **Discovery & `401` 챌린지**:
  - `GET /.well-known/oauth-protected-resource` (RFC 9728) 및 `GET /.well-known/oauth-authorization-server` (RFC 8414) 메타데이터 엔드포인트를 제공한다.
  - `/mcp` 미인증·실패(`401`) 응답 시 `WWW-Authenticate: Bearer resource_metadata="<public_base_url>/.well-known/oauth-protected-resource"` 헤더를 반환해 원격 클라이언트가 Discovery를 자동 시작하도록 한다.
  - SPA fallback 라우팅에서 `/.well-known` 및 `/oauth` 하위 경로를 제외해 정적 fallback이 OAuth 요청을 가로채지 않도록 한다.
  - 공개 베이스 URL은 `PUBLIC_BASE_URL` 환경 설정을 우선 사용하고, 미설정 시 `google_redirect_uri`의 origin 또는 리버스 프록시 헤더(`X-Forwarded-Proto`, `X-Forwarded-Host`)를 통해 Tailscale Funnel(`:8443`) 환경에 맞게 해석한다.
- **클라이언트 등록 (DCR + 사전 등록 병행)**:
  - **동적 클라이언트 등록(DCR)**: `POST /oauth/register` (RFC 7591)를 지원한다. 공개 엔드포인트 남용을 막기 위해 IP 기반 rate-limit을 적용하고, `redirect_uris`는 `https://` 또는 `http://localhost`·`http://127.0.0.1`만 허용하며, 승인된 연결이 없는 미사용 DCR 클라이언트는 일정 시간(예: 24시간) 후 자동 정리한다.
  - **사전 등록 클라이언트**: `System Admin` 전용 관리 API(`/api/admin/oauth-clients`)로 클라이언트 이름, 허용 `redirect_uris` 목록을 등록하면 `client_id`와 1회성 `client_secret`(DB에는 SHA-256 해시만 저장)을 발급·조회·삭제할 수 있다.
- **인가·Google 로그인 복귀·권한 동의 흐름**:
  - `GET/POST /oauth/authorize`는 PKCE `S256`(`code_challenge`, `code_challenge_method=S256`)과 등록된 `redirect_uri`의 정확한 일치를 필수로 검증하며, RFC 8707 `resource` 파라미터가 전달되면 현재 서버 리소스와 일치하는지 확인한다.
  - 브라우저에 유효한 FamilyTime 세션이 없는 경우 기존 Google OAuth 로그인 흐름으로 이동한 뒤 안전한 내부 상대 경로(`next`, `/oauth/authorize?...` 형태만 허용하고 외부 URL·프로토콜 상대 URL 차단)로 자동 복귀한다. 로컬 개발 우회(`DEV_AUTH_BYPASS`) 흐름과도 호환되도록 한다.
  - 로그인된 `Member`에게는 클라이언트 이름, 리디렉션 호스트, 읽기 전용 MCP 권한 범위를 안내하는 명시적 권한 동의 화면(HTML, CSRF 토큰 검증 포함)을 제공한다. 승인 시 1회용 Authorization Code(5분 만료, SHA-256 해시 저장)를 발급하고, 거절 시 `error=access_denied`로 리디렉션한다.
- **토큰 수명, Rotation 및 `/mcp` 병행 인증**:
  - `POST /oauth/token` (`authorization_code` 및 `refresh_token` grant 지원)과 `POST /oauth/revoke` (RFC 7009)를 제공한다.
  - **Access Token**: 불투명(opaque) 토큰의 SHA-256 해시 저장, **1시간** 유효.
  - **Refresh Token**: 불투명 토큰의 SHA-256 해시 저장, **180일 슬라이딩 만료** 및 **교체 갱신(Rotation)** 적용. 이미 교체된 이전 Refresh Token이 재사용되면 탈취 시도로 간주하여 해당 연결(grant) 전체를 즉시 폐기한다.
  - **`/mcp` 병행 인증**: `Authorization: Bearer ...` 헤더에서 `ft_` 접두사 토큰은 기존 정적 API Key 검증 경로를 유지하고, 그 외 토큰은 OAuth Access Token 검증 경로로 처리해 활성 연결·만료 여부·`Member.is_active`를 확인하고 `last_used_at`을 갱신한다.
  - **권한 상속 및 격리**: OAuth 연결은 승인한 `Member`의 현재 권한(`Tracker Role`, `is_system_admin`, `is_active`)을 `/mcp` 요청 시점마다 실시간 상속하며, 기존 세션 쿠키 기반 REST `/api/...` 엔드포인트에서는 OAuth Bearer 토큰을 일절 허용하지 않는다.
- **앱 설정 관리 UI**:
  - `화면 · 계정` 탭: 로그인한 `Member` 본인이 승인한 OAuth 연결 목록(클라이언트명, 생성일, `last_used_at`)을 조회하고 즉시 연결 해제할 수 있다.
  - `가족 계정` 탭(`System Admin` 전용): 사전 등록 OAuth 클라이언트 생성(1회성 `client_secret` 복사)·목록·삭제 섹션과 전체 `Member`의 OAuth 연결 목록 조회·강제 해제 섹션을 제공한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아닌 HTTP/OAuth/MCP 프로토콜 및 UI 사용자 관점의 외부 관찰 동작을 검증한다.
- **사전 합의 테스트 심(Pre-agreed Seams — `/ticket-runner`에서 그대로 사용)**:
  - **백엔드 HTTP / MCP 통합 심** (FastAPI `TestClient` + 격리 SQLite·Alembic 마이그레이션): Catches OAuth 2.1 Discovery(`/.well-known/*`), DCR 및 사전 등록 클라이언트 관리, Google 로그인 `next` 복귀·동의 화면·CSRF·PKCE(`S256`), `code` 교환·Access/Refresh Token 수명·Rotation·재사용 탐지, `/mcp` API Key+OAuth 병행 인증·권한 상속·REST `/api/...` 격리·`WWW-Authenticate` 챌린지·rate-limit·즉시 해제 회귀 / Misses 실제 Tailscale Funnel(`:8443`) 리버스 프록시의 TLS/헤더 전달, 실제 Gemini 앱의 외부 네트워크 및 UI 동작
  - **프론트엔드 UI 통합 심** (Vitest + React Testing Library로 `AppSettingsView` 렌더링, `fetch` 모킹): Catches `화면 · 계정` 탭의 본인 OAuth 연결 목록(`last_used_at`)·연결 해제, `가족 계정` 탭(`System Admin`)의 사전 등록 클라이언트 발급·1회성 Secret 복사·삭제 및 전체 OAuth 연결 강제 해제 흐름과 비관리자 접근 차단 회귀 / Misses 실제 브라우저 클립보드 권한 정책, 백엔드 응답 스키마와의 런타임 계약 불일치(백엔드 심과 타입 체크로 보완)
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드 격리 SQLite + `TestClient` 기반 OAuth PKCE·API Key·`/mcp` 통합 테스트 패턴
  - 프론트엔드 `AppSettingsView` 서브탭·API Key 관리 UI 통합 테스트 패턴

## Out of Scope (범위 제외 사항)

- MCP 쓰기/수정/삭제 툴 추가(기존 읽기 전용 툴 범위 유지)
- 트래커 단위 또는 툴 단위(트래커 읽기 vs 운영 로그 읽기) 세분화 OAuth 스코프 선택
- 기존 REST `/api/...` 엔드포인트의 OAuth Bearer 토큰 인증 허용
- 외부 IdP(Auth0, Keycloak 등) 연동

## Further Notes (기타 참고사항)

- 모든 저장 토큰(`client_secret`, Authorization Code, Access Token, Refresh Token)은 원문을 저장하지 않고 SHA-256 해시로만 DB에 보관한다.
- 공개 `/oauth/register`, `/oauth/authorize`, `/oauth/token`, `/oauth/revoke` 엔드포인트에는 기존 인증 엔드포인트와 일관된 IP 기반 rate-limit 및 구조화 요청 로깅을 적용한다.
- Tailscale Funnel(`https://<host>.ts.net:8443`) 환경에서 별도 포트 분리 없이 기존 단일 포트 FastAPI 서버로 동작한다.
