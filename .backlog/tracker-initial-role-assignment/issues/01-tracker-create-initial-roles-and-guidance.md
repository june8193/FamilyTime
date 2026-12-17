# 01 — 트래커 생성 시 초기 가족 역할 부여 및 공유 안내 문구

**Spec:** [spec.md](../spec.md)

**What to build:** `POST /api/trackers`에서 선택적 `members` 배열을 받아 단일 트랜잭션으로 초기 `Tracker Role`을 함께 부여하고, `Tracker` 생성 모달에서 다른 활성 가족 `Member`별 단일 드롭다운(`미공유` / `Viewer` / `Editor` / `Owner`, 기본 `미공유`)으로 역할을 지정할 수 있게 하며, 다른 가족이 없거나 접근 가능한 `Tracker`가 없을 때 `트래커 설정` 권한 부여 안내 문구를 표시합니다.

**Blocked by:** None — can start immediately

**Status:** ready-for-agent

- [ ] `POST /api/trackers`에 `members`를 생략하거나 빈 배열로 보내면 기존과 동일하게 생성자만 `Owner`로 등록된다(하위 호환).
- [ ] `POST /api/trackers`에 유효한 활성 가족 `Member` 목록과 역할(`Owner`/`Editor`/`Viewer`)을 함께 보내면 단일 트랜잭션으로 `Tracker`와 멤버십이 생성되고, 해당 `Member`로 조회(`GET /api/subjects`, `GET /api/trackers`) 시 즉시 부여된 역할로 노출된다.
- [ ] `POST /api/trackers`의 `members`에 중복 `member_id` 또는 생성자 본인의 `member_id`가 포함되면 `422`를 반환하고 `Tracker`가 생성되지 않는다.
- [ ] `POST /api/trackers`의 `members`에 존재하지 않거나 비활성(`is_active=false`)인 `Member`가 포함되면 `404`를 반환하고 트랜잭션이 롤백되어 `Tracker`와 멤버십이 남지 않는다.
- [ ] `Tracker` 생성 모달을 열면 생성자 본인을 제외한 활성 가족 `Member` 목록이 표시되고, 각 구성원마다 단일 드롭다운(`미공유` / `Viewer` / `Editor` / `Owner`, 기본값 `미공유`)으로 역할을 선택해 생성 요청의 `members`에 반영할 수 있다.
- [ ] 생성자 외 활성 가족 `Member`가 없을 때 모달에 화이트리스트 추가 후 `트래커 설정`에서 권한을 부여할 수 있다는 안내 문구가 표시된다.
- [ ] 접근 가능한 `Tracker`가 없는 빈 화면에 기존 `Tracker`의 `Owner`가 `트래커 설정`에서 권한을 부여해야 공유된다는 안내 문구가 표시된다.
- [ ] 백엔드(`FastAPI HTTP API boundary`) 및 프론트엔드(`Frontend App/TrackerShell boundary`) 테스트가 TDD로 추가되어 모두 통과한다.
