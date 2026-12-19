# 03 — 운동 트래커 기본 활동 유형 및 세트 기록 백엔드

**Spec:** [spec.md](../spec.md)

**What to build:** `workout` 카테고리의 기본 제공 `Activity Type` 3종(`strength` 근력 운동, `cardio` 유산소, `mobility` 스트레칭/회복, 모두 `supports_timer = true`)을 시드 및 활동 유형 스펙 시스템에 추가하고, 근력 운동의 `exercise_name`·`body_part`(선택)·`sets` 배열(`weight_kg >= 0` 선택, `reps >= 1` 필수)과 유산소 `distance_km`·`calories_kcal` 검증·영속화·프리셋 지원을 백엔드 엔드투엔드로 구현합니다.

**Blocked by:** 01-tracker-category-and-subject-removal-backend

**Status:** ready-for-agent

- [ ] `workout` 카테고리용 기본 `Activity Type` 3종(`strength` 근력 운동, `cardio` 유산소, `mobility` 스트레칭/회복, 모두 `supports_timer = true`)이 DB 마이그레이션/시드 및 조회 경로에 등록되어 운동 트래커 생성 즉시 사용 가능하다.
- [ ] `strength` 스펙이 `exercise_name`(필수 text), `body_part`(선택 select: `가슴`·`등`·`하체`·`어깨`·`팔`·`코어`·`전신`), `sets`(필수 비어 있지 않은 배열 `[{ weight_kg?: number >= 0, reps: int >= 1 }]`)를 검증·정규화하며, 잘못된 세트 입력(빈 배열, `reps < 1`, `weight_kg < 0`) 시 `422`를 반환한다.
- [ ] `cardio` (`exercise_name` 선택 text, `distance_km` 선택 number `>= 0`, `calories_kcal` 선택 int `>= 0`) 및 `mobility` (`exercise_name` 선택 text) 스펙의 생성·수정·타이머 시작/종료/수정(`Entry.details`)이 동작한다.
- [ ] `exercise_name` 필드에 대한 입력 프리셋(`EntryFieldPreset`) 등록·조회·정렬이 `workout` 트래커에서도 정상 동작한다.
- [ ] 사전 합의된 백엔드 테스트 심(`TestClient` + `:memory:` SQLite with Alembic migrations)으로 시드, 세트 배열 검증(맨몸 운동 포함), 타이머 연동, 프리셋을 검증한다.
