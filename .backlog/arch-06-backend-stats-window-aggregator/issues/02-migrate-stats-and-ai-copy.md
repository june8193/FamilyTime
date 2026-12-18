# 02 — 통계·AI 상담 포매터 전환 및 라우터 경계 통일

**Spec:** [spec.md](../spec.md)

**What to build:** 통계 응답 생성기와 AI 상담 Markdown 생성기를 단일 기간 집계 모듈의 얇은 포매터로 전환하고, 통계 라우터의 SQLite 조회 경계 통일(`started_at < window_end_utc`) 및 `ValueError -> HTTP 400` 매핑을 적용해 `HTTPException` 누수와 중복 누적 코드를 제거합니다.

**Blocked by:** `01-window-metrics-aggregator`

**Status:** ready-for-agent

- [ ] 통계 엔진과 AI 상담 복사 모듈의 중복 10-지표 누적기 및 중복 수면 분할 루프가 제거되고 단일 집계 모듈 결과를 포맷팅한다.
- [ ] AI 상담 복사 모듈 내부의 `HTTPException` 직접 발생이 제거되고 라우터가 `ValueError`를 HTTP 400으로 매핑한다.
- [ ] 두 엔드포인트가 동일한 기간 쿼리 경계를 사용하며, 동일 데이터에 대해 통계 수치와 AI 상담 수치가 정확히 일치함을 검증한다.
- [ ] 기존 `test_stats_api` 및 `test_ai_copy_api`를 포함한 백엔드 전체 `pytest` 스위트가 통과한다.
