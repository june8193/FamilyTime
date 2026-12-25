# 03 — 규칙 설정 화면의 임시 가이드 관리·만료 보관·일괄 정리

**Spec:** [spec.md](../spec.md)

**What to build:** 규칙 설정 화면에서 임시 규칙과 만료된 임시 규칙을 `임시`/`만료됨` 배지와 만료 시각으로 구분 표시하고, 규칙 편집 모달에서 만료 일시를 설정·수정하거나 만료된 임시 규칙의 만료일을 갱신해 재사용(기록 탭 재노출)할 수 있게 한다. 또한 만료된 임시 규칙을 한 번에 삭제하는 REST 엔드포인트(`DELETE .../routine-rules/expired`)와 규칙 설정 화면의 일괄 정리 버튼을 추가한다.

**Blocked by:** `02-temporary-routine-guide-model-and-quick-add`

**Status:** resolved

- [x] 규칙 설정 목록에서 `expires_at`이 있는 규칙에 `임시` 또는 `만료됨` 배지와 로컬 기준 만료 시각이 명확히 표시된다.
- [x] 규칙 편집 모달에서 임시 만료 일시를 추가·수정·제거할 수 있고(단 `temporary_guide`는 `expires_at` 필수 유지), 만료된 임시 규칙의 만료일을 미래 시각으로 갱신하면 기록 탭 일과 가이드에 다시 노출된다.
- [x] `DELETE .../routine-rules/expired` 엔드포인트가 만료된 임시 규칙(`expires_at <= now`)만 일괄 삭제하고 정규 영구 규칙과 활성 임시 규칙은 보존하며, `Owner`/`Editor` RBAC(`Viewer` 403, 비구성원 404)와 `routine_rules_updated` SSE 이벤트 발행을 준수한다.
- [x] 규칙 설정 화면에 만료된 임시 규칙이 있을 때 일괄 정리 버튼이 노출되며, 실행 후 목록에서 만료 규칙만 제거된다.
- [x] 백엔드 REST+마이그레이션 심과 프론트엔드 `TrackerShell` + `InMemoryTrackerTransport` 심의 관련 테스트가 모두 통과한다.
