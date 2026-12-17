# 01 — 필드 프리셋 API · DB 스키마 · 기록 시트 인라인 칩 (방식 A)

**Spec:** [spec.md](../spec.md)

**What to build:** `entry_field_presets` 테이블과 Alembic 마이그레이션, 프리셋 조회·생성·삭제 REST API(`GET`/`POST`/`DELETE`) 및 권한·필드·값 검증을 구현하고, 기록 시트(신규 `Entry`, `Entry` 수정, `Active Timer`)의 지원 필드 아래에 UI 프로토타입 방식 A 인라인 칩 UI(이어붙이기 토글/덮어쓰기, `+ "<값>" 저장`, `+ 추가`, `편집`/`완료` 삭제 토글)를 엔드투엔드로 구현합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `entry_field_presets` 테이블(`tracker_id`, `activity_type_id`, `field_key`, `value`, `display_order`, `created_by`, 타임스탬프)과 `(tracker_id, activity_type_id, field_key, value)` 유니크 제약 및 Alembic 마이그레이션이 적용된다.
- [ ] `GET`/`POST`/`DELETE /api/trackers/{tracker_id}/presets` 엔드포인트가 `Tracker Role` RBAC(`Owner`/`Editor` 쓰기, `Viewer` 조회 전용·쓰기 `403`, 미할당 `404`), 지원 `field_key`(공통 `memo`, 사전 정의 숫자/텍스트 필드, 커스텀 `text`/`number` 필드), 숫자 범위·공백 검증, 중복(`409`) 및 필드당 30개 상한(`422`)을 강제한다.
- [ ] 신규 `Entry`, `Entry` 수정, `Active Timer` 시트에서 `append` 필드(`memo`, `menu`, `diagnosis`, 커스텀 `text`)는 쉼표(`, `) 이어붙이기·재클릭 토글 제거로, `replace` 필드(`amount_ml`, `amount_g`, `temperature_c`, `medicine_name`, `dosage`, `hospital_name`, 커스텀 `number`)는 값 덮어쓰기로 동작한다.
- [ ] 미등록 값 입력 시 `+ "<값>" 저장` 버튼, `+ 추가` 인라인 입력, 그리고 `편집`/`완료` 토글(방식 A)을 켰을 때만 `×` 삭제가 동작하며, `Viewer` 읽기 전용 시트에서는 프리셋 UI가 숨겨진다.
- [ ] 백엔드 HTTP API 테스트와 프론트엔드 기록 시트 인라인 프리셋 테스트가 모두 통과한다.
