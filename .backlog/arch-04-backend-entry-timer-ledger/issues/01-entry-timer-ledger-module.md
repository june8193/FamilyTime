# 01 — Entry & Active Timer 원장 모듈 구현

**Spec:** [spec.md](../spec.md)

**What to build:** `Entry` 생성·수정·소프트 삭제·복구, `Active Timer` 시작·종료·보정·취소, 타임라인 조회, 프리필 계산을 캡슐화한 `Entry` & `Active Timer` 원장 모듈을 구현하고, 인메모리 SQLite 세션을 통해 4개 충돌 경로 모두 통일된 `ACTIVE_TIMER_CONFLICT` 도메인 예외를 발생시킴을 검증합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 원장 모듈이 `Entry` 및 `Active Timer`의 생성, LWW 부분 병합 수정, 포인트 활동 `ended_at` 보정, 소프트 삭제, 복구, 타이머 생명주기 전이를 모두 처리한다.
- [ ] 생성, 수정(`ended_at` 해제), 타이머 시작, 삭제 복구 4개 경로 모두 동일한 충돌 해석기를 통해 상대 `Member` 표시명이 포함된 `ActiveTimerConflict` 예외를 발생시킨다.
- [ ] `db_session` 기반 `pytest` 테스트가 HTTP 레이어 없이 원장의 모든 상태 전이, 4개 충돌 경로, 프리필 힌트 계산을 직접 검증한다.
