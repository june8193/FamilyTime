# Spec: 운동 활동 부위 필터링, 루틴 인라인 피커 및 사용법 안내 진입점 개선

## Problem Statement (문제 정의)

1. 운동 `Category`의 `Tracker`에 커스텀 `Activity Type`이 늘어나면서 `Workout Routine` 추가·수정 모달의 단일 드롭다운, `활동 관리` 탭의 평탄 목록, `입력 프리셋` 탭 목록이 길어져 원하는 `Activity Type`을 찾기 어렵다.
2. `활동 관리` 탭 상단의 `운동 부위 관리` 목록이 항상 펼쳐져 있어 아래 `Activity Type` 목록과 `+ 새 활동 추가` 폼까지의 스크롤 부담이 크다.
3. `사용법 안내`(`/guide`) 링크가 `앱 설정 > 앱 정보` 탭의 긴 변경 내역(CHANGELOG) 맨 아래에만 있어 로그인 후 앱 안에서 찾기 어렵다.

## Solution (해결 방안)

1. 공용 `Muscle Group` 필터 칩 바(`전체 N` / 부위별 `이름 N` / 미지정 1건 이상일 때 `미지정 N`)를 도입해 운동 `Category`의 `활동 관리`, `입력 프리셋`, `Workout Routine` 모달에 일관되게 적용한다.
2. `Workout Routine` 모달(일반 운동·기록 측정 루틴 모두)은 `+ 활동 추가` 시 `Muscle Group` 필터 칩과 이름 검색창을 갖춘 **인라인 활동 피커**(활동 탭 연속 추가, 기존 포함 항목 `✓`)로 전환하고, 이미 배치된 개별 `Activity Type` 항목은 **활동명·부위 배지 + `변경` 버튼**(클릭 시 현재 소속 부위가 기본 선택된 행 내부 교체 피커)으로 단순화한다.
3. `활동 관리` 탭 상단 `운동 부위 관리`는 `Muscle Group`이 1개 이상일 때 기본 접힘(부위 수 + 이름 1줄 요약 + `부위 편집` 토글)으로 축소하고, `활동 관리` 탭에서 특정 `Muscle Group` 필터가 선택된 상태로 `+ 새 활동 추가`를 열면 해당 `Muscle Group`을 자동 선택한다.
4. 데스크톱 좌측 사이드바 `앱` 섹션(`앱 설정` 바로 아래)에 `사용법 안내`, 모바일 `앱 설정` 뷰 상단 헤더 우측에 `사용법` 링크(`/guide`)를 배치한다.

## User Stories (사용자 스토리)

1. As a Member, I want `운동 부위 관리` in `활동 관리` to be collapsed by default into a compact one-line summary whenever at least one `Muscle Group` exists and expandable on demand, so that I can reach the `Activity Type` list and `+ 새 활동 추가` form without excessive scrolling.
2. As a Member, I want to filter the `활동 관리` list by `Muscle Group` chips and search by activity name (including hidden `Activity Type` items), with a clear empty-state reset button when nothing matches, so that I can quickly locate and edit any workout activity.
3. As a Member, I want `+ 새 활동 추가` in `활동 관리` to pre-select the currently filtered `Muscle Group` (while allowing manual change), and I want any active filter to automatically fall back to `전체` if that `Muscle Group` is deleted, so that registering new activities stays fast and filters never become stale.
4. As a Member, I want to add individual `Activity Type` items inside the `Workout Routine` modal (both regular and benchmark routines) through an inline picker with `Muscle Group` filter chips and name search, where tapping adds the item immediately, keeps the picker open for consecutive adds, and marks already-included items with `✓`, so that building routines from a large activity list is effortless.
5. As a Member, I want already-placed individual `Activity Type` items in the `Workout Routine` modal to render as clean activity-name and `Muscle Group` badges with a `변경` button that opens an in-row swap picker pre-filtered to that activity's `Muscle Group`, auto-closing on selection and resetting `goal_per_side` when the replacement is ineligible, so that editing an item never exposes a long flat dropdown.
6. As a Member, I want to filter the `입력 프리셋` tab by `Muscle Group` chips (without a search box) on workout `Category` trackers, so that managing presets remains manageable as activities grow.
7. As a Member on non-workout `Category` trackers (`babycare`, `diet`, `general`), I want zero muscle-group filter or collapsible controls injected into my settings views, so that existing workflows remain unchanged.
8. As a Member on desktop, I want a `사용법 안내` link (`/guide`) directly under `앱 설정` inside the sidebar `앱` section, so that I can open the guide in one click without digging through the changelog.
9. As a Member on mobile, I want a `사용법` link (`/guide`) on the right side of the `앱 설정` top header while keeping the daily `기록` header uncluttered and preserving existing footer links, so that I can access the guide easily without adding visual noise to daily logging.

## Implementation Decisions (구현 결정사항)

- **핵심 도메인 계약 및 상태 불변식** (프로토타입 `workout-picker-prototype.html`, `guide-entry-prototype.html` 확정):

  ```ts
  // 공용 Muscle Group 필터 값 및 정규화 불변식 (프로토타입 workout-picker-prototype.html 확정)
  type MuscleGroupFilterValue = 'all' | 'unassigned' | number

  // 1) filter === 'unassigned'인데 미지정 Activity Type이 0건이면 -> 'all'
  // 2) typeof filter === 'number'인데 해당 Muscle Group이 삭제되었으면 -> 'all'
  // 3) muscleGroups.length === 0이면 필터 칩 바 미노출

  // Workout Routine 모달 인라인 피커 상태 불변식 (프로토타입 workout-picker-prototype.html 확정)
  // - addPickerOpen과 replacingItemKey !== null은 상호 배타적 (한쪽을 열면 다른 쪽 자동 닫힘)
  // - 추가 모드: 활동 탭 시 항목 즉시 추가, 피커 유지(연속 추가), 이미 포함된 활동은 ✓ 표시
  // - 교체 모드: 행 '변경' 클릭 시 해당 활동의 muscle_group_id(없으면 'unassigned')를 기본 필터로 오픈,
  //   활동 선택 시 즉시 교체 + 행 피커 자동 닫힘 + goal_per_side 자격 재평가(비적격 시 false 리셋)

  // /guide 진입점 노출 규칙 (프로토타입 guide-entry-prototype.html 확정)
  // - 데스크톱 사이드바 '앱' 섹션: '앱 설정' 바로 아래에 '사용법 안내'(href="/guide")
  // - 모바일 상단 헤더: effectiveView === 'app-settings'일 때만 우측에 '사용법'(href="/guide")
  ```

- **공용 `Muscle Group` 필터 모델 및 칩 바**:
  - `전체 N`, `Muscle Group` 정렬 순서대로 각 부위(`색상 점` + `이름 N`), 미지정 `Activity Type`이 1건 이상일 때만 `미지정 N` 칩을 렌더링한다.
  - 기존 디자인 토큰·컨트롤 계층(`getChoiceChipClass`, `ft-touch-target`, `aria-pressed`)을 따르며, `muscleGroups.length === 0`이면 칩 바를 숨긴다.
  - 부위 필터와 이름 검색(대소문자 무시 부분 일치)은 AND 조건으로 동작한다.
- **`Workout Routine` 모달 인라인 피커 (일반·기록 측정 공통)**:
  - 추가 모드와 교체 모드가 동일한 인라인 피커 컴포넌트 계약(헤더 + 검색 입력 + `Muscle Group` 필터 칩 + 활동 버튼 목록 + 빈 결과 안내)을 공유한다.
  - `+ 활동 추가` 버튼은 빈 행을 즉시 생성하는 대신 상단 인라인 추가 피커를 토글(`aria-expanded`)한다.
  - 배치된 개별 `Activity Type` 행은 기존 드롭다운 대신 활동명·부위 배지 + `변경` 버튼(`aria-label="활동 N 변경"`)으로 표시하고, 대상 유형(`부위 목표` / `개별 활동`)은 배지로 표시한다(`부위 목표` 행은 기존 `Muscle Group` 선택을 유지).
  - 모달의 sticky 헤더 및 무테두리 행 밀도 계약(`bg-[var(--ft-bg-subtle)]`)을 유지한다.
- **`활동 관리` 탭 개선**:
  - 상단 `운동 부위 관리`는 `Muscle Group`이 1개 이상일 때 기본 접힘 상태로 표시하고(부위 개수 + 이름 1줄 요약 + `부위 편집` 토글, 무테두리 `bg-[var(--ft-bg-subtle)]`), 펼치면 기존 추가·수정·삭제·순서변경 UI를 그대로 노출한다. `Muscle Group`이 0개일 때는 기존 빈 상태 안내와 `+ 부위 추가` 버튼을 바로 노출한다.
  - 운동 `Category`의 `Tracker`일 때만 `Muscle Group` 필터 칩 바 + 이름 검색창을 표시하며(숨김 `Activity Type` 포함 필터링), 결과 0건 시 `필터 초기화` 버튼을 제공한다.
  - 특정 `Muscle Group` 필터가 선택된 상태에서 `+ 새 활동 추가` 폼을 열면 해당 `Muscle Group`을 기본 선택하고(수동 변경 가능), 저장/취소 시 초기화한다.
- **`입력 프리셋` 탭 개선**:
  - 운동 `Category`의 `Tracker`일 때만 상단에 공용 `Muscle Group` 필터 칩 바를 표시한다(이름 검색창 없음, 활성 `Activity Type` 기준 개수 표시).
  - 부위 삭제 시 필터가 `'all'`로 정규화되며, 필터 상태에서도 프리셋 추가·삭제·순서변경이 정상 동작한다.
- **`/guide` 진입점 개선**:
  - 데스크톱 사이드바 `앱` 섹션(`앱 설정` 아래)과 모바일 `앱 설정` 뷰 상단 헤더 우측에 도움말 아이콘과 함께 `/guide` 링크를 추가한다.
  - 모바일 `기록`, `통계`, `트래커 설정` 헤더와 기존 로그인 전 화면·`앱 설정 > 앱 정보` 하단 푸터 링크는 그대로 유지한다.
- **비운동 `Category` 격리 및 백엔드 무변경**:
  - `babycare`, `diet`, `general` `Category`의 `Tracker`에서는 어떤 `Muscle Group` 필터 UI나 접이식 부위 관리도 노출하지 않는다.
  - 백엔드 API, DB 스키마, SSE 이벤트 계약은 변경하지 않는다(프론트엔드 전용).
  - 한국어 IME 조합 입력 중 검색창이 포커스를 잃지 않도록 안정적인 상태·키 구조를 유지한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 `Member` 관점의 공개 인터페이스와 외부 관찰 동작(필터링 결과, 칩 개수, 토글/교체 상태 전이, 자동 선택, 링크 `href`, 카테고리 격리, 밀도 계약)을 검증한다.
- **사전 합의된 테스트 심 (Pre-agreed Testing Seams)**:
  1. **`TrackerShell` + `InMemoryTrackerTransport` 통합 심 (및 `WorkoutRoutineModal` 공개 컴포넌트 심)**: Catches 운동 `Category` 설정(`활동 관리`, `입력 프리셋`, `운동 루틴`)의 `운동 부위 관리` 접힘/펼침·CRUD 연동, `Muscle Group` 필터 칩·이름 검색·미지정 표시·부위 삭제 시 `전체` 복귀, 필터 연동 `+ 새 활동 추가` 부위 자동 선택, `WorkoutRoutineModal` 인라인 추가 피커(연속 추가·`✓`)·행 `변경` 교체 피커(현재 부위 기본 선택·`goal_per_side` 리셋·`regular`/`benchmark`), 비운동 `Category` 격리 및 무테두리 밀도 계약 회귀 / Misses 실제 iOS Safari Standalone PWA / Android Chrome 환경에서의 한글 IME 조합 입력 및 실기기 터치 스크롤·레이아웃 렌더링.
  2. **`App` / `NavigationShell` 공개 내비게이션 심**: Catches 데스크톱 사이드바 `앱` 섹션의 `사용법 안내`(`href="/guide"`) 노출, 모바일 `앱 설정` 뷰 상단 헤더 우측 `사용법`(`href="/guide"`) 노출 및 `기록` 등 타 뷰 헤더 미노출, 기존 `앱 정보`·로그인 푸터 링크 및 권한별 내비게이션 회귀 / Misses 실제 브라우저에서의 `/guide` 페이지 전체 전환 및 PWA Standalone 창 복귀 동작.
- *(위 심 목록은 사용자 승인을 거친 `/ticket-runner`의 사전 합의된 심(Pre-agreed Seams)입니다.)*
- **참고할 기존 테스트 패턴(Prior art)**:
  - 운동 부위 설정 및 `TrackerShell` 통합 테스트
  - 운동 루틴 설정 및 `WorkoutRoutineModal` sticky 헤더/밀도 테스트
  - `입력 프리셋` 설정 테스트 및 설정 섹션 밀도 계약 테스트
  - 주 내비게이션(`App` / 데스크톱 사이드바 / 모바일 헤더·하단 탭) 테스트

## Out of Scope (범위 제외 사항)

- 백엔드 API, DB 스키마, SSE 이벤트 변경
- 복수 `Muscle Group` 다중 선택 필터
- `Activity Type` 드래그 정렬 또는 일괄 `Muscle Group` 변경 기능
- 모바일 하단 탭 바 항목 추가
- `/guide` 페이지 본문 개편

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 규칙(Red-Green-Refactor), 격리 테스트 원칙, 브라우저 지원 및 폴백 정책(iOS Safari Standalone PWA, Android Chrome, 주요 데스크톱 브라우저)을 준수한다.
- 확정 프로토타입 참조: `workout-picker-prototype.html`, `guide-entry-prototype.html`
