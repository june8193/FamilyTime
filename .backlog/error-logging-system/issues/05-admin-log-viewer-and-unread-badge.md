# 05 — 앱 설정 > 시스템 로그 뷰어 및 미확인 오류 배지 UI

**Spec:** [spec.md](../spec.md)

**What to build:** 기존 `앱 설정` 세그먼트 탭에 `System Admin` 전용 `시스템 로그`(`logs`) 서브탭과 미확인 오류 배지를 추가하고, JSONL 기반 로그 목록 조회, 레벨·소스·날짜·키워드 필터링, 스택트레이스 펼침, `request_id` 연관 추적, "모두 확인" 배지 초기화 UI를 구현합니다.

**Blocked by:** 02-runtime-log-settings-and-admin-query-api

**Status:** ready-for-agent

- [ ] `AppSettingsSubTab`에 `'logs'`가 추가되어 `System Admin`에게만 `시스템 로그` 서브탭과 사이드바·탭 내 미확인 오류 배지가 노출되고, 비관리자 `Member`에게는 완전히 숨겨진다(직접 상태/URL 폴백 포함).
- [ ] 미확인 오류가 1건 이상일 때 배지에 건수가 표시되며, `모두 확인` 버튼 클릭 시 확인 API 호출 후 배지가 즉시 초기화된다.
- [ ] 로그 목록에서 레벨(`ERROR`/`WARNING`/`INFO`), 소스(`backend`/`frontend`/`ops`), 날짜, 키워드로 필터링하고 새로고침할 수 있다.
- [ ] 각 로그 항목의 상세 정보(스택트레이스, `client_meta`, `member_id`, `error_id`)를 접근성 토글(`aria-expanded`)로 펼치거나 원문을 복사할 수 있으며, `request_id` 클릭 시 동일 `request_id`로 연관된 백엔드·프론트엔드 로그만 모아 볼 수 있다.
- [ ] 사전 합의된 프론트엔드 `App` 통합 렌더링 심에서 권한별 노출, 배지 표시 및 초기화, 필터링, 스택트레이스 펼침, `request_id` 연관 추적이 검증된다.
