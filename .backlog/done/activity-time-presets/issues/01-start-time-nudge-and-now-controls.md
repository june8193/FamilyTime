# 01 — 시작 시각 상대 증감 스텝퍼 및 지금 버튼

**Spec:** [spec.md](../spec.md)

**What to build:** 모든 `Category`(`babycare`, `diet`, `workout`, `general`)의 신규 `Entry` 생성, 상세 수정, 진행 중 `Active Timer` 보정, 기록 측정 모달에서 시작 시각(`시작 시각` / `측정 시각`) 입력에 현재 입력값 기준 6버튼 상대 증감 스텝퍼(`-1H`, `-10분`, `-1분`, `+1분`, `+10분`, `+1H`)와 `지금` 버튼을 제공한다. 1열 모바일 안전 레이아웃, `sleep_type`/`meal_type` 자동 제안 연동, 분 단위 미래 시각 상한, `ended_at` 역전 방지 자동 보정, `Viewer` 읽기 전용 비노출까지 E2E로 동작하게 구현한다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [x] `QuickEntryModal`, `EntryDetailModal`, `ActiveTimerSheet`, `BenchmarkEntryFields`의 시작 시각 입력 영역에 `-1H`, `-10분`, `-1분`, `+1분`, `+10분`, `+1H` 6개 상대 증감 버튼과 라벨 우측 `지금` 버튼이 전 `Category` 공통으로 렌더링되며, 기존 `<label>` 텍스트(`시작 시각`, `측정 시각`)가 유지된다.
- [x] 각 증감 버튼은 현재 입력된 시작 시각 기준으로 `-60`, `-10`, `-1`, `+1`, `+10`, `+60`분 이동시키고, `지금` 버튼은 클릭 시점의 분 단위 현재 시각(`floorToMinute(now)`)으로 설정한다. 네이티브 `datetime-local` 직접 입력은 기존처럼 제한 없이 허용된다.
- [x] `+` 버튼 클릭 시 현재 시각(분 단위)을 넘지 않도록 상한 보정하고 안내 문구(`role="status"`)를 표시하며, 시작 시각이 이미 현재 시각 이상일 때 `+` 버튼을 비활성화한다.
- [x] 증감/`지금` 버튼으로 시작 시각을 변경하면 기존 시작 시각 변경 핸들러를 경유해 `sleep_type`(`밤잠`/`낮잠`)과 `meal_type`(`아침`/`점심`/`저녁`/`야식`) 자동 제안이 수동 변경 전까지 그대로 동기화된다.
- [x] 타이머 지원(`supports_timer === true`) 활동에 `ended_at`이 설정되어 있을 때 시작 시각을 증감/`지금`으로 밀어 `ended_at`을 초과하면, `ended_at`도 `started_at`과 동일하게 자동 보정하고 안내 문구를 표시한다.
- [x] `Viewer`(`readOnly`) 상태에서는 시작 시각 증감 버튼과 `지금` 버튼이 모두 렌더링되지 않는다.
- [x] 시작 시각과 종료 시각 섹션이 1열 스택으로 배치되고, 6버튼 그리드 및 `datetime-local` 입력이 `min-w-0`, `max-w-full`, `whitespace-nowrap`, `tabular-nums` 등을 통해 좁은 모바일 화면(360px+)과 `largeTextMode`에서 넘치거나 깨지지 않으며 접근성 레이블이 명확하다.
- [x] 사전 합의된 테스트 심(모달·필드 통합 심 + `TrackerShell` & `InMemoryTrackerTransport` E2E 심, Vitest fake timers 활용)에서 TDD(Red-Green-Refactor)로 테스트가 작성·통과하고 기존 로깅·모달·모바일 레이아웃 테스트에 회귀가 없다.
