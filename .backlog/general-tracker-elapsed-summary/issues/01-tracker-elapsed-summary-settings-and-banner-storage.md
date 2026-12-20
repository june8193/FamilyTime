# 01 — 트래커 경과 요약 DB 설정 저장 및 배너 스토어 연동

**Spec:** [spec.md](../spec.md)

**What to build:** `Tracker` 모델과 API에 `elapsed_summary_keys: list[str] | null` 설정을 추가하고, 기존 `localStorage` 기반이던 `ElapsedSummaryBanner` 상태 저장·조회를 서버 DB 및 `TrackerLiveStore` 연동으로 전환한다. B안(`null`=기본값, `[]`=배너 숨김)과 `Tracker Role` 권한(`Owner`/`Editor`만 수정 가능, `Viewer` 읽기 전용)을 종단간(E2E)으로 동작하게 한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `Tracker`에 `elapsed_summary_keys` 컬럼(nullable JSON 문자열 배열, 기본값 `null`)을 추가하는 DB 마이그레이션 및 ORM/응답 스키마 직렬화가 동작한다.
- [ ] `PATCH /api/trackers/{tracker_id}/elapsed-summary-settings` 엔드포인트가 `{ "elapsed_summary_keys": list[str] | null }`을 검증·중복제거 후 저장하며, `Owner`/`Editor`는 `200`, `Viewer`는 `403`, 빈 문자열 등 잘못된 입력은 `422`를 반환한다.
- [ ] `TrackerTransport` 및 `TrackerLiveStore`에 경과 요약 설정 업데이트 메서드가 추가되어 저장 즉시 트래커 상태에 반영된다.
- [ ] `ElapsedSummaryBanner`가 `localStorage` 대신 서버 DB의 `elapsed_summary_keys`를 사용하며, `[]` 저장 시 홈에서 배너가 숨겨지고 모달의 `기본값 복원`으로 `null` 초기화할 수 있다.
- [ ] `Viewer` 역할에서는 배너 설정 버튼이 노출되지 않는다.
- [ ] 저장된 키 중 비활성화되거나 알 수 없는 `Activity Type` 코드는 렌더링 시 안전하게 제외된다.
- [ ] 백엔드 HTTP 심 테스트와 프론트엔드 통합 테스트가 모두 통과한다.
