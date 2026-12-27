# Spec: 사각형·알약 버튼 UI 리프레시 및 상용 모바일 위계 정립 (`mobile-ui-button-pill-refresh`)

## Problem Statement (문제 정의)

현재 UI는 Warm Paper 팔레트의 색감은 좋지만, `@media (pointer: coarse)` 전역 `min-height: 44px` 규칙이 작은 칩과 보조 텍스트 버튼까지 뚱뚱한 캡슐/사각형으로 팽창시키고, `rounded-full` 알약·과잉 테두리(`border-*`)·4~5중 박스 중첩·5중 신호 서브탭·동일한 사각 버튼 밀도가 겹쳐 모바일에서 "AI 프로토타입 앱"처럼 투박하게 보입니다. 또한 모바일 좌측 상단 헤더에 `Tracker`의 `Category` 타입(`육아`, `운동`, `식단/수면`, `일반`)이 표시되지 않으며, `완료` 배지의 다크 모드 텍스트 대비도 보강 여지가 남아 있습니다.

## Solution (해결 방안)

승인된 인터랙티브 프로토타입을 기준으로 Warm Paper 팔레트는 그대로 유지하면서 **"Tone OR Border, Never Both"**, **시각 높이(28~34px)와 44×44px 터치 영역 분리(`.ft-touch-target`)**, **그림자 절제**, **5단계 버튼/컨트롤 위계**를 도입해 상용 모바일 앱 수준의 정돈된 밀도를 완성합니다. 이때 `Notice`와 `Routine Rule` 가이드는 기능·위치를 그대로 유지한 채 경량화하고, **모바일 헤더에 `Tracker` 타입 배지**를 병기하며, **빠른 기록 타일은 우상단 2글자 텍스트 배지(`권장`/`완료`/`초과`/`제한`)**로 가독성과 일직선 정렬을 모두 잡습니다.

## User Stories (사용자 스토리)

1. As a mobile `Member`, I want small inline actions and choice chips to look sleek and compact (`28~34px` visual height) while keeping full `44×44px` touch hit areas, so that screens feel crisp like a commercial app without hurting tap accuracy.
2. As a `Member`, I want the mobile header to show both the `Tracker` name and its `Category` badge (`육아`, `운동`, `식단/수면`, `일반`) cleanly without pill-box clutter, so that I immediately know which kind of `Tracker` I am viewing.
3. As a `Member`, I want quick-action tiles to keep explicit 2-character status text badges (`권장`, `완료`, `초과`, `제한`) floating at the top-right corner of aligned `48×48` soft color icon tiles, so that I never confuse similar colors and every icon/label aligns neatly.
4. As a `Member`, I want `Notice` and `Routine Rule` guide sections preserved in place with lighter borderless surfaces and Ghost text actions, and `Workout Routine` cards stripped of 4-level box-in-box nesting, so that daily logging feels calm and scannable.
5. As a `Member` in settings and forms, I want clean Underline subtabs, an iOS-style continuous Segmented Control theme toggle, and a consistent 5-tier control hierarchy with WCAG-compliant contrast (including dark-mode `완료` badge foreground), so that primary actions stand out clearly everywhere.

## Implementation Decisions (구현 결정사항)

*(승인된 인터랙티브 프로토타입 기준 확정 계약)*

- **핵심 시각 원칙 3가지**:
  1. **Tone OR Border, Never Both**: 배경 톤(`bg-subtle`) 또는 `1px` 구분선(`border-b` / `divide-y`) 중 하나만 사용하고 중첩 카드 테두리를 제거합니다.
  2. **시각 크기 vs 터치 영역 분리**: 전역 `@media (pointer: coarse)` `44px` 강제 범위를 폼 입력·Primary/Secondary 버튼·리스트 행으로 좁히고, 컴팩트 버튼/칩은 `.ft-touch-target`(투명 `::after` 44×44px 히트 영역 확장)으로 시각 `28~34px`와 접근성을 동시 달성합니다.
  3. **그림자 절제**: 정적 카드·알약 배지의 `shadow-2xs`/`shadow-xs`를 제거하고 부유 레이어(Modal Sheet, Toast, Sticky Bottom Nav, Segmented 활성 썸)에만 사용합니다.
- **통일 5단계 컨트롤 위계 & 대비 보강**:
  - Primary CTA(`44px`, `rounded-xl`, 무테 Solid), Tonal/Secondary(`36px`, `rounded-xl`, 무테 soft fill), Ghost/Text(`28~32px` + `.ft-touch-target`, `rounded-lg`, 배경/테두리 없음), Choice Chip(`30~32px` + `.ft-touch-target`, `rounded-lg`, 무테), Segmented Control(트랙 `bg-subtle rounded-xl p-1` + 활성 썸 `bg-surface rounded-lg shadow-xs`), 비대화형 Status Badge(`20~22px`, `rounded-md`, 무테 soft fill).
  - `rounded-full`은 토글 스위치, 원형 아이콘 아바타/도트, 숫자 카운트, 하단 탭 인디케이터, 라이브 점 등 극소수 요소에만 제한합니다.
  - `완료` 배지(`--ft-timer-btn`)의 다크 모드 대비 미달(3.52:1)을 해결하는 `--ft-timer-btn-fg` 전경색 토큰을 추가해 일반 텍스트 대비 `>= 4.5:1`을 만족시킵니다.
  - 한글 섹션 제목의 불필요한 `uppercase tracking-wider`를 제거합니다.
- **주요 화면별 확정 처방**:
  - **모바일 헤더**: Borderless 굵은 `Tracker` 이름 + 무테 `rounded-md` `Category` 배지(아이콘 포함: `육아`/`운동`/`식단·수면`/`일반`) + 작은 `▾` 셰브론, 우측 Ghost `+ 공지` 버튼.
  - **트래커 공지(`Notice`)**: 기능·접기/펼치기 그대로 유지, 단일 무테 카드 + 내부 `divide-y` + 무테 `rounded-md` `주의`/`안내` 배지 + Ghost `관리` 버튼.
  - **경과 요약 배너**: 읽기 전용 `rounded-full border shadow-2xs` 알약 제거 → 단일 무테 `divide-x` 수평 Metric Strip + Ghost 설정 아이콘.
  - **일과 가이드(`Routine Rule`)**: 기능·`오늘 해제`/`1회 해제` 그대로 유지, 무테 soft tint 카드 + 좌측 `3px` 강조 바 + Ghost `+ 임시`·`규칙 설정`·`1회 해제`·`오늘 해제`.
  - **빠른 기록 타일(`QuickActionBar`)**: `48×48` 소프트 컬러 아이콘 타일 + 우상단 모서리 무테 `rounded-md` **2글자 텍스트 배지(`권장`/`완료`/`초과`/`제한`)**로 모든 아이콘·라벨 일직선 정렬 + 우측 Ghost `순서 변경`.
  - **진행 중 타이머 배너(`Active Timer`)**: 외곽 그림자·내부 알약 보더 제거, 단면 틴트 배경 + 실시간 경과 시간(`tabular-nums`) 강조 + Solid `종료` CTA.
  - **타임라인(`Entry`)**: 행별 작성자/수정자 알약을 보조 메타 텍스트(`10:20 · 엄마`)로 병합 + 경량 Tonal `일과 복사`.
  - **운동 오늘(`Workout Routine`) · 요약 카드 · 칩 · 테마 토글 · 서브탭**: 4중 박스 중첩 → 무테 `bg-subtle` 카드 + `divide-y`, KPI 타일 테두리 제거(`divide-x`/soft fill), 30px 무테 Choice Chip(+`.ft-touch-target`), 시간 스텝퍼 `지금` 텍스트 링크 + `divide-x` 단일 그룹, Underline 서브탭(5중 신호 제거), iOS 스타일 연속 Segmented Control 테마 토글.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend Design System & Mobile UI Regression Seam (Vitest + React Testing Library + globalStylesContract + Vite build)`: Catches `.ft-touch-target`·전역 `pointer: coarse` 범위 조정·`--ft-timer-btn-fg` WCAG 대비비(≥4.5:1), 모바일 헤더 `Tracker` 이름 + `Category` 배지 병기, `QuickActionBar` 4종 우상단 2글자 텍스트 배지(`권장`/`완료`/`초과`/`제한`) 렌더링, `Notice`/`Routine Rule` 접기·해제 기능 보존, `Workout Routine`·칩·서브탭·테마 토글 인터랙션 및 `aria-*` 회귀 / Misses 실기기 360px/390px 픽셀 감각 및 터치 피드백 체감.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 `globalStylesContract`, `QuickActionBar`, `TrackerNoticeSection`, `RoutineGuideSection`/`Card`, `ActiveTimerBanner`, `EntryTimeline`, `WorkoutHome`, `AppSettingsView`, `FieldPresetChips`, `MultiSelectChipField`, `TimerDurationControls` 테스트.

## Out of Scope (범위 제외 사항)

- 신규 도메인 기능 추가 또는 백엔드 API/DB 스키마 변경
- 모달 상단 고정 저장 헤더(`modal-sticky-save-header`에서 별도 진행)
- `/guide` 페이지 스크린샷 교체(`guide-latest-ui-screenshots`에서 본 피처 완료 후 진행)

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책을 준수합니다.
- 티켓 `02`와 `03`은 `01` 완료 후 파일 겹침 없이 병렬 실행할 수 있습니다.
