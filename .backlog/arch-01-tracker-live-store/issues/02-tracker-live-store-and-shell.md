# 02 — Tracker 라이브 스토어 구축 및 메인 기록·타이머 흐름 전환

**Spec:** [spec.md](../spec.md)

**What to build:** 전송 포트를 주입받는 단일 `Tracker` 라이브 스토어를 구축하고, 메인 기록·타이머 흐름(`Subject`/`Tracker` 선택, 타임라인, 빠른 입력, `Active Timer`, 되돌리기 복구, SSE 및 포그라운드 재동기화)을 스토어와 토스트 컨트롤러로 전환합니다.

**Blocked by:** `01-transport-port-and-adapters`

**Status:** ready-for-agent

- [ ] `Tracker` 라이브 스토어가 SSE 이벤트 유형(`tracker_updated`, `routine_rules_updated`, `notices_updated`)에 따라 필요한 영역만 선택적으로 재조회하고, `visibilitychange`/`online` 시 전체 재동기화를 수행한다.
- [ ] `Entry` 삭제 후 되돌리기 복구 시 409 `Active Timer` 충돌 또는 실패가 발생하면 조용히 무시하지 않고 명확한 경고 알림을 표시한다.
- [ ] 스토어의 `in-process` 테스트가 인메모리 어댑터를 통해 초기 로드, SSE 선택적 갱신, 포그라운드 재동기화, 409 충돌 처리를 검증한다.
- [ ] 메인 셸의 `Entry`·`Active Timer`·`Subject` 흐름이 새 스토어와 토스트 컨트롤러를 통해 기존과 동일하게 동작한다.
