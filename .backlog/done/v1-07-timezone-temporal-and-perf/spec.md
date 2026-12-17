# Spec: v1-07 IANA 시간대(DST 안전) 집계 · Temporal/Intl 날짜·기간 표준화 · 백그라운드 절전 및 렌더링 최적화

## Problem Statement (문제 정의)

현재 육아 통계 및 AI 일과 복사 API는 단일 고정 정수 오프셋(`tz_offset_minutes`)만 수신하므로, 서머타임(DST) 전환일(23시간 또는 25시간 하루)이 포함된 7~30일 조회나 해외 체류 가족 조회 시 자정(`00:00`) 구간 분할과 일자 경계가 최대 1시간 왜곡될 수 있습니다. 또한 클라이언트에서도 `birth_date` 월령·일수 계산과 날짜 이동에 레거시 `Date` 및 밀리초 나눗셈을 사용하고, 기간·상대시간 문자열을 수동 조합하며, `[...arr].sort()` / `.slice().reverse()` 같은 레거시 배열 복사 패턴이 남아 있습니다.

아울러 `Active Timer` 배너(1초 주기)와 경과 요약 배너(60초 주기)의 `setInterval`이 브라우저 탭이 백그라운드로 전환된 상태에서도 계속 실행되어 모바일 배터리를 소모하며, `Entry` 기록이 누적될수록 긴 타임라인의 오프스크린 날짜 그룹 렌더링 비용이 커집니다.

## Solution (해결 방안)

백엔드 Python 환경에 크로스 플랫폼 `tzdata` 패키지를 추가하고 통계·AI 복사 엔드포인트가 `zoneinfo.ZoneInfo` 기반의 IANA `time_zone` 파라미터(`tz_offset_minutes` 하위 호환 유지)를 지원하도록 확장하여 DST 전환 구간에서도 자정(`00:00`) 분할을 정확히 처리합니다. 프론트엔드는 브라우저 IANA 타임존을 전송하고, `Temporal.PlainDate`(미지원 브라우저용 `temporal-polyfill` 조건부 동적 로드)와 `Intl.DurationFormat` / `Intl.RelativeTimeFormat` 기반 날짜·기간·상대시간 포매팅 및 ES2023 비변이 배열 메서드(`.toSorted()`, `.toReversed()`, `.toSpliced()`)를 적용합니다.

동시에 `document.visibilityState` 변화에 따라 백그라운드 인터벌을 일시정지하고 포그라운드 복귀 시 즉시 시간을 갱신하며, 타임라인의 과거 날짜 그룹에 `content-visibility: auto`와 `contain-intrinsic-block-size`를 적용해 렌더링 비용을 절감합니다.

## User Stories (사용자 스토리)

1. As a `Member` (including family traveling across DST regions), I want statistics and AI consultation exports to resolve calendar boundaries using my IANA `time_zone` (`ZoneInfo`), so that 23-hour/25-hour DST transition days split midnight `Entry` intervals accurately without losing backward compatibility.
2. As a `Member`, I want `Subject` age (`birth_date`), date shifts, elapsed times, and durations calculated with `Temporal.PlainDate` and `Intl.DurationFormat` / `Intl.RelativeTimeFormat` without manual millisecond division or legacy array-copy mutations, so that calendar math is time-zone-drift-free and codebase quality passes modern checks.
3. As a mobile `Member`, I want `Active Timer` and elapsed-summary intervals to pause when the tab is hidden and resync immediately on foreground return, and long historical timelines to defer off-screen layout/paint via `content-visibility: auto`, so that battery usage and scroll responsiveness stay optimal.

## Implementation Decisions (구현 결정사항)

- **참조 용어**: 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 준수합니다 (`Member`, `Subject`, `Tracker`, `Entry`, `Active Timer`).
- **백엔드 IANA 시간대 (`ZoneInfo`) 계약**:
  - Windows·macOS·Linux 전 환경에서 동일한 IANA 타임존 데이터베이스를 보장하기 위해 백엔드 의존성에 `tzdata`를 추가합니다.
  - 통계 조회(`GET /api/trackers/{tracker_id}/stats`) 및 AI 일과 복사(`GET /api/trackers/{tracker_id}/stats/ai-copy`)는 선택 쿼리 파라미터 `time_zone: str | None`을 추가로 수용합니다.
  - 우선순위 및 검증: `time_zone`이 전달되면 `ZoneInfo(time_zone)`를 우선 사용하고, 유효하지 않은 IANA 식별자이면 `422 Unprocessable Content`를 반환합니다. `time_zone`이 생략된 경우 기존 `tz_offset_minutes`(기본 `540`)로 폴백해 하위 호환성을 유지합니다.
  - 자정(`00:00`) 분할 및 윈도우 경계 계산 시 고정 `timedelta` 대신 지역 시간대(`ZoneInfo`) 기반 날짜 경계를 변환해 DST 전환일에도 정확한 분(minute)과 00:00 분할을 유지합니다.
- **프론트엔드 `Temporal`, `Intl` 및 ES2023 비변이 배열 메서드**:
  - 통계/AI 복사 API 호출 시 `Intl.DateTimeFormat().resolvedOptions().timeZone`을 `time_zone` 파라미터로 함께 전송(감지 불가 시 `tz_offset_minutes` 폴백)합니다.
  - `Subject` `birth_date` 기반 생후 일수/개월 수 계산 및 달력 날짜 이동(`YYYY-MM-DD`)은 `Temporal.PlainDate`를 사용하며, `typeof Temporal === 'undefined'`인 환경(Safari 등)에서는 `temporal-polyfill`을 조건부 동적 `import()`로 로드(초기 부팅 시 필요 시 1회 로드 및 `globalThis.Temporal` 할당, 동기 헬퍼 호환을 위한 안전한 fallback 유지)합니다.
  - 기간(`12시간`, `3시간 15분`, `0분`) 및 경과 상대시간(`방금 전`, `45분 전`, `1시간 30분 전`, `5시간 전`) 포매팅은 `Intl.DurationFormat('ko-KR', ...)`(0분 처리 시 `minutesDisplay: 'always'` 등 기존 표시 계약 유지) 및 `Intl.RelativeTimeFormat('ko-KR', ...)`를 활용합니다.
  - `[...arr].sort(...)` → `.toSorted(...)`, `.slice().reverse()` → `.toReversed()`, `[...arr]` + `splice` → `.toSpliced()`로 전환해 `npx modern-web-guidance@latest legacy-scan frontend` 0건을 달성합니다.
- **백그라운드 절전 및 타임라인 렌더링 최적화**:
  - `Active Timer` 배너(1초) 및 경과 요약 배너(60초) 인터벌은 `document.visibilityState === 'hidden'`일 때 정리(pause)하고, `'visible'` 복귀 시 즉시 `Date.now()`를 갱신한 뒤 인터벌을 재개합니다.
  - 타임라인 날짜 그룹에 `content-visibility: auto`와 콘텐츠 기반 단위(`rem`/`lh`)의 `contain-intrinsic-block-size: auto ...`를 적용해 화면 밖 과거 기록의 레이아웃/페인트 비용을 생략합니다(첫 화면 상단 영역에는 불필요한 오버헤드를 주지 않도록 각 날짜 그룹 단위에 적용).

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 백엔드 DST 경계 및 `ZoneInfo` 검증은 HTTP API 경계에서, 프론트엔드 `time_zone` 전송·`Temporal`/`Intl` 포맷·백그라운드 인터벌 일시정지/재개는 UI 통합 경계에서 외부 관찰 동작으로 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Backend Statistics & AI Export HTTP Boundary (pytest + FastAPI TestClient + ':memory:' SQLite)`: Catches IANA `time_zone` (`ZoneInfo`) parsing, `422` validation on invalid zone names, DST transition day (23h/25h) `00:00` sleep splitting & AI copy windows, and `tz_offset_minutes` fallback compatibility / Misses real client browser timezone detection.
  - `Frontend App UI & DOM Integration Boundary (Vitest + React Testing Library rendering <App /> with mocked fetch / timers / visibilityState)`: Catches `time_zone` query transmission, `Temporal.PlainDate` age & date-shift accuracy, `Intl` Korean duration/elapsed strings (`0분`, `12시간`, `3시간 15분`, `1시간 30분 전`, `45분 전`, `방금 전`), and interval pause/resume across `visibilitychange` / Misses real browser `content-visibility` layout skipping metrics.
- **참고 패턴**: 백엔드는 `test_stats_api.py`·`test_ai_copy_api.py`의 `:memory:` SQLite 픽스처, 프론트엔드는 `StatsAndRightSummary.test.tsx`·`ActiveTimersAndBanner.test.tsx`·`AiCopyModal.test.tsx` 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 다크 모드·수동 테마 토글 및 네이티브 `<dialog>`/`[popover]` 전환 (`v1-05-theme-and-native-overlays`에서 구현)
- 표준 폼 컨트롤·가로 스크롤 힌트·상태 보존 탭 및 차트 접근성 (`v1-06-accessible-forms-tabs-and-charts`에서 구현)
- 비-그레고리력(음력 등) 달력 표시

## Further Notes (기타 참고사항)

- 본 Feature(`v1-07-timezone-temporal-and-perf`)는 `v1-05`·`v1-06`과 독립적으로 실행 가능하나, 전체 리뷰 백로그의 최종 마무리 단계로 실행해도 무방합니다.
