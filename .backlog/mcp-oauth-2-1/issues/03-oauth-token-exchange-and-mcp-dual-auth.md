# 03 — OAuth 토큰 교환·갱신(Rotation) 및 /mcp API Key+OAuth 병행 인증

**Spec:** [spec.md](../spec.md)

**What to build:** `POST /oauth/token`·`/oauth/revoke`로 1시간 Access Token과 180일 슬라이딩 Refresh Token(Rotation·재사용 탐지 포함)을 발급·갱신·폐기하고, `/mcp`가 기존 `ft_...` API Key와 OAuth Access Token을 병행 인증하며 `WWW-Authenticate` 챌린지·실시간 권한 상속·REST `/api/...` 격리를 수행하게 한다.

**Blocked by:** 02-oauth-authorization-and-consent-flow

**Status:** ready-for-agent

- [ ] `POST /oauth/token`의 `authorization_code` grant가 1회용 `code` 만료·중복 사용·PKCE `code_verifier`(S256)·`redirect_uri`·(기밀 클라이언트의 경우) `client_secret`을 검증하고 Access Token(1시간)과 Refresh Token(180일 슬라이딩)을 발급한다.
- [ ] `POST /oauth/token`의 `refresh_token` grant가 Refresh Token Rotation과 180일 슬라이딩 만료 연장을 수행하며, 이미 교체된 이전 Refresh Token 재사용이 탐지되면 해당 연결(grant) 전체를 즉시 폐기한다.
- [ ] `POST /oauth/revoke` (RFC 7009)로 전달된 Access/Refresh Token 및 연결을 즉시 폐기할 수 있다.
- [ ] `/mcp` 엔드포인트가 기존 `ft_...` 정적 API Key와 OAuth Access Token을 병행 수용해 `last_used_at`을 갱신하고 `Member`의 현재 권한(`Tracker Role`, `is_system_admin`, `is_active`)을 실시간 상속하며, 미인증·만료 요청에는 `WWW-Authenticate: Bearer resource_metadata="..."` 헤더가 포함된 401을 반환한다.
- [ ] 발급된 OAuth Access Token을 기존 REST `/api/...` 요청의 `Authorization: Bearer` 헤더로 전달해도 인증이 통과되지 않는다(세션 쿠키 인증과 완전 격리).
- [ ] 백엔드 통합 심(격리 SQLite + `TestClient`)에서 토큰 교환·갱신·Rotation 재사용 차단·폐기, `/mcp` 병행 인증·권한 상속·401 챌린지, REST `/api/...` 격리가 모두 검증된다.
