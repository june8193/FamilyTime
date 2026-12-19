# Spec: 마지막 선택 트래커 기억

## Problem Statement (문제 정의)

앱에 진입하면 대상자(`Subject`) 및 트래커(`Tracker`) 목록을 불러온 뒤 항상 첫 번째 접근 가능한 `Tracker`(`Subject` ID 오름차순, `Tracker` ID 오름차순 기준 첫 항목)가 자동 선택됩니다. 이로 인해 여러 `Tracker`에 접근 권한(`Tracker Role`)을 가진 `Member`(예: `Editor` 권한으로 공유받은 가족 구성원)가 모바일 앱을 열 때마다 주로 사용하는 `Tracker`를 매번 다시 선택해야 하는 불편이 발생합니다.

## Solution (해결 방안)

기기(브라우저)의 `localStorage`에 `Member`별 마지막 선택 `Tracker` ID를 저장하고, 앱 진입 시 저장된 `Tracker`가 현재 접근 가능한 목록에 존재하면 해당 `Tracker`를 즉시 로드합니다. 저장된 `Tracker`가 삭제되었거나 접근 권한이 회수된 경우에는 별도 알림 없이 조용히 첫 번째 접근 가능한 `Tracker`로 폴백하고 저장 상태를 정리합니다.

## User Stories (사용자 스토리)

1. As a `Member` with access to multiple `Tracker`s, I want the app to reopen the last `Tracker` I selected on this device, so that I can start logging immediately without re-selecting the `Tracker` every time I open the app.
2. As a `Member` sharing a device with another family `Member`, I want my last selected `Tracker` preference to be isolated per `Member` and preserved across logout/re-login, so that switching accounts does not overwrite or leak another `Member`'s selection.
3. As a `Member` who creates a new `Tracker`, I want the newly created `Tracker` to be saved as my last selected `Tracker`, so that reopening the app returns to the `Tracker` I just created and started using.
4. As a `Member` whose previously selected `Tracker` was deleted or had its `Tracker Role` revoked, I want the app to fall back silently to the first accessible `Tracker` (or empty state when none are accessible) and clean up the stale stored value, so that the app never gets stuck on an inaccessible `Tracker`.
5. As a `Member` using a restricted browser environment where `localStorage` is unavailable, I want the app to ignore storage failures gracefully and fall back to the default `Tracker` selection behavior, so that core logging remains uninterrupted.

## Implementation Decisions (구현 결정사항)

- **참조 용어 및 아키텍처**:
  - 도메인 용어는 [`GLOSSARY.md`](../../GLOSSARY.md)를 엄격히 준수합니다 (`Member`, `Subject`, `Tracker`, `Tracker Role`, `Owner`, `Editor`, `Viewer`).
  - 백엔드 DB 스키마 및 HTTP API 변경 없이 프론트엔드 `localStorage`만 사용합니다(기존 큰 글씨 모드·테마 설정·빠른 기록 순서와 동일한 기기별 로컬 저장 패턴).
- **저장 키 및 값 규약**:
  - 키 형식: `familytime:last-tracker:${memberId}` (`Member`별 완전 격리).
  - 값 형식: 양의 정수 `Tracker` ID 문자열. 파싱 시 유한한 양의 정수가 아니면 무시(유효하지 않은 값으로 취급)합니다.
  - 모든 `localStorage` 읽기/쓰기/삭제는 `try/catch`로 감싸 스토리지 접근 불가 환경(프라이빗 모드 등)에서도 예외가 전파되지 않도록 합니다.
- **초기 로드 및 폴백 규칙**:
  - 인증된 셸 마운트 시 현재 `Member`의 저장된 `Tracker` ID를 읽어 초기 `Subject`/`Tracker` 목록 로드 시 우선 선택 후보(`preferredTrackerId`)로 전달합니다.
  - 저장된 `Tracker` ID가 접근 가능한 `Tracker` 목록에 존재하면 해당 `Tracker`를 선택합니다(`Owner`/`Editor`/`Viewer` 역할 무관).
  - 저장된 `Tracker` ID가 없거나 접근 가능한 목록에 없으면(삭제·권한 회수 등) 별도 토스트나 경고 없이 조용히 첫 번째 접근 가능한 `Tracker`로 폴백합니다.
  - 폴백이 발생했을 때 접근 가능한 `Tracker`가 있으면 해당 폴백 `Tracker` ID로 저장값을 갱신하고, 접근 가능한 `Tracker`가 하나도 없으면 해당 `Member`의 저장 키를 제거합니다.
- **저장 갱신 및 로그아웃 규칙**:
  - `Member`가 `Tracker` 목록에서 `Tracker`를 수동 선택할 때 즉시 저장값을 갱신합니다.
  - `Member`가 새 `Tracker`를 생성하여 자동 전환될 때 즉시 새 `Tracker` ID로 저장값을 갱신합니다.
  - 로그아웃 시 저장된 키는 삭제하지 않고 유지합니다(같은 `Member` 재로그인 시 복원, 다른 `Member` 로그인 시 별도 키 사용).
  - 다른 브라우저 탭의 `Tracker` 전환으로 현재 열려 있는 탭이 강제 전환되지 않도록 `storage` 이벤트 기반 탭 간 동기화는 하지 않습니다.
- **진입 탭 동작**:
  - 마지막 선택 `Tracker`만 기억하며, 앱 진입 시 기본 탭은 기존과 동일하게 `기록` 탭으로 엽니다(관리자 경로 `/admin` 진입 시 기존 동작 유지).
- **사전 리팩토링(Prefactoring)**:
  - 기존 라이브 스토어의 `loadSubjects(preferredTrackerId?)`가 이미 우선 선택 `Tracker` ID와 첫 번째 항목 폴백 로직을 지원하므로 별도 사전 리팩토링은 필요하지 않습니다.

## Testing Decisions (테스트 결정사항)

- **검증 기준**: 내부 구현 세부가 아니라 `localStorage` 상태와 앱 마운트/트래커 전환/생성/로그아웃·재로그인 시 화면에 표시되는 활성 `Tracker`라는 외부 관찰 가능 동작을 기준으로 검증합니다.
- **사전 합의된 테스트 심 (Pre-agreed Seams)**:
  - `Frontend App/TrackerShell boundary (Vitest + React Testing Library with mocked HTTP boundary and localStorage)`: Catches initial `localStorage` lookup per `Member`, restoring the previously selected `Tracker` on mount across `Tracker Role`s (`Owner`/`Editor`/`Viewer`), persisting on manual `Tracker` selection and new `Tracker` creation, retaining the key across logout/re-login and isolating keys between different `Member`s, silent fallback to the first accessible `Tracker` (or empty state) with storage update/cleanup when the saved `Tracker` is deleted/revoked or corrupt, and graceful degradation when `localStorage` throws / Misses real browser PWA cold-start lifecycle and OS-level storage eviction policies.
- **참고 패턴**: 기존 Vitest + React Testing Library + `fetch` 목킹 기반 셸 통합 테스트 패턴과 `localStorage` 기반 환경설정 테스트 패턴을 따릅니다.

## Out of Scope (범위 제외 사항)

- 백엔드 DB 기반 `Member`별 멀티 기기 동기화
- 마지막으로 보던 탭(`기록` / `요약·통계` / `트래커 설정`) 상태 기억
- 앱 설정 화면의 "시작 시 열 `Tracker`" 수동 지정 UI
- 삭제·권한 회수 폴백 시 안내 토스트 표시
- 브라우저 탭 간 `storage` 이벤트 실시간 `Tracker` 강제 전환

## Further Notes (기타 참고사항)

- `GEMINI.md` TDD 규칙에 따라 구현 시 Red-Green-Refactor와 테스트 격리(`localStorage` 초기화 포함) 원칙을 준수합니다.
