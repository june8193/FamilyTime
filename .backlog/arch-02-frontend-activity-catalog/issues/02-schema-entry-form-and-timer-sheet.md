# 02 — 스키마 기반 입력 렌더러 통합 및 ActiveTimerSheet 누락 버그 수정

**Spec:** [spec.md](../spec.md)

**What to build:** `Entry` 입력 필드 섹션을 단일 스키마 기반 렌더러로 통합하고, `Entry` 상세 모달과 `Active Timer` 시트가 모두 새 `Entry` 초안 코덱을 사용하도록 전환하여 `Active Timer` 편집 시 기존 `details` 속성이 유실되는 버그를 수정합니다.

**Blocked by:** `01-activity-catalog-and-codec`

**Status:** ready-for-agent

- [ ] `Entry` 입력 필드 섹션에서 사전 정의 `Activity Type`별 230여 줄의 수동 JSX 분기가 제거되고 카탈로그 디스크립터 기반 단일 렌더러로 동작한다.
- [ ] `Active Timer` 시트와 `Entry` 상세 모달이 각자 유지하던 로컬 폼 조립 함수를 제거하고 단일 초안 코덱을 사용한다.
- [ ] `Active Timer`에 저장된 `details`(분유량, 기저귀 종류, 체온 등)가 시트를 열었을 때 유실되지 않고 그대로 표시·수정됨을 통합 테스트로 검증한다.
