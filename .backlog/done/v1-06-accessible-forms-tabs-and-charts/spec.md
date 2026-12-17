# Spec: v1-06 접근성 표준 폼·가로 스크롤 어포던스 · 상태 보존 탭 및 터치/키보드 친화적 통계 차트

## Problem Statement (문제 정의)

육아 `Entry` 입력 시트에서 수면 구분·수유 방향·기저귀 구분·커스텀 단일 선택/불리언 옵션이 개별 `<button aria-pressed>` 나열로 구현되어 라디오 그룹의 화살표 키 탐색과 네이티브 그룹 시맨틱이 누락되어 있습니다. 또한 정적 ID 문자열과 동적 필드 배열 인덱스 `key` 사용, 고정 높이 메모 `<textarea>`, 모바일 키보드 힌트 및 `:user-invalid`/`aria-invalid` 동기화 부재, `System Admin` 호칭 인라인 편집의 한글 IME 조합 중 `Enter` 오제출 위험, 그리고 빠른 기록 가로 스크롤 바의 잘림 힌트 부재가 UX를 저해합니다.

한편 `타임라인` / `통계` 탭은 `tabpanel` 연결·화살표 키 로빙 포커스·고대비 밑줄 없이 비활성 패널을 언마운트해 탭 전환 시마다 통계 기간 상태가 초기화되고 불필요한 재조회가 발생하며, 24시간 일과 블록과 누적 막대 차트의 세부 수치가 마우스 호버 전용 `title` 속성에만 의존해 모바일 터치·키보드·스크린리더 사용자가 세부 수치를 확인할 수 없습니다.

## Solution (해결 방안)

Modern Web Guidance의 `forms`, `accessible-error-announcement`, `form-fields-automatically-fit-contents`, `ime-safe-enter-submit`, `scrollability-affordance-hints`, `tabs`, `accessibility` 가이드를 적용합니다. 상호 배타 칩 선택지를 `<fieldset>`+`<legend>`+`<input type="radio">`(`label:has(:checked)`)로 전환하고, `useId()`·고유 `key`·`field-sizing: content`·IME 안전 `<form>`·`:user-invalid` 동기화·가로 스크롤 페이드 힌트를 도입합니다.

동시에 `타임라인` / `통계` 탭을 상태 보존형 `tabpanel`(`hidden="until-found"` + `beforematch` + 방향키 로빙 포커스 + 고대비 밑줄)으로 완성하고, 통계 차트에서 `title` 전용 툴팁 의존을 제거해 터치·키보드·스크린리더에서 모든 세부 수치를 탐색할 수 있게 합니다.

## User Stories (사용자 스토리)

1. As an `Editor`, I want mutually exclusive `Entry` choices (sleep type, breastfeeding side, diaper type, and custom select/boolean chips) to use native radio groups (`<fieldset>` + `<legend>` + `<input type="radio">`) while keeping the 1-tap chip appearance, so that keyboard arrow navigation and assistive-technology semantics work naturally.
2. As an `Editor`, I want the memo field to auto-grow (`field-sizing: content`), numeric/email fields to provide appropriate `inputMode` and disable identifier autocorrect, form validation feedback to appear only after interaction (`:user-invalid` synced with `aria-invalid`), and inline `System Admin` `display_name` editing to support IME-safe `Enter` submission, so that mobile and Korean input feel effortless.
3. As an `Editor`, I want the horizontal-scrolling quick-action bar to show progressive edge fade hints when more `Activity Type`s exist off-screen, so that scrollable actions are immediately discoverable.
4. As a `Member`, I want the `타임라인` / `통계` tabs to support Left/Right/Home/End keyboard navigation, high-contrast active underline indicators, and hidden-panel state preservation (`hidden="until-found"` + `beforematch`), so that switching tabs keeps my statistics date window intact without redundant API fetches.
5. As a `Member`, I want 24-hour routine blocks and stacked sleep/formula/diaper charts to expose their breakdowns without relying on mouse-only `title` attributes, so that mobile touch, keyboard, and screen-reader users can read every detail.

## Implementation Decisions (구현 결정사항)

- **참조 용어**: 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `System Admin`, `Tracker`, `Activity Type`, `Entry`).
- **표준 폼 컨트롤 및 입력 UX**:
  - 2~5개 상호 배타 선택지(수면 `밤잠`/`낮잠`, 수유 `좌`/`우`, 기저귀 `소변`/`대변`/`혼합`, 커스텀 `select` 칩 및 `boolean` `예`/`아니오`)는 `<fieldset>` + `<legend>` + `<input type="radio">`로 구성하고 `label:has(:checked)`로 기존 칩 시각 스타일을 유지합니다(기존 통합 테스트의 역할 검증도 `radio` 기준으로 함께 갱신).
  - 폼 컨트롤 ID는 React `useId()`로 인스턴스별 고유 ID를 생성하고, 커스텀 `Activity Type` 필드 빌더의 동적 목록 `key`는 배열 인덱스 대신 안정적인 필드 키(`field.key` 또는 고유 식별자)를 사용합니다.
  - 메모 `<textarea>`에는 `field-sizing: content`, `width: 100%`, `min-block-size: 2lh`, `max-block-size: 8lh`, `resize: vertical`을 적용합니다(미지원 브라우저는 고정 높이와 스크롤로 자연 저하).
  - 분유량(`ml`)·이유식 양(`g`)·체온(`℃`) 입력에는 각각 `inputMode="numeric"` / `inputMode="decimal"`을, 화이트리스트 이메일 입력에는 `autoComplete="email"`, `autoCorrect="off"`, `autoCapitalize="none"`, `spellCheck={false}`를 부여합니다.
  - `System Admin` 호칭 인라인 수정은 `<form>`으로 감싸 `Enter` 제출 및 `Esc` 취소를 지원하며, 커스텀 `keydown` `Enter` 핸들러를 사용할 경우 `event.isComposing || event.keyCode === 229` 가드로 한글 IME 조합 중 오제출을 방지합니다.
  - 폼 유효성 스타일링은 `:invalid` 대신 `:user-invalid`를 사용하고, `blur`/`change`/`input`/`invalid` 시점에 `aria-invalid`와 `aria-describedby` 에러 메시지 연결을 동기화합니다(미지원 브라우저는 `WeakMap` 기반 `.user-invalid-fallback`으로 보완).
- **가로 스크롤 어포던스 힌트**:
  - 빠른 기록 바에 `scroll-snap-type: inline proximity`와 `@property`(`--fade-start`, `--fade-end`) + `mask` + `animation-timeline: scroll(self inline)` 기반 양끝 페이드 힌트를 적용하며, `!CSS.supports('animation-timeline', 'scroll()')` 환경에서는 첫/마지막 항목 `IntersectionObserver` 폴백으로 동일 힌트를 제공합니다.
- **상태 보존 탭 인터페이스 (`tabs`)**:
  - `tablist`와 각 `role="tabpanel"`을 `aria-labelledby`로 연결하고(탭 버튼의 불필요한 `aria-controls` 제거), 선택이 포커스를 따르는 패턴으로 `ArrowLeft`/`ArrowRight`/`Home`/`End` 키보드 이동과 로빙 `tabIndex`(`0` / `-1`)를 구현합니다.
  - 선택된 탭 표시는 배경색 단독 구분이 아닌 `::after` `border-block-end` 밑줄을 `[aria-selected="true"]`에 연결해 고대비 모드에서도 유지되도록 합니다.
  - 비활성 `tabpanel`은 언마운트하지 않고 `hidden="until-found"`(브라우저 미지원 시 일반 `hidden`으로 안전 저하)와 `beforematch` 이벤트 동기화로 상태를 보존하며, 배경·패딩·테두리는 패널 내부 래퍼 요소에 배치합니다.
- **터치·키보드 친화적 통계 차트**:
  - 일별 수면 추이(밤잠/낮잠 시간) 및 기저귀 추이 막대의 수치를 `title` 속성에만 두지 않고 가시적 요약 텍스트 또는 접근 가능한 목록/보조 텍스트로 노출합니다.
  - 24시간 일과 블록 스트립은 마우스 호버 `title` 대신 키보드 포커스·터치 선택으로 세부 시간/활동 라벨을 확인할 수 있는 인터랙티브 블록 또는 접근 가능한 일과 목록/요약을 함께 제공합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 DOM 구현이 아닌 `Member`/`Editor`의 키보드 탐색, 라디오 선택/제출, IME 안전 제출, 유효성 ARIA 동기화, 탭 상태 유지, 차트 수치 접근성을 외부 관찰 동작으로 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend App UI & DOM Integration Boundary (Vitest + React Testing Library rendering <App /> with mocked fetch / EventSource / clipboard)`: Catches radio-group selection & keyboard navigation, `useId` uniqueness, dynamic custom-field delete stability, IME `isComposing` Enter guard on inline edit, `:user-invalid`/`aria-invalid` sync, tab `ArrowLeft`/`ArrowRight` roving focus & `StatsDashboard` period preservation across tab switches without refetch, and touch/keyboard/AT-readable chart details without `title`-only reliance / Misses real browser CSS `mask` scroll-timeline animation, `field-sizing: content` pixel height, and native find-in-page `beforematch` scrolling.
- **참고 패턴**: 기존 `BabycareLogging.test.tsx`, `CustomActivityTypes.test.tsx`, `StatsAndRightSummary.test.tsx`, `App.test.tsx` 통합 테스트 패턴을 확장합니다.

## Out of Scope (범위 제외 사항)

- 테마 토글·다크 모드 토큰·네이티브 `<dialog>`/`[popover]` 전환 (`v1-05-theme-and-native-overlays`에서 구현)
- 백엔드 IANA 시간대(`ZoneInfo`)·`Temporal`/`Intl` 날짜/기간 처리 및 백그라운드 절전 (`v1-07-timezone-temporal-and-perf`에서 구현)

## Further Notes (기타 참고사항)

- 모달/시트 마크업 충돌을 피하기 위해 `v1-05-theme-and-native-overlays` 완료 후 순차 실행하는 것을 권장합니다.
