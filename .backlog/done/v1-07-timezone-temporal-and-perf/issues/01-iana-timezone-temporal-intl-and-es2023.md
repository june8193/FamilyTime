# 01 — IANA 시간대(DST 안전) 통계·AI 복사 API, `Temporal` / `Intl` 포매팅 및 ES2023 배열 메서드

**Spec:** [spec.md](../spec.md)

**What to build:** 백엔드 통계·AI 복사 API에 `tzdata` + `zoneinfo.ZoneInfo` 기반 IANA `time_zone` 지원(DST 전환일 자정 분할 및 `tz_offset_minutes` 하위 호환 포함)을 구현하고, 프론트엔드에서 IANA `time_zone` 전송, `Temporal.PlainDate`(조건부 `temporal-polyfill`) 기반 월령·달력 연산, `Intl.DurationFormat` / `Intl.RelativeTimeFormat` 한국어 포매팅, 그리고 ES2023 비변이 배열 메서드(`.toSorted()`, `.toReversed()`, `.toSpliced()`)를 적용합니다.

**Blocked by:** None — can start immediately

**Status:** resolved

- [ ] 백엔드 의존성에 `tzdata`가 추가되어 Windows/macOS/Linux 모두에서 `ZoneInfo`가 정상 동작한다.
- [ ] 통계 및 AI 일과 복사 API가 선택 파라미터 `time_zone`을 수용하며, 유효하지 않은 IANA 시간대에는 `422`를 반환하고, 생략 시 `tz_offset_minutes`로 하위 호환된다.
- [ ] 서머타임(DST) 전환일(23시간/25시간 하루)에 자정(`00:00`)을 가로지르는 수면 `Entry`와 AI 복사 구간이 `ZoneInfo` 기준으로 정확히 분할·집계된다.
- [ ] 프론트엔드가 통계·AI 복사 요청 시 브라우저 IANA `time_zone`을 함께 전송하고, `Subject` `birth_date` 생후 일수/개월 수 계산 및 달력 날짜 이동에 `Temporal.PlainDate`(미지원 환경용 `temporal-polyfill` 조건부 동적 로드)를 사용한다.
- [ ] 프론트엔드 기간(`0분`, `12시간`, `3시간 15분`) 및 경과 상대시간(`방금 전`, `45분 전`, `1시간 30분 전`) 포매팅이 `Intl.DurationFormat` / `Intl.RelativeTimeFormat` 기반으로 동작하며 기존 출력 계약을 유지한다.
- [ ] `[...arr].sort()`, `.slice().reverse()`, 복사+`splice`가 `.toSorted()`, `.toReversed()`, `.toSpliced()`로 전환되어 `npx modern-web-guidance@latest legacy-scan frontend` 결과가 0건이다.
- [ ] 백엔드(`pytest`) 및 프론트엔드(`vitest`, `tsc -b --noEmit`, `oxlint`) 전체 검증이 통과한다.
