# 04 — OAuth 연결 관리 API 및 앱 설정 관리 UI

**Spec:** [spec.md](../spec.md)

**What to build:** 로그인한 `Member`가 `화면 · 계정` 탭에서 본인 OAuth 연결 목록을 확인·해제하고, `System Admin`이 `가족 계정` 탭에서 사전 등록 OAuth 클라이언트 발급·삭제 및 전체 가족 OAuth 연결 조회·강제 해제를 수행할 수 있는 API와 설정 UI를 구축한다.

**Blocked by:** 03-oauth-token-exchange-and-mcp-dual-auth

**Status:** ready-for-agent

- [ ] 로그인한 `Member`가 본인 OAuth 연결 목록(클라이언트명, 생성일, `last_used_at`, 폐기 여부)을 조회하고 특정 연결을 즉시 해제하는 API가 제공되며, 타 `Member`의 연결은 조회·해제할 수 없다.
- [ ] `System Admin` 전용으로 전체 `Member`의 OAuth 연결 목록을 조회하고 임의의 연결을 강제 해제하는 API가 제공되며, 비관리자 호출은 403으로 거부된다.
- [ ] 앱 설정 `화면 · 계정` 탭에 기존 API Key 섹션과 조화되는 본인 OAuth 연결 목록(`last_used_at` 표시)·연결 해제 UI가 추가된다.
- [ ] 앱 설정 `가족 계정` 탭(`System Admin` 전용)에 사전 등록 OAuth 클라이언트 발급(1회성 `client_secret` 복사 안내)·목록·삭제 UI와 전체 `Member` OAuth 연결 조회·강제 해제 UI가 추가된다.
- [ ] 백엔드 통합 심(격리 SQLite + `TestClient`)과 프론트엔드 UI 통합 심(`AppSettingsView` 렌더링, `fetch` 모킹)에서 위 API 및 UI 흐름이 모두 검증된다.
