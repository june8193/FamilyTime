# 02 — 타이머 지원 활동 즉시 시작 · 재클릭 보정 모달 · 입력 시트 정리

**Spec:** [spec.md](../spec.md)

**Blocked by:** 01-direct-entry-creation-and-relaxed-validation

**What to build:** 빠른 기록 바에서 타이머 지원 `Activity Type`(`supports_timer: true`)을 클릭하면 진행 중 타이머가 없을 때 자동 기본값으로 `Active Timer`를 즉시 시작하고, 이미 진행 중일 때는 해당 타이머의 보정·종료 시트를 바로 열며, 타임라인에서 진행 중 타이머 행을 클릭할 때도 보정·종료 시트로 연결하고 미사용 신규 입력 시트를 제거합니다.

**Status:** ready-for-agent

- [ ] 빠른 기록 바에서 타이머 지원 `Activity Type`(`supports_timer: true`) 클릭 시 진행 중 `Active Timer`가 없으면 즉시 `POST /api/trackers/{tracker_id}/timers/start`를 호출해 `Active Timer`를 시작한다 (`sleep`은 시각대별 `밤잠`/`낮잠`, `breastfeeding`은 직전 반대편 `좌`/`우`, 커스텀 타이머 활동은 `{}`).
- [ ] 이미 해당 `Activity Type`의 `Active Timer`가 진행 중인 상태에서 빠른 기록 바 버튼을 다시 클릭하면 해당 타이머의 보정·종료 시트를 바로 열고, 동시 요청 경합으로 `409 Conflict`가 반환되면 데이터를 새로고침한 뒤 경고 토스트를 표시한다.
- [ ] 타임라인에서 진행 중 `Active Timer` 행(`ended_at === null` & `supports_timer === true`)을 클릭하면 상단 타이머 배너와 동일하게 보정·종료 시트가 열리고, 완료된 `Entry` 행을 클릭하면 상세 모달이 열린다.
- [ ] 더 이상 사용되지 않는 신규 입력 모달(`EntryFormSheet`)을 제거하고, 프론트엔드·백엔드 전체 테스트 스위트가 원탭 즉시 기록 동작에 맞춰 모두 통과한다.
