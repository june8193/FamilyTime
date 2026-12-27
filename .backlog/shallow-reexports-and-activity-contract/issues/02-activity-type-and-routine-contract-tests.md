# 02 — Activity Type 및 운동 루틴 교차 계약 테스트 추가

**Spec:** [spec.md](../spec.md)

**What to build:** 백엔드 `Activity Type` 명세·운동 루틴 스키마와 프론트엔드 카탈로그·인메모리 어댑터가 `side`, `duration_seconds`, `goal_per_side`, `is_benchmark` 및 핵심 `built-in` 활동 규칙에서 일치함을 자동으로 검증하는 교차 계약 테스트를 추가한다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [x] 백엔드와 프론트엔드 양쪽의 핵심 `Activity Type` 코드, `template_fields`(`side`, `duration_seconds` 등), `goal_per_side` 제약, `is_benchmark` 규칙을 대조하는 계약 테스트가 존재하고 통과한다.
- [x] 인메모리 어댑터의 운동 루틴 `goal_per_side` 검증이 백엔드 검증 규칙과 일관된 거부/허용 결과를 반환함이 테스트로 확인된다.
- [x] 만약 계약에 걸리는 기존 불일치가 발견되면 최소 범위로 정합성을 맞추거나 명확히 문서화하고, 프론트엔드·백엔드 전체 테스트가 통과한다.

## 발견 및 조치 내역
- **수정(정합성 맞춤)**: `inMemoryTrackerTransport.ts`의 운동 루틴 항목 검증이 백엔드 `schemas.py` 대비 누락/완화되어 있던 7건(`regular`의 `metric_unit` 금지, `goal_type='none'` 시 `goal_value` 금지, 양의 목표의 `goal_value` 필수·정수·상한 `100000`, `benchmark`의 `metric_unit` 필수·`BENCHMARK_UNITS` 검증, `benchmark`의 `goal_type`/`goal_value` 금지)을 422 거부로 일치시킴.
- **문서화(ADR-0001 기준 의도적 차이 유지)**: 텍스트 `max_length` 힌트(현재 `benchmark.exercise_name`만 `maxLength: 120` 설정) 및 일부 내장 정수 필드(`formula.amount_ml`, `baby_food.amount_g`)의 프론트 `step: 'any'`(UI 입력 UX용; `calories_kcal`는 `step: '1'` 선언)와 백엔드 `integer_only=True` 엄격 검증 차이는 ADR-0001(서버 검증 책임)에 따라 백엔드를 단일 진실 공급원으로 유지.
