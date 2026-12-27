# 02 — 메인 기록 화면 리프레시 (헤더 타입 배지·공지·가이드·빠른 기록·타이머·타임라인)

**Spec:** [spec.md](../spec.md)

**What to build:** 모바일 헤더에 `Tracker` 이름 + 무테 `Category` 배지(`육아`/`운동`/`식단·수면`/`일반`) + `▾` 셰브론을 적용하고, `Notice`·경과 요약 Metric Strip·`Routine Rule` 가이드·`QuickActionBar`(48×48 아이콘 타일 + 우상단 2글자 텍스트 배지 `권장`/`완료`/`초과`/`제한` 일직선 정렬)·`Active Timer` 배너·`Entry` 타임라인(작성자 인라인 메타 + Tonal `일과 복사`)을 승인된 프로토타입 기준으로 정돈한다.

**Blocked by:** 01-touch-target-and-control-hierarchy-tokens

**Status:** ready-for-agent

- [ ] 모바일 헤더가 `Tracker` 이름과 무테 `rounded-md` `Category` 배지(`육아`/`운동`/`식단·수면`/`일반`, 아이콘 포함)를 함께 표시하며 우측 `+ 공지`는 Ghost 텍스트 버튼으로 경량화된다.
- [ ] `QuickActionBar`가 `48×48` 소프트 컬러 아이콘 타일과 우상단 모서리 2글자 텍스트 배지(`권장`/`완료`/`초과`/`제한`, 무테 `rounded-md`, WCAG 대비 충족)를 사용해 모든 아이콘과 라벨이 일직선으로 정렬된다.
- [ ] `Notice`(접기/펼치기 유지, 단일 무테 카드 + `divide-y` + Ghost `관리`)와 `Routine Rule` 가이드(무테 soft tint + 좌측 3px 바 + Ghost `+ 임시`/`규칙 설정`/`1회 해제`/`오늘 해제`)가 기능 손실 없이 경량화된다.
- [ ] 경과 요약 배너(무테 `divide-x` Metric Strip), `Active Timer` 배너(단면 틴트 + Solid `종료`), `Entry` 타임라인(작성자 인라인 메타 + Tonal `일과 복사`)의 불필요한 알약·테두리·그림자·한글 `uppercase`가 제거된다.
- [ ] 프론트엔드 타입체크, 린트, 관련/전체 테스트가 통과한다.
