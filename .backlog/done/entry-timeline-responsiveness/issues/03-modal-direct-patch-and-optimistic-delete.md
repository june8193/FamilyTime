# 03 — 상세 모달·보정 시트 스토어 통합 및 낙관적 삭제

**Spec:** [spec.md](../spec.md)

**What to build:** `Entry` 상세 모달과 `Active Timer` 보정 시트의 직접 `fetch` 호출을 `TrackerLiveStore` 액션으로 통합한다. 수정·보정 저장은 서버 1회 응답 확인 후 즉시 닫고 응답값으로 타임라인·배너를 직접 패치(오류 시 모달 유지 + 인라인 에러)하며, 삭제·되돌리기는 0ms 낙관적 즉시 반영으로 전환한다.

**Blocked by:** 02-optimistic-quick-actions-and-timer-banner

**Status:** resolved

- [ ] `EntryDetailModal`과 `ActiveTimerSheet`의 직접 `fetch` 호출을 `TrackerLiveStore` 액션(`updateEntry`, `deleteEntry`, `updateTimer`, `stopTimerWithCorrection`, `cancelTimer`)으로 일원화해 모든 요청에 `X-Client-Id` 헤더가 포함된다.
- [ ] 상세 모달 수정 저장 및 타이머 보정 시트의 진행 정보 저장·보정 후 종료는 서버 1회 응답 확인 후 즉시 모달을 닫고, 응답값으로 타임라인과 `Active Timer` 배너를 직접 패치한다(8개 API 재조회 없음).
- [ ] 수정·보정 저장 시 서버 검증 오류(422)나 충돌(409/404)이 발생하면 모달을 닫지 않고 인라인 에러를 유지해 입력값 손실을 방지하며, 충돌 시 기존 충돌 안내 및 필수 슬라이스 경량 동기화를 수행한다.
- [ ] `Entry` 삭제 확인 시 모달이 즉시 닫히고 타임라인에서 즉시 제거되며 되돌리기 토스트를 표시하고, 삭제 API 실패 시 항목을 원복하고 알림 토스트를 표시한다.
- [ ] 되돌리기(복구) 클릭 시 타임라인에 즉시 복원되며 `POST /restore` 응답으로 확정되고, 실패/409 시 원복 및 알림 토스트를 표시한다.
- [ ] 프론트엔드 라이브 스토어 및 모달/시트/트래커 통합 테스트로 1회 응답 닫힘, 인라인 에러 유지, 낙관적 삭제·복구 및 실패 원복을 검증한다.
