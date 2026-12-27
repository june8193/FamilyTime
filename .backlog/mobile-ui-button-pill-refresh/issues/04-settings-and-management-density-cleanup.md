# 04 — 설정·관리 화면 밀도 정리 및 Segmented 테마 토글 전환

**Spec:** [spec.md](../spec.md)

**What to build:** 테마 전환 컨트롤을 3개 분리 테두리 박스에서 iOS 스타일 연속 Segmented Control로 통합하고, `Routine Rule` 모달·`Workout Routine` 모달·`Activity Type` 관리 섹션 등 설정·관리 화면의 과잉 테두리·점선(`border-dashed`)·한글 `uppercase tracking-wider`를 5단계 컨트롤 위계 기준으로 일관되게 정돈한다.

**Blocked by:** 02-main-logging-screen-refresh, 03-workout-summary-and-chip-inputs-refresh

**Status:** ready-for-agent

- [ ] 테마 전환 컨트롤이 연속 `bg-subtle rounded-xl p-1` 트랙 + 활성 썸(`bg-surface rounded-lg shadow-xs`) Segmented Control로 동작하며 라이트/다크/시스템 전환이 정상 유지된다.
- [ ] 설정 서브탭이 01의 Underline 스타일을 사용하고, `Routine Rule`·`Workout Routine`·`Activity Type` 관리 화면의 중첩 테두리와 보조 사각 버튼들이 5단계 위계(Tone OR Border)에 맞게 정돈된다.
- [ ] 프론트엔드 타입체크, 린트, 전체 테스트, 프로덕션 빌드가 통과한다.
