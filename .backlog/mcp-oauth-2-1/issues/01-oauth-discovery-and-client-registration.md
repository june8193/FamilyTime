# 01 — OAuth 2.1 Discovery 메타데이터, DCR 및 사전 등록 클라이언트 API

**Spec:** [spec.md](../spec.md)

**What to build:** MCP 클라이언트가 FamilyTime을 OAuth 2.1 서버로 자동 탐색(`/.well-known/oauth-*`)하고, 동적 클라이언트 등록(`POST /oauth/register`) 또는 `System Admin`의 사전 등록 관리 API(`/api/admin/oauth-clients`)를 통해 OAuth 클라이언트를 등록·조회·삭제할 수 있게 한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] OAuth 클라이언트, 인가 코드, 토큰/연결 저장을 위한 DB 모델 및 Alembic 마이그레이션이 추가되고 `client_secret`은 SHA-256 해시로만 저장된다.
- [ ] `PUBLIC_BASE_URL` 설정(미설정 시 `google_redirect_uri` origin 또는 프록시 헤더 fallback) 기반으로 `GET /.well-known/oauth-protected-resource` (RFC 9728)와 `GET /.well-known/oauth-authorization-server` (RFC 8414)가 올바른 메타데이터를 반환하며, SPA fallback이 `/.well-known`과 `/oauth` 경로를 가로채지 않는다.
- [ ] `POST /oauth/register` (RFC 7591)가 `https://` 또는 `http://localhost`·`http://127.0.0.1` 리디렉션 URI만 허용해 동적 클라이언트를 등록하고, IP rate-limit이 적용되며, 승인된 연결이 없는 만료 DCR 클라이언트를 정리한다.
- [ ] `System Admin` 전용 `/api/admin/oauth-clients` API로 사전 등록 클라이언트를 생성(응답에 1회만 `client_secret` 원문 포함)·목록 조회(시크릿 미포함)·삭제할 수 있으며, 비관리자 호출은 403으로 거부된다.
- [ ] 백엔드 통합 심(격리 SQLite + `TestClient`)에서 Discovery 응답, SPA fallback 미간섭, DCR 검증/rate-limit, 사전 등록 클라이언트 CRUD가 모두 검증된다.
