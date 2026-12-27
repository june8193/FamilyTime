# Spec: 운동 루틴 오늘 실행 규칙과 표시·상태 모듈 심화 (`workout-today-session-deepening`)

## Problem Statement (문제 정의)

최근 가장 빈번히 수정된 `workout` `Category` 홈 화면에서 "오늘의 운동 루틴 실행"이라는 단일 도메인 개념(좌/우 각각 목표 자격, 추천·반전 방향, 빠른 기록 라벨, 벤치마크 완료, `Active Timer` 보유 여부, 근육 부위 대기 활동의 `localStorage` 영속화, 완료 접힘 스냅샷 유지)이 6개 모듈에 흩어져 있습니다. 이로 인해 메인 운동 섹션 모듈이 1,400줄을 넘어섰고, 내부 1회용 얕은 래퍼와 상위 `Tracker` 쉘의 운동 전용 콜백 조립 누수가 발생하며, `GLOSSARY.md`에도 관련 도메인 용어가 빠져 있습니다.

## Solution (해결 방안)

먼저 `GLOSSARY.md`에 누락된 운동 도메인 핵심 용어를 추가하고, 흩어진 운동 루틴 오늘 실행 규칙·부위 대기 `localStorage` 영속화·중복 요청 방지·완료 접힘 상태를 하나의 깊은 세션 모듈로 통합한 뒤, 표시 계층의 1회용 얕은 래퍼와 상위 `Tracker` 쉘의 운동 전용 콜백 누수를 정리합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want every workout routine rule (`goal_per_side`, recommended opposite side, quick-log labels, benchmark completion, active-timer ownership, pending muscle-group activities, and completion disclosure) to behave identically across the today view, routine modal, and settings, so that updates stay coherent.
2. As a maintainer, I want `GLOSSARY.md` to define the canonical workout domain concepts (`Workout Routine`, `Routine Rule`, `Muscle Group`) without implementation details, so that specs, tests, and discussions share consistent vocabulary.
3. As a maintainer, I want the workout today view stripped of single-use shallow wrappers and the `Tracker` shell stripped of workout-specific side/timer orchestration leaks, so that future workout UX changes are localized and fast to test.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 최신화 (`GLOSSARY.md`)**:
  - `docs/agents/domain.md`와 `domain-modeling` 형식에 따라 구현 세부를 전혀 포함하지 않고 `Workout Routine`, `Routine Rule`, `Muscle Group` 등 코드베이스에서 확립된 핵심 도메인 개념만 추가합니다.
- **깊은 운동 루틴 실행 세션 모듈**:
  - 단일 책임으로 통합할 영역: 좌/우 각각 목표·추천 방향·목표 요약 라벨·벤치마크 완료·`Active Timer` 보유 여부 규칙, 근육 부위 대기 활동 목록의 `localStorage` 영속화/복원, 중복 요청 방지 상태, 완료 접힘 스냅샷 유지, 원탭 타이머 시작 및 빠른 `Entry` 생성 오케스트레이션.
  - 루틴 모달 및 설정 화면도 동일한 공유 규칙 인터페이스를 사용하도록 연결합니다.
- **표시 계층 및 상위 쉘 단순화**:
  - 1~2회만 쓰이며 복잡도를 분산만 시키는 내부 레이아웃/버튼 얕은 래퍼들을 인라인 또는 의미 있는 최소 단위로 정리합니다.
  - 상위 `Tracker` 쉘은 운동 전용 방향 반전·타이머 조립을 직접 수행하지 않고 심화된 세션 모듈의 인터페이스에 위임합니다.
- **동작·UI 무변경 원칙**: 기존 운동 홈 UI, 모바일 2단 레이아웃, 인라인 실시간 타이머, 완료 접기/펼치기, `Viewer` 읽기 전용 격리는 그대로 유지합니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend Workout Home Integration Seam (TrackerShell + createInMemoryTrackerTransport + Vitest / React Testing Library / fake timers)`: Catches `goal_per_side` 좌/우 목표 판정, 방향 추천·반전, 원탭 타이머 시작/종료, 근육 부위 대기 활동 `localStorage` 복원·제거, 완료 항목/루틴 접기·펼치기, `Viewer` 읽기 전용 격리 및 루틴 모달/설정 규칙 일치 회귀 / Misses 실기기 모바일 CSS 줄바꿈 시각 감각 및 실제 백엔드 SSE 멀티탭 네트워크 지연.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 `WorkoutHome`, `WorkoutRoutinesSettings`, `WorkoutLogging`, `ActiveTimersAndBanner` 테스트.

## Out of Scope (범위 제외 사항)

- 오늘의 운동 카드 시각 디자인 리프레시(별도 UI 개선 단계에서 진행)
- 백엔드 운동 루틴 API/DB 스키마 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor)를 준수합니다.
- 기존 `workout-today-ux-improvements` 백로그의 접기·펼치기 및 인라인 타이머 계약 불변식을 유지합니다.
