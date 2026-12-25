# 02 — 임시 일과 가이드(만료 규칙 + 간편 안내) 및 기록 탭 빠른 추가

**Spec:** [spec.md](../spec.md)

**What to build:** `RoutineRule`에 만료 일시(`expires_at`, UTC, nullable)를 추가해 모든 기존 규칙 유형을 임시 규칙으로 설정할 수 있게 하고, `Activity Type` 연결 없이 제목·의도(`recommended`/`restricted`)·메모·선택적 활성시간대·만료 일시만으로 동작하는 `temporary_guide`(임시 안내) 유형을 지원한다. 기록 탭 일과 가이드 헤더에 `+ 임시 가이드` 빠른 추가 버튼과 모달(프리셋: 오늘 자정·내일·3일·직접 지정)을 제공하고, 만료된 임시 규칙은 기록 탭에서 자동 숨김 처리하며 `Tracker`당 30개 상한 계산에서 제외한다.

**Blocked by:** `01-one-time-rule-dismissal`

**Status:** resolved

- [x] `RoutineRule`에 `expires_at`(UTC, nullable) 컬럼과 Alembic 마이그레이션이 추가되고, 기존 조회·생성·수정 응답 계약에 포함된다.
- [x] `temporary_guide` 유형의 교차 필드 불변식이 검증된다: `expires_at` 필수, `source`/`target` `Activity Type` ID 및 필터 비어 있음, `intent`는 `recommended`/`restricted`, `active_window_start`/`active_window_end`는 선택 쌍, 타 유형 전용 필드는 모두 null.
- [x] `Tracker`당 최대 30개 규칙 상한 계산에서 이미 만료된 임시 규칙(`expires_at <= now`)이 제외된다.
- [x] 기록 탭 일과 가이드 헤더(`규칙 설정` 옆)에 `Owner`/`Editor` 전용 `+ 임시 가이드` 빠른 추가 버튼이 제공되며, 프리셋(오늘 자정·내일·3일·직접 지정)으로 간편 안내 및 기존 규칙 유형의 임시 규칙을 등록할 수 있다.
- [x] 만료된 임시 규칙(`expires_at <= now`)은 기록 탭 평가·가이드 카드·접힌 영역에서 자동 숨김 처리된다.
- [x] `temporary_guide`가 1회 해제/복원 및 활성시간대 외 대기 중 표시에 자연스럽게 연동되며, `babycare`와 `general` `Category` 모두 동일하게 동작한다.
- [x] 백엔드 REST+마이그레이션 심과 프론트엔드 `TrackerShell` + `InMemoryTrackerTransport` 심의 관련 테스트가 모두 통과한다.
