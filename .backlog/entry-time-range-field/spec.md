# Spec: Entry 시작·종료 시각 입력 보정 모듈 심화 (`entry-time-range-field`)

## Problem Statement (문제 정의)

`Entry`의 시작 시각 입력과 종료 시각 입력이 상대 증감, 현재 시각 클램핑, 안내 문구 유지·해제를 위해 이전 prop 수동 비교, 액션 클럭, `Date.now()` 주입 로직을 각자 복제하고 있습니다. 또한 시작 시각 보정이 종료 시각을 끌어올릴 때의 연계 안내 상태가 두 모듈 사이에 누수되어 있어 시간 불변식 변경 시 양쪽을 함께 고쳐야 합니다.

## Solution (해결 방안)

시작·종료 시각 쌍의 상대 증감, 현재 시각 클램핑, 역전 방지(`endedAt >= startedAt`), 액션 클럭 갱신, 안내 문구 수명주기를 하나의 깊은 시각 쌍 보정 모듈로 통합하고, 입력 필드는 이 모듈의 상태를 소비하는 얇은 표시 계층으로 단순화합니다.

## User Stories (사용자 스토리)

1. As a `Member`, I want start-time and end-time nudges, "지금" shortcuts, clamping to current time, and linked reversal adjustments to behave consistently across all entry forms, so that time corrections are predictable.
2. As a maintainer, I want all start/end time invariants and linked feedback lifecycle rules concentrated in one module, so that fixing or extending a time-adjustment edge case never requires synchronized edits across two mirrored field modules.

## Implementation Decisions (구현 결정사항)

- **단일 시각 쌍 보정 모듈**:
  - 시작/종료 시각 쌍, 타이머 지원 여부, 읽기 전용 여부, 현재 시각 기준, 상태 안내 문구 및 연계 해제 규칙을 한 모듈에서 관리합니다.
  - 불변식: `endedAt >= startedAt`, 미래 시각(현재 분 초과) 클램핑, 수동 직접 입력 시 관련 안내 문구 초기화, 외부에서 `endedAt`이 독립 변경될 때 연계된 안내 문구의 정확한 해제/폴백.
- **동작·UI·접근성 보존**:
  - 기존 버튼 라벨, `aria-label`, `aria-describedby`, `readOnly` 상태, 시각적 레이아웃은 변경하지 않습니다.
  - 테스트 가능성을 위해 현재 시각 주입 경계를 일관되게 유지합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 상대 증감, "지금" 버튼, 현재 시각 클램핑, 시작 시각 전진에 따른 종료 시각 역전 보정 및 연계 안내 문구 해제, 수동 입력 해제, `readOnly` 비활성화 등 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend Entry Time Adjustment Seam (Vitest + React Testing Library + fake timers)`: Catches 시작·종료 시각 상대 증감, 현재 시각 클램핑, 역전 자동 보정, 연계 안내 메시지 유지·해제, `readOnly` 상태 및 접근성 속성 회귀 / Misses 실제 모바일 OS 네이티브 `datetime-local` 피커 인터랙션.
- **참고할 기존 테스트 패턴 (Prior art)**: 기존 타이머 기간 컨트롤 및 엔트리 필드 테스트.

## Out of Scope (범위 제외 사항)

- 시간 스텝퍼 버튼 디자인 개편(별도 UI 리프레시 트랙에서 진행)
- 편집 시트 3종의 공통 수명주기 통합(별도 `entry-editor-sheet-unification` 피처에서 진행)

## Further Notes (기타 참고사항)

- `GEMINI.md`의 TDD 절차(Red-Green-Refactor) 및 브라우저 지원 정책을 준수합니다.
