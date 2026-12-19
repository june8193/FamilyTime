# 02 — 기록 바 및 타이머 배너 0ms 낙관적 반영

**Spec:** [spec.md](../spec.md)

**What to build:** 기록 바의 즉시 `Entry` 추가·`Active Timer` 시작과 `ActiveTimerBanner`의 타이머 종료를 0ms 낙관적 즉시 반영 + 연속 클릭 허용으로 전환한다. 같은 타이머 `Activity Type`의 중복 시작만 방지하고 동기화 중인 임시 항목의 상세 클릭/종료를 보호하며, 서버 응답으로 확정하고 실패/409 시 원복하면서 8개 API 재조회를 제거한다.

**Blocked by:** 01-sse-client-echo-and-lightweight-sync

**Status:** resolved

- [ ] 기록 바에서 비타이머 `Activity Type` 클릭 시 서버 응답을 기다리지 않고 0ms에 임시 음수 ID `Entry`가 타임라인 최상단에 즉시 반영되며, `POST` 응답 수신 시 실제 서버 ID가 부여된 `Entry`로 교체된다(8개 API 재조회 없음).
- [ ] 기록 바에서 타이머 지원 `Activity Type` 클릭 시 임시 `Active Timer`가 상단 타이머 배너와 타임라인에 즉시 반영되고, `POST /timers/start` 응답 수신 시 확정 `Active Timer`로 교체된다.
- [ ] 기록 바는 전체 버튼 잠금을 해제해 연속 클릭을 허용하되, 시작 요청이 진행 중인 동일 타이머 `Activity Type` 버튼(`pendingTimerActivityTypeIds`)만 중복 클릭을 방지한다.
- [ ] `ActiveTimerBanner`의 타이머 종료 클릭 시 배너에서 즉시 제거되고 타임라인 항목에 종료 시각이 즉시 반영되며, `POST /stop` 응답으로 확정된다.
- [ ] 동기화 중(`pendingEntryIds`)인 임시 항목은 서버 ID 확정 전까지 타임라인 상세 클릭 및 배너 종료/클릭이 비활성화·보호되고 은은한 동기화 상태를 표시한다.
- [ ] 네트워크 오류 또는 `409 ACTIVE_TIMER_CONFLICT` 발생 시 임시 변경을 이전 상태로 원복하고 알림 토스트를 표시하며(409 시 필수 슬라이스 경량 동기화), 수유(`breastfeeding`)·분유(`formula`) 변경 시 로컬 프리필 힌트가 즉시 갱신된다.
- [ ] 프론트엔드 라이브 스토어 및 트래커 UI 테스트로 낙관적 반영, 연속 클릭, 동일 타이머 중복 방지, 실패 롤백, 409 복구, 8개 재조회 미발생을 검증한다.
