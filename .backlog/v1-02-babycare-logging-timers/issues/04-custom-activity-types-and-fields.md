# 04 — 커스텀 Activity Type · 동적 필드 스키마 · 배너/타이머 연동

**Spec:** [spec.md](../spec.md)

**What to build:** `Owner`가 UI에서 커스텀 `Activity Type`(필드 4종: `숫자(+단위)`, `텍스트`, `단일 선택(칩/드롭다운)`, `불리언(예/아니오)` + `타이머 지원 여부` 토글)을 생성·수정·비활성화할 수 있는 API와 UI를 구축하고, `field_schema` 기반 `entries.details` 동적 서버 검증 및 바텀시트·퀵액션·4시간 미종료 타이머·경과 배너 연동을 완성합니다.

**Blocked by:** 03-active-timers-sse-and-elapsed-banner

**Status:** ready-for-agent

- [ ] `Owner`만 커스텀 `Activity Type`을 생성·수정·비활성화할 수 있으며(`Editor`/`Viewer`는 `403`), 사전 정의(`built-in`) `Activity Type`의 구조 수정·삭제는 차단된다.
- [ ] 커스텀 `Activity Type`은 `숫자(+단위)`, `텍스트`, `단일 선택`, `불리언` 4종 필드 타입과 `타이머 지원 여부` 토글을 지원하며, `entries.details` 저장 시 `field_schema`에 따라 서버에서 동적으로 타입·필수 여부를 검증한다.
- [ ] 커스텀 `Activity Type` 선택 시 바텀시트에 `field_schema` 기반 동적 폼이 렌더링되어 저장·수정이 가능하며, 타이머 지원 활성 시 `Active Timer`(4시간 미종료 경고 포함)로 동작한다.
- [ ] 생성된 커스텀 `Activity Type`이 퀵액션 한 줄 가로 스크롤(순서 커스텀 포함)과 상단 경과 요약 배너 커스텀 설정 목록에 즉시 반영된다.
- [ ] 백엔드 동적 검증·권한 테스트 및 프론트엔드 커스텀 유형 생성·동적 입력 폼 테스트가 모두 통과한다.
