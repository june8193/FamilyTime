# 02 — 타이머 활동 소요 시간 조절 스텝퍼 및 종료 지금 버튼

**Spec:** [spec.md](../spec.md)

**What to build:** 타이머 지원(`supports_timer === true`) 활동의 신규 `Entry` 생성, 상세 수정, 진행 중 `Active Timer` 보정 모달에서 종료 시각 라벨 우측 `지금` 버튼(삭제 가능 시 기존 `삭제` 버튼과 공존, `Active Timer` 보정 시트에서는 `삭제` 미노출)과 BabyTime식 `소요 시간 조절` 6버튼 스텝퍼(`-30`, `-5`, `-1`, `+1`, `+5`, `+30`분)를 제공한다. 미설정 종료 시각 자동 채움, 0분 하한 및 분 단위 미래 시각 상한 보정, 기존 `entry-duration-display` 표시 계약 호환, `Viewer` 읽기 전용 비노출까지 E2E로 구현한다.

**Blocked by:** 01-start-time-nudge-and-now-controls

**Status:** resolved

- [x] `supports_timer === true`인 활동에서만 종료 시각 `지금` 버튼과 `소요 시간 조절` 6개 버튼(`-30`, `-5`, `-1`, `+1`, `+5`, `+30`분)이 렌더링되고, `supports_timer === false`인 단발 활동에서는 렌더링되지 않는다.
- [x] 종료 시각 `지금` 버튼은 `ended_at = max(started_at, floorToMinute(now))`로 설정하며, `allowClearEndedAt === true`일 때 기존 `종료 시각 삭제` 버튼과 공존하고 `Active Timer` 보정 시트(`allowClearEndedAt === false`)에서는 `종료 시각 삭제`가 숨겨진 채 `지금` 버튼만 노출된다.
- [x] `소요 시간 조절`의 `+1`/`+5`/`+30` 클릭 시 종료 시각이 해당 분만큼 증가하고(종료 시각이 비어 있으면 `started_at + delta`로 자동 채움), 현재 시각 이하에서 앞으로 이동할 때 분 단위 현재 시각을 넘지 않도록 상한 보정 및 안내 문구(`role="status"`)를 표시하며, 유효 종료 시각이 이미 현재 시각 이상일 때 `+` 버튼을 비활성화한다.
- [x] `소요 시간 조절`의 `-1`/`-5`/`-30` 클릭 시 종료 시각이 `started_at`(0분) 아래로 내려가지 않도록 하한 보정하고 안내 문구를 표시하며, 종료 시각이 비어 있거나 `ended_at <= started_at`일 때 `-` 버튼을 비활성화한다.
- [x] 기존 `종료 시각 (선택)` 레이블, `종료 시각 삭제` `aria-label`, `entry-duration-display` 표시 규칙(`ended_at > started_at`일 때 `소요 시간: ...`, 비어 있거나 `<= started_at`이면 숨김, `readOnly`에서도 표시)과 호환된다.
- [x] `Viewer`(`readOnly`) 상태에서는 종료 시각 `지금` 버튼과 `소요 시간 조절` 버튼이 모두 숨겨진다.
- [x] 좁은 모바일 화면(360px+)과 `largeTextMode`에서 6버튼 그리드 및 종료 시각 헤더 액션 버튼들이 넘치거나 세로로 깨지지 않도록 반응형·비줄바꿈 레이아웃을 유지한다.
- [x] 사전 합의된 테스트 심(모달·필드 통합 심 + `TrackerShell` & `InMemoryTrackerTransport` E2E 심: 진행 중 타이머 보정 후 종료 및 완료 기록 소요 시간 조정·저장)에서 TDD(Red-Green-Refactor)로 테스트가 작성·통과하고 기존 테스트에 회귀가 없다.
