# 04 — MCP 서버 임시 가이드 CRUD 및 규칙 1회 해제/복원 툴 추가

**Spec:** [spec.md](../spec.md)

**What to build:** FamilyTime MCP 서버에 일과 규칙 상태 조회(`expires_at`/`dismissed_at`/임시·만료 여부 포함), 임시 가이드(`expires_at` 필수) 생성·수정·삭제, 정규·임시 규칙 1회 해제·복원 툴을 추가한다. 정규 영구 규칙(`expires_at IS NULL`)의 수정·삭제는 차단하고, 기존 `Tracker Role`(`Owner`/`Editor`만 쓰기, `Viewer` 거부)과 SSE(`routine_rules_updated`) 실시간 브로드캐스트, REST–MCP 공통 서비스/헬퍼 재사용을 적용한다.

**Blocked by:** `02-temporary-routine-guide-model-and-quick-add`

**Status:** resolved

- [x] 기존 `get_tracker_detail` 및 신규 규칙 조회 툴(`list_routine_rules`) 응답에 `dismissed_at`, `expires_at`, 임시/만료 상태 정보가 포함된다.
- [x] `create_temporary_routine_guide`가 `expires_at` 필수 및 미래 시각 검증을 거쳐 간편 안내(`temporary_guide`)와 기존 규칙 유형의 임시 등록을 지원한다.
- [x] `update_temporary_routine_guide` 및 `delete_temporary_routine_guide`가 임시 규칙(`expires_at IS NOT NULL`)에만 동작하고, 정규 영구 규칙(`expires_at IS NULL`) 대상 호출이나 `expires_at` 제거/과거 시각 설정 시 오류를 반환하며 데이터를 변경하지 않는다.
- [x] `dismiss_routine_rule` 및 `restore_routine_rule`이 정규·임시 규칙 모두에 대해 현재 회차 1회 해제 및 복원을 수행한다.
- [x] 모든 쓰기 툴이 `Owner`/`Editor`에게만 허용되고(`Viewer` 및 비구성원 거부), `readOnlyHint=False` 어노테이션을 가지며, 성공 시 `routine_rules_updated` SSE 이벤트를 발행하고 MCP 서버 instructions 문구가 갱신된다.
- [x] 백엔드 MCP Streamable HTTP 심 통합 테스트로 인증·RBAC·안전 경계·임시 가이드 CRUD·해제/복원·SSE 발행이 모두 검증된다.
