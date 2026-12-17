# 03 — 실시간 Active Timer · SSE 동기화 · 충돌/미종료 보정 · 경과 요약 배너

**Spec:** [spec.md](../spec.md)

**What to build:** `(tracker_id, activity_type_id)`별 최대 1개 `Active Timer` 부분 유니크 인덱스(`ended_at IS NULL AND deleted_at IS NULL`), 타이머 시작/종료/수정/취소 API, SSE 실시간 푸시 및 `visibilitychange`/`online` 스냅샷 재동기화, 비활성화 `Member` SSE 즉시 차단, 중복 충돌 토스트(`409`/`404`) + 자동 동기화, 미종료 경고 임계치 보정 UX, 그리고 커스텀 가능한 상단 경과 요약 배너를 구축합니다.

**Blocked by:** 02-babycare-logging-and-timeline

**Status:** ready-for-agent

- [ ] `entries`에 `WHERE ended_at IS NULL AND deleted_at IS NULL` 조건의 부분 유니크 인덱스가 적용되어, 동일 `Tracker`·`Activity Type`의 중복 타이머 시작은 `409 Conflict`(진행 중 `entry_id`, `started_at`, 시작자 `display_name` 포함)로 차단되고, Soft Delete로 취소된 타이머는 새 타이머 시작을 막지 않는다.
- [ ] 클라이언트는 `409` 중복 시작 시 `"이미 {display_name}님이 {활동명} 타이머를 진행 중입니다"` 토스트를, 중복 종료/취소(`409`/`404`) 시 안내 토스트를 띄우고 즉시 최신 상태로 동기화한다.
- [ ] `Active Timer` 및 `Entry` 변경 시 접속 중인 같은 `Tracker`의 `Member`에게 SSE로 즉시 푸시되며, `visibilitychange`/`online` 복귀 시 최신 스냅샷을 재동기화하고, `Member` 비활성화 시 열려 있던 SSE 스트림이 즉시 종료된다.
- [ ] 미종료 임계치(수면 14시간, 모유수유 2시간, 커스텀 4시간) 초과 시 자동 종료 없이 경고 배너(`"종료를 잊으셨나요?"`)를 표시하며, `[종료]` 탭 시 종료 시각 지정 바텀시트가 열려 과거 시각 보정 또는 취소가 가능하다(평소 배너 본문 탭 시에도 상세 보정/취소 시트 오픈).
- [ ] 상단 경과 요약 배너는 기본 3종(`마지막 식사` [분유·모유수유·이유식 통합], `마지막 수면`, `마지막 기저귀`)을 말줄임(`...`) 없는 충분한 카드 너비로 표시하며, 사용자가 표시할 `Activity Type`을 커스텀 선택·해제할 수 있다.
- [ ] 백엔드 동시성·SSE·즉시 차단 테스트 및 프론트엔드 충돌 토스트·미종료 보정·경과 배너 테스트가 모두 통과한다.
