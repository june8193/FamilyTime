# 01 — Routine Rule 프로젝션 및 초안 컴파일러 모듈 구축

**Spec:** [spec.md](../spec.md)

**What to build:** 기존 일과 규칙 평가 및 필터 정제 모듈에 가이드/미리보기/목록 요약 프로젝션, 비활성 `Activity Type` 참조 감지, 그리고 순수 초안 리듀서·검증·payload 컴파일러를 통합하고 `in-process` 단위 테스트를 구축합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `(rules, entries, activeTimers, activityTypes, nowMs)`로부터 트리거 카드, 다가오는 규칙, 포맷된 부제목, 빠른 기록 배지 맵이 한 번에 프로젝션된다.
- [ ] 순수 초안 컴파일러가 규칙 초기화, `source_activity_filters` 토글/정리, 비활성 `Activity Type` 제거, `0..48h`/`0..59m` 및 `HH:MM` 검증, 실시간 미리보기 모델 생성, payload 직렬화를 처리한다.
- [ ] `in-process` 단위 테스트가 초안 검증 순열, 스테일 필터 정리, 미리보기/가이드 프로젝션, 비활성 참조 감지를 DOM 없이 직접 검증한다.
