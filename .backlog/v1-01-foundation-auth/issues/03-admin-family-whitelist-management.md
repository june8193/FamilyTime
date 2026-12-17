# 03 — System Admin 가족 화이트리스트 관리 및 즉시 세션 회수

**Spec:** [spec.md](../spec.md)

**What to build:** `System Admin` 전용 API 및 관리자 UI를 구현하여 가족 `Member` 이메일 추가, 호칭(`display_name`) 편집, 활성/비활성 전환, `System Admin` 권한 토글, 그리고 `Member` 비활성화 또는 세션 회수 시 0초 지연 차단을 제공합니다.

**Blocked by:** 02-oauth-pkce-sessions-and-dev-bypass

**Status:** ready-for-agent

- [ ] `System Admin`이 아닌 `Member`가 화이트리스트 관리 API 또는 관리자 화면에 접근하면 `403`으로 차단된다.
- [ ] `System Admin`은 새 가족 `Member`(이메일, `display_name`, `System Admin` 여부)를 추가하고 기존 `Member`의 `display_name`, 활성 상태, 관리자 권한을 서버 재시작 없이 동적으로 수정할 수 있다.
- [ ] `INITIAL_ADMIN_EMAILS`로 부트스트랩된 초기 `System Admin`은 삭제, 비활성화, 또는 `System Admin` 권한 해제를 시도할 경우 서버에서 거부(`400`/`403`)된다.
- [ ] `Member`를 비활성화(`is_active=false`)하거나 해당 `Member`의 세션을 회수하면 기존 쿠키를 사용한 다음 API 요청이 즉시(`0초 지연`) `401`/`403`으로 차단된다.
- [ ] 관리자 UI에서 화이트리스트 목록 조회, `Member` 추가, `display_name` 수정, 활성/관리자 토글, 세션 회수 및 초기 관리자 보호 상태가 테스트와 함께 검증된다.
