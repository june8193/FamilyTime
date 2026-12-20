# 01 — 백엔드 Entry·Active Timer 변경 없는 수정(no-op) 시 수정자·시각 보존

**Spec:** [spec.md](../spec.md)

**What to build:** `Entry` 수정 및 `Active Timer` 수정 요청에서 정규화·검증된 `started_at`, `ended_at`, `details`, `memo`가 기존 값과 모두 동일할 때 `updated_by`와 `updated_at`을 덮어쓰지 않고 유지하며, 실제 값 변경 또는 `Active Timer` 종료 시에만 요청 `Member`와 현재 시각으로 갱신하도록 구현한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 다른 `Member`가 `Entry`에 대해 기존과 동일한 값으로 `PATCH` 요청(no-op)을 보내도 `updated_by`, `updated_by_name`, `updated_at`이 변경되지 않는다.
- [ ] `Active Timer` 수정(`PATCH`)에서도 변경 사항이 없으면 `updated_by`, `updated_at`이 유지된다.
- [ ] `started_at`, `ended_at`, `details`, `memo` 중 하나라도 실제로 변경되면 `updated_by`가 요청 `Member`로, `updated_at`이 현재 시각으로 갱신된다.
- [ ] 다른 `Member`가 `Active Timer`를 종료(`stop_timer`)하면 `ended_at`이 채워지며 `updated_by`가 종료한 `Member`로 갱신된다.
- [ ] 백엔드 `EntryLedger` 및 HTTP API 테스트에서 위 시나리오가 모두 통과한다.
