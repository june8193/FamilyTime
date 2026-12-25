# 02 — 하루 고정 시간대(daily_window) 대상 활동 세부 속성 필터 지원

**Spec:** [spec.md](../spec.md)

**What to build:** 기존 `target_activity_filters` 컬럼을 재사용해(DB 마이그레이션 불필요) `하루 고정 시간대(daily_window)` 규칙의 대상 활동 세부 속성 필터(`select`, `multi_select`, `text`)를 백엔드 스키마·검증·API, 클라이언트 평가(시간대 내 완료, `Active Timer` 억제, 제한 확인 매칭)·목록 요약, 규칙 편집 모달 UI까지 엔드투엔드로 구현하여 `수면(낮잠)` 컷오프나 `식사(아침/점심/저녁)`·`수면(밤잠)` 권장 같은 정밀한 시간대 규칙을 지원합니다.

**Blocked by:** 01-diet-routine-rules-home-and-settings

**Status:** resolved

- [x] 백엔드 `POST`/`PATCH` API가 DB 마이그레이션 없이 `daily_window` 규칙의 `target_activity_filters`를 정규화·영속화하고 `GET` 응답에 포함하며, `target_activity_type_ids = []`는 계속 허용하고 `source_activity_type_ids`/`source_activity_filters`는 계속 `422`로 차단합니다.
- [x] `target_activity_filters`에 `target_activity_type_ids`에 없는 활동 ID가 있거나 `ActivityTypeSpec`의 허용 `select`/`multi_select`/`text` 필터 스펙에 맞지 않는 필드·옵션·빈 값이 전달되면 `422`를 반환합니다(부분 `PATCH`로 `target_activity_type_ids`를 비우거나 변경해 기존 필터와 불변식이 깨지는 경우 포함).
- [x] 기존 `Tracker Role` RBAC, SSE `routine_rules_updated` 브로드캐스트 및 임시 규칙 MCP 도구 검증이 일관되게 동작합니다.
- [x] 권장 `daily_window` 규칙에 `target_activity_filters`가 설정되면 해당 시간대 내 대상 활동과 세부 필터를 모두 만족하는 `Entry`가 기록되었을 때만 자동 완료(`upcoming` 전환)되고, 진행 중인 `Active Timer`도 세부 필터가 설정된 경우 일치하는 타이머만 해당 규칙을 억제합니다(필터 없는 기존 규칙 동작은 회귀 없음).
- [x] 제한 `daily_window` 규칙에 `target_activity_filters`가 설정되면 후보 `Entry.details`가 필터와 일치할 때만 기록 전 확인 모달을 띄웁니다(예: `수면(낮잠)` 제한 시 `낮잠`은 경고, `밤잠`은 즉시 기록).
- [x] 규칙 편집 모달에서 `daily_window`의 `대상 활동 따로 지정` 체크 후 대상 활동 선택 시 세부 필터 UI(`select`/`multi_select`의 `전체` + 옵션 칩, `text` 입력 + 프리셋 칩)가 노출되고, 대상 활동 또는 별도 대상 지정 해제 시 필터가 정리되며, 유효하지 않은 커스텀 옵션은 편집 진입 시 자동 정리 및 안내되고 목록 요약에 `매일 14:30 ~ 21:00 · 대상: 수면(낮잠)` 형식으로 표시됩니다.
- [x] 사전 합의된 두 테스트 심(Backend HTTP API & SSE 심, Frontend Tracker Page & Routine Evaluation 심)에서 `diet` 트래커 E2E 시나리오를 포함해 모든 검증이 통과합니다.
