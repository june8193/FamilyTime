# 04 — `일과 규칙` 텍스트 필터 및 `일일 목표` 규칙 CRUD

**Spec:** [spec.md](../spec.md)

**What to build:** `RoutineRule`에 `text` 필드(`exercise_name` 등) 일치 필터와 `daily_goal` 규칙 유형(`target_unit`: `sets` | `entries`, `activated_date`: `YYYY-MM-DD`)을 추가해 DB 마이그레이션·API 검증·SSE 브로드캐스트·규칙 설정 모달 CRUD까지 엔드투엔드로 동작하게 만든다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Alembic 마이그레이션으로 `routine_rules` 테이블에 nullable `target_unit` 및 nullable `activated_date` 컬럼이 추가된다.
- [ ] `source_activity_filters`(및 적용 가능한 필터)에서 `ActivityTypeSpec`에 정의된 `text` 필드(예: `exercise_name`)에 대한 비어 있지 않은 문자열 필터가 서버 검증 및 응답 스키마에서 허용된다.
- [ ] `daily_goal` 규칙의 불변식(`intent="recommended"`, `source_activity_type_ids` 필수, `target_count` 1~99, `target_unit` in `("sets", "entries")`, `activated_date` `YYYY-MM-DD` 또는 `null`, 타 규칙 전용 필드 금지)이 생성·수정 API에서 강제된다.
- [ ] `Owner` / `Editor`가 `activated_date`를 변경(PATCH)하면 DB에 반영되고 `routine_rules_updated` SSE 이벤트가 발행된다. `Viewer`는 생성·수정·삭제·활성화가 거부된다(403).
- [ ] 트래커 설정의 일과 규칙 모달에서 `일일 목표` 유형 선택, 목표 수량·단위(`세트 수` / `기록 건수`) 입력, 활동별 `text` 필터(예: 종목명 입력 및 기존 프리셋 추천/선택 지원) 설정과 저장·편집·삭제가 동작한다.
- [ ] Backend HTTP API 통합 심 및 Frontend `TrackerShell` 통합 심 테스트가 모두 통과한다.
