# 02 — 전 카테고리 경과 요약 정책 도메인화 및 운동·일반 트래커 배너 노출

**Spec:** [spec.md](../spec.md)

**What to build:** 경과 요약의 `Category`별 합성 항목(`babycare`: `__meal__`/`마지막 식사`, `workout`: `__workout__`/`마지막 운동`, `general`: `__any__`/`마지막 기록`), 기본 항목 계산, 코드 매칭 및 유효 키 필터링을 순수 도메인 모듈로 분리하고, 홈 화면의 `babycare` 전용 제한을 해제해 `workout`과 `general` `Tracker`에서도 경과 요약 배너가 동작하게 한다.

**Blocked by:** 01-tracker-elapsed-summary-settings-and-banner-storage

**Status:** ready-for-agent

- [ ] `Category`별 합성 항목(`babycare`=`마지막 식사`, `workout`=`마지막 운동`, `general`=`마지막 기록`)과 기본 키 목록이 도메인 모듈로 정의된다.
  - `babycare`: `['__meal__', 'sleep', 'diaper']`
  - `workout`: `['__workout__', 'strength', 'cardio']`
  - `general`: `['__any__']` + `display_order` 순 활성 `Activity Type` 최대 2개
- [ ] `workout`과 `general` 트래커의 선택 옵션 및 배너에 `마지막 식사`가 노출되지 않는다.
- [ ] `workout`의 `마지막 운동`(`__workout__`)과 `general`의 `마지막 기록`(`__any__`)은 해당 `Tracker` 내 모든 `Activity Type`의 `Entry` 및 `Active Timer`를 대상으로 경과 시간(`진행 중` / `formatElapsedSince` / `-`)을 계산한다.
- [ ] 활성 `Activity Type`이 0개인 `Tracker`(예: 초기 `general` 트래커)에서는 홈 화면 경과 요약 배너가 자동으로 숨겨진다.
- [ ] 도메인 단위 테스트 및 `TrackerShell` 카테고리 격리 통합 테스트가 `babycare`, `workout`, `general`(0개/1개 이상 활동) 시나리오를 모두 검증한다.
