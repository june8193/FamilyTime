# Spec: 백엔드 Entry 및 Active Timer 원장(Ledger) 모듈 분리

## Problem Statement (문제 정의)

현재 `Entry`와 `Active Timer`의 전체 생명주기(생성, LWW 부분 수정, 소프트 삭제, 복구, 타이머 시작·종료·보정·취소, 프리필 힌트 계산)가 620줄 규모의 HTTP 라우트 핸들러 파일에 직접 얽혀 있습니다. 이로 인해 다음과 같은 마찰과 버그가 발생합니다.

1. `Active Timer`(`ended_at IS NULL AND deleted_at IS NULL`)는 트래커 내 `Activity Type`당 최대 1개만 허용되는 핵심 불변식이지만, 4개의 진입 경로 중 `restore_entry`만 별도 `IntegrityError` 분기를 타면서 구조화된 `ACTIVE_TIMER_CONFLICT` 대신 원시 영문 409 문자열을 반환하는 계약 불일치 버그가 있습니다.
2. LWW `model_fields_set` 부분 병합, 포인트 활동 `ended_at` 보정, 소프트 삭제 감사 필드 갱신이 `entries` 경로와 `timers` 경로에 각각 중복 구현되어 있습니다.
3. 타이머 충돌, LWW 병합, 프리필 힌트 같은 순수 도메인 규칙을 검증할 때도 매번 `TestClient`로 4명의 `Member`, 쿠키, `Subject`, `Tracker`, `Tracker Role`을 HTTP로 생성해야 합니다.

## Solution (해결 방안)

SQLAlchemy `Session`을 받아 동작하는 깊은 **`Entry` & `Active Timer` 원장(Ledger) 모듈**을 추출하여 모든 상태 전이, 단일 `Active Timer` 불변식, 통일된 `ACTIVE_TIMER_CONFLICT` 도메인 예외, LWW 병합, 소프트 삭제/복구, 작성자명 수화, 프리필 계산을 한 곳에 집중시킵니다. HTTP 라우터는 `Tracker Role` 검사, 원장 호출, 커밋 후 SSE 브로드캐스트, 도메인 예외→HTTP 상태 코드 매핑만 담당하는 얇은 어댑터로 축소합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want 삭제된 `Active Timer`를 복구할 때 이미 같은 `Activity Type`의 다른 `Active Timer`가 실행 중이라면 일반 시작/수정과 동일한 한국어 `ACTIVE_TIMER_CONFLICT`(실행 중인 `Member` 이름 포함) 안내를 받기를 원합니다, so that 어떤 경로에서든 일관된 충돌 안내를 볼 수 있습니다.
2. As a `Member`, I want `Entry` 수정과 `Active Timer` 보정 시 시작/종료 시각, 포인트 활동 종점 보정, LWW 부분 업데이트가 항상 동일하게 동작하기를 원합니다, so that 타이머와 일반 기록 간 데이터 일관성이 보장됩니다.
3. As a maintainer, I want `Entry`·`Active Timer` 상태 머신과 충돌 규칙을 HTTP 셋업 없이 인메모리 SQLite 세션으로 직접 테스트하기를 원합니다, so that 도메인 불변식을 빠르고 명확하게 검증할 수 있습니다.

## Implementation Decisions (구현 결정사항)

- **`Entry` & `Active Timer` 원장 모듈 (`ADR-0001`, `ADR-0002` 강화)**:
  - 생성(`Entry` 또는 진행 중 상태로 생성), LWW 수정(`ended_at` 해제로 `Active Timer` 전환 포함), 소프트 삭제, 복구, 타이머 시작·종료·보정·취소, 타임라인 조회, 프리필 힌트 계산을 원장 인터페이스로 제공합니다.
  - DB 부분 유니크 인덱스(`uq_entries_active_timer_per_tracker_type`) 위반이 발생하는 4개 경로(생성, 수정, 타이머 시작, 삭제 복구)가 모두 단일 커밋/충돌 해석기를 거쳐 동일한 `ActiveTimerConflict` 도메인 예외(실행 중인 `Member` 표시명 포함)를 발생시킵니다.
  - LWW `model_fields_set` 부분 병합과 포인트 활동(`supports_timer=False`) `ended_at = started_at` 정규화, 소프트 삭제 타임스탬프/감사자 기록을 단일 내부 규칙으로 통합합니다.
- **얇은 HTTP 어댑터**:
  - `entries` 및 `timers` 라우터는 `get_tracker_access`로 `Tracker Role`을 검증한 뒤 원장을 호출하고, 성공 시 `TrackerEventBroker`에 SSE 이벤트를 발행하며, 도메인 예외(`ActiveTimerConflict`, `TimerAlreadyEnded`, `TimerCancelled` 등)를 HTTP 응답으로 변환합니다.
  - `events` SSE 스트리밍 라우터는 스트림 전송 책임만 유지합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 원장 내부 헬퍼가 아니라 원장의 공개 커맨드/쿼리 인터페이스를 통해 상태 전이, 4개 경로의 `ActiveTimerConflict` 일관성, LWW 병합, 프리필 결과를 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Entry & Active Timer Ledger 공개 인터페이스 (pytest + in-memory SQLite Session)`: Catches 4개 진행 중 타이머 충돌 경로(복구 포함), LWW 부분 수정 병합, 포인트 활동 시각 보정, 소프트 삭제/복구, 프리필 힌트 계산 / Misses HTTP 상태 코드 매핑, `Tracker Role` RBAC, SSE 스트림 프레임 전송.
  - `Entries & Timers HTTP 라우터 심 (pytest TestClient)`: Catches `Owner`/`Editor`/`Viewer`/미할당 RBAC, `ACTIVE_TIMER_CONFLICT` 409 JSON 계약, 커밋 후 SSE 브로드캐스트 / Misses 모든 도메인 전이 조합(원장 인터페이스 테스트로 커버).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 기존 `conftest.py`의 `db_session` 픽스처, `test_entries_api`, `test_active_timers_and_sse`.

## Out of Scope (범위 제외 사항)

- SSE 브로커(`TrackerEventBroker`) 아키텍처 또는 이벤트 포맷 변경 (`ADR-0002` 유지)
- DB 테이블 또는 부분 유니크 인덱스 스키마 변경
- 정상 응답 JSON 스키마 및 URL 경로 변경

## Further Notes (기타 참고사항)

- 선행 `arch-03`의 `Activity Type` 명세·조회 모듈을 원장 내부에서 재사용하면 `Entry` 생성/수정/타이머 시작 시 중복 조회 코드 없이 깔끔하게 연결됩니다.
