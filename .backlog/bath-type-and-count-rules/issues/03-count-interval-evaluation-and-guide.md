# 03 — 횟수 누적 규칙 평가 엔진 및 일과 가이드·배지 표시

**Spec:** [spec.md](../spec.md)

**What to build:** 프론트엔드 도메인 타입·트랜스포트·일과 규칙 평가 엔진에 `count_interval`을 통합하여, 가장 최근 대상 기록 이후 기준 기록 누적 횟수를 계산하고 `다음 규칙` 진행률(`upcoming`), 상단 가이드 카드(`active`/`overdue`/`restricted`), 퀵 액션 배지, 설정 목록 요약 문구까지 실시간으로 반영합니다.

**Blocked by:** 02-count-interval-rule-schema-and-api

**Status:** ready-for-agent

- [ ] 프론트엔드 도메인 타입과 HTTP/인메모리 트랜스포트가 `rule_type: 'count_interval'`, `target_activity_filters`, `target_count`를 송수신함
- [ ] 가장 최근 대상 활동(+`target_activity_filters`) 이후 기록된 기준 활동(+`source_activity_filters`) 건수를 정확히 집계하고, 대상 기록이 없으면 전체 기준 기록 건수를 집계하며, 대상 기록 추가 시 카운트가 `0`으로 리셋됨
- [ ] 대상 기록과 기준 기록이 모두 `0`건이면 `inactive`, `0 <= count < target_count`(이력 존재)이면 `upcoming`, `count === target_count`이면 `active`/`restricted`, `count > target_count`이면 권장 규칙은 `overdue`·제한 규칙은 `restricted`로 전이됨
- [ ] `active_window` 밖이거나 대상 활동 `Active Timer` 실행 중이거나 비활성화된 활동만 남은 경우 `inactive` 처리되며, 삭제·변경된 커스텀 필터 옵션에도 예외 없이 안전하게 동작함
- [ ] `일과 가이드`의 `다음 규칙` 영역에 진행률(예: `2/3회 · 1회 남음`)이 표시되고, 발동·초과 시 상단 가이드 카드와 대상 활동 퀵 액션 배지가 노출됨
- [ ] 설정 목록 요약 문구가 `목욕(물목욕) 3회 누적 → 목욕(거품목욕)`(적용 시간대 포함 시 ` · HH:MM~HH:MM`) 형식으로 표시되며 프론트엔드 테스트가 통과함
