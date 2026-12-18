# Spec: 일과 규칙 예정(upcoming) 활성 시간대 검증 및 추천 프리셋 정리

## Problem Statement (문제 정의)

- 현재 클라이언트 일과 규칙 평가 엔진은 `elapsed_interval` 규칙의 활성 시간대(`active_window`)를 현재 시각(`nowMs`) 기준으로만 확인하고, 계산된 다음 권장 예정 시각(`nextAtMs`)이 활성 시간대 안에 포함되는지 검사하지 않는다.
- 그 결과 예를 들어 활성 시간대가 `07:00~17:00`으로 설정된 `낮잠 권장` 규칙이라도 현재 시각이 `14:10`이면 17시 이후로 계산된 `17:15 예정` 항목이 메인 화면 `일과 가이드 > 다음 권장`에 노출되어 `Member`에게 혼란을 준다.
- 또한 `Tracker` 설정의 `일과 규칙` 서브탭에 제공되는 `추천 프리셋 1클릭 추가` 기능은 실제로 사용되지 않으면서 설정 화면 공간과 유지보수 비용만 차지하고 있다.

## Solution (해결 방안)

- `elapsed_interval` 권장(`recommended`) 규칙이 `upcoming` 상태로 평가될 때, 활성 시간대(`active_window_start`~`active_window_end`)가 설정되어 있으면 예정 시각(`nextAtMs`)도 동일한 반개구간(`[start, end)`) 안에 포함될 때만 `upcoming`으로 노출하고, 벗어나면 `inactive`로 처리해 `다음 권장` 목록에서 제외한다.
- `Tracker` 설정의 `일과 규칙` 서브탭에서 1클릭 추천 프리셋 UI 및 관련 프리셋 페이로드 생성 로직을 제거하고, 규칙이 없을 때의 안내 문구를 `규칙 추가` 모달 중심으로 간결하게 정리한다.

## User Stories (사용자 스토리)

1. As a `Member`, I want an `elapsed_interval` recommended routine rule whose next scheduled time (`nextAtMs`) falls outside its configured `active_window` to be treated as `inactive`, so that irrelevant late-day recommendations (such as a nap scheduled after 17:00) do not appear in the main `일과 가이드 > 다음 권장` list.
2. As a `Member`, I want `elapsed_interval` recommended rules whose `nextAtMs` falls inside `active_window` (including midnight-wraparound windows) or that have no `active_window` configured to keep appearing as `upcoming`, so that valid upcoming guidance continues to work without regression.
3. As an `Owner` or `Editor`, I want the unused 1-click recommended routine rule preset UI and dead preset builder code removed from `Tracker` settings (`일과 규칙` sub-tab), so that the routine rule settings screen stays focused on creating and managing custom rules via the `규칙 추가` modal.

## Implementation Decisions (구현 결정사항)

- **평가 엔진 상태 전이 규칙**:
  - `elapsed_interval` 규칙에서 `elapsedMinutes < min_minutes`일 때:
    - `intent === 'recommended'`이고 `active_window_start`와 `active_window_end`가 모두 존재하며 `isWithinDailyWindow(active_window_start, active_window_end, nextAtMs)`가 `false`이면 `inactive` 결과(`referenceTimeMs`, `nextAtMs` 등 메타 필드 `null`)를 반환한다.
    - 반개구간 `[start, end)` 규약을 그대로 따르므로 `nextAtMs`가 `active_window_end`와 정확히 일치해도 `inactive`, 1분 전이면 `upcoming`으로 판정한다.
    - 자정 넘김 구간(예: `21:00~06:00`)에서도 동일한 `isWithinDailyWindow` 판정을 적용한다.
    - `active_window`가 미설정(`null`)이면 기존과 동일하게 `upcoming`을 반환한다.
- **추천 프리셋 제거 범위**:
  - 일과 규칙 전용 추천 프리셋 상수·타입·페이로드 빌더 헬퍼 함수를 제거한다.
  - `Tracker` 설정의 `일과 규칙` 서브탭에서 `추천 프리셋 1클릭 추가` 카드 영역과 프리셋 추가 핸들러를 삭제한다.
  - 등록된 일과 규칙이 0건일 때의 빈 상태 안내 문구를 상단 `규칙 추가` 버튼을 통해 새 규칙을 만들도록 안내하는 문구로 교체한다.
  - `Entry` 입력 필드용 **빠른 입력 프리셋**(`입력 프리셋` 서브탭 및 필드 프리셋 칩)은 전혀 다른 기능이므로 변경하지 않는다.
- **아키텍처 제약**:
  - 백엔드 API, DB 스키마, SSE 이벤트 계약은 변경하지 않는다.

## Testing Decisions (테스트 결정사항)

- 검증 기준: 내부 구현 세부사항이 아닌 평가 엔진 공개 인터페이스 출력과 `Member`가 보는 메인 `일과 가이드` 및 `Tracker` 설정 UI의 외부 관찰 동작을 검증한다.
- 핵심 모듈 및 테스트 심(Test Seam):
  - `클라이언트 일과 규칙 평가 엔진 공개 인터페이스 (evaluateRoutineRules)`: Catches `elapsed_interval` 권장 규칙의 `nextAtMs` 활성 시간대 반개구간 경계값(`end` 일치·직전·이후), 자정 넘김 구간, `active_window` 미설정 규칙의 `upcoming`/`inactive` 판정 오류 / Misses 메인 `일과 가이드` 렌더링 상호작용 및 설정 모달 기반 규칙 생성 흐름.
  - `앱 통합 UI 테스트 심 (App 마운트 + API/SSE 모킹 기반 일과 가이드 및 Tracker 설정 일과 규칙 서브탭)`: Catches `active_window` 밖 예정 항목의 `다음 권장` UI 노출 회귀, 추천 프리셋 UI 잔존 여부, 빈 상태 안내 문구, `규칙 추가` 모달 생성 후 `기록` 탭 복귀 시 `일과 가이드` 및 빠른 기록 버튼 배지 즉시 반영 흐름 / Misses 실제 백엔드 서버·DB 연동 및 시각적 CSS 레이아웃 회귀.
- *(위 심 목록은 `/ticket-runner`의 사전 합의된 심(Pre-agreed Seams)으로 사용된다.)*
- 참고할 기존 테스트 패턴(Prior art):
  - 기존 일과 규칙 평가 엔진 단위 테스트의 자정 넘김 `active_window` 및 상태 전이 검증 패턴.
  - 기존 메인 `일과 가이드` 및 `Tracker` 설정 `일과 규칙` 통합 테스트의 가짜 타이머(`setSystemTime`) 설정, `규칙 추가` 모달 입력·저장, `기록` 탭 전환 후 `일과 가이드`·빠른 기록 배지 확인 패턴.

## Out of Scope (범위 제외 사항)

- 백엔드 API, DB 스키마, Alembic 마이그레이션 변경.
- 활동 입력 필드용 **빠른 입력 프리셋**(`입력 프리셋` 서브탭 및 필드 프리셋 칩) 변경.
- `daily_window` 규칙 평가 방식 또는 `active`/`overdue`/`restricted` 상태 전이 규칙 변경.

## Further Notes (기타 참고사항)

- 두 작업 영역(`upcoming` 활성 시간대 검증, 추천 프리셋 제거)은 서로 독립적이므로 두 티켓 모두 선행 블로커 없이 병렬 또는 임의 순서로 즉시 착수 가능하다.
