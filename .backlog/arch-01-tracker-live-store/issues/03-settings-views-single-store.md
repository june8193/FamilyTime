# 03 — 설정 하위 뷰(Notices, Routine Rules, Presets, Activity Type) 스토어 통합

**Spec:** [spec.md](../spec.md)

**What to build:** `Tracker` 설정 하위 뷰(`Notice` 관리, 일과 규칙 관리, 프리셋 관리, 커스텀 `Activity Type` 및 기본 활동 색상 관리)가 각자 유지하던 로컬 상태와 직접 `fetch` 호출을 제거하고 단일 `Tracker` 라이브 스토어를 구독·변경하도록 전환합니다.

**Blocked by:** `02-tracker-live-store-and-shell`

**Status:** ready-for-agent

- [ ] `Notice` 관리 뷰의 제어/비제어 이중 분기와 중복 낙관적 상태가 제거되고 단일 스토어 상태로 통합된다.
- [ ] 일과 규칙 설정 뷰의 독립 `fetch` 및 중복 목록 상태가 제거되고 단일 스토어 상태로 통합된다.
- [ ] 프리셋 관리, 커스텀 `Activity Type`, 기본 활동 색상 설정 변경이 전송 포트를 통해 처리되고 변경 즉시 `Tracker` 전체 상태에 반영된다.
- [ ] 설정 화면이 열려 있는 상태에서 인메모리 어댑터로 SSE 푸시를 발행하면 `Notice`와 일과 규칙 목록이 즉시 갱신됨을 통합 테스트로 검증한다.
