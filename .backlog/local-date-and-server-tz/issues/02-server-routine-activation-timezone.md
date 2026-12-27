# 02 — 백엔드 운동 루틴 기본 활성화 날짜 타임존 기준 정리

**Spec:** [spec.md](../spec.md)

**What to build:** 운동 루틴 활성화 시 요청 본문에 날짜가 생략된 경우 서버 호스트 `date.today()` 대신 통계 집계와 동일한 타임존 해석(`resolve_tz`) 기준을 사용해 기본 날짜를 산출하고, UTC/KST 자정 경계 테스트를 추가한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 운동 루틴 활성화의 기본 날짜 산출이 호스트 `date.today()`에 의존하지 않고 `resolve_tz` 기준을 따른다.
- [ ] 명시적 날짜가 제공된 경우 기존과 동일하게 동작한다.
- [ ] UTC와 KST의 날짜가 갈리는 시각(예: UTC 16:00 = KST 익일 01:00) 경계 테스트와 전체 백엔드 테스트가 통과한다.
