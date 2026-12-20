# Spec: 전 카테고리 경과 요약 배너 확장 및 DB 설정 공유

## Problem Statement (문제 정의)

현재 트래커 홈 상단의 경과 요약 배너(`ElapsedSummaryBanner`)는 `babycare`(육아) `Category`의 `Tracker`에서만 노출되며, 육아 전용 합성 항목(`마지막 식사`, `__meal__`)과 육아 기본 항목만 지원한다. 또한 표시 항목 설정이 브라우저 `localStorage`에 기기별로만 저장되어, 같은 `Tracker`를 함께 쓰는 가족 `Member` 간에 배너 구성이 공유되지 않고 `workout`(운동)·`general`(일반) `Tracker` 사용자는 최근 활동 경과 시간을 한눈에 확인할 수 없다.

## Solution (해결 방안)

경과 요약 배너를 모든 `Category`(`babycare`, `workout`, `general`)의 `Tracker`로 확장하고, `Category`별 맞춤 합성 항목과 기본 항목을 제공한다. 배너 표시 항목 설정은 서버 DB의 `Tracker` 설정으로 저장해 가족 `Member` 전체가 공유하며, B안(`0개 선택 = 숨김`)을 채택해 홈 모달 및 `트래커 설정 > 활동 관리` 양쪽에서 표시 항목 편집·숨김·기본값 복원을 관리할 수 있게 한다.

## User Stories (사용자 스토리)

1. As an `Owner` or `Editor` of a `workout` `Tracker`, I want to see elapsed time since my last workout and key workout `Activity Type`s at the top of the tracker home, so that I can quickly gauge rest intervals.
2. As an `Owner` or `Editor` of a `general` `Tracker`, I want to see elapsed time since my last recorded `Entry` and top custom `Activity Type`s once I add at least one `Activity Type`, so that I can track recurring household or life tasks.
3. As a `Member` of a `general` `Tracker` with 0 active `Activity Type`s, I want the elapsed summary banner to stay hidden automatically, so that the empty home screen stays clean.
4. As an `Owner` or `Editor`, I want my elapsed summary selection to be saved on the server per `Tracker`, so that all family `Member`s see the same banner across devices.
5. As a `Viewer`, I want to view the shared elapsed summary banner in read-only mode without seeing edit controls, so that `Tracker Role` permissions are respected.
6. As an `Owner` or `Editor`, I want to hide the banner on a specific `Tracker` by unchecking all items (`[]`) and later re-enable it from `트래커 설정 > 활동 관리`, or reset to category defaults (`null`), so that I can tailor each `Tracker`'s home screen.
7. As a `Member`, I want inactive or deleted custom `Activity Type`s to be safely ignored in the elapsed summary banner, so that raw internal codes never leak into the UI.

## Implementation Decisions (구현 결정사항)

- **프로토타입 확정 상태 모델** (`elapsed-summary-prototype.html` B안 기준):
  - `Tracker.elapsed_summary_keys: list[str] | null` (nullable JSON 배열, 기본값 `null`)
    - `null`: 해당 `Category`의 기본 항목을 자동 적용한다.
    - `[]` (빈 배열): 트래커 홈 화면에서 경과 요약 배너를 숨긴다.
    - 비어 있지 않은 `list[str]`: 선택된 항목 키를 순서대로 렌더링하되, 현재 `Category` 및 활성 `Activity Type`에 유효하지 않은 키는 필터링한다.
- **카테고리별 합성 항목 및 기본 항목**:
  - `babycare`: 합성 항목 `__meal__` (`마지막 식사` = `formula`, `breastfeeding`, `baby_food` 통합), 기본값 `['__meal__', 'sleep', 'diaper']`.
  - `workout`: 합성 항목 `__workout__` (`마지막 운동` = 트래커 내 모든 `Activity Type` 통합), 기본값 `['__workout__', 'strength', 'cardio']`.
  - `general`: 합성 항목 `__any__` (`마지막 기록` = 트래커 내 모든 `Activity Type` 통합), 기본값 `['__any__']` + `display_order` 순 활성 `Activity Type` 최대 2개. 활성 `Activity Type`이 0개인 경우 배너를 자동 숨김 처리한다.
- **API 및 권한 계약**:
  - 트래커 목록·상세 조회 응답에 `elapsed_summary_keys`를 포함한다.
  - `PATCH /api/trackers/{tracker_id}/elapsed-summary-settings` 엔드포인트를 추가해 `{ "elapsed_summary_keys": list[str] | null }` 요청을 처리한다.
  - 수정 권한은 `Owner` 및 `Editor`로 제한한다 (`Viewer` 요청 시 `403` 반환).
  - 입력 검증: `null` 또는 문자열 배열을 허용하며, 순서를 유지한 채 중복을 제거하고 빈 문자열이나 잘못된 타입은 `422`로 거부한다.
- **클라이언트 상태 관리 및 경과 시간 계산**:
  - 기기별 `localStorage` 저장을 제거하고, `TrackerTransport`와 `TrackerLiveStore`를 통해 서버 DB 상태와 동기화한다.
  - 경과 시간 계산은 기존과 동일하게 클라이언트에 로드된 `Entry` 목록(초기 50건 + 더보기 로드분)과 `Active Timer`를 기준으로 수행한다 (`Active Timer` 존재 시 `진행 중`, 완료 기록이 있으면 최신 `ended_at ?? started_at` 기준 `formatElapsedSince`, 없으면 `-`).
- **UI 진입점 및 인터랙션**:
  - 트래커 홈 배너: 배너 노출 시 우측 설정 아이콘 버튼을 유지하며(`Owner`/`Editor` 전용, `Viewer` 미노출), 모달에서 모든 항목을 해제해 저장(`[]`)하면 배너를 숨기고 `기본값 복원`으로 `null` 초기화할 수 있다.
  - `트래커 설정 > 활동 관리`: 현재 선택 항목을 칩으로 표시하고(`null`일 때 `(기본값)` 표기, `[]`일 때 숨김 안내, 활성 `Activity Type` 0개일 때 안내 문구), `항목 편집` / `항목 선택해서 켜기` 버튼으로 공유 설정 모달을 열어 숨긴 배너를 다시 켤 수 있다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부사항이 아닌 API 계약과 사용자 관점의 UI 동작·권한 경계를 검증한다.
- **핵심 테스트 심(Test Seam) 및 Catches / Misses**:
  - **Backend FastAPI HTTP 심** (`TestClient` 기반 트래커 조회·설정 PATCH 엔드포인트 + 격리된 SQLite 테스트 DB):
    - Catches: Alembic 마이그레이션/ORM 직렬화 오류, Pydantic 검증 누락, `Tracker Role` 권한 경계(`Viewer` `403` vs `Owner`/`Editor` `200`) 회귀 / Misses: 클라이언트 경과 시간 포맷팅 및 React UI 인터랙션.
  - **Frontend `TrackerShell` + `InMemoryTrackerTransport` 통합 심** (React Testing Library):
    - Catches: 홈 배너·설정 모달·`트래커 설정 > 활동 관리` 간 E2E 흐름(`Category`별 기본값·합성 항목 매칭, `[]` 숨김 후 설정에서 재활성화, `Viewer` 읽기 전용 UI, `Active Timer` `진행 중` 표시, 비활성 커스텀 `Activity Type` 필터링) / Misses: 실제 HTTP 직렬화 및 SQLite 영속성.
  - **경과 요약 도메인 유틸리티 단위 심** (Vitest):
    - Catches: `Category`별 기본 키 산출, 합성 키(`__meal__`, `__workout__`, `__any__`) 매칭, 만료/비활성 키 제거, 활성 `Activity Type` 0/1/2/3+개 `general` 트래커 경계 조건 / Misses: DOM 렌더링 및 스토어/API 동기화.
- **참고할 기존 테스트 패턴(Prior art)**:
  - 트래커 밤잠 기준 시간대 설정(`sleep-settings`) API 및 스토어 통합 테스트
  - 진행 중 타이머 및 경과 요약 배너 테스트
  - 카테고리 격리(`CategoryIsolation`) 통합 테스트

## Out of Scope (범위 제외 사항)

- 페이지네이션(최근 50건 + 더보기 로드분) 범위 밖의 오래된 `Entry`까지 조회하는 서버 집계 쿼리 추가
- 기존 기기별 `localStorage`에 저장되어 있던 배너 선택값의 서버 DB 자동 마이그레이션
- 배너 칩의 드래그 앤 드롭 순서 변경 및 사용자 정의 합성 그룹 생성
- `formatElapsedSince` 표시 단위 변경 (`방금 전` / `N분 전` / `N시간 M분 전` / `N일 전` 유지)

## Further Notes (기타 참고사항)

- UI 프로토타입 참고: [elapsed-summary-prototype.html](file:///C:/Users/june8/.gemini/antigravity/brain/e79f7bd0-4714-4a8f-9cd0-70fd88d2359e/elapsed-summary-prototype.html) (B안 채택 확정)
- `GLOSSARY.md` 도메인 어휘(`Member`, `Category`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`) 준수.
