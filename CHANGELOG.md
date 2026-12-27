# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/lang/ko/).

## [3.11.0] - 2026-12-27

### Added
- **운동 활동 부위 필터링, 루틴 인라인 피커 및 사용법 안내 진입점 개선** ([상세 스펙](.backlog/done/workout-muscle-group-filtering-and-guide-entry/spec.md))
  - 공용 `Muscle Group` 필터 모델(`muscleGroupFilter.ts`)과 칩 바(`MuscleGroupFilterBar`)를 도입해 `전체 N`·부위별 `이름 N`·`미지정 N`(1건 이상일 때만 표시) 필터링과 부위 삭제·0건 시 자동 `'all'` 정규화를 제공(부위 0개 또는 비운동 카테고리에서는 미노출)
  - 운동 `Tracker` 설정 `활동 관리` 탭의 `운동 부위 관리`를 부위 1개 이상일 때 기본 접힘 1줄 요약 바(`부위 편집` 토글)로 축소하고, `Activity Type` 목록에 부위 필터 칩·이름 검색(숨김 포함, AND 조건, 결과 0건 시 `필터 초기화`) 및 선택 부위 기반 `+ 새 활동 추가` 자동 선택을 추가
  - `Workout Routine` 추가·수정 모달(일반 운동·기록 측정 공통)의 `+ 활동 추가`를 부위 필터 칩·이름 검색 기반 인라인 피커(`WorkoutActivityPicker`, 탭 즉시 연속 추가, 기포함 항목 `✓`)로 전환하고, 배치된 개별 활동 행을 활동명·부위 배지 + `변경` 교체 피커(현재 부위 기본 선택, 선택 시 자동 닫힘 및 `goal_per_side` 자격 재평가)로 단순화
  - 운동 `Tracker` 설정 `입력 프리셋` 탭 상단에 활성 `Activity Type` 기준 공용 `Muscle Group` 필터 칩 바(검색창 제외)를 적용해 필터 상태에서도 프리셋 추가·삭제·순서변경을 지원
  - 로그인 후 앱 내 `/guide` 진입점으로 데스크톱 좌측 사이드바 `앱` 섹션(`앱 설정` 아래 `사용법 안내`)과 모바일 `앱 설정` 뷰 상단 헤더 우측(`사용법`) 링크를 추가(모바일 `기록` 등 타 뷰 헤더 및 기존 푸터 링크 유지)

## [3.10.0] - 2026-12-27

### Added
- **비로그인 공개 가족 안내 페이지(`/guide`) 구축 및 최신 UI 스크린샷 적용** ([상세 스펙 1](.backlog/done/family-guide-page/spec.md), [상세 스펙 2](.backlog/done/guide-latest-ui-screenshots/spec.md))
  - Vite 멀티 엔트리 빌드로 메인 SPA와 분리된 `/guide` 정적 페이지를 추가하고, FastAPI 비인증 서빙(`X-Robots-Tag: noindex, nofollow`, `Cache-Control: no-cache`), 정적 `og:*` 메타 태그·`1200×630` PNG OG 이미지, `/robots.txt` 및 로그인 화면·앱 정보 진입 링크를 제공
  - Warm Paper 라이트/다크 톤으로 1분 시작(iPhone Safari / Android Chrome 홈 화면 추가 및 카톡 인앱 브라우저 탈출 안내), 핵심 사용법 5개 탭(육아·식단/수면·운동·실시간 타이머·AI 연동 클립보드/MCP), 편의 기능 4종, FAQ 7개 아코디언, 플로팅 `↑ TOP` 버튼을 구현
  - 격리된 더미 데이터(`우리 아이`, `엄마`, `아빠`, 실명·이메일·실기록 0건) 환경에서 최신 개편 UI 5개 화면의 라이트·다크 WebP 스크린샷 10장(`780×1688`)을 캡처해 `<picture>` + `prefers-color-scheme: dark` 자동 전환 및 지연 로딩으로 교체
- **바텀시트·폼 모달 상단 고정 저장 헤더** ([상세 스펙](.backlog/done/modal-sticky-save-header/spec.md))
  - `BottomSheetDialog`를 고정 헤더(`shrink-0`)와 독립 스크롤 본문(`min-h-0 flex-1 overflow-y-auto`)으로 분리하고 모달 내부 불필요한 `ft-safe-bottom` 여백을 제거
  - 공용 `BottomSheetActionHeader`·`BottomSheetErrorAlert`·`useScrollableError`를 도입해 `Entry` 상세 수정·신규 기록·`Active Timer` 보정 및 형제 폼 모달(`WorkoutRoutineModal`, `RoutineRuleModal`)을 `[취소 | 제목 | 저장]` 상단 고정 헤더(`form` 속성 연동)로 통일하고, 중복 `닫기`/`취소` 제거·하단 `삭제`/이력 분리·오류 발생 시 본문 최상단 자동 스크롤을 적용
- **모바일 UI 버튼·알약 리프레시 및 상용 모바일 위계 정립** ([상세 스펙](.backlog/done/mobile-ui-button-pill-refresh/spec.md))
  - 전역 `@media (pointer: coarse)` 44px 강제 범위를 좁히고 `.ft-touch-target` 유틸리티로 컴팩트 시각 크기(`28~34px`)와 `44×44px` 터치 영역을 분리했으며, 5단계 컨트롤 위계(`layoutStyles.ts`), Underline 서브탭(`subtabStyles.ts`), WCAG 대비를 충족하는 `--ft-timer-btn-fg`·`--ft-warn-fg` 토큰을 도입
  - 모바일 헤더에 `Tracker` 이름 + 무테 `Category` 배지(`육아`/`운동`/`식단/수면`/`일반`)를 병기하고, `QuickActionBar`를 `48×48` 아이콘 타일 + 우상단 2글자 배지(`권장`/`완료`/`초과`/`제한`) 일직선 정렬로 개편했으며, `Notice`·경과 Metric Strip·`Routine Rule` 가이드·`Active Timer`·`Entry` 타임라인·`Workout Routine` 카드·요약 카드·칩·시간 스텝퍼·설정/관리 화면의 중첩 테두리·알약·그림자·한글 `uppercase`를 정리
  - 테마 전환 UI를 iOS 스타일 연속 Segmented Control(`ThemeToggle`)로 전환
- **스킵 링크·헤딩/모달 접근성 및 CSS·ES2023 점진적 향상** ([상세 스펙](.backlog/done/modern-web-a11y-and-css-polish/spec.md))
  - 최상단 `본문으로 건너뛰기` 스킵 링크(`#main-content`)와 `.visually-hidden:where(:not(:focus-within, :active))` 포커스 노출, 모든 주 뷰 단일 `<h1>`, 모든 모달 `<dialog>` `<h1>` 통일 및 5개 파괴적 확인 다이얼로그의 안전 `취소` 버튼 `autofocus`를 일관 적용
  - `@supports not (scrollbar-color: auto)` 구형 WebKit 스크롤바 폴백, Top Layer `<dialog>`/`[popover]` `transition-behavior: allow-discrete` + `@starting-style` 진입·퇴장 전환(모션 축소 비활성화), `@media (forced-colors: active)` 선택 칩 `Highlight` 강조를 추가하고 잔여 복사 정렬 3곳을 ES2023 `toSorted()`로 전환

### Changed
- **앱 내 `큰 글씨 모드` 제거 및 WCAG 대비·`rem` 타이포그래피 기본선 정비** ([상세 스펙](.backlog/done/remove-large-text-and-a11y-baseline/spec.md))
  - 이중 관리되던 앱 내 `큰 글씨 모드` 토글·CSS 스케일 변수·하위 뷰 prop 분기를 삭제해 OS 텍스트 스케일(`meta[name="text-scale"]`)로 일원화하고(iOS 입력 자동 줌 방지 규칙 유지), 주요 CTA/위험 버튼/보조 텍스트/스크롤바의 WCAG 대비 보강 및 전역 고정 `px` 폰트(`text-[10px]`/`text-[11px]`)의 `rem` 전환을 완료
- **프론트엔드·백엔드 핵심 도메인 모듈 아키텍처 심화 리팩토링**
  - `Entry` 신규·상세·`Active Timer` 편집 시트의 공통 수명주기 및 `effectiveTimes` 초 단위 직렬화를 `EntryEditorSheet` 코어로 통합 ([상세 스펙](.backlog/done/entry-editor-sheet-unification/spec.md))
  - `Entry` 시작·종료 시각 상대 증감·클램핑·역전 방지·연계 안내 수명주기를 `useEntryTimeRange` 단일 모듈로 통합 ([상세 스펙](.backlog/done/entry-time-range-field/spec.md))
  - 운동 루틴 오늘 실행 규칙·부위 대기 `localStorage` 영속화·완료 접힘 상태를 `useWorkoutTodaySession`으로 심화하고 `GLOSSARY.md`에 운동 도메인 용어를 추가 ([상세 스펙](.backlog/done/workout-today-session-deepening/spec.md))
  - 백엔드 운동 통계·AI 복사 집계를 단일 패스로 통합하고 `Category`별 AI 복사 디스패치를 단일 표로 단순화 ([상세 스펙](.backlog/done/workout-stats-single-pass/spec.md))
  - 얕은 재수출/극소 헬퍼 모듈 2개를 소유 모듈로 흡수하고 백엔드·프론트엔드 간 `Activity Type` 및 운동 루틴 핵심 규칙 교차 계약 테스트를 추가 ([상세 스펙](.backlog/done/shallow-reexports-and-activity-contract/spec.md))

### Fixed
- **토스트 Popover 안정화 및 순서 변경(`SortableList`) 인터랙션 보강** ([상세 스펙](.backlog/done/modern-web-interactive-polish/spec.md))
  - Popover 미지원 환경에서 `@oddbird/popover-polyfill` 비동기 로드 완료 시 대기 중인 첫 토스트를 자동 재표시하고, `openModalRegistry`·`NativeDialog` 연동으로 모달 오픈 중 토스트를 타이머 보류 상태로 큐잉했다가 닫힘 시 플러시하며 수동 닫기/실행 취소 후 포커스를 복원
  - `SortableList`를 요소 범위 `startViewTransition` 전용(문서 전체 폴백 제거, `.ready.catch()` 방어, 스크롤 클리핑, 모션 축소)으로 전환하고, 드래그 중 드롭 마커 + `pointerup` 1회 커밋, `lostpointercapture` 안전 복구, 키보드 이동 후 `scrollIntoView` 및 500ms 디바운스 포커스를 적용
- **한국어 IME 조합 중 조기 제출 및 접근성 결함 수정** ([상세 스펙](.backlog/done/remove-large-text-and-a11y-baseline/spec.md)): 입력창 `Enter` 핸들러에 `isComposing || keyCode === 229` 가드 추가, 동적 오류 배너 `role="alert"` 및 미라벨 입력창 `<label>` 보강
- **로컬 날짜 키 불일치 및 서버 기본 활성화 날짜 기준 수정** ([상세 스펙](.backlog/done/local-date-and-server-tz/spec.md)): 프론트엔드 로컬 달력 날짜 키 계산을 `localDateKey` 단일 모듈(`Temporal` 우선 + `Date` 폴백)로 통합하고, 백엔드 운동 루틴 기본 활성화 날짜를 `resolve_tz` 기준으로 일치화

## [3.9.0] - 2026-12-25

### Added
- **운동(`workout`) 오늘의 운동 UI/UX 개선 — 2단 반응형 레이아웃, 인라인 실시간 타이머 및 완료 항목·루틴 간략 접기** ([상세 스펙](.backlog/done/workout-today-ux-improvements/spec.md))
  - 직접 활동 행과 부위 하위 활동 행에서 상태 배지·액션 버튼을 묶던 통합 `shrink-0` 래퍼를 제거하고, 액션 버튼이 2개 이상인 항목은 1단(종목명·메모·상태 배지·목표 수치) + 진행률 바 + 2단(전용 우측 정렬 `flex-wrap` 액션 바)으로 분리해 좁은 모바일 화면(`360px`, `44px` 터치 타겟)의 버튼 이탈을 해소(단일 버튼 항목은 컴팩트 1줄 유지)
  - 루틴 직접 항목과 부위 하위 활동 행에 실행 중인 `Active Timer`를 연결해 기존 정적 `진행 중` 배지·`타이머 보기` 버튼 대신 1초 단위 실시간 경과시간(좌/우 포함 예: `좌 00:23`, 탭 시 `ActiveTimerSheet` 오픈)과 직접 `종료` 버튼(`overdue` 시 보정 시트 분기, `pendingEntryIds` 비활성화, `Viewer` 역할 종료 버튼 숨김)을 인라인 제공
  - 목표 달성 일반·`goal_per_side`·부위 항목 및 당일 측정 완료 PR 항목을 원래 순서에서 1줄 요약(`✓ 종목명 · 달성 수치`)으로 접고, 전 항목이 완료된 일반·PR 루틴 카드를 1줄 헤더(`✓ 루틴명 · 목표 달성 N/N` / `측정 완료 N/N`, `오늘 해제`는 펼쳤을 때 노출)로 접도록 개선(개별 탭 펼침·재접기, 추가 기록 후 자동 재접기, `목표 없음` 항목 비접힘 및 `Active Timer` 실행 중 자동 펼침 불변식 적용)

## [3.8.0] - 2026-12-25

### Added
- **운동 타이머 0초 시작, 좌/우 각각 목표 및 듀얼 원탭 시작** ([상세 스펙](.backlog/done/workout-timer-precision-and-side-goals/spec.md))
  - 기록 모달의 `타이머 시작`이 분 단위 `시작 시각` 입력값의 초 절사(`:00`) 영향을 받지 않고 항상 클릭 시점(`0분 00초`)으로 `Active Timer`를 시작하도록 개선하고, `Active Timer` 보정 시트·`Entry` 상세 모달에서 수정하지 않은 `시작 시각`/`종료 시각`의 원본 초를 보존하며 유효 시각 기준으로 `소요 시간`을 표시
  - 타임라인 및 상세 모달의 소요 시간 포맷을 확장해 1분 미만은 초 단위(`30초`), 1분 이상 10분 미만은 분+초(`1분 30초`, 정분은 `3분`), 10분 이상은 분 반올림(`12분`, `1시간 20분`)으로 표기
  - `0035_workout_routine_item_goal_per_side` 마이그레이션으로 일반 운동 루틴의 `side` 지원 개별 활동에 `좌/우 각각 목표(goal_per_side)` 옵션을 추가(부적합 대상 `422` 검증 포함)하여 양쪽 모두 목표를 채워야 달성 처리하고, `오늘의 운동` 카드에 `50% + 50%` 상한 합산 진행바와 좌/우 진행 현황(`각 N초` 등)을 표시
  - `오늘의 운동` 루틴 카드·부위 하위 활동 행의 타이머 지원 항목에 `▶ 좌`·`▶ 우` 듀얼 원탭 시작(`side` 미지원 종목은 `▶ 시작`, 미완료/반대편 방향 스마트 강조 및 제한 규칙 확인 포함)과 진행 중 상단 `Active Timer` 배너로 스크롤 이동하는 `타이머 보기` 버튼을 추가(`Viewer` 권한 비노출)
- **식단/수면(`diet`) 트래커 일과 규칙 활성화 및 하루 고정 시간대 대상 세부 필터** ([상세 스펙](.backlog/done/diet-routine-rules/spec.md))
  - 카테고리별 `경과 요약` 지원(`babycare`, `general`)과 `일과 규칙` 지원(`babycare`, `general`, `diet`)을 분리하여 `diet` 트래커에서 `경과 요약 배너`·설정은 숨김을 유지하면서 설정 `일과 규칙` 탭, 홈 `오늘 식단/수면 요약 바` 아래 `일과 가이드`(`+ 임시 가이드`, `규칙 설정`), `빠른 기록` 규칙 상태 배지 및 제한 규칙 확인 모달을 활성화
  - `하루 고정 시간대(daily_window)` 규칙에서 기존 `target_activity_filters` JSON 컬럼을 활용해 대상 `Activity Type`의 세부 속성 필터(`select`, `multi_select`, `text`)를 지원(`POST`/`PATCH`·MCP 공통 교차 검증 및 정규화, 2단계 편집 모달 UI, 목록 요약 `대상: 수면(낮잠)` 표기, 무효 커스텀 옵션 자동 정리 안내)
  - `daily_window` 세부 필터 기반의 정밀 평가를 적용해 필터 일치 기록·`Active Timer`일 때만 권장 규칙 자동 완료/억제 및 제한 규칙 확인 모달 경고를 표시(`수면(낮잠)` 차단 시 `수면(밤잠)` 허용 등)

## [3.7.0] - 2026-12-25

### Added
- **활동 시각 상대 증감 스텝퍼 및 타이머 소요 시간 조절** ([상세 스펙](.backlog/done/activity-time-presets/spec.md))
  - 전 카테고리(`babycare`, `diet`, `workout`, `general`)의 신규 기록·상세 수정 모달, 진행 중 `Active Timer` 보정 시트, 기록 측정(`BenchmarkEntryFields`) 모달의 시작 시각에 6버튼 상대 증감 스텝퍼(`-1H`, `-10분`, `-1분`, `+1분`, `+10분`, `+1H`)와 `지금` 버튼(`StartTimeField`)을 추가
  - 타이머 지원 활동(`supports_timer === true`)의 종료 시각 영역(`EndTimeField`)에 `지금` 버튼과 6버튼 `소요 시간 조절` 스텝퍼(`-30`, `-5`, `-1`, `+1`, `+5`, `+30`분)를 추가(빈 종료 시각에서 `+` 클릭 시 `started_at + delta` 자동 채움, `Active Timer` 시트에서는 `삭제` 버튼 비노출 유지)
  - 분 단위 현재 시각 상한 보정(`+` 버튼), `ended_at >= started_at` 시간 역전 방지, `sleep_type`/`meal_type` 자동 제안 연동 유지, `Viewer` 읽기 전용 버튼 비노출 및 360px+ 모바일/`largeTextMode` 1열 스택 레이아웃을 적용
- **운동(`workout`) 좌/우 방향·시간(초) 템플릿 및 초 목표 지원** ([상세 스펙](.backlog/done/workout-side-and-duration-seconds/spec.md))
  - 운동 커스텀 `Activity Type`의 `template_fields`에 `좌/우 방향(side)`과 `시간(초)(duration_seconds)` 옵션을 추가하고 예약 키 충돌 검증(`422`), `duration_seconds` 프리셋 칩 및 `benchmark` 기록 하위 호환을 지원
  - `side` 활성 활동의 새 기록 모달 및 `오늘의 운동` 원탭 즉시 기록(`⚡`)에서 직전 방향의 반대편(`좌` ↔ `우`)을 자동 추천·전환(`copy_previous_entry` 활성 시에도 `side`는 반대편으로 토글)
  - 일반 운동 루틴 목표 유형에 `시간(초)(seconds)`을 추가하고 `seconds`·`minutes` 목표 모두 초 단위 합산으로 정확도를 개선(`duration_seconds` 우선, 완료 `Active Timer` 경과 초, `duration_minutes * 60` 순으로 이중 집계 방지)하며, `오늘의 운동` 루틴 카드·부위 하위 활동 행에 목표 단위 연동 좌/우 현황 배지를 표시
  - 운동 통계 및 `AI 운동 복사`(진행 중 `Active Timer` 포함)에 `좌측`/`우측` 표기와 `30초`/`1분 30초` 포맷을 반영하고 활동별 소요 시간 합계에 `duration_seconds`를 이중 집계 없이 통합

### Fixed
- **GitHub Actions 배포 워크플로우 작업 디렉토리 수정**: `.github/workflows/deploy.yml`의 `working-directory`를 `/Users/jun/Desktop/localrepo/family-time`으로 갱신

## [3.6.0] - 2026-12-25

### Added
- **식단(`diet`) 트래커 카테고리 `식단/수면` 확대** ([상세 스펙](.backlog/done/expand-diet-sleep-category/spec.md))
  - 내부 `Category` 코드(`diet`)는 유지하면서 UI 표시명·배지·선택기 및 `GLOSSARY.md` 용어를 `식단/수면`으로 전환하고, `0034_seed_diet_sleep_and_default_window` 마이그레이션으로 `diet`용 built-in `sleep` `Activity Type` 시드 및 기본 밤잠 기준 시간대(`21:00`~`06:00`)를 적용(기존 사용자 커스텀 시간대 및 `babycare` 기본값 `18:00`~`05:00` 유지, 트래커 설정에서 편집·기본값 복원 지원)
  - 홈 상단 요약 바와 데스크톱 우측 요약 카드를 `오늘 식사·간식`, `오늘 수면`, `이번 주 음주` 3타일 구성으로 확장하고 AI 복사 버튼 라벨을 `AI 식단/수면 복사`로 갱신
  - `diet` 통계 API·대시보드에 자정(`00:00`) 분할 수면 집계, `식단/수면 캘린더` 수면 인디케이터·선택 날짜 수면 항목, `일평균 수면`(평균 취침·기상 시각) KPI 및 `일별 수면시간 추이` 밤잠/낮잠 누적 바 차트(`SleepStackedBars`)를 추가
  - `diet` AI 복사(HTTP API 및 MCP)를 `식단/수면 일지` 형식으로 통합하여 총/밤잠/낮잠 수면 요약과 자정 분할 완료 수면·진행 중 `Active Timer` 타임라인을 식사·간식·음주와 시간순으로 출력
- **임시 일과 가이드, 규칙 1회 해제·복원 및 MCP 조작 지원** ([상세 스펙](.backlog/done/temp-routine-guide-mcp/spec.md))
  - `0032_routine_rule_dismissed_at`·`0033_routine_rule_expires_at` 마이그레이션으로 `RoutineRule`에 1회 해제 시각(`dismissed_at`)과 만료 시각(`expires_at`)을 추가하고, 공통 서비스 계층(`backend/app/routine_rules/service.py`)으로 REST·MCP 검증 및 SSE(`routine_rules_updated`) 발행을 통합
  - 현재 발동 사이클의 규칙 1회 해제·복원 API(`POST .../dismiss`, `POST .../restore`)와 규칙 유형별 자동 복귀, 가이드 카드·빠른 기록 배지·제한 확인 모달 억제 및 하단 접힌 영역(다음 규칙·이번 회차 해제됨·활성시간대 외 대기 중) 표시를 추가
  - `temporary_guide`(임시 안내) 규칙 유형과 기록 탭 헤더 `+ 임시 가이드` 빠른 추가 모달(만료 프리셋 지원), 만료 규칙의 기록 탭 자동 숨김 및 30개 상한 제외, 설정 화면 `임시`/`만료됨` 배지·만료 갱신 재사용 및 만료 규칙 일괄 정리 API(`DELETE .../routine-rules/expired`)를 추가
  - FamilyTime MCP 서버(`backend/app/mcp/tools_routine_rules.py`)에 임시 가이드 생성·수정·삭제 및 규칙 1회 해제·복원 도구를 추가(정규 영구 규칙 `expires_at IS NULL` 수정·삭제 차단, `Owner`/`Editor` RBAC 및 `routine_rules_updated` SSE 실시간 반영)

### Fixed
- **병합된 Alembic 마이그레이션 체인 정렬**: `expand_diet_tracker_categories`와 `temp_routine_guide_mcp` 머지 시 발생한 `0032` 이중 헤드를 해소하기 위해 `0032_seed_diet_sleep_and_default_window`를 `0034_seed_diet_sleep_and_default_window`(`down_revision = "0033_routine_rule_expires_at"`)로 재정렬

## [3.5.0] - 2026-12-23

### Added
- **전체 MCP 도구 파라미터 설명(`description`) 추가**: `backend/app/mcp/`의 9개 MCP 도구(`context.py`, `tools_trackers.py`, `tools_entries.py`, `tools_logs.py`) 모든 입력 파라미터에 `Field(description=...)` 메타데이터를 추가하고, `test_mcp_all_tool_parameters_have_descriptions` 단위 테스트로 누락 여부를 검증

## [3.4.1] - 2026-12-23

### Changed
- **GitHub Actions 배포 워크플로우 Tailscale 의존성 제거**: `.github/workflows/deploy.yml`의 `Reload PM2 & Verify Health` 단계에서 `tailscale funnel status` 확인을 제거하고, 관련 운영 테스트(`test_ops_config_and_release_skill.py`) 및 MCP 서버 주석을 함께 정리
- **런타임 로그 설정 파일 Git 무시 처리**: `.gitignore`에 `data/logging_config.json`을 추가하여 런타임 생성 설정 파일이 미추적 파일로 남지 않도록 보완

## [3.4.0] - 2026-12-23

### Added
- **운동(`workout`) 부위별 세트 목표 및 부위 관리** ([상세 스펙](.backlog/done/muscle-group-set-targets/spec.md))
  - `0029_workout_muscle_groups`·`0030_workout_routine_item_muscle_group` Alembic 마이그레이션으로 트래커별 `WorkoutMuscleGroup` 테이블, 기본 7종 시드(`가슴`, `등`, `하체`, `어깨`, `팔`, `코어`, `유산소`), `activity_types.muscle_group_id` 및 `workout_routine_items.muscle_group_id` 추가
  - 운동 부위 CRUD·순서 변경 API 및 설정 UI(`TrackerMuscleGroupsSection`), 운동 `Activity Type` 단일 부위 지정 및 삭제 시 `SET NULL`/루틴 항목 정리 불변식 지원
  - 일반 운동(`regular`) 루틴에서 특정 활동과 운동 부위 목표(기본 `sets`) 혼용 지원(`activity_type_id` / `muscle_group_id` XOR 검증) 및 루틴 모달 개편
  - `오늘의 운동` 부위 목표 카드(디폴트 빈 상태 `0 / N세트` + `+ 활동 추가` 인라인 피커, 0세트 대기 `localStorage` 유지/제거, 1세트 이상 기록 시 DB 합산 전환) 추가
  - 운동 통계 응답(`by_muscle_group`)·`WorkoutStatsSection` 부위별 세트 분포 시각화 및 `AI 운동 복사` 부위 표기·부위별 세트 합계 통합
- **식단(`diet`) 음주 주종 다중 선택 및 트래커별 자유 관리** ([상세 스펙](.backlog/done/diet-tracker-alcohol-options/spec.md))
  - `0031_tracker_activity_core_field_options` Alembic 마이그레이션(`tracker_activity_overrides.core_field_options`) 및 `multi_select` 필드 타입(`MultiSelectChipField`) 추가
  - 음주(`alcohol`) `drink_type`을 다중 선택 칩으로 전환하고 기록 모달 내 인라인 주종 추가·삭제, 설정 화면(`활동 유형 관리`) 주종 편집 및 `기본 주종 복원` 지원(레거시 단일 문자열 `drink_type` 및 삭제된 과거 주종 하위 호환 유지)
  - 루틴 규칙에서 트래커별 현재 주종 목록 기반 필터 검증 및 OR 교집합 매칭 지원

### Removed
- **음주(`alcohol`) 세부 색상(`subtype_colors`) 및 식단 통계 주종별 분포(`drink_types`) 제거** ([상세 스펙](.backlog/done/diet-tracker-alcohol-options/spec.md))
  - 음주 활동의 `subtype_colors` 및 추천 서브타입 색상 프리셋을 제거하고 대표색 1개만 사용하도록 단순화
  - 식단 통계 응답·`DietStatsSection`의 `주종별 분포`(`drink_types`) 집계·차트와 `AI 식단 복사` 상단 요약의 `- 주종: ...` 줄을 제거(개별 음주 Entry 불릿의 주종 표기는 유지)

## [3.3.0] - 2026-12-21

### Added
- **전 카테고리 AI 복사(HTTP API · MCP) 진행 중 타이머(`Active Timer`) 포함** ([상세 스펙](.backlog/done/ai-copy-active-timer-and-workout-elapsed/spec.md))
  - `babycare` · `workout` · `diet` · `general` 전 카테고리의 AI 복사 생성 시 조회 기간(`[window_start, window_end)`)과 겹치는 진행 중 `Active Timer`(`ended_at IS NULL`)를 함께 조회해 반영하고, MCP `get_tracker_ai_copy` 도구에도 동일하게 적용
  - `## 요약` 섹션의 기존 집계 합계는 완료된 `Entry` 기준을 유지하면서 하단에 별도 `진행 중` 항목(시작 시각 및 경과 시간)을 표시하고, 일별 타임라인에 `HH:MM ~ 진행 중` 형식으로 시간순 출력(자정 걸침 `sleep` 분할 및 과거 `custom` 미겹침 구간 제외 포함)
- **운동(`workout`) 루틴 카드 · 종목 행 마지막 세트 경과 시간 배지 추가** ([상세 스펙](.backlog/done/ai-copy-active-timer-and-workout-elapsed/spec.md))
  - `오늘의 운동`에서 오늘 기록이 있는 일반 운동 및 기록 측정(`benchmark`) 루틴 카드 헤더(`마지막 세트 N분 전` / `방금 전` / `진행 중`)와 각 운동 종목 행(`N분 전` / `방금 전` / `진행 중`)에 `ended_at ?? started_at` 기준 1분 단위 경과 시간 배지 표시(오늘 기록이 없는 항목·과거 기록은 미노출)
  - 빠른 기록(`⚡`) 및 `+ 기록`/`+ 측정` 저장 직후 즉시 `방금 전`으로 갱신하고, 화면이 열려 있는 동안 60초 주기로 자동 갱신

## [3.2.0] - 2026-12-21

### Added
- **FamilyTime 원격 MCP 서버(`/mcp`) OAuth 2.1 표준 인증 및 정적 API Key 병행 지원** ([상세 스펙](.backlog/done/mcp-oauth-2-1/spec.md))
  - `0028_oauth_2_1_tables` Alembic 마이그레이션(`oauth_clients`, `oauth_authorization_codes`, `oauth_grants`, `oauth_tokens`)과 OAuth 2.1 Discovery 메타데이터(`GET /.well-known/oauth-protected-resource`, `GET /.well-known/oauth-authorization-server`), `/mcp` 미인증(`401`) `WWW-Authenticate` 챌린지 헤더 및 `PUBLIC_BASE_URL`·`OAUTH_DCR_TTL_HOURS` 환경 설정 추가
  - IP rate-limit 및 미사용 클라이언트 자동 정리가 적용된 RFC 7591 동적 클라이언트 등록(`POST /oauth/register`)과 `System Admin` 전용 사전 등록 클라이언트 관리 API(`/api/admin/oauth-clients`, 1회성 `client_secret` 발급) 병행 지원
  - PKCE `S256`·`redirect_uri` 정확 일치·RFC 8707 `resource` 검증과 안전한 내부 `next` 로그인 복귀(Google OAuth 및 `DEV_AUTH_BYPASS` 호환)·CSRF 보호 권한 동의 화면을 갖춘 `GET/POST /oauth/authorize` 인가 흐름 구현
  - `POST /oauth/token`(`authorization_code`·`refresh_token`, 1시간 Access Token / 180일 슬라이딩 Refresh Token Rotation 및 재사용 탐지 시 grant 전체 즉시 폐기), `POST /oauth/revoke`(RFC 7009) 및 `/mcp` 정적 API Key(`ft_...`)·OAuth Access Token 병행 인증(실시간 권한 상속, REST `/api/...` 차단) 구현
  - 본인/관리자 OAuth 연결 관리 API(`/api/oauth-connections`, `/api/admin/oauth-connections`)와 앱 설정 UI(`화면 · 계정` 탭 본인 OAuth 연결 목록·해제, `가족 계정` 탭 `System Admin` 사전 등록 클라이언트 발급·삭제 및 전체 구성원 OAuth 연결 조회·강제 해제) 추가

## [3.1.0] - 2026-12-21

### Added
- **운동(`workout`) 루틴 카드 명시적 기록 버튼 및 원탭 즉시 기록** ([상세 스펙](.backlog/done/workout-routine-set-counting-and-quick-log/spec.md))
  - `오늘의 운동` 루틴 카드 각 항목에 명시적 `+ 기록` 버튼(기록 측정 루틴은 `+ 측정`)을 추가하고, `Viewer` 역할에서는 비활성화되도록 처리
  - `Owner`/`Editor`가 타이머 없는 일반 운동 루틴에서 직전 기록(`prefill.latest_by_activity`)을 보유한 경우 직전 값 레이블(`⚡ {reps}회` → `⚡ {N}세트` → `⚡ 직전 기록`)의 원탭 즉시 저장 버튼을 노출
  - 원탭 시 모달 없이 직전 `details`(`memo: null`)로 즉시 `Entry`를 생성하며, 저장 중 중복 탭 방지·완료 토스트·루틴 세트 수(`+1세트`)·진행률 바·타임라인 즉시 갱신 지원

### Changed
- **횟수(`reps`) 기반 단건 운동 기록의 1세트 집계 일관화** ([상세 스펙](.backlog/done/workout-routine-set-counting-and-quick-log/spec.md))
  - `details.sets` 배열이 없는 단건 `reps` 운동 `Entry`를 루틴 `세트(sets)` 목표 진행률(`+1세트`), 백엔드 운동 통계(`total_sets`, 일별/주별/활동별 세트 수), `AI 운동 복사`에서 1세트로 집계
  - `sets`·`reps`가 모두 없는 메모/유산소 전용 `Entry`와 `기록 측정(benchmark)` `Entry`는 0세트로 유지

## [3.0.0] - 2026-12-21

### Changed
- **운동(`workout`) 커스텀 활동 중심 통계 · 오늘 요약 · AI 복사 개편** ([상세 스펙](.backlog/done/remove-default-workout-categories/spec.md))
  - `workout` 통계 집계의 `strength` 분기를 제거하고 비-`benchmark` 커스텀 운동 `Entry`의 `details.sets`에서 `total_sets`·`total_volume_kg`를 범용 집계하도록 변경
  - `오늘 운동 요약` 카드를 커스텀 활동 중심 3타일(`오늘 기록` 건수, `활동 유형` 종수, `오늘 세트` 또는 소요 시간)로 재구성하고, `AI 운동 복사` 요약을 `운동 일수(주간 빈도) · 총 기록 · 활동별 요약(횟수·세트·볼륨·시간) · 기록 측정` 중심으로 개편
  - `workout` 경과 요약 배너 기본 키에서 `strength`·`cardio`를 제거해 `['__workout__']`로 정리
- **식단(`diet`) 경과 요약 및 통계 · 오늘 요약에서 `수분` 제거**
  - `diet` 경과 요약 배너 기본 키를 `['__meal__', 'snack', 'alcohol']`로 조정하고, 오늘 요약 바·통계 대시보드·`AI 식단 복사`를 식사·간식·음주·칼로리 중심으로 정리

### Removed
- **운동(`workout`) 기본 활동 유형 3종(`strength`, `cardio`, `mobility`) 및 전용 통계 필드 제거** ([상세 스펙](.backlog/done/remove-default-workout-categories/spec.md))
  - `0027_remove_workout_builtin_types` Alembic 마이그레이션으로 3종 기본 `Activity Type` 및 참조 레코드(`entries`, `entry_field_presets`, `workout_routine_items`, `tracker_activity_overrides`, `tracker_activity_color_overrides`, `routine_rules`)를 하드 삭제하고, `기록 측정(benchmark)` 및 `입력 프리셋` 기능은 유지
  - `workout` 통계 응답 스키마에서 3종 전용 필드(`total_cardio_*`, `total_mobility_*`, 일별 `cardio_*`/`mobility_minutes`, `cardio_summary`, `body_parts`) 제거
- **식단(`diet`) 기본 활동 유형 `수분(water)` 및 관련 레코드·지표 제거**
  - `0026_remove_diet_water_builtin_activity_type` Alembic 마이그레이션으로 `water` 기본 `Activity Type` 및 관련 레코드(`entries`, `entry_field_presets`, `tracker_activity_color_overrides`, `tracker_activity_overrides`, `routine_rules`, `trackers.elapsed_summary_keys` 내 `water` 키)를 하드 삭제하고, `diet` 통계 응답의 수분 지표(`total_water_ml` 등) 제거

## [2.5.0] - 2026-12-20

### Added
- **운동(`workout`) 커스텀 활동 템플릿 및 2계층 운동 루틴(`일반 운동` · `기록 측정`) 도입** ([상세 스펙](.backlog/done/workout-and-diet-redesign/spec.md))
  - 커스텀 운동 활동 유형에서 기본 템플릿 필드(`세트(중량/횟수)`, `횟수`, `메모`) ON/OFF, 추가 커스텀 필드, 홈 `바로 기록` 단독 노출(`standalone`) 설정을 지원(`0024_workout_activity_templates` Alembic 마이그레이션)하고, 상세 기록 모달 열기 시 직전 입력값을 자동 프리필하도록 구현
  - `일반 운동(regular)`(활동별 일일 목표 `없음`/`횟수`/`세트`/`시간(분)`/`건수(완료)`)과 `기록 측정(benchmark)`(측정 단위 `회`/`kg`/`초`/`분`/`km`/`m`) 루틴 CRUD 및 오늘 활성화/해제 API(`0025_workout_routines` Alembic 마이그레이션)와 트래커 설정 내 `운동 루틴` 관리 섹션 추가
- **운동 · 식단 `요약·통계` 주간/월간 캘린더 및 선택 날짜 내역 조회 추가** ([상세 스펙](.backlog/done/workout-and-diet-redesign/spec.md))
  - 운동 `요약·통계` 최상단에 주간/월간 캘린더(`StatsCalendarPanel`)와 선택 날짜 운동 내역을 배치하고, 하단에 기간 요약(운동 일수·연속 달성·총 기록·활동별 요약), 기존 내장 `benchmark`와 `기록 측정` 루틴 기록을 통합 집계한 `종목별 기록 측정(PR)` 카드, `AI 운동 복사` 제공
  - 식단 `요약·통계` 상단에도 주간/월간 캘린더(식사·수분·음주 표시) 및 선택 날짜 식단 내역을 추가하고 기존 음주·수분·식사 통계 지표 유지

### Changed
- **운동 · 식단 홈 화면 및 카테고리별 설정 격리 개편** ([상세 스펙](.backlog/done/workout-and-diet-redesign/spec.md))
  - `workout` 및 `diet` 카테고리에서 육아용 `경과 요약 배너`·`일과 가이드` 및 관련 설정 탭(`경과 요약`·`일과 규칙`)을 숨김 처리
  - 운동 홈을 대기 루틴 활성화 칩, 단독 운동 바로 기록 버튼, 오늘 활성화된 루틴 카드를 한곳에 모은 통합 `오늘의 운동` 섹션과 `타임라인`으로 재설계
  - 식단 홈을 `오늘 식단 요약 바(식사·수분·음주)` + `빠른 기록` + `타임라인` 구조로 단순화

## [2.4.0] - 2026-12-20

### Added
- **FamilyTime 원격 Streamable HTTP MCP 서버(`/mcp`) 및 Member별 API Key 인증 지원** ([상세 스펙](.backlog/done/mcp-support/spec.md))
  - `member_api_keys` 테이블(`0023_member_api_keys` Alembic 마이그레이션)과 본인/관리자 API Key 관리 엔드포인트(`/api/api-keys`, `/api/admin/api-keys`)를 추가하고, 생성 시 1회만 원문(`ft_...`)을 반환하며 기존 REST `/api/...` 경로와는 격리된 `/mcp` 전용 Bearer 인증 및 IP rate-limit을 적용
  - 기존 FastAPI 단일 포트 앱에 Streamable HTTP `/mcp` 엔드포인트를 마운트(SPA fallback 제외)하고, Read-Only MCP 툴 9종(4개 카테고리 공통 트래커·활동·공지·루틴·기록·타이머·통계·AI Copy 조회 6종 및 `System Admin` 전용 구조화 로그·미확인 에러 요약·PM2 로그 tail 조회 3종) 제공
  - 앱 설정 `화면 · 계정` 탭에 본인 API Key 발급(`mcp_config.json` 복사용 스니펫 포함)·`last_used_at` 조회·폐기 섹션을 추가하고, `System Admin` 전용 `가족 계정` 탭에 전체 구성원 API Key 조회 및 강제 폐기 기능 구현
- **운동 트래커 `기록 측정(benchmark)` 활동 유형, PR 통계 및 `일일 목표(daily_goal)` 루틴 가이드 추가** ([상세 스펙](.backlog/done/workout-routine-guide-tracker/spec.md))
  - `workout` 카테고리에 단발성 기본 활동 유형 `기록 측정`(`benchmark`, `0021_seed_workout_benchmark_activity_type` 마이그레이션)과 프리셋 입력 흐름을 추가하고, 조회 기간과 무관하게 전체 누적 기준 종목·단위별 최고 기록(PR)·최근 측정값·직전 대비 변화량을 집계하는 `종목별 기록 측정(PR)` 카드 및 AI 복사 포맷 구현
  - `일과 규칙`에 텍스트 세부 필드 필터(`exercise_name` 등)와 `daily_goal` 유형(`0022_routine_rule_daily_goal` 마이그레이션, `sets`/`entries` 목표 단위)을 추가하고, 홈 `일과 가이드`에서 `Owner`/`Editor`의 원탭 오늘 활성화/해제(SSE 동기화 및 로컬 자정 자동 해제)와 진행률·`완료` 배지 전환 지원
  - 활성 트래커 및 화면(설정·법적 고지 등)에 맞춰 브라우저 탭 제목(`document.title`)을 `FamilyTime - {Tracker Name}` 형식으로 동기화

## [2.3.0] - 2026-12-20

### Added
- **식단(`diet`) 트래커 카테고리 및 전용 기록·통계·AI 복사 추가** ([상세 스펙](.backlog/done/diet-tracker-category/spec.md))
  - `babycare` · `workout` · `general`에 이은 4번째 공식 카테고리 `diet`(`식단`)을 도입하고, 단발성(`supports_timer = false`) 기본 활동 유형 4종(`meal` 식사, `snack` 간식, `water` 수분, `alcohol` 음주) 시드(`0020_seed_diet_builtin_activity_types` Alembic 마이그레이션) 및 `details` 스키마 검증·프리셋 지원 추가
  - `식사` 기록 시 타임스탬프 기반 `meal_type`(`아침`/`점심`/`저녁`/`야식`) 자동 제안, `수분` 기록 시 직전 섭취량(`water_last_amount_ml`) 자동 채움, 선택적 `calories_kcal` 입력 제공
  - `diet` 전용 경과 요약 배너 기본 항목(`__meal__`, `water`, `alcohol` → `마지막 식사` · `마지막 수분` · `마지막 음주`) 및 `오늘 요약` 카드(오늘 식사·간식 건수, 수분 `ml`, 이번 주 음주 일수 및 칼로리 조건부 보조 표시) 구현
  - `요약·통계` 대시보드 및 `AI 식단 복사`에 음주 일수 기준 이번 주/이번 달·주별·최근 6개월 월별 음주 빈도 추이, 주종별·식사 구분별 분포, 일별 식사·간식·수분·칼로리 집계 추가

## [2.2.0] - 2026-12-20

### Added
- **트래커별 기본 활동 설정 확장, 이전 기록 복사 및 타이머·타임라인 표시 개선** ([상세 스펙](.backlog/done/activity-settings-and-timer-display/spec.md))
  - 트래커별 기본 활동 오버라이드(`tracker_activity_overrides`, Alembic `0018` 마이그레이션)를 도입해 전역 기본 활동을 변경하지 않고도 트래커 단위로 이름·타이머 지원·활성화(숨김/표시)·대표/세부 색상·추가 커스텀 필드를 수정할 수 있도록 구현(핵심 기본 필드는 삭제 불가 보호)하고, AI 복사 마크다운에도 변경된 활동명과 추가 필드 값이 반영되도록 보완
  - 활동별 `추가 시 이전 기록 복사(copy_previous_entry)` 옵션을 추가해 새 `Entry` 생성, `Active Timer` 시작 또는 입력 모달 열기 시 해당 트래커의 가장 최근 비삭제 `Entry` 상세(`details`)와 메모(`memo`)를 자동 복사
  - 진행 중 `Active Timer` 경과 시간을 1시간 미만/이상 구분 없이 한국어 단위(`0분 45초`, `18분 17초`, `1시간 05분 12초`)로 통일하고, 타임라인에 `HH:mm ~ 진행 중` 텍스트와 강조된 `진행 중` 배지 추가
- **연속 사용일 제한 일과 규칙(`consecutive_days`) 및 제한 규칙 공통 확인 경고** ([상세 스펙](.backlog/done/consecutive-day-limit-rules/spec.md))
  - 최대 연속 사용 일수(`max_consecutive_days`)와 필요 휴약 일수(`rest_days`)를 설정할 수 있는 `consecutive_days` 규칙(Alembic `0019` 마이그레이션, `intent="restricted"` 전용)과 장기 이력 조회 API(`GET /api/trackers/{tracker_id}/routine-rules/history`)를 추가해 타임라인 페이지네이션 밖 과거 기록까지 반영한 연속 사용·휴약 상태(`일과 가이드` 및 `제한` 배지) 평가 지원
  - 모든 `restricted` 상태 일과 규칙(`elapsed_interval`, `daily_window`, `count_interval`, `consecutive_days`)에 공통으로 동작하는 제한 규칙 확인 경고 모달(`RestrictedRuleConfirmModal`)을 도입해 제한 대상 기록·타이머 시작 시 명시적 확인 후 저장 가능

### Changed
- **트래커 설정 `활동 관리` UI 단일 통합 목록 개편** ([상세 스펙](.backlog/done/activity-settings-and-timer-display/spec.md))
  - 분리되어 있던 기본 활동 색상 설정과 커스텀 활동 유형 관리를 단일 통합 아코디언 목록(`ActivityManagementSection`)으로 통합하고, 상단 `+ 새 활동 추가` 접이식 폼 및 색상 추천·초기화 제공

## [2.1.0] - 2026-12-20

### Added
- **전 카테고리 경과 요약 배너 확장 및 DB 설정 공유** ([상세 스펙](.backlog/done/general-tracker-elapsed-summary/spec.md))
  - `babycare` 전용이던 경과 요약 배너를 `workout`·`general` 트래커까지 확장하고, 카테고리별 합성 항목(`__meal__` · `__workout__` · `__any__`) 및 기본 항목 정책(`general` 활성 활동 유형 0개 시 자동 숨김) 적용
  - 배너 표시 항목 설정을 기기별 `localStorage`에서 서버 DB(`trackers.elapsed_summary_keys`, Alembic `0017` 마이그레이션)와 `PATCH /api/trackers/{tracker_id}/elapsed-summary-settings`로 이관해 가족 구성원 간 공유하고(`Owner`/`Editor` 편집, `Viewer` 읽기 전용), 홈 모달 및 `트래커 설정 > 활동 관리`에서 항목 편집·숨김(`[]`)·기본값 복원(`null`) 지원
- **기록(`Entry`) 작성자·수정자 표시 및 상세 모달 기록 이력** ([상세 스펙](.backlog/done/entry-editor-and-history/spec.md))
  - 타임라인에서 초기 작성자와 최종 수정자가 다른 모든 `Entry`에 두 구성원 뱃지를 나란히(`[작성자] [수정자]`) 표시하고 접근성 레이블 제공
  - `EntryDetailModal` 상단 요약을 간결하게 유지하면서 편집 폼 하단에 `기록 이력` 섹션을 추가해 작성(이름·시각) 및 실제 수정 시 최종 수정(이름·시각) 표시(`Viewer` 읽기 전용 모드 포함)

### Changed
- **모바일 상단 헤더 UI 정비**
  - 모바일 상단 헤더에 `safe-area-inset-top` 여백(`.ft-mobile-top-header`)과 반투명 블러 배경을 적용하고, 트래커 선택기·`+ 공지` 버튼을 필(pill) 형태로 정리
  - 중복되던 모바일 헤더 내 멤버 팝오버 트리거를 제거하고 월령 표기를 트래커 선택기 외부로 분리해 상단 레이아웃 간소화

### Fixed
- **변경 없는 기록·타이머 저장(no-op `PATCH`) 시 수정자·수정시각 덮어쓰기 방지** ([상세 스펙](.backlog/done/entry-editor-and-history/spec.md))
  - 백엔드 `Entry` 및 `Active Timer` 수정 경로에 no-op 가드를 도입해 실제 필드 변경이 없는 저장 요청에서는 `updated_by`와 `updated_at`을 유지
- **일일 자동 백업 조기 기상(early wakeup) 시 중복 백업 생성 방지**
  - `daily_backup_loop`가 목표 시각(`compute_next_backup_target`) 도달 전까지 남은 시간을 재대기하고 백업 완료 후 `max(target, now)` 기준으로 다음 목표 시각을 계산하도록 수정해 같은 날 중복 백업 파일이 생성되는 문제 해결

## [2.0.0] - 2026-12-19

### Added
- **트래커 카테고리 체계(`babycare` · `workout` · `general`) 도입** ([상세 스펙](.backlog/done/tracker-categories-and-workout/spec.md))
  - 트래커 생성 시 `육아(babycare)` · `운동(workout)` · `일반(general)` 카테고리를 선택하고, 사이드바 및 전환 목록에서 카테고리 배지/아이콘과 함께 트래커를 한눈에 구분·전환할 수 있도록 구현
- **운동(`workout`) 트래커 전용 기록·통계 및 AI 일지 복사** ([상세 스펙](.backlog/done/tracker-categories-and-workout/spec.md))
  - 기본 활동 유형 3종(`근력 운동`, `유산소`, `스트레칭/회복`, 모두 타이머 지원) 시드 및 동적 세트(`weight_kg`, `reps`) 입력·복제·삭제와 백엔드 스키마 검증(`sets` 배열, 맨몸 운동 0/빈 값 허용) 추가
  - 타임라인 세트·볼륨 요약 표시 및 `요약·통계` 대시보드(주간 운동 빈도, 기간별 총 세트·총 볼륨, 부위별 분포, 유산소 시간·거리·칼로리 요약)와 운동 일지 Markdown AI 복사 제공
- **일반(`general`) 트래커 통계 대시보드 및 AI 복사** ([상세 스펙](.backlog/done/tracker-categories-and-workout/spec.md))
  - 기본 활동 유형 없이 사용자가 자유롭게 커스텀 활동 유형을 구성할 수 있으며, 활동 유형별 기록 횟수·총 추적 시간·주간 기록 일수 대시보드와 범용 Markdown AI 복사 제공

### Changed
- **`Tracker` 중심 구조 개편 및 카테고리별 설정·위젯 격리** ([상세 스펙](.backlog/done/tracker-categories-and-workout/spec.md))
  - `Subject` 없이 `카테고리 → 이름 (+ babycare 선택 시 생년월일) → 가족 공유` 순으로 트래커를 생성하도록 `CreateTrackerModal` 및 사이드바/상단 크롬 개편
  - `birth_date`를 `trackers`로 이관하고(`0015` Alembic 마이그레이션으로 기존 `subjects.birth_date` 무손실 이관), `birth_date`·밤잠 시간대·육아 경과 배너가 `babycare` 카테고리에만 노출되도록 격리

### Removed
- **`Subject` 엔티티 및 `/api/subjects` API 제거** ([상세 스펙](.backlog/done/tracker-categories-and-workout/spec.md))
  - `subjects` 테이블, `trackers.subject_id` 컬럼 및 `/api/subjects` 엔드포인트를 제거하고 `GET/POST/PATCH /api/trackers` 중심으로 API 계약 통합

## [1.9.1] - 2026-12-19

### Fixed
- **백엔드 테스트 로깅 경로 격리 및 배포 테스트 게이트 실패 수정**
  - `backend/tests/conftest.py`에 `autouse` 픽스처(`_isolate_runtime_logging`)를 추가해 pytest 실행 시 기본 `LOG_DIR`과 `LOGGING_CONFIG_PATH`가 저장소 `data/` 대신 `tmp_path`로 격리되도록 수정
  - `backend/tests/test_logging_pipeline.py`에 명시적 `logging_config_path` 격리 및 회귀 테스트를 추가해, 운영 서버에 `data/logging_config.json`이 존재할 때 배포 중 `test_logging_pipeline.py`가 실패하거나 운영 `app.log`에 테스트 로그가 섞이는 문제를 방지

## [1.9.0] - 2026-12-19

### Added
- **일과 안내 카드 시간 범위·규칙 조건 표기**
  - `elapsed_interval` 일과 안내 카드 및 예정 안내에서 단순 경과 시간 대신 권장·제한 시작~종료 시간 범위(`HH:MM ~ HH:MM` / `HH:MM부터`, `어제`·`내일`·`M/D` 상대 날짜 포함)와 기준 활동 대비 시간 조건(`N~M 후`, `N 이후`)을 표시하도록 개선
- **권장 일과 규칙 대상 활동 완료 시 안내 자동 해제**
  - 대상 활동을 별도 지정한 `recommended` 의도의 `daily_window`·`elapsed_interval` 규칙에서 현재 시간대 또는 기준 활동 이후 대상 활동이 기록되면 권장 안내를 자동 해제(`daily_window`는 다음 예정 상태로 전환)하도록 동기화

### Changed
- **일과 규칙 모달 대상 활동 UI 문구 정비**
  - `RoutineRuleModal`의 별도 대상 지정 옵션을 `대상 활동 따로 지정`으로 변경하고, 권장 규칙에서 대상 활동 기록 시 안내가 자동 해제됨을 설명하는 안내 문구를 추가

## [1.8.0] - 2026-12-19

### Added
- **활동 기록·타임라인 0ms 낙관적 반응 및 키셋 커서 무한스크롤** ([상세 스펙](.backlog/done/entry-timeline-responsiveness/spec.md))
  - 기록 바의 즉시 기록·타이머 시작, 타이머 배너 종료, `Entry` 삭제·복구에 0ms 낙관적 UI 반영과 실패 롤백·`409` 충돌 복구를 적용하고, 동기화 중 임시 항목 보호 및 동일 `Activity Type` 타이머 중복 시작 방지 가드를 추가
  - `GET /api/trackers/{tracker_id}/entries`에 `(started_at, id)` 기반 불투명 키셋 커서 페이지네이션(`limit` 기본 50건·상한 100건, `next_cursor`, `has_more`)과 타임라인 하단 `IntersectionObserver` 자동 무한스크롤(오류 시 `다시 시도` 버튼 포함)을 도입
- **모바일·태블릿 Edge-to-Edge 플랫 레이아웃 및 컨텍스트 기반 모바일 크롬** ([상세 스펙](.backlog/done/mobile-layout-overhaul/spec.md))
  - `1024px` 미만 화면에서 `기록`, `요약·통계`, `트래커 설정`, `앱 설정` 뷰를 얇은 구분선(Divider) 기반 플랫 섹션으로 전환하고(`요약·통계` 4칸 핵심 지표 타일 및 `>= 1024px` 데스크톱 카드 프레임 유지), 컨텍스트별 상단 헤더(`앱 설정` 내 Tracker 선택기 생략, `기록` 내 Subject·월령·`+ 공지` 통합) 및 하단 내비게이션 활성 캡슐(Pill) 인디케이터를 적용

### Changed
- **SSE 발신자 에코 필터링 및 모달·시트 스토어 단일 패치** ([상세 스펙](.backlog/done/entry-timeline-responsiveness/spec.md))
  - 모든 `Entry`·`Active Timer` 변경 요청의 `X-Client-Id` 헤더와 SSE `tracker_updated` 이벤트의 `origin_client_id`로 본인 탭 에코를 무시하고, 타인 기기 변경 시에만 최신 1페이지 `Entry`·`Active Timer`·프리필을 경량 동기화
  - `EntryDetailModal` 및 `ActiveTimerSheet`의 수정·종료·취소를 `TrackerLiveStore` 액션으로 통합해 서버 1회 응답 확인 후 타임라인을 직접 패치하고 불필요한 전체 스냅샷 재조회를 제거
- **`가족 계정`·`시스템 로그` 온디맨드 접기 및 액션 압축** ([상세 스펙](.backlog/done/mobile-layout-overhaul/spec.md))
  - `가족 계정`에서 `구성원 추가` 폼을 `+ 구성원 추가` 토글 뒤로 접고 Member별 관리 액션을 행 우측 `⋯` 메뉴로 수납
  - `시스템 로그` 필터를 한 줄 가로 스크롤 칩 바로 압축하고 `로그 보관 설정`을 기본 접힘 상태로 전환(`is_fallback === true` 경로 폴백 경고 시 자동 펼침 및 경고 배너 즉시 노출)

### Fixed
- **모바일 서브탭 폭 축소·겹침 및 화이트리스트 세로 줄바꿈 수정** ([상세 스펙](.backlog/done/mobile-layout-overhaul/spec.md))
  - 전역 터치 타겟(`24px` / `pointer: coarse` `44px`) CSS 규칙을 `@layer base`로 격리하고 `앱 설정`·`트래커 설정` 서브탭을 자연 폭 가로 스크롤 Pill 칩 스트립으로 전환해 탭 라벨·미확인 오류 배지 겹침을 해소
  - `가족 계정` Member 행 및 섹션 헤더·배너의 `flex-wrap` + `min-w-0 flex-1` 폭 축소 충돌을 교정해 좁은 모바일 화면에서도 1글자 세로 줄바꿈과 배지 겹침이 발생하지 않도록 수정

## [1.7.0] - 2026-12-19

### Added
- **목욕 세부 구분(`물목욕`·`거품목욕`) 및 횟수 누적 일과 규칙(`count_interval`)** ([상세 스펙](.backlog/done/bath-type-and-count-rules/spec.md))
  - `목욕`(`bath`) `Activity Type`에 필수 `bath_type`(`물목욕`/`거품목욕`)을 추가하고, 퀵 액션 1탭 시 기본값 `물목욕`으로 즉시 기록하며 상세 모달 편집·세부 색상 커스터마이징·기존 빈 기록(`목욕 완료`) 하위 호환 및 AI 일과 복사 표기를 지원
  - `routine_rules` 마이그레이션(`0012`)으로 `target_activity_filters`·`target_count`(1~99)을 도입하고, 기준 활동 N회 누적 시 대상 활동 권장/제한·초과 강조·대상 활동 기록 시 자동 리셋·실시간 미리보기·진행률(`N/M회`) 안내를 제공
- **타임라인 일과 원클릭 복사 및 카테고리별 AI 일과 요약** ([상세 스펙](.backlog/done/timeline-routine-copy/spec.md))
  - 타임라인 헤더 우측에 스플릿 버튼(`일과 복사` + `기간`)을 추가해 모든 `Category`와 `Tracker Role`(`Viewer` 포함)에서 `최근 24시간` 일과를 `ClipboardItem` Promise 우선 경로(+ `writeText` 및 모달 자동 폴백)로 즉시 복사 가능
  - 비-육아 `Category` `Tracker`에서도 총 기록 수·활동 유형별 횟수 및 총 소요 시간을 집계하는 `## 요약` 마크다운 포맷을 지원
- **트래커별 밤잠 기준 시간대 커스터마이징**
  - `trackers` 마이그레이션(`0013`) 및 `PATCH /api/trackers/{id}/sleep-settings` API·`트래커 설정 > 활동 관리` UI를 추가해 기본 `18:00 ~ 05:00` 외에 트래커별 밤잠 시간대를 설정하고 수면 타이머 시작 및 시작 시각 변경 시 자동 분류에 반영
- **모바일 PWA 자동·수동 업데이트 감지 및 캐시 정책 정비** ([상세 스펙](.backlog/done/pwa-auto-update/spec.md))
  - FastAPI SPA 정적 서빙에서 `index.html`·`version.json`·`manifest.webmanifest`는 `Cache-Control: no-cache`, `/assets/*`는 `immutable` 장기 캐시로 분리하고 빌드마다 고유 `buildId`를 포함한 `version.json`을 생성
  - 앱 복귀(`visibilitychange`/`pageshow`/`online`) 및 SSE 재연결 시 새 빌드를 감지해 유휴 상태(모달·입력 비활성, `Active Timer` 실행 중 허용)에서는 무한 리로드 쿨다운 가드 하에 자동 새로고침하고, 작업 중이거나 SSE 재연결 시 상단 업데이트 배너·`앱 설정 > 앱 정보` 수동 확인·네비게이션 알림 점을 제공
- **마지막 선택 `Tracker` 기억** ([상세 스펙](.backlog/done/remember-last-selected-tracker/spec.md))
  - `localStorage`에 `Member`별로 마지막 선택한 `Tracker` ID를 저장해 재진입·로그아웃 후 재로그인 시 자동 복원하고, 삭제·권한 회수 시 경고 없이 첫 번째 접근 가능한 `Tracker`로 조용히 폴백

### Fixed
- **비타이머 활동 유형 기록의 소요 시간 잔존 및 검증 오류 수정** ([상세 스펙](.backlog/done/non-timer-entry-duration-removal/spec.md))
  - `supports_timer = False`인 활동 유형의 기록 생성·수정 시 백엔드(`EntryLedger`)에서 항상 `ended_at = started_at`으로 정규화하고, 프론트엔드 상세 모달·타임라인에서 비타이머 기록의 `ended_at` 전송 및 소요 시간 표시를 제거
  - 기동 마이그레이션(`0014`)을 추가해 사전 WAL 백업 후 기존 DB에 잘못 저장된 비타이머 기록의 `ended_at`을 1회 일괄 보정

## [1.6.1] - 2026-12-18

### Changed
- **프론트엔드 `Tracker` 라이브 스토어 및 전송 심 통합** ([상세 스펙](.backlog/done/arch-01-tracker-live-store/spec.md))
  - 도메인 단위 전송 포트(`TrackerTransport`)와 프로덕션 HTTP/SSE·테스트용 인메모리 어댑터를 도입하고, `Tracker` 상태 동기화를 단일 `TrackerLiveStore`로 통합
  - SSE 이벤트 유형(`tracker_updated`, `routine_rules_updated`, `notices_updated`)별 선택적 재조회와 `visibilitychange`/`online` 복귀 시 전체 스냅샷 재동기화를 적용해 `Tracker` 설정 하위 화면에서도 공지·일과 규칙 변경이 실시간 반영되도록 개선
  - UI 토스트 타이머 상태를 독립 컨트롤러로 분리하고 얇은 HTTP 패스스루 모듈을 정리
- **프론트엔드 `Activity Type` 카탈로그 및 `Entry` 초안 코덱 통합** ([상세 스펙](.backlog/done/arch-02-frontend-activity-catalog/spec.md))
  - 사전 정의·커스텀 `Activity Type`을 단일 선언형 카탈로그와 균일한 `EntryDraft` 코덱·단일 스키마 기반 필드 렌더러로 통합하고, 프리셋·필터·서브타입 색상·타임라인 요약 메타데이터를 단일 원천에서 파생
- **백엔드 `Activity Type` 명세 및 `Tracker` 조회 모듈 통합** ([상세 스펙](.backlog/done/arch-03-backend-activity-spec/spec.md))
  - `Entry` `details` 검증, `EntryFieldPreset` 값 검증, 일과 규칙 선택 필터, 서브타입 색상 허용 키 및 `Tracker` 범위 `Activity Type` SQL 조회를 단일 명세 모듈로 통합
  - 커스텀 `select` 필드를 가진 `Activity Type`에서도 사전 정의 활동과 동일하게 서브타입별 색상 오버라이드를 설정할 수 있도록 개방
- **백엔드 `Entry` 및 `Active Timer` 원장(Ledger) 모듈 분리** ([상세 스펙](.backlog/done/arch-04-backend-entry-timer-ledger/spec.md))
  - 생성·LWW 부분 수정·포인트 활동 종점 보정·소프트 삭제/복구·타이머 제어·프리필 계산을 단일 원장 모듈로 추출하고, `entries`/`timers` 라우터를 `Tracker Role` 인가·SSE 발행·예외 매핑 전담 어댑터로 축소
- **프론트엔드 `Routine Rule` 도메인 모듈 및 공유 가이드 카드 통합** ([상세 스펙](.backlog/done/arch-05-frontend-routine-rule-domain/spec.md))
  - 일과 규칙 평가·필터 정제·비활성 활동 참조 감지·초안 검증/컴파일·미리보기/가이드 프로젝션을 단일 순수 도메인 모듈로 통합하고, `RoutineGuideCard`를 공유해 `RoutineRuleModal`을 경량화
- **백엔드 `Tracker` 기간 집계 모듈 통합** ([상세 스펙](.backlog/done/arch-06-backend-stats-window-aggregator/spec.md))
  - 기간 검증(`start_date > end_date`, 최대 90일), 자정 걸침 수면 인터벌 클램핑·분할, 10개 육아 지표 누적을 단일 기간 집계 모듈로 통합하고 통계 엔진과 AI 상담 복사 모듈을 얇은 출력 포매터로 전환

### Fixed
- **`Active Timer` 시트 세부 속성 유실 수정** ([상세 스펙](.backlog/done/arch-02-frontend-activity-catalog/spec.md)): `Active Timer` 보정·종료 시 기존에 저장된 `details` 속성이 누락되지 않고 유지되도록 단일 `EntryDraft` 코덱 적용
- **삭제 기록 복구 시 `Active Timer` 충돌(409) 계약 및 오류 노출 일관화** ([상세 스펙](.backlog/done/arch-01-tracker-live-store/spec.md), [원장 스펙](.backlog/done/arch-04-backend-entry-timer-ledger/spec.md)): `restore_entry` 경로에서도 구조화된 한국어 `ACTIVE_TIMER_CONFLICT` 응답을 반환하고, 프론트엔드에서 HTTP 실패를 침묵 처리하지 않고 사용자에게 명확히 안내하도록 수정
- **통계 대시보드와 AI 상담 복사 간 자정·기간 경계 수치 불일치 해소** ([상세 스펙](.backlog/done/arch-06-backend-stats-window-aggregator/spec.md)): `[window_start_utc, window_end_utc)` 반열린 구간 조회와 단일 자정 수면 분할 규칙을 공유해 양쪽 수치가 항상 일치하도록 통일

## [1.6.0] - 2026-12-18

### Added
- **드래그 앤 드랍 기반 순서 변경** ([상세 스펙](.backlog/done/drag-and-drop-reorder/spec.md))
  - 외부 라이브러리 없이 Pointer Events 기반 공통 `SortableList` / `useSortableList` 정렬 프리미티브를 구축해 `QuickOrderModal`, `TrackerNoticesManager`, `TrackerPresetsSection`, `TrackerRoutineRulesSection` 4곳에 일괄 적용
  - 전용 드래그 핸들(`⋮⋮`)을 통한 실시간 자리 이동 피드백, 스크롤 컨테이너 자동 스크롤, 키보드 `ArrowUp`/`ArrowDown` 이동 및 `role="status"` 라이브 리전 안내 지원
  - 기존 `위로`/`아래로`(`↑`/`↓`, `▲`/`▼`) 버튼을 제거하고 `QuickOrderModal`은 드롭 시 즉시 저장, 서버 연동 3곳은 낙관적 UI 업데이트 및 실패 시 롤백 적용
- **일과 가이드 `다음 규칙` 상시 표시 및 매일 시간대·제한 규칙 예정 안내** ([상세 스펙](.backlog/done/routine-guide-next-rules/spec.md))
  - 기존 `다음 권장`을 `다음 규칙`으로 개편하여 활성 카드 유무와 관계없이 예정 규칙이 있으면 항상 표시하고, 요약 바와 펼침 목록에 `권장`/`제한` 배지를 추가
  - 경과 시간(`elapsed_interval`) 제한 규칙과 매일 시간대(`daily_window`) 권장·제한 규칙의 `upcoming` 상태 전이 및 당일(`HH:MM 예정`)·익일(`내일 HH:MM 예정`)·다일(`M/D HH:MM 예정`)·`매일 HH:MM ~ HH:MM` 보조줄 포맷 지원
- **기록 소요 시간 표시**: `EntryTimeline` 시간 범위 옆, `RoutineBlockStrip`, `EntryFieldsSection`(상세 모달)에 시작~종료 기준 소요 시간 표시 추가

### Changed
- **모바일 UI 레이아웃 및 세로 글자 깨짐 전반 개선** ([상세 스펙](.backlog/done/mobile-ui-layout/spec.md))
  - 전역 한국어 어절 줄바꿈(`word-break: keep-all`)·`scroll-padding`·터치 타겟(`44px` checkbox/radio `<label>` 위임 및 24시간 블록·15색 스와치 보호) 규칙 정립
  - `Tracker` 설정 및 앱 설정 하위 탭 바를 1줄 가로 스크롤 + 양끝 페이드 마스크(`@supports` + 공유 JS 폴백 훅) 및 활성 탭 자동 스크롤로 통일
  - 설정 폼·모달·바텀 시트(이유식/투약/시각)의 2열 그리드를 모바일 1열 스택(`sm` 이상 2열)으로, 다중 버튼 관리 행을 모바일 2단 카드로 개선
  - `StatsDashboard` 일별 추이 막대를 단일 DOM 기반 모바일 2줄 스택으로 개편하고, 모바일 헤더·하단 탭바·관리자 패널·토스트 알림의 오버플로우 및 버튼 줄바꿈 방지 적용
- **일과 규칙 추천 프리셋 1클릭 추가 UI 정리** ([상세 스펙](.backlog/done/routine-rule-upcoming-window-and-preset-cleanup/spec.md)): `트래커 설정 > 일과 규칙`에서 미사용 1클릭 추천 프리셋 섹션과 관련 빌더 코드를 제거하고 `규칙 추가` 중심 안내 문구로 정리

### Fixed
- **일과 규칙 `upcoming` 활성 시간대 이탈 가드** ([상세 스펙](.backlog/done/routine-rule-upcoming-window-and-preset-cleanup/spec.md)): `elapsed_interval` 규칙의 계산된 예정 시각(`nextAtMs`)이 설정된 `active_window` 반개구간(`[start, end)`) 밖이면 `inactive`로 처리해 늦은 시간대 불필요한 예정 노출을 차단

## [1.5.0] - 2026-12-18

### Added
- **기본 활동 및 세부 유형별 색상 커스터마이징** ([상세 스펙](.backlog/done/entry-color-customization/spec.md))
  - Warm Paper 팔레트에 3색(`yellow`, `brown`, `pink`)을 추가해 라이트·다크 모드 대응 15색 프리셋으로 확장
  - `tracker_activity_color_overrides` 마이그레이션(`0011`) 및 `Tracker`별 기본 `Activity Type`·세부 유형(`수면` 밤잠·낮잠, `기저귀` 소변·대변·혼합, `모유수유` 좌·우) 색상 오버라이드·초기화 API(`Owner`·`Editor` 허용) 추가
  - `QuickActionBar`, `EntryTimeline`, `ActiveTimerBanner`(초과 경고 상태 제외), `StatsDashboard`·`RoutineBlockStrip`·`TodaySummaryCard` 전반에 커스텀 활동·세부 색상 연동
- **트래커 공지 · 주의사항 (`TrackerNotice`)** ([상세 스펙](.backlog/done/tracker-notices/spec.md))
  - `tracker_notices` 마이그레이션(`0010`), `Tracker`당 최대 20건 공지 CRUD·순서 변경(`reorder`) API(`Owner`·`Editor` 편집, `Viewer` 조회) 및 SSE `notices_updated` 실시간 브로드캐스트 구현
  - 메인 `기록` 화면 상단 컴팩트 공지 박스(기본 펼침, `[주의]`/`[안내]` 배지, 기기별 접기 상태 저장 및 신규·수정 시 자동 펼침, 0건 시 헤더 `+ 공지` 버튼) 추가
  - 기록 화면 관리 모달 및 `트래커 설정 > 공지` 서브탭을 통한 통합 관리 UI 제공
- **일과 규칙 기준 활동 세부 필터** ([상세 스펙](.backlog/done/routine-rule-source-detail-filters/spec.md))
  - `routine_rules.source_activity_filters` 마이그레이션(`0009`) 및 사전 정의(`수면`·`기저귀`·`모유수유`)·커스텀 `select` 필드 교차 검증 추가
  - 각 기준 `Activity Type`의 직전 `Entry` 세부 속성 일치 여부 기반 `elapsed_interval` 평가 및 규칙 추가·편집 모달 2단계 세부 필터 칩 UI·요약 문구 적용

### Changed
- **일과 가이드 경과 기준 보조줄 표기 및 규칙 시간+분 입력 개편** ([상세 스펙](.backlog/done/routine-guide-elapsed-ux/spec.md))
  - 일과 가이드 활성 카드, `다음 권장` 펼침 목록, 규칙 설정 미리보기에 `기준: {활동명}[ 시작| 종료] ({시각})` 보조줄과 로컬 날짜 표기(`HH:MM` / `어제 HH:MM` / `M/D HH:MM`) 적용
  - 일과 규칙 생성·편집 모달의 최소·최대 경과 입력을 총 분 단일 입력에서 `시간` + `분` 2칸 입력으로 개편
- **`트래커 설정 > 활동 관리` 서브탭 통합 및 `Editor` 권한 확장**: 기존 `커스텀 활동` 탭을 `활동 관리`로 개편해 기본·세부 색상 설정과 커스텀 `Activity Type` 관리를 통합하고, `Editor`에게도 커스텀 `Activity Type` 생성·수정·비활성화 권한 부여
- **일과 규칙 `낮잠 깨시`·`밤잠 권장` 프리셋 갱신**: `수면(밤잠)` 및 `수면(낮잠)` 세부 필터를 기본 반영하도록 추천 프리셋 업데이트

## [1.4.0] - 2026-12-18

### Added
- **트래커 일과 규칙 (권장 식사 · 수면 시각 · 간식 제한)** ([상세 스펙](.backlog/done/tracker-routine-rules/spec.md))
  - `routine_rules` 마이그레이션(`0007`), `Tracker`별 최대 30개 규칙 CRUD·순서 변경(`reorder`) API, `Tracker Role` RBAC(`Owner`/`Editor` 편집, `Viewer` 조회) 및 SSE `routine_rules_updated` 실시간 브로드캐스트 구현
  - 경과 시간(`elapsed_interval`)·고정 시간대(`daily_window`, 자정 넘김 포함) 클라이언트 평가 엔진과 진행 중 `Active Timer` 자동 억제·1분 주기 재평가 적용
  - 메인 `기록` 화면에 **일과 가이드** 영역(평상시 접기/펼치기 요약, 조건 도달 시 `권장`/`초과`/`제한` 카드, 설정 바로가기) 및 빠른 기록 버튼 배지·강조 링 연동(입력 비차단) 추가
  - `트래커 설정 > 일과 규칙` 서브탭(`Owner`·`Editor` 접근) 및 5종 추천 프리셋 1클릭 추가, ON/OFF 토글, 순서 변경, 동적 규칙 생성/편집 모달과 실시간 미리보기 제공
- **활동 유형별 12색 Warm Paper 팔레트 및 커스텀 활동 색상 선택기** ([상세 스펙](.backlog/done/mobile-record-layout-color/spec.md))
  - `activity_types.color` 마이그레이션(`0008`) 및 커스텀 `Activity Type` 12색 프리셋 검증·저장 API(`Owner` 전용, `null` 초기화 시 `code` 해시 기반 `자동` 폴백) 추가
  - `EntryTimeline` 행 좌측 4px 컬러 바·아이콘 배지 및 `QuickActionBar` 아이콘 배지·호버 포인트에 12색 팔레트 적용(`sleep` 밤잠 `indigo` / 낮잠 `sky` 구분 포함)
  - `트래커 설정 > 커스텀 활동` 폼에 `자동` + 12색 스와치 라디오 선택기와 목록 색상 도트 표시 추가

### Fixed
- **모바일 `QuickActionBar` 초기 스크롤 좌측 잘림·흐림 개선**: 가로 스크롤 페이드 폭(`--fade-size`)·`scroll-padding-inline`을 축소하고, 4px 데드존 및 `scrollLeft` 기반 폴백 판정으로 교체하여 초기 위치에서 첫 번째 활동 버튼이 선명하게 표시되도록 수정

## [1.3.0] - 2026-12-18

### Added
- **앱 설정 통합 및 버전·릴리즈 정보 표시** ([상세 스펙](.backlog/done/app-settings-and-version/spec.md))
  - 모든 `Member` 대상 `앱 설정` 주 메뉴와 접근성 기반 세그먼트 서브탭(`화면 · 계정` / `가족 계정` / `시스템 로그` / `앱 정보`) 신설
  - 빌드 타임 메타데이터 자동 주입으로 `앱 설정 > 앱 정보` 내 버전·릴리즈 날짜·`CHANGELOG` 아코디언·법적 고지 링크 제공 및 사이드바·로그인 푸터 버전 노출
- **오류 대응 로깅 시스템 및 관리자 시스템 로그 뷰어** ([상세 스펙](.backlog/done/error-logging-system/spec.md))
  - 백엔드·프론트엔드·운영 이벤트 통합 구조화 JSONL 로깅, 일별 로테이션(`app.log.YYYY-MM-DD`), `X-Request-ID` 요청 추적, 노이즈 필터링 및 엄격한 PII 스크러빙 구현
  - 클라이언트 오류 수집 API(`POST /api/client-errors`), PWA `ErrorBoundary` 복구 화면, 전역 오류 수집기 및 오프라인 `localStorage` 큐(최대 20건) 자동 재전송 구현
  - `System Admin` 전용 `앱 설정 > 시스템 로그` 뷰어(미확인 오류 배지·모두 확인·필터·스택트레이스 펼침·`request_id` 연관 추적) 및 재시작 없는 보관 경로·보관 일수 런타임 설정(쓰기 실패 시 자동 폴백 배너) UI 추가
- **원탭 즉시 기록 및 타이머 바로 시작** ([상세 스펙](.backlog/done/direct-entry-timeline-modal/spec.md))
  - 빠른 기록 바에서 비타이머 활동 원탭 즉시 `Entry` 생성(자연 기본값 적용) 및 타이머 지원 활동 원탭 즉시 `Active Timer` 시작·재클릭 시 보정/종료 시트 열기 지원

### Changed
- **개인 화면 설정 위치 통합**: 사이드바·모바일 프로필 팝오버의 테마 토글과 기록 바의 `큰 글씨` 버튼을 제거하고 `앱 설정 > 화면 · 계정`으로 일원화
- **기록 편집 흐름 일원화 및 필수 입력 완화**: 신규 입력 시트(`EntryFormSheet`)를 제거하고 타임라인 행 클릭으로 상세 모달/진행 중 타이머 시트 편집을 통합했으며, `memo` 및 커스텀 활동의 `required` 필드 빈 상태 생성·부분 수정을 허용

## [1.2.0] - 2026-12-18

### Added
- **데스크탑·모바일 UI 전면 개편 (Warm Paper 테마 · 단일 집중형 메뉴 분리)** ([상세 스펙](.backlog/done/ui-redesign-whitelist-timer/spec.md))
  - `기록` / `요약·통계`(`babycare` 전용) / `트래커 설정`(`Owner` 전용) / `가족 계정`(`System Admin` 전용) 4개 독립 뷰 및 `/admin` 자동 진입·권한 폴백 구현
  - 데스크탑 좌측 사이드바 + 단일 집중 컬럼 및 모바일 상단 트래커 전환 바텀시트·프로필 팝오버·하단 고정 탭 바 내비게이션 구현
  - `트래커 설정`을 독립 인라인 뷰로 전환하고 접근성 기반 3개 서브탭(`기본 · 권한` / `커스텀 활동` / `입력 프리셋`)으로 세그먼트화
  - 라이트·다크 전 영역 Warm Paper 시맨틱 컬러 토큰, `1.75px` 단색 라인 SVG 활동 아이콘 세트, 한국어 역할 레이블(`시스템 관리자`, `소유자`, `편집 가능`, `읽기 전용`) 적용

### Changed
- **`기록` 뷰 밀도 및 타임라인 레이아웃 개편**: 경과 요약 카드를 컴팩트 알약(Pill) 스트립 + 설정 아이콘 버튼으로 간소화하고, `빠른 기록`을 한 줄 가로 스크롤 `기록` 바로 개명하며 타임라인을 헤어라인 시간축 리스트로 정돈

### Fixed
- **모바일·Chromium 비활성 탭 오버레이 터치/클릭 차단 버그 수정**: 비활성 뷰가 `기록` 버튼 및 `Entry` 타임라인 위를 덮어 포인터·터치 이벤트를 가로채던 문제 해소

## [1.1.0] - 2026-12-17

### Added
- **빠른 입력 프리셋(인라인 칩 · 트래커 설정 일괄 관리)** ([상세 스펙](.backlog/done/quick-entry-presets/spec.md))
  - `entry_field_presets` 마이그레이션(`0006`) 및 프리셋 CRUD·정렬 순서 변경 API 추가
  - 기록 작성·상세·활성 타이머 시트에 Variant A 인라인 프리셋 칩 적용 및 트래커 설정 모달 내 일괄 관리 UI 추가
- **트래커 생성 시 초기 가족 역할 할당 및 공유 안내** ([상세 스펙](.backlog/done/tracker-initial-role-assignment/spec.md))
  - 트래커 생성 모달에서 가족 디렉토리 기반 초기 역할(`Owner`/`Editor`/`Viewer`) 지정 및 빈 트래커 화면 공유 안내 문구 추가
- **테마 토큰 · 네이티브 오버레이(Dialog / Popover / Drawer)** ([상세 스펙](.backlog/done/v1-05-theme-and-native-overlays/spec.md))
  - `color-scheme` 기반 시맨틱 토큰, 3상태(시스템/라이트/다크) 테마 토글 및 크로스탭 동기화 구현
  - 바텀시트·모달·중첩 확인창·모바일 드로어를 네이티브 `<dialog>`(`NativeDialog`, `BottomSheetDialog`)로 전환하고 Popover 기반 토스트 영역 도입
- **접근성 폼 · 상태 유지 탭 · 터치/키보드 친화 차트** ([상세 스펙](.backlog/done/v1-06-accessible-forms-tabs-and-charts/spec.md))
  - 네이티브 라디오 칩, `useId`, `field-sizing` 자동 확장 메모, IME 입력 가드, `:user-invalid`/`aria-invalid` 동기화 및 퀵바 스크롤 페이드 구현
  - 키보드 로빙 포커스·`hidden="until-found"` 상태 유지 탭 및 터치/키보드 접근성 통계 차트 개선
- **IANA 타임존 DST · `Temporal` / `Intl` · 렌더링 성능 최적화** ([상세 스펙](.backlog/done/v1-07-timezone-temporal-and-perf/spec.md))
  - 통계/AI 복사 API의 IANA `time_zone` DST 대응 및 프론트엔드 `Temporal.PlainDate`, `Intl` 포맷팅, ES2023 비파괴 배열 메서드 적용
  - 비활성 탭에서 백그라운드 타이머 인터벌 일시 정지 및 오프스크린 타임라인 그룹 `content-visibility` 지연 렌더링 적용
- **기록 편집 시 종료 시각 삭제로 진행 중 타이머 전환**: 완료된 타이머 활동 기록에서 종료 시각을 비워 진행 중 타이머로 복귀 및 충돌(`409`) 안내 지원
- **법적 고지 페이지 및 프로젝트 문서**: 개인정보처리방침(`/privacy`), 서비스 약관(`/terms`) 페이지 및 서버 실행 가이드(`README.md`) 추가

### Changed
- **분유·이유식·투약·병원 필수 입력 완화**: 수유량(`amount_ml`), 메뉴(`menu`), 약명(`medicine_name`), 용량(`dosage`), 병원명(`hospital_name`), 진료 내용(`diagnosis`)을 선택 입력으로 변경하고 부분 입력 요약 표시 및 프리필 조회 로직 개선

### Fixed
- **CI 배포 워크플로우 수정**: GitHub Actions 배포 워크플로우의 `working-directory`, `pnpm` 플래그 및 `release-age` 환경변수 전달 수정

## [1.0.0] - 2026-12-17

### Added
- **기반 스택 · Google OAuth 인증 · 가족 화이트리스트** ([상세 스펙](.backlog/done/v1-01-foundation-auth/spec.md))
  - FastAPI + SQLite(WAL, Alembic) 및 React/Vite/Tailwind/PWA 단일 포트(`8100`) 통합 서빙 구축
  - 서버 사이드 Google OAuth 2.0 PKCE 인증, 180일 DB 슬라이딩 세션, IP Rate Limit, 로컬 전용 개발 바이패스 구현
  - 초기 `System Admin` 부트스트랩, 가족 화이트리스트 관리 API·UI 및 즉각적인 세션 회수(0초 지연) 구현
- **도메인 계층·권한 · 육아 기록 · 실시간 타이머 · 커스텀 활동 유형** ([상세 스펙](.backlog/done/v1-02-babycare-logging-timers/spec.md))
  - `Subject > Tracker > Tracker Role`(`Owner`/`Editor`/`Viewer`) RBAC 스키마·API 및 옵션 B 반응형 셸 구축
  - 사전 정의 9종 육아 `Activity Type` 기록, 직전값 프리필 1탭 바텀시트, 연속 타임라인, Soft Delete(5초 실행 취소) 구현
  - SSE 실시간 동기화 기반 `Active Timer`, 충돌 처리(`409`/`404`), 미종료 경고 보정, 상단 경과 시간 요약 배너 구현
  - 커스텀 `Activity Type` 동적 필드 스키마(`field_schema`) 검증 및 관리 UI 구현
- **육아 통계 5종 · AI 상담용 하루 일과 클립보드 복사** ([상세 스펙](.backlog/done/v1-03-stats-and-ai-copy/spec.md))
  - 자정(`00:00`) 기준 구간 분할, 밤잠 입면·기상 시각 평균, 통합 식사 간격 공유 집계 엔진 구현
  - v1 통계 5종 차트 대시보드 및 데스크톱 우측 보조 컬럼 요약 미리보기 구현
  - `Subject` 월령 및 기간 요약이 포함된 구조화 마크다운 AI 클립보드 복사 API·모달 UI 구현
- **SQLite 자동 백업·마이그레이션 보호 · 배포/릴리즈 운영** ([상세 스펙](.backlog/done/v1-04-backup-and-deploy-ops/spec.md))
  - 환경별 DB 경로 분리, 미적용 Alembic 마이그레이션 사전 WAL `.backup()` 가드, 설정 가능한 일간 정기 백업 스케줄러 구현
  - PM2 `ecosystem.config.js`, `master` push 기반 GitHub Actions 테스트 게이트 배포 워크플로우, `.env.example`, `release-familytime` 스킬 추가
