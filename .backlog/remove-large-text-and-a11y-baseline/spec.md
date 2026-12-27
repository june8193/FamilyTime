# Spec: 큰글씨 모드 삭제 및 접근성·타이포그래피·IME 기본선 정비 (`remove-large-text-and-a11y-baseline`)

## Problem Statement (문제 정의)

1. 앱 내부 `큰 글씨 모드` 토글이 `Tracker` 쉘에서 10개 하위 뷰로 불필요한 상태 전달과 조건부 폰트 크기 분기를 유발하고 있으나, 이미 문서 레벨에서 OS 텍스트 스케일 메타 태그(`meta[name="text-scale"]`)를 선언하고 있어 이중 관리 부담만 남아 있습니다.
2. 한국어 입력창 3곳에서 IME 조합 중 `Enter` 키가 조기 제출되어 iOS/데스크톱 Safari에서 글자가 잘리거나 중복 입력되는 기능 버그가 발생합니다.
3. 동적 오류 배너 5곳에 `role="alert"`가, 옵션/프리셋 추가 입력창 2곳에 접근성 `<label>`이 빠져 있어 스크린리더 사용자가 오류와 입력 목적을 놓칩니다.
4. Warm Paper 테마의 주요 CTA 버튼(다크 모드 2.96:1, 라이트 모드 4.23:1), 위험 확인 버튼(다크 모드 2.70:1), 라이트 모드 보조 텍스트(3.68~4.31:1), 스크롤바 썸(1.74~2.82:1)이 WCAG 1.4.3 / 1.4.11 대비 기준에 미달하며, 63곳의 고정 `px` 폰트 크기(`text-[10px]` / `text-[11px]`)가 OS 글꼴 확대 설정을 무시합니다.

## Solution (해결 방안)

1. `큰 글씨 모드` 상태·저장 키·설정 스위치·전용 CSS 스케일 변수·이중 폰트 분기 및 폐기 테스트를 완전히 삭제하고, OS 글꼴 확대와 iOS 입력 포커스 자동 줌 방지 규칙은 안전하게 유지합니다.
2. 한국어 텍스트 입력 3곳의 `Enter` 처리에 Safari 안전 IME 조합 가드(`isComposing || keyCode === 229`)를 추가하고, 동적 오류 배너의 `role="alert"`와 미라벨 입력창의 접근성 `<label>`을 보강합니다.
3. WCAG 기준을 충족하는 버튼 전경색·보조 텍스트·스크롤바 대비 토큰을 적용하고, 63곳의 고정 `px` 폰트 크기를 `rem` 기반 유틸리티로 전환합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want OS text-scale settings to apply uniformly across the entire app without maintaining a separate in-app Large Text Mode toggle, so that text scaling behaves consistently and screens stay simpler.
2. As a Korean-typing `Member` on iOS/desktop Safari, I want pressing `Enter` while composing Hangul characters never to submit prematurely, so that presets, options, and activity names are entered cleanly.
3. As a screen-reader `Member`, I want dynamic form error banners announced immediately (`role="alert"`) and every text input labeled programmatically, so that errors and inputs are accessible.
4. As a `Member` using light or dark mode, I want primary CTAs, destructive confirmation buttons, muted metadata text, and scrollbars to meet WCAG contrast standards, so that labels remain clearly legible in every lighting condition.

## Implementation Decisions (구현 결정사항)

- **큰글씨 모드 완전 삭제**:
  - `localStorage` 저장 키, 앱 설정 일반 섹션의 `큰 글씨 모드` 토글 UI, 전용 CSS 변수(`--ft-text-scale`) 및 `[data-large-text]` 셀렉터, 10개 하위 뷰로 이어지는 `largeTextMode` prop drilling과 삼항 폰트 분기, 관련 테스트 전용 검증을 모두 제거합니다.
  - 기존 브라우저에 남아 있을 수 있는 고아 `localStorage` 키는 읽지 않으면 무해하므로 별도 마이그레이션 코드를 두지 않습니다.
  - **필수 유지 항목**: iOS Safari 입력 포커스 자동 확대 방지(`font-size: max(1rem, 1em)`), `meta[name="text-scale"]`, 그리고 `min-w-0`/`flex-wrap`/`break-words` 줄바꿈 방어 클래스.
- **IME 안전 제출 & 접근성 보강**:
  - 한국어 입력창 `Enter` 핸들러 3곳에 `nativeEvent.isComposing || nativeEvent.keyCode === 229` 가드를 추가합니다(`GEMINI.md` 브라우저 지원 정책에 따른 Safari WebKit 대응).
  - 동적 오류 `<p>` 배너 5곳에 `role="alert"`를 부여하고, `placeholder`만 있던 추가 입력창 2곳에 명시적 `<label>`(필요 시 시각 숨김)을 연결합니다.
- **WCAG 대비비 토큰 & `rem` 타이포그래피**:
  - 주요 CTA(`--ft-accent` 위 전경색) 및 위험 확인 버튼(`--ft-danger-text` 위 전경색) 전용 전경색 토큰을 도입하거나 명도를 조정해 일반 텍스트 대비 `>= 4.5:1`을 만족시킵니다.
  - 라이트 모드 보조 텍스트(`--ft-text-muted`)는 캔버스/서브틀/뮤티드 배경 위 `>= 4.5:1`, 라이트/다크 `scrollbar-color` 썸 대비는 `>= 3:1`을 만족시킵니다.
  - 컴포넌트 전역의 고정 `px` 폰트 유틸리티(`text-[10px]`, `text-[11px]`)를 `rem` 기반 유틸리티(`.ft-text-2xs`, `.ft-text-xs`, `text-xs`)로 치환합니다.

## Testing Decisions (테스트 결정사항)

- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend A11y, Typography & Settings Integration Seam (Vitest + React Testing Library + typecheck + lint + Vite build)`: Catches 큰글씨 모드 토글/상태/prop 완전 제거, 한국어 입력 IME 조합 중 `Enter` 조기 제출 차단(`isComposing` 및 `keyCode === 229`), 동적 오류 배너 `role="alert"` 및 입력창 접근성 레이블 연결, 대비 토큰 정합성 및 고정 `px` 폰트(`text-[10px]`/`text-[11px]`) 잔존 0건 / Misses 실기기 iOS Dynamic Type 픽셀 렌더링 및 실제 스크린리더 음성 발화 타이밍.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 앱 설정, 활동 관리, 프리셋/다중 선택 칩, 엔트리 상세/생성/타이머 시트 테스트.

## Out of Scope (범위 제외 사항)

- 활동 수정 모달 저장 버튼 상단 고정 및 하단 `ft-safe-bottom` 여백 제거(별도 UI 개선 단계)
- 사각형·알약 버튼 디자인 리프레시(별도 UI 개선 단계)
- 토스트 폴리필 경합 수정 및 `SortableList` 뷰 트랜지션 변경

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책을 준수합니다.
- 본 피처는 Wave 2(편집 시트 통합)·Wave 3(운동 오늘 실행 모듈 심화)보다 먼저 `master`에 통합되어 이후 리팩토링의 `largeTextMode` 충돌을 제거합니다.
