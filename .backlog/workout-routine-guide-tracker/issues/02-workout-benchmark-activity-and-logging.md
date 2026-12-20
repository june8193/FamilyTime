# 02 — 운동 `기록 측정` 기본 활동 유형 및 기록 흐름

**Spec:** [spec.md](../spec.md)

**What to build:** `workout` 카테고리에 기본 활동 유형 `기록 측정`(`benchmark`, 즉시 기록)을 추가하여, DB 마이그레이션 시드·백엔드 검증·Entry CRUD·빠른 기록 모달·타임라인 표시·입력 프리셋·이전 기록 복사까지 엔드투엔드로 동작하게 만든다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] Alembic 마이그레이션으로 `workout` 카테고리에 기본 활동 유형 `기록 측정`(`code: "benchmark"`, `supports_timer: false`, `display_order: 4`)이 시드된다.
- [ ] `benchmark` 필드 스펙이 `exercise_name`(필수 텍스트, 최대 120자, 프리셋 지원), `metric_value`(필수 숫자, 0 이상), `unit`(필수 선택: `회`, `kg`, `초`, `분`, `km`, `m`)으로 정의되고 서버·클라이언트에서 일관되게 검증된다.
- [ ] 홈 빠른 기록 바에서 `기록 측정` 선택 시 타이머 없이 즉시 기록 모달이 열리고, 종목명 프리셋 칩과 이전 기록 복사가 정상 동작한다.
- [ ] 타임라인 및 상세 모달에서 `기록 측정` 기록의 종목명·측정값·단위·메모가 가독성 있게 표시되고 수정·삭제할 수 있다.
- [ ] 다른 카테고리(`babycare`, `diet`, `general`) 트래커에는 `기록 측정` 활동이 노출되지 않는다.
- [ ] Backend HTTP API 통합 심 및 Frontend `TrackerShell` 통합 심 테스트가 모두 통과한다.
