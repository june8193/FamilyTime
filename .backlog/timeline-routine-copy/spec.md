# Spec: 타임라인 일과 클립보드 복사 (Timeline Routine Copy)

## Problem Statement (문제 정의)

현재 구조화된 마크다운 일과 복사(`AI 일과 복사`) 진입점은 `babycare` `Category`의 `요약·통계` 탭(`TodaySummaryCard`)에만 존재하며, 버튼을 누른 뒤 모달에서 복사 버튼을 한 번 더 눌러야 합니다. 메인 기록 화면의 `타임라인`에서 바로 최근 일과를 복사해 외부 AI 상담이나 가족 공유에 붙여넣기까지 탭 전환과 모달 조작이 번거로우며, `babycare` 외 다른 `Category`의 `Tracker`에서는 일과 복사 UI에 접근할 수 없고 백엔드 요약도 육아 지표(분유·수면·기저귀)에 고정되어 있습니다.

## Solution (해결 방안)

메인 기록 화면의 `타임라인` 섹션 헤더 우측에 **A안(헤더 스플릿 버튼)** — 좌측 `일과 복사`(원클릭 `최근 24시간` 즉시 복사)와 우측 `기간`(기존 기간 선택 모달 열기) — 을 추가합니다. 모든 `Category`의 `Tracker`와 `Viewer`를 포함한 모든 `Tracker Role`에 노출하며, 백엔드 마크다운 생성 로직은 `Category`별로 분기하여 `babycare`는 기존 육아 요약을 유지하고 비-육아 카테고리는 총 기록 수와 `Activity Type`별 횟수·총 소요 시간을 자동 집계합니다. 또한 iOS Safari Standalone PWA를 포함한 다양한 브라우저에서 비동기 조회 후 클립보드 쓰기가 차단되지 않도록 `ClipboardItem` Promise 기반 쓰기를 우선 사용하고, 실패 시 기간 선택 모달을 자동으로 열어 즉시 복사할 수 있게 폴백합니다.

## User Stories (사용자 스토리)

1. As a `Member` (`Owner`, `Editor`, or `Viewer`), I want a split button in the timeline section header (`일과 복사` + `기간`), so that I can copy the last 24 hours of completed `Entry` records in one tap without leaving the log view.
2. As a `Member`, I want clicking the `기간` side of the split button to open the existing period-selection copy modal (`오늘`, `최근 24시간`, `최근 3일`, `최근 7일`, `직접 선택`), so that I can preview or copy a different date range whenever needed.
3. As a `Member` using a non-`babycare` `Category` `Tracker`, I want the timeline copy button to be available and produce a `## 요약` section with total entry count and per-`Activity Type` counts (including total duration when entries have an end time) followed by chronological `Entry` bullets, so that routine copying works cleanly across all categories.
4. As a `Member` using a `babycare` `Tracker`, I want the existing babycare summary (formula, breastfeeding, baby food, sleep, diaper) and the `TodaySummaryCard` copy button to remain unchanged, so that my current workflow has zero regressions.
5. As a `Member` on iOS Safari Standalone PWA, Android Chrome, or desktop browsers, I want one-click copying to succeed reliably via Promise-backed `ClipboardItem` (with `writeText` fallback) and automatically fall back to opening the copy modal if clipboard write fails, so that I am never stuck unable to copy.
6. As a `Member`, I want clear status feedback (in-progress disabled state to prevent duplicate requests, success toast on copy, and alert toast on API failure) and readable layout under `largeTextMode` and narrow mobile viewports, so that the interaction feels responsive and dependable.

## Implementation Decisions (구현 결정사항)

- **도메인 용어 및 아키텍처**:
  - [`GLOSSARY.md`](../../GLOSSARY.md) 어휘(`Member`, `Subject`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`)를 준수합니다.
  - 기존 일과 복사 HTTP API(`GET /api/trackers/{tracker_id}/stats/ai-copy`)의 요청·응답 계약(`preset`, `start_date`, `end_date`, `tz_offset_minutes`, `time_zone` → `AiCopyResponse`)을 유지합니다.
- **백엔드 카테고리별 마크다운 요약 분기**:
  - `Tracker.category == "babycare"`: 기존 3줄 육아 요약(분유/모유/이유식, 수면, 기저귀)과 날짜별 시간순 기록 목록을 그대로 유지합니다.
  - `Tracker.category != "babycare"`: `## 요약`에 `- 총 기록: N건`과 `Activity Type`별 요약 라인(예: `- <활동 유형명>: N회`, 소요 시간이 1분 이상 합산된 경우 `- <활동 유형명>: N회 (총 <시간>)`)을 집계 순으로 출력하고, 하단에 기존과 동일하게 날짜별 시간순 기록 목록(`Active Timer`·소프트 삭제·작성자 이름 제외)을 출력합니다. 완료된 기록이 0건이면 `- 총 기록: 0건`과 `- 기록된 일과가 없습니다.`를 출력합니다.
- **UI 배치 확정 (출처: 인터랙티브 프로토타입 `timeline-copy-prototype.html`, A안)**:
  - `타임라인` 섹션 헤더 우측에 인라인 스플릿 버튼을 배치합니다: 좌측 `일과 복사`(기본 `last_24h` 원클릭 복사), 우측 `기간`(드롭다운 화살표 아이콘, 기간 선택 모달 오픈).
  - **노출 조건**: `Tracker`가 선택된 상태에서 모든 `Category`와 모든 `Tracker Role`(`Owner`, `Editor`, `Viewer`)에 표시하며, 기록이 0건이어도 버튼을 유지합니다.
  - 기간 선택 모달의 부제 문구는 비-육아 카테고리를 포함해 자연스럽게 통일합니다("완료된 기록만 구조화된 마크다운으로 정리합니다.").
  - `요약·통계` 탭의 `TodaySummaryCard` 버튼은 기존 동작 그대로 유지합니다.
- **원클릭 클립보드 복사 및 브라우저 호환·폴백 상태 전이**:
  - 클릭 시 진행 중 상태(`copying`)로 전환해 중복 클릭을 방지합니다.
  - 브라우저 기능 감지(`GEMINI.md` 브라우저 지원 정책): `typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function'`인 경우, 클릭 핸들러 내에서 동기적으로 `navigator.clipboard.write([new ClipboardItem({ 'text/plain': markdownPromise.then(text => new Blob([text], { type: 'text/plain' })) })])`를 호출해 Safari의 사용자 제스처 컨텍스트를 유지합니다. 미지원 환경에서는 `await` 이후 `navigator.clipboard.writeText(markdown)`로 폴백합니다.
  - API 조회 실패(`null`/네트워크 오류/비정상 응답): 경고(alert) 토스트를 표시하고 종료합니다(모달 열지 않음).
  - API 조회 성공 + 클립보드 쓰기 성공: 상태(status) 토스트(`최근 24시간 일과가 클립보드에 복사되었습니다.`)를 표시합니다.
  - API 조회 성공 + 클립보드 쓰기 실패(권한 거부·제스처 만료·API 미지원): 기간 선택 모달을 자동으로 열어(가능하면 이미 조회한 `last_24h` 결과를 바로 표시하거나 기본 `last_24h`로 로드) 사용자가 수동·재시도 복사할 수 있게 폴백하고 실패 안내 피드백을 표시합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아니라 HTTP API 응답 포맷·권한과 사용자 관점의 타임라인 UI·클립보드·토스트·모달 폴백 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `babycare` vs 비-육아 카테고리별 마크다운 `## 요약` 분기(총 기록 수·활동 유형별 횟수 및 총 시간 집계), `Owner`/`Editor`/`Viewer` 허용 및 미할당 `404` RBAC, `Active Timer`·소프트 삭제·작성자 이름 제외, 프리셋·타임존 경계 처리 / Misses 브라우저 클립보드 권한·제스처 제약 및 타임라인 헤더 레이아웃·반응형 줄바꿈.
  - `Frontend App/Tracker Page boundary (Vitest + React Testing Library with mocked fetch / EventSource / clipboard)`: Catches 타임라인 헤더 A안 스플릿 버튼(`일과 복사` + `기간`)의 모든 카테고리·역할(`Viewer` 포함) 노출, 원클릭 `last_24h` 요청·중복 클릭 방지·성공 토스트, `ClipboardItem`/`clipboard.write` 우선 경로 및 `writeText` 폴백, 클립보드 실패 시 모달 자동 폴백, API 실패 시 경고 토스트, `기간` 버튼 모달 오픈 및 범용 안내 문구, `TodaySummaryCard` 버튼 공존 / Misses 실제 iOS Safari Standalone PWA 하드웨어 제스처 타이밍, OS 클립보드 쓰기, 실기기 픽셀 렌더링.
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드 `GET /api/trackers/{tracker_id}/stats/ai-copy` TestClient + SQLite 테스트 패턴
  - 프론트엔드 `<App />` 레벨 Vitest + RTL mocked fetch/clipboard 테스트 패턴

## Out of Scope (범위 제외 사항)

- 날짜별 sticky 헤더의 개별 날짜 원클릭 복사 버튼 (프로토타입 B안/C안)
- 원클릭 복사 기본 프리셋 사용자 커스터마이징 또는 마지막 선택 프리셋 기억
- 새로운 비-육아 `Category` 생성 UI 또는 전용 통계 대시보드 추가
- `TodaySummaryCard` 버튼 디자인/동작 변경

## Further Notes (기타 참고사항)

- `largeTextMode` 및 360px 미만 모바일 뷰포트에서 스플릿 버튼 텍스트가 세로 줄바꿈되거나 레이아웃이 깨지지 않도록 `shrink-0 whitespace-nowrap`과 적절한 반응형 간격을 적용합니다.
