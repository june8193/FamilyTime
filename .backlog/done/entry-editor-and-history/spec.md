# Spec: 기록(Entry) 작성자·수정자 표시 및 상세 모달 기록 이력

## Problem Statement (문제 정의)

한 `Member`가 `Active Timer`(예: 밤잠)를 시작하고 다음 날 다른 `Member`가 종료하거나, 다른 `Member`가 기존 `Entry`를 수정하더라도 타임라인에는 초기 작성자(`created_by_name`) 1명만 표시되어 누가 종료·수정했는지 파악하기 어렵다. 또한 상세 모달에는 시각 정보 없이 `작성 · 수정` 한 줄만 표시되며, 백엔드는 변경 사항이 없는 저장(no-op `PATCH`)에도 `updated_by`와 `updated_at`을 덮어써 의도치 않게 수정자가 바뀔 수 있다.

## Solution (해결 방안)

- 별도 DB 테이블이나 마이그레이션 없이 기존 `Entry`의 `created_by` / `created_by_name` / `created_at` 및 `updated_by` / `updated_by_name` / `updated_at`을 활용한다.
- 백엔드 `Entry` 및 `Active Timer` 수정 경로에 no-op 가드를 도입해 실제 값 변경이 있을 때만 `updated_by`와 `updated_at`을 갱신한다.
- 타임라인에서 초기 작성자와 최종 수정자가 다른 모든 `Entry`에 대해 두 사람의 뱃지를 나란히(`[작성자] [수정자]`) 표시한다.
- 상세 모달 상단 요약은 간결하게 유지하고, 편집 폼 하단에 별도 '기록 이력' 섹션을 추가해 작성(이름·시각)과 실제 수정 시 최종 수정(이름·시각)을 표시한다.

## User Stories (사용자 스토리)

1. As a `Member`, I want an `Entry` edited or stopped as an `Active Timer` by another `Member` to show both the initial author and the last editor as side-by-side badges on the timeline, so that I can immediately tell who started/created and who completed/updated the `Entry`.
2. As a `Member`, I want an `Entry` whose initial author and last editor are the same (or never edited) to display only a single author badge on the timeline, so that the timeline stays clean without duplicate names.
3. As a `Member`, I want the `Entry` detail modal to keep the top summary compact and show a dedicated '기록 이력' section at the bottom of the form with creation author/timestamp and (only when actually edited) last editor/timestamp, so that I can verify when and by whom an `Entry` was created and last modified without cluttering the edit fields.
4. As a `Member`, I want opening an `Entry` detail modal and saving without changing any field not to overwrite `updated_by` or `updated_at`, so that accidental saves do not falsely mark me as the last editor on the timeline or in the history section.

## Implementation Decisions (구현 결정사항)

- **DB 스키마 무변경 원칙**: 별도 이력 테이블이나 마이그레이션 없이 기존 `Entry` 컬럼(`created_by`, `updated_by`, `created_at`, `updated_at`) 및 API 응답(`created_by_name`, `updated_by_name`)을 그대로 사용한다.
- **백엔드 no-op 수정 가드**: `Entry` 수정 및 `Active Timer` 수정 시 정규화·검증된 `started_at`, `ended_at`, `details`, `memo`가 기존 값과 모두 동일하면 `updated_by`와 `updated_at`을 갱신하지 않고 기존 값을 유지한다. `Active Timer` 종료(`stop_timer`)는 `ended_at`이 `None`에서 종료 시각으로 전이되므로 종료한 `Member`가 `updated_by`로 정상 기록된다.
- **타임라인 작성자·수정자 뱃지 규칙**: 모든 `Entry`에 공통 적용한다. `created_by_name`과 `updated_by_name`이 모두 존재하고 서로 다른 구성원(`updated_by !== created_by`, ID 부재 시 이름 비교)이면 두 뱃지를 나란히(`[작성자] [수정자]`) 렌더링하고 스크린리더 접근성 레이블(예: 작성/수정 구분)을 제공한다. 동일 구성원이거나 수정자가 없으면 기존처럼 단일 뱃지만 표시한다.
- **상세 모달 '기록 이력' 섹션 규칙**: 상단 요약 바는 간결하게 유지하고, 편집 폼 하단에 별도 '기록 이력' 섹션을 배치한다.
  - 작성 항목: 항상 표시 (`작성`, 작성자 이름 또는 `'알 수 없음'`, 로컬 타임존 기준 작성 시각).
  - 최종 수정 항목: 실제 수정이 발생한 경우(`updated_at > created_at` 또는 `updated_by !== created_by`이고 `updated_by`가 존재)에만 표시 (`최종 수정`, 수정자 이름 또는 `'알 수 없음'`, 로컬 타임존 기준 수정 시각).
  - 읽기 전용(`Viewer`) `Tracker Role`에서도 동일하게 조회 가능해야 한다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 구현 세부사항이 아닌 `Member` 관점의 외부 관찰 동작(no-op 저장 보존, 타임라인 1개/2개 뱃지 분기, 상세 모달 하단 기록 이력 노출·시각 포맷)을 검증한다.
- **핵심 모듈 및 테스트 심(Test Seam)**:
  - **백엔드 `EntryLedger` 및 HTTP API 심 (`EntryLedger` 단위 테스트 + `FastAPI TestClient` `Entry`/`Active Timer` 엔드포인트)**:
    - *Catches*: 변경 없는 `PATCH` 요청(no-op) 시 `updated_by`/`updated_at` 덮어쓰기 회귀, 실제 필드 변경 및 `Active Timer` 종료 시 수정자·수정시각 갱신 누락, API 응답의 `created_by_name`/`updated_by_name` 불일치.
    - *Misses*: 프론트엔드 타임라인 뱃지 레이아웃 및 상세 모달 하단 이력 렌더링·로컬 타임존 표기.
  - **프론트엔드 타임라인 및 상세 모달 컴포넌트 심 (`EntryTimeline` · `EntryDetailModal` Testing Library 테스트)**:
    - *Catches*: 작성자·수정자 동일/상이 조건에 따른 타임라인 1개 vs 2개 뱃지 렌더링 오류, `updated_by_name` 누락 시 폴백, 상세 모달 하단 '기록 이력' 섹션의 작성/최종 수정 노출 조건(`updated_at > created_at` 또는 `updated_by !== created_by`) 및 시각 표시 회귀, `Viewer` 읽기 전용 모드 노출 여부.
    - *Misses*: 실제 백엔드 HTTP 왕복 및 멀티 기기 SSE 동기화 후 상태 갱신(기존 라이브 스토어 테스트에서 커버).
- *(위 심 목록은 `/ticket-runner`의 사전 합의된 심(Pre-agreed Seams)으로 사용됩니다.)*
- **참고할 기존 테스트 패턴(Prior art)**: 기존 `EntryLedger` 단위 테스트, `Entry`/`Active Timer` API 테스트, 타임라인·상세 모달 컴포넌트 테스트 스위트.

## Out of Scope (범위 제외 사항)

- 별도 수정 이력 테이블 신설 및 다회차 변경 이력(중간 수정 내역·필드별 diff) 누적 저장
- 3명 이상 관여한 `Entry`의 중간 참여자 전체 표시
- `Active Timer` 진행 중 배너의 참여자 표기 변경

## Further Notes (기타 참고사항)

- 기존 생성 직후 `Entry` 중 `created_at`과 `updated_at`이 밀리초 단위 미세 차이를 갖지 않는지(백엔드 생성 시 동일 기본 시각 사용 여부) 테스트에서 확인한다.
