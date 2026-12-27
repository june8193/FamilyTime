# 01 — 운동 윈도우 단일 패스 집계 확장

**Spec:** [spec.md](../spec.md)

**What to build:** 운동 윈도우 집계 모듈이 기존 통계 지표와 함께 AI 복사에 필요한 활동별 초 단위 합산, 수동 `duration_seconds` 사용 여부, 근육 부위명 매핑, 벤치마크 건수를 단일 패스로 산출하도록 확장하고, 시간 우선순위(`duration_seconds` > 타이머 경과 > `duration_minutes`) 불변식을 단일 지점에 모은다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 운동 윈도우 집계 결과에 AI 복사에 필요한 초 단위 합산, 수동 `duration_seconds` 사용 플래그, 근육 부위 정보, 벤치마크 건수가 포함되며 단일 패스로 계산된다.
- [ ] 시간 계산 우선순위(`duration_seconds` > 타이머 경과 > `duration_minutes`) 및 `is_benchmark` 판정 규칙이 기존 통계 출력과 완전히 일치한다.
- [ ] 외부 API 응답 스키마 변경 없이 사전 합의된 테스트 심(`Backend Stats & AI Copy Integration Seam`)으로 신규 집계 결과와 기존 통계 테스트가 모두 통과한다.
