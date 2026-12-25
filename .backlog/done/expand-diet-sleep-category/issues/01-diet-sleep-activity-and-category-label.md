# 01 — 식단/수면 카테고리 라벨 전환 및 수면 Activity Type·밤잠 시간대 설정

**Spec:** [spec.md](../spec.md)

**What to build:** 내부 `Category` 코드 `diet`를 유지한 채 UI 표시명과 `GLOSSARY.md` 용어를 `식단/수면`으로 전환하고, `diet` `Category`에 built-in `sleep`(`수면`, 타이머·밤잠/낮잠) `Activity Type`을 시드하며, 성인 기준 기본 밤잠 시간대(`21:00`~`06:00`)와 트래커 설정 편집·기본값 복원 및 수면 기록(타이머·직접 입력)을 엔드투엔드로 동작하게 만든다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] `diet` `Category`의 내부 코드는 `diet`로 유지되며, UI 카테고리 라벨·배지·선택기 및 `GLOSSARY.md`에 `식단/수면`으로 표시된다.
- [ ] Alembic 마이그레이션이 `category='diet'`용 built-in `sleep`(`수면`, `supports_timer=true`) `Activity Type`을 시드하고, 기존 `diet` `Tracker` 중 기본값(`18:00`~`05:00`) 그대로인 항목만 `21:00`~`06:00`으로 갱신한다(`babycare` `Tracker`와 수동 변경된 `diet` `Tracker`는 유지).
- [ ] 신규 `diet` `Tracker` 생성 시 밤잠 기준 시간대 기본값이 `night_sleep_start='21:00'`, `night_sleep_end='06:00'`으로 저장되며, `babycare` `Tracker`는 기존 `18:00`~`05:00` 기본값을 유지한다.
- [ ] 트래커 설정 화면에서 `sleep` `Activity Type`을 가진 `diet` `Tracker`에 밤잠 기준 시간대 설정 섹션이 노출되고, `기본값 복원` 실행 시 `diet`는 `21:00`~`06:00`, `babycare`는 `18:00`~`05:00`으로 복원된다.
- [ ] `Member`가 `diet` `Tracker`에서 `Active Timer`(시작/종료)와 직접 시간 입력 양쪽으로 `수면`을 기록할 수 있고, 트래커의 밤잠 기준 시간대에 따라 `밤잠`/`낮잠`이 자동 제안되며 타임라인에 정상 표시된다.
- [ ] Backend HTTP/MCP(`get_tracker_detail`) 테스트 및 Frontend 컴포넌트·스토어 통합 테스트가 통과하며, 기존 `babycare` 수면 동작 및 `diet` 식사·간식·음주 기록에 회귀가 없다.
