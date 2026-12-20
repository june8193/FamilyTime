# 01 — 식단(diet) 카테고리 및 기본 활동 유형 백엔드

**Spec:** [spec.md](../spec.md)

**What to build:** `GLOSSARY.md`에 `diet`(식단) 카테고리를 반영하고, 트래커 카테고리 허용 목록 확장, Alembic 마이그레이션을 통한 `diet` 기본 `Activity Type` 4종(`meal` 식사, `snack` 간식, `water` 수분, `alcohol` 음주, 모두 `supports_timer = false`) 시드, 각 유형의 `Entry.details` 스펙 검증·정규화, 프리셋(`EntryFieldPreset`) 및 수분 직전 섭취량 prefill(`water_last_amount_ml`)을 백엔드 엔드투엔드로 구현합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `GLOSSARY.md`의 `Category` 정의에 `diet`(식단)가 추가되고, 트래커 생성 API가 `category = "diet"`를 허용하며 `babycare` 전용 필드(`birth_date`, 밤잠 시간대) 격리 및 카테고리 변경 불가 불변식을 유지한다.
- [ ] Alembic 마이그레이션으로 `diet` 기본 `Activity Type` 4종(`meal` 식사, `snack` 간식, `water` 수분, `alcohol` 음주, 모두 `supports_timer = false`)이 시드되며, `diet` 트래커 생성 즉시 조회·사용 가능하고 다른 카테고리(`babycare`, `workout`, `general`)와 격리된다.
- [ ] `meal` (`meal_type` 필수 select `아침`/`점심`/`저녁`/`야식`, `menu` 선택 text, `calories_kcal` 선택 정수 `>= 0`), `snack` (`menu` 선택 text, `calories_kcal` 선택 정수 `>= 0`), `water` (`amount_ml` 선택 정수 `1~5000`), `alcohol` (`drink_type` 선택 select `맥주`/`소주`/`와인`/`위스키`/`기타`, `amount` 선택 text, `calories_kcal` 선택 정수 `>= 0`) 스펙이 생성·수정을 검증·정규화하며 잘못된 입력 시 `422`를 반환한다.
- [ ] 각 텍스트/숫자 필드(`menu`, `calories_kcal`, `amount_ml`, `amount`, `memo`)에 대한 입력 프리셋 등록·조회 및 `meal_type`·`drink_type` 서브타입 색상 오버라이드·루틴 규칙 필터가 정상 동작한다.
- [ ] 엔트리 prefill API가 `diet` 트래커의 가장 최근 `water` 기록에서 `water_last_amount_ml`를 반환한다.
- [ ] 사전 합의된 백엔드 테스트 심(`TestClient` + `:memory:` SQLite with Alembic migrations)으로 마이그레이션 시드, 카테고리 격리, 4종 스펙 검증·정규화, 프리셋, `water_last_amount_ml` prefill, RBAC를 검증한다.
