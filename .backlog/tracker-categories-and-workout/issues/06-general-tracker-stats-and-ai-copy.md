# 06 — 일반 트래커 범용 요약·통계 및 AI 복사

**Spec:** [spec.md](../spec.md)

**What to build:** 일반(`general`) 트래커의 범용 `요약·통계` 탭과 범용 AI 복사를 백엔드·프론트엔드 엔드투엔드로 구현합니다. 사용자가 생성한 커스텀 `Activity Type`을 기준으로 활동 유형별 기록 횟수, 총 소요 시간(타이머 기반 완료 기록 합계), 주간 기록 일수를 집계·시각화하고 범용 Markdown AI 복사를 제공합니다.

**Blocked by:** 02-tracker-centered-navigation-create-modal-and-settings

**Status:** ready-for-agent

- [ ] `general` 트래커 생성 시 기본 제공 `Activity Type`이 없으며, 사용자가 생성한 커스텀 `Activity Type`만으로 기록·집계가 동작한다.
- [ ] 백엔드 통계 API가 `general` 트래커에 대해 기간 내 총 기록 횟수, 주간 기록 일수, 총 소요 시간, 활동 유형별 횟수·소요 시간 분포 및 일별 기록 추이를 집계해 반환한다.
- [ ] 백엔드 AI 복사 API가 `general` 트래커 요청 시 활동 유형별 요약과 시간순 상세 기록이 포함된 범용 Markdown을 생성한다.
- [ ] 프론트엔드에서 `general` 트래커 선택 시 `요약·통계` 탭과 `AI 복사` 버튼이 활성화되며, 범용 KPI 카드, 활동 유형별 분포, AI 복사 모달이 렌더링된다.
- [ ] 사전 합의된 백엔드(`TestClient` + `:memory:` SQLite) 및 프론트엔드(Vitest + RTL) 테스트 심으로 일반 트래커 통계 집계, 범용 AI 복사 포맷, 대시보드 렌더링을 검증한다.
