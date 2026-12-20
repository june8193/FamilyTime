# 02 — 타임라인 초기 작성자·최종 수정자 2개 뱃지 나란히 표시

**Spec:** [spec.md](../spec.md)

**What to build:** 타임라인의 모든 `Entry` 행에서 초기 작성자(`created_by_name`)와 최종 수정자(`updated_by_name`)가 서로 다른 `Member`일 때 두 뱃지를 나란히(`[작성자] [수정자]`) 표시하고, 동일하거나 미수정인 경우 기존처럼 단일 뱃지 1개만 표시한다.

**Blocked by:** 01-noop-update-guard

**Status:** ready-for-agent

- [ ] `created_by`와 `updated_by`가 서로 다른 `Member`이고 양쪽 이름이 모두 있을 때 타임라인 행에 작성자 뱃지와 수정자 뱃지가 나란히 2개 표시된다.
- [ ] `created_by`와 `updated_by`가 같거나 `updated_by_name`이 `null`이면 기존처럼 작성자 뱃지 1개만 표시된다.
- [ ] 수면(`Active Timer` 시작 후 다른 `Member`가 종료)뿐 아니라 분유·기저귀·운동 등 모든 `Activity Type`의 `Entry`에 동일하게 적용된다.
- [ ] 모바일 좁은 폭에서도 두 뱃지가 레이아웃 깨짐 없이 정렬되며, 스크린리더용 접근성 구분(`aria-label` 또는 `title`)이 제공된다.
- [ ] 타임라인 컴포넌트 테스트에서 단일/이중 뱃지 및 폴백 케이스가 모두 통과한다.
