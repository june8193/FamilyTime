# 05 — 운동 트래커 요약·통계 및 AI 운동 일지 복사

**Spec:** [spec.md](../spec.md)

**What to build:** 운동(`workout`) 트래커의 `요약·통계` 탭과 AI 운동 일지 복사를 백엔드·프론트엔드 엔드투엔드로 구현합니다. 주간 운동 빈도(주별 운동 일수), 일/기간별 총 세트 수와 총 볼륨($\sum \text{중량} \times \text{횟수}$) 추이, 부위별 볼륨·세트 비중, 유산소 요약(총 시간·거리·칼로리)을 집계·시각화하고, 운동 전용 Markdown AI 복사 포맷을 제공합니다.

**Blocked by:** 03-workout-builtin-types-and-set-logging-backend, 04-workout-entry-and-set-logging-ui

**Status:** ready-for-agent

- [ ] 백엔드 통계 API가 `workout` 트래커에 대해 기간 내 주간 운동 빈도(주별 운동 일수), 총 세트 수, 총 볼륨($\sum \text{weight\_kg} \times \text{reps}$), 일별 볼륨/세트 추이, 부위별 세트·볼륨 비중, 유산소 요약(총 시간·거리·칼로리)을 정확히 집계해 반환한다.
- [ ] 백엔드 AI 복사 API가 `workout` 트래커 요청 시 운동 일지 전용 Markdown(기간 요약, 주간 빈도·총 세트·총 볼륨, 종목/세트별 상세 로그, 유산소·스트레칭 요약)을 생성한다.
- [ ] 프론트엔드에서 `workout` 트래커 선택 시 `요약·통계` 탭과 `AI 복사` 버튼이 활성화되며, 운동 전용 KPI 카드, 일별 볼륨/세트 차트, 부위별 분포, 유산소 요약 및 AI 복사 모달이 렌더링된다.
- [ ] 사전 합의된 백엔드(`TestClient` + `:memory:` SQLite) 및 프론트엔드(Vitest + RTL) 테스트 심으로 운동 통계 집계 정확도, AI 복사 포맷, 운동 대시보드 렌더링을 검증한다.
