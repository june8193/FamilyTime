# Spec: 활동 시각 상대 증감 스텝퍼 및 타이머 소요 시간 조절

## Problem Statement (문제 정의)

활동 시각을 5~30분 정도 되돌리거나 완료된 타이머의 소요 시간을 보정할 때마다 모바일(iOS Safari Standalone PWA 등) 네이티브 `datetime-local` 휠 피커를 열어 스크롤해야 한다. 육아(`babycare`) 트래커의 1탭 기록 직후 시각 보정, 진행 중 `Active Timer`의 시작 시각 조정, 식단/수면(`diet`)·운동(`workout`)·일반(`general`) 트래커의 뒤늦은 기록 입력과 소요 시간 암산에 불필요한 입력 마찰이 크다.

## Solution (해결 방안)

프로토타입 `time_presets_prototype.html`에서 확정된 **안 A (BabyTime식)** 구조를 모든 `Category`(`babycare`, `diet`, `workout`, `general`)에 공통 적용한다.

- **시작 시각**: 현재 입력값 기준 6버튼 상대 증감 스텝퍼(`-1H`, `-10분`, `-1분`, `+1분`, `+10분`, `+1H`)와 라벨 우측 `지금` 버튼을 제공한다.
- **타이머 활동(`supports_timer === true`) 종료/소요 시간**: 종료 시각 라벨 우측에 `지금` 버튼(삭제 가능 시 기존 `삭제` 버튼과 공존)을 두고, 아래에 `소요 시간 조절` 6버튼 스텝퍼(`-30`, `-5`, `-1`, `+1`, `+5`, `+30`분)를 제공한다.

## User Stories (사용자 스토리)

1. As a Member, I want to nudge an Entry's start time (including benchmark measurement time) by `-1H`, `-10분`, `-1분`, `+1분`, `+10분`, `+1H` or jump to `지금` across all Tracker categories, so that I can log or adjust recent and past entries without scrolling the OS wheel picker.
2. As a Member, I want to shift a running Active Timer's start time backward (e.g., `-10분`) or jump its stop time to `지금` / adjust duration before saving progress or stopping with correction, so that timer records reflect actual activity times accurately.
3. As a Member, I want to adjust a timer-capable Entry's duration using `-30`, `-5`, `-1`, `+1`, `+5`, `+30` minute chips (auto-filling an empty end time from `startedAt + delta`) and set end time to `지금`, so that I do not have to calculate end timestamps mentally.
4. As a Member, I want `sleep_type`(`밤잠`/`낮잠`) and `meal_type`(`아침`/`점심`/`저녁`/`야식`) auto-suggestions to remain synchronized when start time changes via the stepper or `지금` unless I manually overrode them, so that subtype classification stays accurate.
5. As a Member, I want `+` buttons to stop at the current minute and time adjustments to prevent `ended_at < started_at` reversals, so that I do not accidentally save future or inverted timestamps.
6. As a Member on a narrow mobile viewport (360px+) or `largeTextMode`, I want all 6-button steppers and `datetime-local` inputs stacked cleanly without horizontal overflow or cramped wrapping, so that one-handed tapping remains reliable.
7. As a Viewer (`Tracker Role`), I want all time adjustment and `지금` buttons hidden while the existing duration readout stays visible, so that read-only access boundaries are preserved.

## Implementation Decisions (구현 결정사항)

- **ADR-0001 및 기존 백엔드 API 유지**: DB 스키마 및 백엔드 API 변경 없이 프론트엔드 입력 계층에서 완결한다. 저장 전 `ended_at >= started_at` 불변식을 만족하도록 프론트엔드에서 보정한다.
- **프로토타입 확정 UI 계약 (`time_presets_prototype.html` 안 A)**:

  | 영역 | 버튼 구성 | 기준 |
  | --- | --- | --- |
  | 시작 시각 (전 `Category` 공통) | `지금` (라벨 우측) + `-1H`(-60분), `-10분`(-10분), `-1분`(-1분), `+1분`(+1분), `+10분`(+10분), `+1H`(+60분) | 현재 입력값 기준 누적 증감 (`지금`은 현재 분으로 덮어쓰기) |
  | 종료 시각 / 소요 시간 (`supports_timer === true` 전용) | `지금` (라벨 우측, 삭제 가능 시 `삭제`와 공존) + `소요 시간 조절` `-30`(-30분), `-5`(-5분), `-1`(-1분), `+1`(+1분), `+5`(+5분), `+30`(+30분) | 종료 시각 기준 증감 (`ended_at`이 비어 있으면 `started_at + delta`로 자동 채움) |

  - 적용 범위: 신규 `Entry` 생성 모달, `Entry` 상세 수정 모달, `Active Timer` 보정 시트, 기록 측정(`BenchmarkEntryFields`) 모달의 시작 시각.
  - `Active Timer` 보정 시트(`allowClearEndedAt === false`)에서는 종료 `지금` 버튼은 노출하되 기존처럼 `종료 시각 삭제` 버튼은 숨긴다.
- **상태 전이 및 불변식 (Invariants)**:
  - **분 단위 현재 시각 기준 & 미래 시각 상한**: `+` 증감 버튼은 클릭 시점의 분 단위 현재 시각(`floorToMinute(now)`)을 상한으로 보정(clamping)하며, 이미 현재 시각 이상이면 `+` 버튼을 비활성화한다. 현재 시각 이하에서 앞으로 이동할 때만 상한 보정하고 안내 문구를 표시한다. 네이티브 `datetime-local` 직접 입력은 기존처럼 자유롭게 허용한다. `지금` 버튼은 클릭 시점의 최신 분 단위 현재 시각을 사용한다.
  - **시간 역전 방지 (`ended_at >= started_at`)**:
    - `supports_timer === true`이고 `ended_at`이 설정된 상태에서 시작 시각을 증감/`지금`으로 밀어 `started_at > ended_at`이 되면, `ended_at`도 `started_at`과 동일하게 자동 보정하고 안내 문구를 표시한다.
    - 소요 시간 감소는 `started_at`(0분)을 하한으로 보정하며, `ended_at`이 비어 있거나 `ended_at <= started_at`일 때는 `-` 버튼을 비활성화한다.
    - `ended_at`이 비어 있는 상태에서 소요 시간 `+` 버튼 클릭 시 `ended_at = started_at + delta`로 자동 설정한다(`started_at <= now`이면 `now` 상한 적용).
    - 종료 시각 `지금` 버튼 클릭 시 `ended_at = max(started_at, floorToMinute(now))`로 설정한다.
  - **자동 제안 및 기존 계약 유지**: 시작 시각 변경은 기존 시작 시각 변경 핸들러를 경유해 `sleep_type`/`meal_type` 자동 제안 연동을 그대로 유지한다. 기존 접근성 레이블(`시작 시각`, `종료 시각 (선택)`, `측정 시각`, `종료 시각 삭제`)과 `entry-duration-display` 표시 규칙(`ended_at > started_at`일 때 `소요 시간: ...`, 비어 있거나 `<= started_at`이면 숨김, `readOnly`에서도 표시)을 깨지 않는다.
  - **RBAC 및 모바일·접근성 레이아웃**: `readOnly`(`Viewer`) 상태에서는 모든 증감/`지금` 버튼을 렌더링하지 않는다. 시작 시각과 종료 시각 영역을 1열 스택으로 배치해 6버튼 그리드(`whitespace-nowrap`, `tabular-nums`, `min-w-0`)와 `datetime-local` 입력(`min-w-0 max-w-full`)이 좁은 모바일 화면(360px+)과 `largeTextMode`에서 넘치지 않도록 구성한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아닌 사용자 관점의 외부 관찰 동작(버튼 노출·비활성화, 클릭 후 입력값·소요 시간·자동 제안·안내 문구, 저장 payload, `Viewer` 읽기 전용 경계, 모바일 반응형 클래스 계약)을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Testing Seams)**:
  1. **Frontend 모달·필드 통합 심 (`EntryDetailModal` / `ActiveTimerSheet` / `QuickEntryModal` + React Testing Library & Vitest fake timers)**: Catches 시작 시각 6버튼 증감·`지금` 버튼, 소요 시간 6버튼 증감·종료 `지금` 버튼의 사용자 클릭 흐름, `밤잠/낮잠`·`식사 구분` 자동 제안 연동, 미래 시각 상한·시간 역전 방지, `Viewer` 읽기 전용 비노출, 저장 payload(`started_at`/`ended_at`) 직렬화, 모바일·`largeTextMode` 레이아웃 계약 / Misses 실제 iOS Safari/Android Chrome 네이티브 `datetime-local` OS 피커 인터랙션 및 실제 터치 픽셀 렌더링, 실제 백엔드 HTTP 왕복.
  2. **Frontend `TrackerShell` + `InMemoryTrackerTransport` E2E 통합 심**: Catches 타임라인 `Entry` 선택 → 상세 모달 시각/소요 시간 보정 저장 → 타임라인·경과 시간 반영, 진행 중 `Active Timer` 배너 → 보정 시트 시작 시각 `-10분` 저장 및 보정 후 종료 전체 사용자 흐름과 `Viewer` RBAC 경계 / Misses 실제 HTTP/SQLite 직렬화·SSE 멀티탭 동기화, 실제 브라우저 CSS 레이아웃 렌더링.
- **참고할 기존 테스트 패턴 (Prior art)**: `EntryDetailModal.test.tsx`, `ActiveTimerSheet.test.tsx`, `EntryFieldsSection.test.tsx`, `BottomSheetsMobileLayout.test.tsx`, `BabycareLogging.test.tsx`, `DietLogging.test.tsx`, `ActiveTimersAndBanner.test.tsx`.

## Out of Scope (범위 제외 사항)

- 사용자 커스텀 시간 프리셋 편집 및 DB 저장
- 백엔드 미래 시각 금지 검증 추가
- 타임라인 목록 내 인라인 시각 편집 UI
- 루틴 규칙 모달의 `datetime-local` 입력 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 규칙(Red-Green-Refactor), 테스트 격리 원칙, 브라우저 지원 및 `pointer: coarse` 44px 터치 타깃 정책을 준수한다.
