# 02 — 한국어 IME Enter 가드 및 오류 alert·입력 label 접근성 보강

**Spec:** [spec.md](../spec.md)

**What to build:** 한국어 입력창 3곳의 `Enter` 키 핸들러에 Safari 안전 IME 조합 가드(`isComposing || keyCode === 229`)를 추가하고, 동적 오류 배너 5곳에 `role="alert"`를, 미라벨 텍스트 입력창 2곳에 명시적 접근성 `<label>`을 연결한다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] 활동 관리·프리셋 칩·다중 선택 칩의 3개 입력창에서 `isComposing === true` 또는 `keyCode === 229`일 때 `Enter`가 항목을 조기 제출하지 않음이 테스트로 검증된다.
- [ ] 엔트리 상세, 신규 기록, 타이머 보정, 프리셋 칩, 다중 선택 칩의 동적 오류 메시지에 `role="alert"`가 부여되어 스크린리더 접근성 조회(`getByRole('alert')`)로 확인된다.
- [ ] `placeholder`에만 의존하던 활동 관리 및 프리셋 칩 입력창이 명시적 `<label>`(필요 시 시각 숨김)로 접근성 이름을 가진다.
- [ ] 프론트엔드 타입체크, 린트, 전체 테스트가 통과한다.
