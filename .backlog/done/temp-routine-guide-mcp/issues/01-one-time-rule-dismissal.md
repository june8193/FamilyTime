# 01 — 규칙 1회 한시적 해제·복원 및 대기/해제 규칙 표시

**Spec:** [spec.md](../spec.md)

**What to build:** `RoutineRule`에 `dismissed_at`(UTC)을 추가해 발동 중인 규칙을 이번 회차만 한시적으로 해제·복원할 수 있게 하고(REST API + SSE 실시간 동기화), 해제된 동안 가이드 카드·빠른 기록 배지·제한 확인 모달을 모두 억제하며, 유형별 현재 발동 사이클 종료 시 자동 복귀시킨다. 또한 일과 가이드 하단 접힌 영역에서 **다음 규칙**, **이번 회차 해제됨(되돌리기/복원 버튼)**, **활성시간대 외(대기 중) 규칙**을 함께 표시한다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [x] `RoutineRule`에 `dismissed_at`(UTC, nullable) 컬럼과 Alembic 마이그레이션이 추가되고, 기존 조회·수정 응답 계약에 포함된다.
- [x] `POST .../routine-rules/{rule_id}/dismiss` 및 `POST .../routine-rules/{rule_id}/restore` 엔드포인트가 `Owner`/`Editor`에게만 허용되고(`Viewer` 403, 비구성원 404), 성공 시 `routine_rules_updated` SSE 이벤트를 발행한다.
- [x] 규칙 유형별 자동 복귀 기준이 평가 엔진에서 검증된다: `elapsed_interval`(새 기준 `Entry` 발생 시), `count_interval`(새 대상/리셋 `Entry` 발생 시), `daily_window`(현재 시간대 종료 후 다음 회차 시), `consecutive_days`(당일 또는 현재 휴식 사이클 종료 시), `daily_goal`(기존 `오늘 해제` 흐름 유지).
- [x] 발동 중인 가이드 카드에 1회 해제 버튼이 `Owner`/`Editor`에게만 노출되며, 해제 중에는 해당 규칙의 가이드 카드·빠른 기록 버튼 배지·제한 규칙 확인 모달이 모두 억제된다.
- [x] 일과 가이드 하단 접힌 영역에 **다음 규칙**, **이번 회차 해제됨(`Owner`/`Editor` 복원 버튼 포함)**, **활성시간대 외 대기 중 규칙(다음 활성화 시각 안내 포함)**이 함께 표시된다.
- [x] 백엔드 REST+마이그레이션 심과 프론트엔드 `TrackerShell` + `InMemoryTrackerTransport` 심의 관련 테스트가 모두 통과한다.
