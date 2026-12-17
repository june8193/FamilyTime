# 02 — Google OAuth PKCE · 180일 슬라이딩 세션 · Dev 로그인 우회

**Spec:** [spec.md](../spec.md)

**What to build:** `members`, `sessions`, `auth_access_logs` Alembic 스키마와 `.env`(`INITIAL_ADMIN_EMAILS`) 초기 `System Admin` 부트스트랩을 구현하고, 서버 사이드 Google OAuth 2.0 Authorization Code + PKCE, 180일 슬라이딩 DB 세션 쿠키, `/auth/*` IP Rate Limit, 미승인 403 차단 화면(미인증 정보 비노출), 그리고 로컬 개발 전용 역할 전환 로그인 우회를 구축합니다.

**Blocked by:** 01-project-bootstrap-and-single-port

**Status:** ready-for-agent

- [ ] Alembic 마이그레이션으로 `members`, `sessions`, `auth_access_logs` 테이블이 생성되며, 앱 기동 시 `INITIAL_ADMIN_EMAILS`에 지정된 이메일이 보호 플래그(`is_initial_admin`)를 가진 `System Admin`으로 자동 부트스트랩된다.
- [ ] `/auth/google/login`이 OAuth `state`와 PKCE `code_verifier`를 생성해 리다이렉트하고, `/auth/google/callback`이 `state` 검증 및 서버 사이드 토큰 교환 후 화이트리스트의 활성 `Member`에게만 `HttpOnly; Secure; SameSite=Lax` 세션 쿠키를 발급한다(프론트엔드 JS에 OAuth 토큰 미노출).
- [ ] DB 세션은 180일 슬라이딩 만료로 동작하여 유효 세션 요청 시 만료 시각이 갱신되며, `/auth/logout` 호출 시 DB 세션이 삭제되고 쿠키가 만료된다.
- [ ] 화이트리스트에 없거나 비활성화된 Google 계정 로그인 시 `403` 차단 화면("등록되지 않은 가족 계정입니다")을 표시하고 `auth_access_logs`(이메일, 시각, IP)에 기록하며, 미인증 상태에서는 가족 이름·`Subject`·`Tracker` 정보를 일절 노출하지 않는다.
- [ ] `/auth/*` 엔드포인트에 IP 기반 Rate Limit이 적용되어 임계치 초과 시 `429`를 반환한다.
- [ ] 로컬 개발용 원클릭 역할(`Owner`/`Editor`/`Viewer` 등 테스트 `Member`) 전환 라우트는 `APP_ENV=development`와 `DEV_AUTH_BYPASS=true`가 모두 참일 때만 등록되며, 그 외 환경에서는 라우트 자체가 등록되지 않는다(`404`).
- [ ] 백엔드(`pytest` + 페이크 Google OAuth HTTP 클라이언트) 및 프론트엔드(로그인/403 화면/Dev 전환 UI) 테스트가 모두 통과한다.
