# 03 — 루틴 규칙 설정 모달(RoutineRuleModal) 연속 사용일 유형 편집 및 요약 UI

**Spec:** [spec.md](../spec.md)

**What to build:** 루틴 규칙 설정 모달과 규칙 목록 요약에서 `연속 사용일`(`consecutive_days`) 규칙을 생성·수정·미리보기·요약 표시할 수 있도록 UI와 폼 상태 검증을 확장합니다.

**Blocked by:** 02-consecutive-days-evaluation-and-guide

**Status:** ready-for-agent

- [ ] `RoutineRuleModal` 규칙 유형 선택에 `연속 사용일` 옵션이 추가되며, 선택 시 규칙 성격(`intent`)은 `제한`으로 고정·안내됨
- [ ] 기준 활동(복수 선택)과 기존 2단계 선택형 세부 필터 칩, `최대 연속 사용 일수`(1~90일), `필요 휴약 일수`(1~90일), 선택적 대상 활동, 안내 메시지 입력 및 유효성 검증이 동작함
- [ ] 모달 하단 실시간 미리보기(`RoutineGuideCard`)가 휴약 상태 카드 형태를 즉시 반영함
- [ ] 트래커 설정의 루틴 규칙 목록에서 `consecutive_days` 규칙 요약 문구(예: `연고(스테로이드) · 최대 5일 연속 → 2일 휴약`)가 읽기 쉽게 표시됨
- [ ] 규칙 생성·수정·미리보기·요약 표시에 대한 프론트엔드 테스트가 통과함
