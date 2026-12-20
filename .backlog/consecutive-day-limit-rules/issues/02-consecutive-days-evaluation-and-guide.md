# 02 — 연속 사용일 제한(consecutive_days) 상태 머신 평가, 장기 이력 병합 및 일과 가이드 표시

**Spec:** [spec.md](../spec.md)

**What to build:** 프론트엔드 타입·트랜스포트·트래커 스토어에 `consecutive_days` 필드 및 장기 이력 조회/병합을 연동하고, 프로토타입에서 확정된 상태 머신과 `일과 가이드`(`RoutineGuideSection`) · 퀵 액션 배지(`QuickActionBar`) 표출을 구현합니다.

**Blocked by:** 01-consecutive-days-rule-schema-and-api

**Status:** ready-for-agent

- [ ] 트래커 스토어가 루틴 규칙 및 변경 이벤트에 맞춰 장기 이력을 조회하고 현재 로드된/낙관적 `entries`와 `entry.id` 기준으로 중복 제거·병합하여 루틴 평가 컨텍스트에 전달함
- [ ] `consecutive_days` 평가가 로컬 달력 날짜(`YYYY-MM-DD`, 자정 00:00 기준)로 매칭 `Entry`를 집계(하루 다회 도포 = 1일)하고, 상한 도달 전 미사용 시 리셋, 상한 당일(`upcoming`: `M/M일차 · 내일부터 R일 휴약 예정`), 상한 다음 날 00:00부터 휴약(`restricted`: `휴약 D/R일차 · M/D부터 사용 가능`), 휴약 중 예외 사용 시 당일 `restricted` 유지 및 마지막 사용일 다음 날부터 `R`일 재휴약, `R`일 연속 미사용 완료 시 `inactive` 해제를 정확히 계산함
- [ ] 활성 `target` 활동이 없거나 대상 활동의 `Active Timer`가 실행 중일 때는 `inactive`로 평가됨
- [ ] `일과 가이드`에서 사용 진행 중(`upcoming`) 상태는 접기/펼치기 가능한 `다음 규칙` 영역에 진행 현황으로 표시되고, 휴약(`restricted`) 상태만 상단 `일과 가이드` 제한 카드 및 퀵 액션 `제한` 배지로 강조됨
- [ ] 커스텀 `Activity Type`의 `select` 옵션이 변경·삭제되더라도 평가 시 예외 없이 안전하게 처리되며 관련 프론트엔드 테스트가 통과함
