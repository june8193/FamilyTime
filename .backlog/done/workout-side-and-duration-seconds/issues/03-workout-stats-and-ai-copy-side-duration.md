# 03 — 운동 통계 · AI 운동 복사 `좌/우 방향` 및 `시간(초)` 집계·포맷 반영

**Spec:** [spec.md](../spec.md)

**What to build:** 운동 요약·통계와 `AI 운동 복사` 마크다운에서 `Entry`의 `details.duration_seconds`가 활동별 소요 시간에 이중 집계 없이 초 합산 반영되고, 일별 운동 내역과 `AI 운동 복사` 불릿(진행 중 `Active Timer` 불릿 포함)에 `좌측`/`우측` 및 `30초`(`1분 30초`) 포맷이 일관되게 표시되는 E2E 경로.

**Blocked by:** 01-workout-side-and-duration-template-fields

**Status:** resolved

## Acceptance Criteria

- [ ] Backend: 운동 통계의 활동별 소요 시간 집계 시 `details.duration_seconds > 0`을 우선 사용하고 없을 때만 `Active Timer` 경과 시간을 사용하여 이중 집계 없이 초 합산 후 분으로 환산한다.
- [ ] Backend: `AI 운동 복사`의 운동 `Entry` 불릿(및 `Active Timer` 진행 중 불릿)과 요약에서 `side`는 `좌측`/`우측`으로, `duration_seconds`는 `30초` / `1분 30초` / `1분` 형식으로 포맷된다.
- [ ] Frontend: 운동 통계 화면의 일별 운동 내역 요약에서 `side`(`좌측`/`우측`)와 `duration_seconds`(`30초` 등)가 깔끔하게 표시되고, 활동별 요약 및 원시 JSON 키가 그대로 노출되지 않는다.
- [ ] Backend HTTP API 심 및 Frontend `TrackerShell` + `InMemoryTrackerTransport` 심 테스트가 TDD(Red-Green-Refactor)로 작성되어 통과하고 기존 운동 통계·`AI 운동 복사` 테스트 회귀가 없다.
