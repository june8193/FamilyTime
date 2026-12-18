# Spec: 기본 활동 및 세부 유형별 색상 커스터마이징

## Problem Statement (문제 정의)

1. **기본 `Activity Type` 색상 변경 불가 및 유사 색상 혼동**: 사전 정의(`built-in`) 9종 `Activity Type`의 색상이 코드에 고정되어 있어 `Member`가 색상을 바꿀 수 없습니다. 특히 `이유식(emerald)`과 `기저귀(teal)`가 비슷한 초록/청록 계열로 지정되어 있어 `EntryTimeline`과 `QuickActionBar`에서 한눈에 구분하기 어렵습니다.
2. **세부 유형별 색상 구분 미지원**: 현재 `수면`의 `밤잠`/`낮잠`만 코드에 하드코딩으로 구분되고, `기저귀(소변/대변/혼합)`, `모유(좌/우)` 등 세부 속성에 따른 색상 구분을 설정할 수 없습니다.
3. **화면 간 색상 연동 불일치 및 `Editor` 권한 제한**: 커스터마이징한 색상이 `ActiveTimerBanner`와 통계 차트(`StatsDashboard`, `RoutineBlockStrip`, `TodaySummaryCard`)에는 반영되지 않으며, 커스텀 `Activity Type` 관리가 `Owner` 전용으로 묶여 있어 함께 기록을 관리하는 `Editor`가 활동 및 색상을 유연하게 조정하기 어렵습니다.

## Solution (해결 방안)

1. **15색 Warm Paper 팔레트 확장**: 기존 12색 프리셋에 직관적인 구분을 돕는 3색(`yellow` 노랑, `brown` 브라운, `pink` 핑크)을 추가해 라이트/다크 모드 대비가 보장된 15색 팔레트를 제공합니다.
2. **`Tracker` 단위 기본/세부 유형 색상 오버라이드 저장**: 기존 기본 색상은 그대로 유지하여 미설정 `Tracker`와의 호환성을 보존하면서, `Tracker`별 DB 오버라이드로 기본 9종 `Activity Type`의 대표 색상과 세부 유형(`수면: 밤잠/낮잠`, `기저귀: 소변/대변/혼합`, `모유: 좌/우`) 색상을 가족 구성원 간 공유·초기화할 수 있도록 합니다.
3. **`활동 관리` 서브탭 통합 및 `Editor` 권한 확장**: `Tracker` 설정의 `커스텀 활동` 서브탭을 `활동 관리`로 통합 개편하고, 기본/세부 색상 변경 및 커스텀 `Activity Type` 추가·수정·비활성화 모두 `Owner`와 `Editor`가 수행할 수 있도록 합니다.
4. **앱 전반 실시간 색상 연동**: `QuickActionBar`, `EntryTimeline`, `ActiveTimerBanner`(초과 경고 상태 제외), `StatsDashboard`·`RoutineBlockStrip`·`TodaySummaryCard`에 커스터마이징된 활동/세부 유형 색상을 일관되게 반영합니다.

## User Stories (사용자 스토리)

1. As a `Tracker` `Owner` or `Editor`, I want to customize the representative color of any built-in `Activity Type` (such as changing `기저귀` or `이유식`) from a 15-color preset palette or reset it to default, so that similar activities are immediately distinguishable.
2. As a `Tracker` `Owner` or `Editor`, I want to assign distinct colors to specific subtypes (`수면` `밤잠`/`낮잠`, `기저귀` `소변`/`대변`/`혼합`, `모유` `좌`/`우`), so that different care events stand out clearly on the timeline and charts.
3. As a `Member`, I want uncustomized activities and subtypes to preserve their existing default colors and fallback rules (falling back to representative color, or `sky` for `낮잠`), so that existing `Tracker`s look unchanged until customized.
4. As a `Tracker` `Editor`, I want to create, edit, and deactivate custom `Activity Type`s alongside managing activity colors in the `활동 관리` tab, so that co-caregivers can flexibly maintain tracker activities.
5. As a `Tracker` `Viewer`, I want color and custom `Activity Type` mutation actions to be blocked, so that read-only members cannot alter shared `Tracker` settings.
6. As a `Member`, I want customized activity and subtype colors to apply consistently across `QuickActionBar`, `EntryTimeline`, and `ActiveTimerBanner` (while preserving overdue warning colors), so that active timers and logs share one visual language.
7. As a `Member`, I want customized activity and subtype colors to reflect in `StatsDashboard`, `RoutineBlockStrip`, and `TodaySummaryCard` (including 24h routine blocks, sleep/formula/diaper stacked bars, and legends), so that record and stats views stay visually aligned.

## Implementation Decisions (구현 결정사항)

- **도메인 어휘 및 브라우저 폴백 정책**:
  - 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 따릅니다 (`Member`, `Subject`, `Tracker`, `Activity Type`, `Entry`, `Tracker Role`, `Active Timer`).
  - CSS 컬러 토큰은 `GEMINI.md`의 브라우저 지원 정책에 따라 `light-dark()`와 `@supports not (color: light-dark(white, black))` 다크 모드 폴백을 모두 제공합니다.
- **15색 Warm Paper 팔레트 (프로토타입 `activity_color_prototype.html` 확정)**:
  - 허용 프리셋 키(`ActivityColorKey`): 기존 12색(`indigo`, `sky`, `amber`, `orange`, `emerald`, `teal`, `rose`, `red`, `cyan`, `violet`, `olive`, `slate`) + 신규 3색(`yellow` 노랑, `brown` 브라운, `pink` 핑크).
  - 신규 3색을 포함한 모든 색상은 라이트/다크 모드용 4종 변수(`--ft-at-bar`, `--ft-at-bg`, `--ft-at-fg`, `--ft-at-border`)를 정의합니다.
- **트래커별 색상 오버라이드 데이터 모델**:
  - 전역 공유 기본 `Activity Type`(`tracker_id IS NULL`) 레코드를 직접 변경하지 않고, `Tracker` 단위로 격리되는 색상 오버라이드 테이블(Alembic 마이그레이션 추가)에 저장합니다.
  - 오버라이드 레코드는 `(tracker_id, activity_type_id, subtype_key)`를 유니크 키로 가지며, 대표 색상 오버라이드는 `subtype_key = ""`, 세부 유형 오버라이드는 허용된 세부 키를 저장합니다.
  - 허용된 세부 유형 키 매핑 (프로토타입 `activity_color_prototype.html` 확정):
    - `sleep`: `밤잠`, `낮잠`
    - `diaper`: `소변`, `대변`, `혼합`
    - `breastfeeding`: `좌`, `우`
- **색상 해석 우선순위 및 폴백 불변식**:
  - `Activity Type` 대표 색상 해석: `color` 오버라이드(유효한 15색 키) → 기본 9종 고정 매핑 → 커스텀 `code` 기반 결정적 해시 폴백.
  - `Entry` / `Active Timer` 색상 해석:
    1. 해당 `Entry`의 세부 속성(`sleep_type`, `diaper_type`, `side`)에 대응하는 `subtype_colors[subtype]`가 유효한 15색 키이면 이를 사용합니다.
    2. 세부 색상이 미지정(`null`/없음)인 경우, `sleep`의 `낮잠`은 기존 기본값인 `sky`를 유지합니다.
    3. 그 외 모든 세부 유형 및 일반 `Entry`는 해당 `Activity Type`의 대표 색상을 사용합니다.
  - 기존 기본 색상(이유식 `emerald`, 기저귀 `teal` 등)은 변경하지 않아 별도 설정이 없는 `Tracker`는 기존과 동일하게 동작합니다.
- **백엔드 API 및 RBAC 계약**:
  - `ActivityTypeResponse`에 `subtype_colors: dict[str, ActivityColorLiteral]`(기본 `{}`)를 포함하고, 기본 `Activity Type` 조회 시 해당 `Tracker`의 대표 색상 오버라이드를 `color` 필드에 병합해 반환합니다.
  - 색상 설정 전용 엔드포인트(`PATCH /api/trackers/{tracker_id}/activity-types/{activity_type_id}/colors`)를 통해 `color`(대표 색상) 및 `subtype_colors`(세부 유형 맵)를 부분 수정하거나 `null`로 초기화할 수 있습니다.
  - 허가되지 않은 색상 키, 지원하지 않는 활동의 세부 키 지정, 또는 `Viewer` 권한 요청 시 각각 `422` / `403`으로 거부합니다.
  - 커스텀 `Activity Type` 생성(`POST`)·수정(`PATCH`)·비활성화(`DELETE`) 권한을 `Owner` + `Editor`로 확장합니다. 기본 `Activity Type`의 이름·타이머·필드 스키마 변경 및 비활성화/삭제 차단은 기존과 동일하게 `403`을 유지합니다.
- **프론트엔드 UI 및 앱 전반 연동**:
  - `Tracker` 설정의 `커스텀 활동` 서브탭을 `활동 관리`로 명칭 변경하고 `Owner`와 `Editor` 모두에게 노출합니다.
  - `활동 관리` 탭 상단에 기본 9종 아코디언 색상 설정(대표 색상 + `수면`/`기저귀`/`모유` 세부 유형 스와치, `기본값` 복원 버튼 포함)과 추천 조합/전체 초기화 액션을 제공하고, 하단에 커스텀 활동 관리 영역을 배치합니다.
  - `QuickActionBar`는 활동 대표 색상을, `EntryTimeline`은 세부 유형 우선 색상을 적용합니다.
  - `ActiveTimerBanner`는 진행 중 타이머에 해석된 활동/세부 색상을 적용하되, `overdue` 초과 경고 상태에서는 기존 `--ft-warn-*` 경고 스타일을 유지합니다.
  - 통계 응답의 `RoutineBlockItem`에 선택적 `subtype` 필드를 추가하여 `StatsDashboard`, `RoutineBlockStrip`, `TodaySummaryCard`의 24시간 일과 블록·범례 및 일별 수면·분유·기저귀 차트에 커스텀 색상을 연동합니다. 단, 일별 기저귀 추이 차트에서 소변/대변/혼합 세부 색상이 별도로 지정되지 않은 경우에는 기존 3색 구분(`teal`/`amber`/`purple`)을 유지해 막대 가독성을 보존합니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 상태나 구현 상세가 아닌 HTTP API 계약, 권한 경계, 색상 해석 결과, 화면 렌더링 및 사용자 상호작용 등 외부 관찰 동작을 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `FastAPI HTTP API boundary (TestClient + ':memory:' SQLite with Alembic migrations)`: Catches `Tracker`별 기본/세부 색상 오버라이드 저장·초기화, 다른 `Tracker` 격리, 미허용 키 `422`, `Owner`/`Editor` 허용 및 `Viewer` `403`, 커스텀 활동 `Editor` 권한 확장, 통계 `RoutineBlockItem.subtype` 직렬화 / Misses 프론트엔드 CSS 토큰 및 UI 상호작용.
  - `Frontend Color Resolver & Record/Timer Component boundary (Vitest + RTL)`: Catches 15색 팔레트·세부 유형(`수면`/`기저귀`/`모유`) 우선순위·`낮잠` `sky` 폴백, `QuickActionBar`·`EntryTimeline`·`ActiveTimerBanner`(정상 vs `overdue`)의 `data-activity-color` 반영 / Misses 실제 브라우저 CSS 대비율 및 다크 모드 렌더링.
  - `Frontend Tracker Settings ('활동 관리') integration boundary (Vitest + RTL with mocked HTTP)`: Catches `Owner`/`Editor` 탭 노출, 기본/세부 색상 선택 및 기본값 복원 PATCH payload, 커스텀 활동 생성/수정 UI 즉시 반영 / Misses 실제 DB 영속성.
  - `Frontend Stats & RoutineBlock Component boundary (Vitest + RTL)`: Catches `StatsDashboard`·`RoutineBlockStrip`·`TodaySummaryCard`의 24시간 블록·범례·막대 차트 커스텀 색상 연동 및 기저귀 미지정 시 기존 3색 유지 / Misses 서버 측 통계 집계 정확도(백엔드 심에서 검증).
- **참고할 기존 테스트 패턴 (Prior art)**:
  - 백엔드 커스텀 활동 유형 API/RBAC 테스트 및 통계 API 테스트 패턴.
  - 프론트엔드 `activityColor` 단위 테스트, `QuickActionBar`/`EntryTimeline`/`ActiveTimerBanner`/`StatsDashboard`/`TrackerSettingsView` Vitest + RTL 테스트 패턴.

## Out of Scope (범위 제외 사항)

- 임의 HEX 컬러 피커(자유 색상 입력)
- 커스텀 `Activity Type`의 `select`/`boolean` 필드 값별 세부 색상 지정
- 기본 9종 디폴트 색상 자체의 변경
- `Member` 개인/기기별(`localStorage`) 색상 분리
- `ElapsedSummaryBanner`(상단 경과 요약 배너)의 활동별 색상 적용

## Further Notes (기타 참고사항)

- 기존 테스트 픽스처 및 클라이언트 호환성을 위해 `ActivityTypeItem.subtype_colors`와 `RoutineBlockItem.subtype`은 선택적 필드로 정의합니다.
- 이 스펙은 인터랙티브 프로토타입([activity_color_prototype.html](file:///C:/Users/june8/.gemini/antigravity/brain/5ac28f17-2aa8-4588-adaf-0043d3104151/activity_color_prototype.html))에서 검토·합의된 설계를 기반으로 작성되었습니다.
