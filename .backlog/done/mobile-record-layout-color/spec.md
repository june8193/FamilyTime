# Spec: 모바일 기록 바 좌측 잘림 개선 및 활동 유형별 색상 구분

## Problem Statement (문제 정의)

1. **모바일 기록 바 좌측 잘림·흐림 현상**: 모바일 뷰포트에서 상단 빠른 기록 바(`QuickActionBar`)를 처음 열었을 때(`scrollLeft = 0`), 가로 스크롤 페이드 마스크(`--fade-size: 2.25rem`, `scroll-padding-inline: 2.25rem`)와 `IntersectionObserver` 기반 폴백(`intersectionRatio < 1` 판정)의 서브픽셀·스냅 상호작용으로 인해 첫 번째 `Activity Type` 버튼의 왼쪽이 흐려지거나 살짝 잘려 보입니다.
2. **타임라인·기록 버튼 시각적 구분 부족**: `EntryTimeline`과 `QuickActionBar`의 모든 `Activity Type`과 `Entry`가 동일한 무채색 톤으로 표시되어, 가족 구성원(`Member`)이 하루 동안 쌓인 수면·분유·모유·이유식·기저귀·투약·커스텀 `Entry`를 한눈에 훑어보며 패턴을 파악하기 어렵습니다. 반면 요약·통계 탭의 24시간 일과 블록(`RoutineBlockStrip`)에는 이미 활동별 색상 체계가 도입되어 있어 기록 화면과 시각적 일관성이 떨어집니다.

## Solution (해결 방안)

1. **가로 스크롤 유지 및 시작 위치 정밀화**: `QuickActionBar`의 가로 스크롤 UX를 유지하면서 페이드 폭과 스크롤 스냅 패딩을 축소하고, 4px 데드존 및 명시적 `scrollLeft` 기반 경계 판정으로 교체하여 초기 위치에서 첫 번째 버튼 왼쪽이 100% 선명하게 표시되도록 개선합니다.
2. **요약·통계와 통일된 12색 Warm Paper 팔레트 적용**: `RoutineBlockStrip`과 동일한 색상 계열(밤잠 인디고, 낮잠 하늘, 분유 앰버, 모유 주황, 이유식 에메랄드, 기저귀 청록)에 투약·병원·목욕·메모 및 커스텀 확장 색상을 더한 12색 프리셋 팔레트를 라이트·다크 Warm Paper 테마에 맞춰 도입합니다. `EntryTimeline`에는 좌측 4px 컬러 바와 아이콘 원형 배지 틴트를, `QuickActionBar`에는 아이콘 배지 틴트와 호버 포인트를 적용하며, `ActiveTimerBanner`는 기존 진행/초과 상태 색상을 유지합니다.
3. **커스텀 `Activity Type` 색상 선택 및 자동 폴백**: 백엔드 `ActivityType` 스키마와 API에 선택적 `color` 프리셋 필드를 추가하고, `Tracker` 설정의 커스텀 활동 관리 UI에서 `자동`(미지정 시 `code` 기반 결정적 해시 폴백) 또는 12색 프리셋 스와치를 선택할 수 있도록 합니다.

## User Stories (사용자 스토리)

1. As a `Member` on mobile, I want the first `Activity Type` button in the `QuickActionBar` to appear completely unclipped and sharp at the initial scroll position, so that I can tap it immediately without visual ambiguity.
2. As a `Member` on mobile, I want horizontal scrolling in the `QuickActionBar` to show subtle edge fades only when there is genuinely more content beyond that edge, so that scrollability remains discoverable without obscuring visible buttons.
3. As a `Member`, I want each `Entry` row in the `EntryTimeline` to show a distinct left color bar and tinted icon badge matching its `Activity Type` (with `sleep` distinguishing `밤잠` and `낮잠`), so that I can scan daily routines at a glance in alignment with the summary/stats view.
4. As a `Member`, I want `QuickActionBar` buttons to display matching tinted icon badges and hover borders while `ActiveTimerBanner` retains its running/overdue status colors, so that logging feels cohesive without diluting timer urgency.
5. As a `Tracker` `Owner`, I want to choose one of 12 preset colors (or `자동`) when creating or editing a custom `Activity Type`, so that custom activities stand out consistently across the `QuickActionBar`, `EntryTimeline`, and custom activity list.
6. As a `Member`, I want custom `Activity Type`s with no explicit color (`null`) to receive a deterministic fallback color from their `code`, so that every activity always has a consistent visual identity.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - 도메인 어휘는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`).
  - 브라우저 지원 및 폴백 정책(`GEMINI.md`)에 따라, 최신 CSS 기능(`light-dark()`, `animation-timeline: scroll()`)에는 `@supports` / `@supports not` 기반의 동등한 폴백을 제공합니다.
- **모바일 `QuickActionBar` 스크롤·페이드 수정**:
  - 가로 스크롤 컨테이너(`overflow-x-auto`)를 유지하되, 좌측 1px 테두리와 포커스 링이 클리핑되지 않도록 미세 인라인 패딩을 부여합니다.
  - CSS 페이드 마스크 `--fade-size`를 `1.5rem`으로, `scroll-padding-inline`을 `0.25rem`으로 축소해 스냅 시 첫 버튼이 밀리지 않도록 합니다.
  - `@supports (animation-timeline: scroll())` 경로에서는 `from`/`to` 키프레임을 명시하고 `animation-range`에 4px 데드존(`4px calc(4px + var(--fade-size))`, `calc(100% - var(--fade-size) - 4px) calc(100% - 4px)`)을 적용해 `scrollLeft ≈ 0`에서의 미세 오작동을 방지합니다.
  - `@supports not (animation-timeline: scroll())` 환경(예: iOS Safari 구버전/폴백 경로)에서는 `IntersectionObserver`의 `intersectionRatio < 1` 판정을 제거하고, `scrollLeft > 4` (`more-start`) 및 `scrollLeft + clientWidth < scrollWidth - 4` (`more-end`) 기반의 `scroll` 리스너 + `ResizeObserver`(`window.resize` 폴백 포함)로 교체합니다.
- **12색 Warm Paper 팔레트 및 매핑 (프로토타입 `mobile_record_color_prototype.html`에서 확정)**:
  - 12색 프리셋 키(`ActivityColorKey`): `indigo`, `sky`, `amber`, `orange`, `emerald`, `teal`, `rose`, `red`, `cyan`, `violet`, `olive`, `slate`.
  - 기본 육아 9종 및 수면 세분화 매핑:
    - `sleep`: `밤잠` 또는 미지정 -> `indigo`, `낮잠` -> `sky` (버튼 기본값 `indigo`)
    - `breastfeeding` -> `orange`, `formula` -> `amber`, `baby_food` -> `emerald`, `diaper` -> `teal`, `medication` -> `rose`, `hospital` -> `red`, `bath` -> `cyan`, `memo` -> `slate`
  - 각 키별 `[data-activity-color="<key>"]` CSS 변수 4종(`--ft-at-bar`, `--ft-at-bg`, `--ft-at-fg`, `--ft-at-border`)을 정의하며, 라이트 기본값 + `light-dark()` + `@supports not (color: light-dark(white, black))` 다크 폴백(`meta[name="color-scheme"]` 및 `prefers-color-scheme: dark`)을 모두 제공합니다.
  - 커스텀 `Activity Type`의 `color`가 `null`이거나 미지정·비유효값일 경우, `code` 문자열의 결정적 해시를 통해 12색 중 하나를 일관되게 폴백 반환합니다.
- **적용 컴포넌트 및 시각 강도**:
  - `EntryTimeline`: 각 행 왼쪽에 4px(`w-1 self-stretch rounded-full`) 컬러 바(`--ft-at-bar`)를 배치하고, 아이콘 원형 배지 배경/전경에 `--ft-at-bg` / `--ft-at-fg`를 적용합니다.
  - `QuickActionBar`: 각 버튼 아이콘 래퍼에 `--ft-at-bg` / `--ft-at-fg`를 적용하고, 호버 시 테두리(`--ft-at-bar`) 및 배경(`--ft-at-bg`)으로 강조합니다.
  - `ActiveTimerBanner`: 진행 중(`--ft-timer-*`) 및 초과 경고(`--ft-warn-*`) 상태 색상을 그대로 유지합니다.
- **백엔드 스키마·API 및 커스텀 색상 선택기**:
  - `ActivityType` 테이블에 nullable `color` 컬럼(`String(32)`)을 추가하는 Alembic 마이그레이션을 작성합니다.
  - 커스텀 `Activity Type` 생성(`POST`) 및 수정(`PATCH`) 요청 스키마에서 `color`를 12색 리터럴 또는 `null`로 검증하며, 허용되지 않은 문자열(예: 임의 HEX)은 `422`로 거부합니다. `PATCH` 시 `color: null`을 전달하면 `자동` 폴백으로 초기화됩니다.
  - `Owner`만 커스텀 `Activity Type` 색상을 설정·수정할 수 있으며, 사전 정의(`built-in`) `Activity Type` 수정 시도는 기존과 동일하게 `403`으로 차단됩니다.
  - `Tracker` 설정의 커스텀 활동 폼에 접근성 있는 `<fieldset>` 라디오 그룹(`자동` + 12색 스와치, 선택 시 체크/링 표시)을 제공하고, 커스텀 활동 목록 각 항목 앞에 현재 적용 색상의 도트를 표시합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라, 초기 스크롤 위치에서의 클래스/시각 상태, 활동 유형·엔트리별 색상 속성 매핑, HTTP API 유효성·RBAC 계약, 커스텀 활동 생성·수정 시 UI 반영 등 사용자 관점의 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `QuickActionBar & EntryTimeline Component boundary (Vitest + React Testing Library)`: Catches 초기 `scrollLeft = 0`에서 `.more-start` 미부여 및 스크롤 이동 시 토글, `sleep` 밤잠/낮잠 및 기본 9종·커스텀(선택/해시) `data-activity-color` 부여 / Misses 실제 모바일 브라우저의 CSS mask 렌더링 및 서브픽셀 페인팅.
  - `FastAPI HTTP API boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches 커스텀 `Activity Type` 생성·수정 시 12색 프리셋 저장 및 `null` 초기화, 미허용 값 `422` 거부, `Owner` 전용 RBAC(`Editor`/`Viewer` `403`) 및 `built-in` 불변(`403`) / Misses 프론트엔드 스와치 UI 상태 동기화.
  - `Frontend App/Tracker Settings integration boundary (Vitest + RTL with mocked HTTP)`: Catches 커스텀 활동 생성·수정 폼에서 스와치 선택 및 `자동` 복원, API payload 전달, `QuickActionBar`·`EntryTimeline`·목록 도트의 즉시 반영 / Misses 실제 DB 마이그레이션 및 다크 모드 대비율.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드 커스텀 활동 유형 역할/스키마 검증 테스트 패턴과 프론트엔드 `App` 레벨 커스텀 활동 유형 생성·편집 Vitest + RTL 목 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 임의 HEX 컬러 피커(자유 색상 입력) 지원
- `ElapsedSummaryBanner`(상단 경과 요약 배너)에 활동별 색상 적용
- `ActiveTimerBanner`의 진행 중/초과 상태 색상을 활동별 색상으로 변경하는 작업
- 사전 정의(`built-in`) `Activity Type` 9종의 색상 변경 UI
- `QuickActionBar`를 여러 줄 그리드로 전환하거나 가로 스크롤을 제거하는 레이아웃 변경

## Further Notes (기타 참고사항)

- `RoutineBlockStrip`의 기존 Tailwind 클래스는 이미 동일한 6개 색상 계열을 사용하고 있으므로 이번 범위에서 변경하지 않으며, 향후 필요 시 시맨틱 토큰 통합을 검토할 수 있습니다.
- 기존 테스트 픽스처 및 API 클라이언트 호환성을 위해 `ActivityTypeItem.color`는 프론트엔드 타입에서 선택적 필드(`color?: string | null`)로 정의합니다.
