# 03 — 운동 오늘 섹션·요약 카드·칩·시간 스텝퍼 리프레시

**Spec:** [spec.md](../spec.md)

**What to build:** `Workout Routine` 오늘 섹션의 4~5중 박스 중첩을 무테 `bg-subtle` 카드 + `divide-y` 구분선으로 해체하고, 오늘 요약 카드/식단 요약 바의 중복 테두리를 정리하며, 프리셋·다중 선택 칩을 30px 무테 `rounded-lg` Choice Chip(+`.ft-touch-target`)으로, 시간 스텝퍼를 `지금` 텍스트 링크 + `divide-x` 단일 그룹으로 경량화한다.

**Blocked by:** 01-touch-target-and-control-hierarchy-tokens

**Status:** ready-for-agent

- [ ] `Workout Routine` 오늘 섹션의 중첩 테두리가 무테 `bg-subtle` 카드 + 내부 `divide-y`로 정돈되고, 보조 액션(`루틴 관리`/`오늘 해제`)은 Ghost 텍스트, 주요 액션(`▶ 시작`/`+ 기록`)은 컴팩트 Tonal 버튼으로 분리된다.
- [ ] 오늘 요약 카드와 식단 요약 바에서 배경 톤과 테두리의 중복 사용이 제거된다.
- [ ] 프리셋·다중 선택 칩이 30~32px 무테 `rounded-lg` Choice Chip(+`.ft-touch-target`) 및 Ghost `+ 추가`로 전환된다.
- [ ] 시작/종료 시각 입력의 `지금`이 강조 텍스트 링크로, 증감 스텝퍼가 무테 `divide-x` 단일 그룹으로 정리된다.
- [ ] 기존 운동·식단·입력 폼 인터랙션 및 접근성 회귀 없이 타입체크, 린트, 테스트가 통과한다.
