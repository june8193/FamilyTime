# 04 — 모든 제한(restricted) 루틴 규칙 공통 기록 확인 경고 모달

**Spec:** [spec.md](../spec.md)

**What to build:** `consecutive_days`를 포함한 모든 `restricted` 상태 일과 규칙에 공통으로 적용되는 확인 경고 모달을 구현하여, 제한 대상 활동(선택형 세부 필터 일치 포함)의 `Entry` 기록 또는 `Active Timer` 시작 전 사용자의 명시적 확인을 거치도록 합니다.

**Blocked by:** 02-consecutive-days-evaluation-and-guide

**Status:** ready-for-agent

- [ ] 현재 평가 상태가 `restricted`인 모든 루틴 규칙(`elapsed_interval`, `daily_window`, `count_interval`, `consecutive_days`)을 대상으로 기록/타이머 시작 전 매칭 여부를 검사함
- [ ] 퀵 액션 즉시 기록, 퀵 액션 타이머 즉시 시작, 상세 입력 모달 저장, 타임라인 직접 기록 등 모든 `Entry` 생성 및 `Active Timer` 시작 진입점에서 일관되게 동작함
- [ ] 규칙에 선택형 세부 필터가 설정된 경우(예: `연고 · 종류=스테로이드`), 입력된 `details`가 필터와 일치할 때만 경고 모달이 표시되고 비일치 옵션(예: `보습제`)은 경고 없이 즉시 저장됨
- [ ] 경고 모달이 접근 가능한 `<dialog>` 패턴으로 매칭된 제한 규칙 목록(규칙명, 제한 사유/시각, 안내 메시지)을 표시하며, `취소` 시 저장/시작을 중단하고 `그래도 기록하기` 시 정상 저장·상태 갱신됨
- [ ] 모든 진입점 및 세부 필터 매칭·취소/확인 시나리오에 대한 프론트엔드 테스트가 통과함
