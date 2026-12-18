# 01 — 단일 기간 지표 집계 모듈 구축

**Spec:** [spec.md](../spec.md)

**What to build:** 기간 유효성 검증(`ValueError`), 단일 자정 수면 인터벌 클램핑·분할, 10개 육아 `Category` 지표 누적을 수행하는 `in-process` 기간 집계 모듈을 구현하고 경계·자정·DST 테스트를 추가합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 기간 검증 실패(`start_date > end_date`, 90일 초과) 시 `HTTPException`이 아닌 순수 `ValueError`를 발생시킨다.
- [ ] 단일 집계기가 10개 지표(`formula_ml`, `formula_count`, `breastfeeding_*`, `baby_food_count`, `night/nap_sleep_minutes`, `diaper_*`)와 자정 걸침 수면 클램핑·분할을 처리한다.
- [ ] `in-process` `pytest` 테스트가 자정 경계, 기간 클램핑, 10개 지표 합산, 잘못된 기간 입력을 직접 검증한다.
