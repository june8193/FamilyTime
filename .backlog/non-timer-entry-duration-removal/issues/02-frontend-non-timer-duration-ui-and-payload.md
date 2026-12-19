# 02 — 프론트엔드 비타이머 소요시간 제거 및 페이로드 정리

**Spec:** [spec.md](../spec.md)

**What to build:** 비타이머 활동 유형(`supportsTimer = false`)의 기록 상세 모달에서 `endedAt`을 드래프트·PATCH 페이로드에 보관·전송하지 않고 `소요 시간:` 표시를 숨기며, 타임라인에서도 방어적으로 단일 시각(`HH:mm`)만 표시하도록 수정한다.

**Blocked by:** 01-backend-non-timer-normalization-and-migration

**Status:** ready-for-agent

- [ ] 비타이머 활동 유형의 기록(`supportsTimer = false`)으로 상세 모달을 열 때(과거 데이터에 `ended_at !== started_at`이 남아 있는 경우 포함) 드래프트의 `endedAt`이 채워지지 않고 `소요 시간:` 영역이 표시되지 않는다.
- [ ] 비타이머 활동 유형의 상세 모달에서 `시작 시각`을 과거 또는 미래로 수정해 저장할 때 PATCH 요청 페이로드의 `ended_at`이 `null`로 전송되며, 기존 `ended_at` 값이 전송되지 않는다.
- [ ] 타임라인에서 활동 유형이 `supports_timer === false`인 기록은 `ended_at !== started_at`인 경우에도 단일 시각(`HH:mm`)만 표시하고 구간(`~ HH:mm`) 및 소요시간을 표시하지 않는다.
- [ ] 타이머 지원 활동 유형(`supportsTimer = true`)은 상세 모달의 종료 시각 입력·실시간 `소요 시간:` 표시 및 타임라인의 `HH:mm ~ HH:mm (소요시간)` 렌더링이 그대로 유지된다.
- [ ] 프론트엔드 인메모리 테스트 트랜스포트가 비타이머 활동 유형의 생성·수정 시 `ended_at = started_at` 정규화를 동일하게 반영한다.
- [ ] 사전 합의된 프론트엔드 기록 상세·타임라인 및 드래프트 직렬화 테스트 심을 통해 TDD로 검증되었다.
