# 02 — AI 복사 중복 순회 제거 및 단일 디스패치 정리

**Spec:** [spec.md](../spec.md)

**What to build:** AI 복사 모듈에서 중복 일별 순회·집계 코드를 제거하고 심화된 운동 집계 결과를 그대로 포맷팅하도록 전환하며, `Category`별 빌더 디스패치를 단일 매핑 표로 통일하고 `Entry.details` 해석 제외 키의 단일 출처를 정리한다.

**Blocked by:** 01-workout-stats-single-pass-metrics

**Status:** ready-for-agent

- [ ] 운동 AI 복사 생성이 일별 `Entry`를 재순회하여 시간·근육 부위·벤치마크를 재계산하지 않고, 01에서 확장된 단일 패스 집계 결과만 사용한다.
- [ ] `Category`별 AI 복사 디스패치(`babycare`/`workout`/`diet`/`general`)가 혼재된 `if` 분기 없이 단일 디스패치 표로 동작한다.
- [ ] `Entry.details` 해석 제외 키 중복이 정리되거나 일관성을 보장하는 단일 기준을 따른다.
- [ ] 4개 `Category`의 기존 AI 복사 마크다운 출력이 회귀 없이 유지되며 전체 백엔드 테스트가 통과한다.
