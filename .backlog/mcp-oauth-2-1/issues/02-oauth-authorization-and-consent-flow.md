# 02 — OAuth 2.1 인가 엔드포인트, Google 로그인 복귀 및 권한 동의 화면

**Spec:** [spec.md](../spec.md)

**What to build:** `GET/POST /oauth/authorize` 엔드포인트에서 PKCE(`S256`)와 리디렉션 URI를 검증하고, 미로그인 `Member`는 기존 Google OAuth 로그인 후 안전하게 복귀시키며, CSRF 보호가 적용된 명시적 권한 동의 화면을 거쳐 1회용 Authorization Code(5분 만료)를 발급한다.

**Blocked by:** 01-oauth-discovery-and-client-registration

**Status:** ready-for-agent

- [ ] `GET /oauth/authorize`가 등록된 `client_id`, 정확히 일치하는 `redirect_uri`, `response_type=code`, PKCE `code_challenge_method=S256`, 선택적 `resource` 파라미터를 검증하고 유효하지 않은 요청을 거부한다.
- [ ] 미로그인 상태에서 `/oauth/authorize` 접근 시 기존 Google OAuth 로그인(및 로컬 개발 우회 설정 시 해당 흐름)으로 리디렉션한 뒤 안전한 내부 상대 경로(`next`)로만 자동 복귀하며, 외부 URL·프로토콜 상대 URL 등 오픈 리디렉트 시도는 차단한다.
- [ ] 로그인된 `Member`에게 클라이언트 이름, 리디렉션 호스트, 읽기 전용 MCP 권한 범위를 표시하는 HTML 권한 동의 화면과 CSRF 토큰 검증이 적용된다.
- [ ] 동의 승인(`POST /oauth/authorize`) 시 1회용 Authorization Code(5분 만료, SHA-256 해시 저장)를 생성해 `redirect_uri`로 `code`·`state`와 함께 리디렉션하고, 거절 시 `error=access_denied`로 리디렉션한다.
- [ ] 백엔드 통합 심(격리 SQLite + `TestClient`)에서 PKCE·리디렉션 검증, Google 로그인 `next` 복귀 및 오픈 리디렉트 차단, CSRF 검증, 승인/거절 리디렉션이 모두 검증된다.
