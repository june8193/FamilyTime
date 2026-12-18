# 03 — RoutineRuleModal 선언형 축소 및 중복 DOM 테스트 정리

**Spec:** [spec.md](../spec.md)

**What to build:** 758줄 규모의 규칙 편집 모달이 보유한 20여 개 개별 상태, 제출 검증 로직, 미리보기 카드 계산 및 중복 JSX를 도메인 초안 컴파일러와 공유 `RoutineGuideCard`로 대체하고, 순수 검증을 위해 전체 앱을 마운트하던 중복 DOM 테스트를 슬림화합니다.

**Blocked by:** `02-shared-card-and-views-migration`

**Status:** ready-for-agent

- [ ] 규칙 편집 모달이 도메인 초안 상태·디스패치·검증 결과 및 공유 `RoutineGuideCard` 미리보기를 사용해 선언형 뷰 바인딩으로 축소된다.
- [ ] 순수 유효성 검증·필터 정리 순열은 `in-process` 도메인 테스트로 커버되고, 모달 통합 테스트는 사용자 입력→제출 바인딩과 접근성 동작에 집중한다.
- [ ] 프론트엔드 전체 테스트 스위트와 타입 체크/빌드가 모두 통과한다.
