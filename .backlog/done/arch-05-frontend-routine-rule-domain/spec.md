# Spec: 프론트엔드 Routine Rule 초안·검증·가이드 프로젝션 통합

## Problem Statement (문제 정의)

현재 일과 규칙(Routine Rule)의 순수 평가 함수는 분리되어 있지만, 실제 기능을 구성하는 나머지 도메인 로직들이 758줄 규모의 규칙 편집 모달과 3개 소비 뷰에 흩어져 있습니다.

1. 규칙 편집 모달이 약 20개의 개별 `useState`와 제출 핸들러 내부에 비활성 `Activity Type` 정리, `source_activity_filters` 정제, 시/분(`0..48h`, `0..59m`) 범위 검증, `HH:MM` 구간 검증, 규칙 유형 전환 시 상호 배타 필드 초기화 로직을 가두고 있습니다.
2. 모달과 가이드 섹션이 미리보기 카드 계산과 트리거 카드 JSX를 중복 구현하고 있으며, 비활성 `Activity Type` 참조 감지 로직이 3개 파일에 반복됩니다.
3. 순수 규칙 초안 검증이나 필터 정제를 테스트하기 위해서도 전체 `<App />`을 마운트하고 12개 HTTP 경로를 모킹한 뒤 설정 모달을 클릭해야 합니다.

## Solution (해결 방안)

일과 규칙의 평가·필터 정제·비활성 참조 감지·초안 컴파일/검증·가이드/미리보기/목록 요약 프로젝션을 단일 **`in-process` Routine Rule 도메인 모듈**로 통합하고, 중복된 트리거 카드 렌더링은 하나의 공유 **RoutineGuideCard 뷰 모듈**로 추출합니다.

## User Stories (사용자 스토리)

1. As a `Tracker` `Owner` or `Editor`, I want 일과 규칙을 생성·편집할 때 실시간 미리보기 카드가 실제 일과 가이드 카드와 항상 동일한 기준·문구로 표시되기를 원합니다, so that 저장 후 가이드 화면에서 어떻게 보일지 정확히 예측할 수 있습니다.
2. As a `Tracker` `Owner` or `Editor`, I want 규칙 유형(`elapsed_interval` vs `daily_window`)을 바꾸거나 비활성 `Activity Type`이 포함되었을 때 일관된 검증과 자동 정리가 이루어지기를 원합니다, so that 잘못된 규칙이나 깨진 참조가 저장되지 않습니다.
3. As a maintainer, I want 규칙 초안 검증, 필터 정제, 가이드 프로젝션을 DOM 마운트 없이 순수 `in-process` 테스트로 검증하기를 원합니다, so that 규칙 로직 변경 시 빠르고 안정적으로 회귀를 잡을 수 있습니다.

## Implementation Decisions (구현 결정사항)

- **단일 Routine Rule 도메인 모듈 (`in-process`)**:
  - `(rules, entries, activeTimers, activityTypes, nowMs)` 입력으로부터 트리거된 가이드 카드 목록, 정렬된 다가오는 규칙 목록, 포맷된 시각·기준 부제목, `QuickActionBar` 상태 배지 맵을 한 번에 프로젝션합니다.
  - 기존 규칙(`null`이면 신규)과 `activityTypes`로부터 초안을 초기화하고, 필드 변경·필터 칩 토글·비활성 `Activity Type` 정리·시간/구간 유효성 검증·실시간 미리보기 카드 모델 생성·최종 payload 컴파일을 수행하는 순수 초안 리듀서/컴파일러를 제공합니다.
  - 설정 목록용 규칙 요약 문자열 및 비활성 `Activity Type` 참조 경고 메타데이터도 도메인 모듈에서 생성합니다.
- **공유 가이드 카드 뷰 모듈**:
  - 가이드 섹션과 규칙 편집 모달 미리보기가 동일한 카드 뷰 모듈을 렌더링해 JSX 중복을 제거합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 모달 내부 `useState` 개수가 아니라 도메인 모듈의 프로젝션 및 초안 컴파일러 입출력, 그리고 뷰의 폼 바인딩·렌더링 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Routine Rule Domain 공개 인터페이스 (Vitest in-process)`: Catches 규칙 평가, 초안 초기화·필터 토글·비활성 `Activity Type` 정리·시간/구간 검증·payload 컴파일·미리보기/가이드/요약 프로젝션 / Misses 모달 폼 포커스·다이얼로그 닫힘·접근성 속성.
  - `Routine Rule 뷰 통합 심 (Vitest + RTL)`: Catches 모달 입력→제출 바인딩, 가이드 섹션·설정 목록의 공통 가이드 카드 및 목록 렌더링 / Misses 모든 검증 조합 전수 테스트(도메인 인터페이스 테스트로 커버).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 기존 `routineRules.test.ts`, `RoutineRulesGuide.test.tsx`, `RoutineRulesSettings.test.tsx` 테스트 패턴.

## Out of Scope (범위 제외 사항)

- 백엔드 일과 규칙 스키마·평가 로직 변경
- 새로운 일과 규칙 유형 추가
- 가이드 카드 및 모달의 시각적 디자인 개편

## Further Notes (기타 참고사항)

- 도메인 모듈 확장 → 공유 카드 및 3개 뷰 프로젝션 전환 → 모달 축소 및 중복 DOM 테스트 슬림화 순서로 진행합니다.
