# Spec: 식단 트래커 음주 활동 주종 다중 선택 및 자유 추가

## Problem Statement (문제 정의)

식단(`diet`) Category의 Tracker에서 음주(`alcohol`) Activity Type은 현재 사전 정의된 5개 주종(`맥주`, `소주`, `와인`, `위스키`, `기타`) 중 1개만 단일 선택할 수 있습니다. 이로 인해 한 자리에서 여러 주종(예: 소주와 맥주)을 함께 마신 경우를 정확히 기록할 수 없고, 하이볼·막걸리·사케 등 개인이 자주 마시는 주종을 추가하거나 사용하지 않는 기본 주종을 정리할 수 없습니다.

## Solution (해결 방안)

음주 Activity Type의 주종(`drink_type`) 필드를 **트래커별 자유 편집 가능한 다중 선택(`multi_select`) 칩**으로 전환합니다.
- 초기 기본 주종 5개(`맥주`, `소주`, `와인`, `위스키`, `기타`)를 시작 목록으로 제공하되, Tracker별로 기본 주종을 포함해 전체 목록을 자유롭게 추가·삭제할 수 있습니다.
- 음주 Entry 입력 모달에서는 여러 주종을 칩으로 동시 토글할 수 있으며, 인라인 `+ 주종 추가` 및 `편집`(삭제)을 바로 수행할 수 있습니다.
- Tracker 설정(활동 관리 > 음주)에서도 동일하게 주종 목록을 편집하고 `기본 주종 복원`을 실행할 수 있습니다.
- 다중 선택 및 자유 주종과 충돌하거나 효용이 낮은 음주 세부 색상(`subtype_colors`)과 통계/AI 복사의 `주종별 분포` 집계는 제거하여 도메인을 단순화합니다.

## User Stories (사용자 스토리)

1. As a Tracker Editor/Owner, I want to select multiple drink types (e.g., 소주 and 맥주) in a single alcohol Entry, so that mixed drinking sessions are recorded accurately.
2. As a Tracker Editor/Owner, I want to add custom drink types and delete any drink type (including default ones) inline inside the alcohol Entry modal, so that I can tailor the list while logging without leaving the form.
3. As a Tracker Editor/Owner, I want to manage the Tracker's drink type list and restore the default 5 options in Tracker Settings (Activity Management), so that I can organize options cleanly in one place.
4. As a Member, I want legacy single-string alcohol Entries and Entries containing previously deleted drink types to remain intact and editable without data loss, so that historical records stay accurate.
5. As a Member, I want alcohol Entries to use a single representative color instead of per-drink-type subtype colors, so that multi-select and custom drink types stay visually consistent.
6. As a Tracker Editor/Owner, I want routine rules on alcohol Entries to filter against the Tracker's current drink types with OR matching (matching if any selected drink overlaps), so that routine tracking keeps working with multi-select Entries.
7. As a Member, I want the unused drink-type distribution chart and AI copy summary line removed while keeping selected drink types visible on individual timeline and AI copy items, so that diet stats and summaries remain concise.

## Implementation Decisions (구현 결정사항)

- **트래커별 코어 필드 옵션 오버라이드**:
  - `TrackerActivityOverride`에 트래커별 코어 필드 옵션 오버라이드 맵(예: `{"drink_type": ["소주", "맥주", "하이볼"]}`)을 저장할 수 있도록 확장합니다.
  - 오버라이드가 `null`(미설정)인 경우 built-in 기본 옵션(`["맥주", "소주", "와인", "위스키", "기타"]`)을 사용합니다. 오버라이드가 설정된 경우 빈 배열(`[]`)을 포함해 그대로 유효 목록으로 사용하며, `기본 주종 복원`은 해당 오버라이드를 `null`로 초기화합니다.
  - 옵션 목록 정규화 시 앞뒤 공백을 제거하고 빈 문자열과 중복을 순서 보존으로 제거합니다.
- **Entry `details` 스키마 및 하위 호환 (ADR-0001 준수, 프로토타입 A 확정 형태)**:
  - `FieldSpec` 및 프론트엔드 카탈로그에서 `multi_select` 필드 타입을 지원합니다.
  - 신규/수정 저장 시 `details.drink_type`은 트림·중복 제거된 문자열 배열(`string[]`)로 저장하며, 선택 항목이 없으면 해당 키를 생략합니다(선택 필드 유지).
    ```json
    // 프로토타입 A에서 확정된 Entry details 형태
    { "drink_type": ["소주", "맥주"], "amount": "소주 1병, 맥주 2잔", "calories_kcal": 480 }
    ```
  - 기존 레거시 단일 문자열(`"맥주"`)이 저장된 과거 Entry는 읽기, 수정 폼 하이드레이션, 타임라인 요약, AI 복사 개별 불릿, 루틴 규칙 평가 시 단일 원소 배열(`["맥주"]`)로 투명하게 정규화하여 호환합니다.
  - 현재 Tracker 주종 목록에서 삭제된 주종이 과거 Entry에 포함되어 있을 경우, 수정 모달에서 해당 값을 버리지 않고 선택된 칩으로 임시 표시하여 사용자가 유지하거나 탭으로 해제할 수 있게 합니다.
- **단일 음주량 입력 유지**:
  - `amount` 필드는 단일 자유 텍스트 입력칸(`예: 2잔, 1병`)을 그대로 유지합니다.
- **세부 색상(`subtype_colors`) 제거**:
  - 음주 Activity Type은 `subtype_colors` 및 추천 서브타입 색상 프리셋 대상에서 제외하며, 음주 Entry는 대표색 1개만 사용합니다.
- **통계 및 AI 복사 정리**:
  - 식단 통계 응답과 UI에서 `주종별 분포`(`drink_types`) 집계 및 차트 섹션을 제거합니다.
  - AI 복사 마크다운 상단 요약에서 `- 주종: ...` 집계 줄을 제거하되, 개별 음주 Entry 불릿에는 선택된 주종을 `소주, 맥주` 형태로 정상 출력합니다.
- **루틴 규칙 필터(OR 교집합)**:
  - 루틴 규칙의 선택 필터 검증 및 UI는 `ResolvedActivityType`에 병합된 트래커별 현재 주종 목록을 옵션으로 사용합니다.
  - 루틴 규칙 평가기는 Entry의 `drink_type`(배열 또는 레거시 문자열)과 규칙 필터 배열 간 교집합이 1개 이상이면 매칭(OR 조건)으로 판정합니다.

## Testing Decisions (테스트 결정사항)

- 검증 기준: 내부 구현 세부가 아니라 HTTP API 계약과 사용자 관점 UI 인터랙션(외부 관찰 동작)을 검증합니다.
- 사전 합의된 테스트 심(Pre-agreed Seams):
  - **백엔드 HTTP API 통합 심 (`FastAPI TestClient` + 격리 SQLite DB)** — 활동 유형 오버라이드, Entry CRUD, 루틴 규칙, 식단 통계, AI 복사 엔드포인트: Catches 트래커별 주종 옵션 오버라이드 저장·복원, `multi_select` 및 레거시 단일 문자열 `drink_type` 검증·직렬화, 음주 세부 색상 차단, 루틴 규칙 커스텀 주종 필터 검증, 식단 통계(`drink_types` 제거) 및 AI 복사 포맷 회귀 / Misses 브라우저 칩 토글·인라인 추가/삭제 UI 인터랙션 및 클라이언트 측 루틴 규칙 평가
  - **프론트엔드 컴포넌트·스토어 통합 심 (`Vitest` + `Testing Library` + `InMemoryTrackerTransport`)** — 음주 기록 모달, 활동 관리 설정, 식단 통계 섹션, 루틴 규칙 모달·평가 로직: Catches 다중 주종 칩 토글·인라인 추가/삭제·삭제된 과거 주종 보존, 설정 화면 주종 편집 및 `기본 주종 복원`, 음주 세부 색상 UI 미노출, 식단 통계 주종별 분포 섹션 제거, 루틴 규칙 OR 교집합 매칭 및 커스텀 주종 필터 표시 / Misses 실제 DB 마이그레이션 및 서버-클라이언트 HTTP 영속성
- 참고할 기존 테스트 패턴(Prior art): 기존 식단 백엔드 통합 테스트, 식단 통계/AI 복사 테스트, 활동 관리·기록 상세 모달·루틴 규칙 프론트엔드 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 주종별 개별 음주량(`amount`) 또는 주종별 개별 칼로리 분리 입력
- 주종 칩의 드래그 앤 드롭 순서 재정렬
- 기존 데이터베이스에 저장된 레거시 단일 문자열 `details.drink_type`의 일괄 데이터 마이그레이션(읽기·평가 시 투명 호환으로 처리)

## Further Notes (기타 참고사항)

- **권한 규칙**: Tracker Role이 `Owner` 또는 `Editor`인 Member만 주종 목록을 추가·삭제·복원할 수 있으며, `Viewer`에게는 편집/추가/삭제/복원 UI를 노출하지 않고 API에서도 차단합니다.
- **오버라이드 경계**: 빈 주종 목록(`[]`)으로의 저장을 허용하되, 추가 입력 시 공백만 있는 값이나 기존 목록과 동일한 중복 값은 무시·안내합니다.
