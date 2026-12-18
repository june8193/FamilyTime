# 02 — entries/timers 라우터를 얇은 HTTP 어댑터로 전환

**Spec:** [spec.md](../spec.md)

**What to build:** `entries` 및 `timers` HTTP 라우트 핸들러들이 직접 DB 쿼리와 도메인 전이를 수행하는 대신 원장 모듈을 호출하고 `Tracker Role` 검증, SSE 브로드캐스트, 도메인 예외→HTTP 응답 매핑만 수행하도록 전환합니다(`restore_entry` 409 계약 버그 해결 포함).

**Blocked by:** `01-entry-timer-ledger-module`

**Status:** ready-for-agent

- [ ] 10개 HTTP 라우트 핸들러가 원장 모듈 인터페이스를 호출하고 라우터 내부의 중복 LWW 병합·소프트 삭제·충돌 처리 코드가 제거된다.
- [ ] `restore_entry`가 `Active Timer` 충돌 시 원시 영문 문자열이 아닌 구조화된 `ACTIVE_TIMER_CONFLICT` 409 응답을 반환함을 HTTP 테스트로 검증한다.
- [ ] 기존 `test_entries_api` 및 `test_active_timers_and_sse` 테스트가 모두 통과한다.
