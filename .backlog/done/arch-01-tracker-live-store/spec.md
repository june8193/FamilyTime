# Spec: 프론트엔드 Tracker 라이브 스토어 및 전송 심 통합

## Problem Statement (문제 정의)

현재 `Tracker`의 실시간 상태 동기화가 메인 셸, 22개 출력을 반환하는 비대한 훅, 3개의 얇은 HTTP 패스스루 모듈, 그리고 설정 하위 뷰의 중복 로컬 상태로 분산되어 있습니다. 이로 인해 다음과 같은 문제가 발생합니다.

1. 설정 화면이 열려 있는 동안 다른 `Member`가 `Notice`나 일과 규칙을 변경해도 설정 화면의 독립 상태가 SSE 푸시를 받지 못해 오래된 목록을 표시합니다.
2. SSE 이벤트 유형(`tracker_updated`, `routine_rules_updated`, `notices_updated`)과 무관하게 매번 5개 엔드포인트를 동시에 재조회하면서도 `Tracker` 상세(`Activity Type`, 색상 오버라이드, `Tracker Role`)는 갱신하지 않습니다.
3. 삭제 후 되돌리기 복구 시 발생하는 409 `Active Timer` 충돌 등 HTTP 실패가 침묵 처리(`!res.ok -> []` 또는 무시)되어 `Member`에게 원인이 전달되지 않습니다.
4. 테스트 심(seam)이 전역 `fetch`와 `EventSource`에 직접 묶여 있어 21개 이상의 프론트엔드 테스트가 HTTP 라우터와 `MockEventSource`를 수동으로 중복 구현하고 있습니다.

## Solution (해결 방안)

도메인 연산 단위의 **전송 포트(Transport Port) 심**을 정의하고 그 뒤에 프로덕션용 **HTTP + SSE 어댑터**와 테스트용 **인메모리 어댑터** 두 어댑터를 둡니다. 그 위에서 `Tracker`, `Entry`, `Active Timer`, `EntryFieldPreset`, 일과 규칙, `Notice`의 동기화 상태를 단일 소유하는 깊은 **Tracker 라이브 스토어 모듈**을 구축하고, UI 토스트 타이머 상태는 독립된 소형 토스트 컨트롤러로 분리합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want `Tracker` 설정 화면이 열려 있는 동안에도 다른 가족 구성원이 변경한 `Notice`와 일과 규칙이 SSE 푸시로 즉시 반영되기를 원합니다, so that 항상 최신 돌봄 수칙과 규칙을 보고 편집할 수 있습니다.
2. As a `Member`, I want 삭제한 `Entry`를 되돌리기(Undo)할 때 다른 `Active Timer`와 충돌(409)하거나 복구에 실패하면 명확한 안내를 받기를 원합니다, so that 기록이 조용히 유실되거나 오해하지 않습니다.
3. As a `Member`, I want SSE 푸시나 포그라운드 복귀(`visibilitychange`/`online`) 시 변경된 영역만 정확히 재동기화되고 `Activity Type`·색상·`Tracker Role` 변경도 반영되기를 원합니다, so that 불필요한 네트워크 요청을 줄이면서 화면 일관성을 유지할 수 있습니다.
4. As a maintainer, I want `Tracker` 상태 동기화와 21개 테스트가 단일 전송 심과 인메모리 어댑터를 공유하기를 원합니다, so that 테스트가 거짓 `200/404` 모킹 없이 실제 에러 전파와 상태 전이를 검증할 수 있습니다.

## Implementation Decisions (구현 결정사항)

- **전송 포트 심(Transport Seam) 및 두 어댑터**:
  - 포트 인터페이스는 원시 URL 문자열이 아니라 도메인 연산(`Subject` 목록 조회, `Tracker` 상세 및 `Activity Type` 조회/변경, `Entry`·`Active Timer`·`EntryFieldPreset`·일과 규칙·`Notice` CRUD 및 순서 변경, `Tracker` 실시간 SSE 구독)으로 정의합니다.
  - **프로덕션 HTTP + SSE 어댑터**: `credentials: 'include'`, 공통 에러 메시지 추출, 실시간 `EventSource` 구독을 캡슐화하고 `!res.ok` 응답을 빈 배열로 삼키지 않고 명시적 오류로 전파합니다.
  - **테스트용 인메모리 어댑터**: `Tracker` 상태 전이, 낙관적 업데이트 검증, 충돌 오류 시뮬레이션, SSE 이벤트 발행을 인메모리에서 재현합니다.
- **단일 `Tracker` 라이브 스토어 (`ADR-0002` 강화)**:
  - `Subject` 목록, 선택된 `Tracker` 상세(`Activity Type`, 색상 오버라이드, `Tracker Role`), `Entry`, `Active Timer`, `EntryFieldPreset`, 일과 규칙, `Notice`, 프리필 힌트를 단일 스토어가 소유합니다.
  - SSE 이벤트 유형(`tracker_updated`, `routine_rules_updated`, `notices_updated`)에 따라 필요한 하위 슬라이스만 선택적으로 재조회하며, `visibilitychange` / `online` 복귀 시 전체 스냅샷을 재동기화합니다.
  - `Entry` 복구 409 충돌 및 기타 변경 실패 시 상태/경고 메시지를 명시적으로 노출합니다.
- **UI 관심사 분리 및 중복 상태 제거**:
  - 토스트 메시지 및 타이머 일시정지/재개 로직은 `Tracker` 데이터 동기화 스토어에서 분리해 독립된 소형 토스트 컨트롤러 모듈로 이동합니다.
  - `Notice` 관리 뷰의 제어/비제어 이중 분기와 일과 규칙 설정 뷰의 독립 `fetch`·로컬 상태, 그리고 기존의 얇은 HTTP 패스스루 모듈들을 모두 제거합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 React 상태 구조나 `fetch` 호출 횟수가 아니라, 스토어 인터페이스 및 화면을 통해 관찰되는 동기화 결과, 충돌 에러 표시, 낙관적 롤백, SSE 반영 여부를 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Tracker Live Store 공개 인터페이스 (Vitest + In-Memory Transport Adapter)`: Catches 초기 로드·SSE 선택적 재조회·`visibilitychange`/`online` 재동기화·낙관적 순서 변경/롤백·409 타이머/복구 충돌 전파·에러 상태 처리 / Misses 실제 브라우저 `EventSource` 연결 끊김·재연결 및 HTTP 쿠키 직렬화.
  - `Tracker UI 통합 심 (Vitest + RTL with In-Memory Transport Adapter)`: Catches `TrackerShell`·설정 화면(`Notices`, `Routine Rules`, `Presets`, `Activity Type`) 간 단일 상태 공유 및 SSE 실시간 반영 / Misses 실제 FastAPI 서버 응답 포맷 불일치(백엔드 HTTP 테스트로 커버).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 기존 `TrackerShell`, `ActiveTimersAndBanner`, `TrackerNoticeManagement`, `RoutineRulesSettings` Vitest + RTL 통합 테스트 패턴.

## Out of Scope (범위 제외 사항)

- 백엔드 REST 또는 SSE 엔드포인트 프로토콜 변경
- 오프라인 쓰기 큐 또는 Service Worker 캐시 도입 (`ADR-0002` 유지)
- `Tracker` 메인 화면 및 설정 화면의 시각적 레이아웃 개편

## Further Notes (기타 참고사항)

- 광범위한 리팩토링이므로 확장-축소(Expand-Contract) 순서로 진행합니다: 포트·어댑터 도입 → 메인 기록·타이머 흐름 전환 → 설정 하위 뷰 전환 → 얇은 HTTP 패스스루 및 수동 `fetch` 모킹 제거.
