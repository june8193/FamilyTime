# 01 — Activity Type 카탈로그 및 Entry 초안 코덱 모듈 구축

**Spec:** [spec.md](../spec.md)

**What to build:** 사전 정의 `Activity Type`과 커스텀 `Activity Type`을 통합 선언형 디스크립터로 정의하고, 단일 `Entry` 초안(Draft) 수화·직렬화 코덱과 요약 포매터·메타 파생 함수를 제공하는 `in-process` 카탈로그 모듈을 구축 및 검증합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 9개 기본 `Activity Type`과 커스텀 `field_schema`가 동일한 필드 디스크립터 구조로 해석되며, 수면 시각 제안 및 모유 반대쪽 추천 규칙이 카탈로그에 보존된다.
- [ ] 단일 `Entry` 초안 코덱이 `Entry`·`Active Timer`·프리필 기반 기본값으로부터 초안을 수화하고 서버 전송용 `details` payload로 무손실 직렬화한다.
- [ ] `in-process` 단위 테스트가 모든 기본/커스텀 `Activity Type`의 수화↔직렬화 왕복, `Active Timer` 세부 속성 보존, 타임라인 요약 포맷, 프리셋/필터/서브타입 메타 파생을 직접 검증한다.
