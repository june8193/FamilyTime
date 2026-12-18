# 02 — 공통 가이드 카드 도입 및 3개 소비 뷰 프로젝션 전환

**Spec:** [spec.md](../spec.md)

**What to build:** 공유 `RoutineGuideCard` 뷰 모듈을 도입하고, 메인 셸·일과 가이드 섹션·일과 규칙 설정 목록이 각자 보유하던 수동 비활성 ID 집합 구성, 부제목 포맷팅, 요약 문자열 생성 코드를 제거해 도메인 모듈의 프로젝션 결과를 소비하도록 전환합니다.

**Blocked by:** `01-routine-rule-domain-module`

**Status:** ready-for-agent

- [ ] 공유 `RoutineGuideCard` 뷰 모듈이 구현되어 가이드 섹션의 트리거 카드 렌더링에 적용된다.
- [ ] 메인 셸의 수동 활성 ID 집합 구성 및 2단계 평가 배선이 단일 가이드 프로젝션 호출로 단순화된다.
- [ ] 일과 가이드 섹션과 일과 규칙 설정 목록의 중복 포맷터·비활성 참조 검사 코드가 제거된다.
- [ ] 기존 `RoutineRulesGuide` 및 관련 통합 테스트가 통과한다.
