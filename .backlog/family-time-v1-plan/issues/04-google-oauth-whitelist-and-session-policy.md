# Tailscale Funnel(:8443) Google OAuth 화이트리스트 및 세션 정책 결정

Type: grilling
Label: wayfinder:grilling
Status: open
Blocked by: 02, 03

## Question

[다중 테이블·카테고리 도메인 계층 및 가족 권한 모델 결정](./02-multi-tracker-domain-hierarchy-and-permissions.md)과 [웹 기술 스택, 단일 포트 서빙 및 실시간 타이머 동기화 결정](./03-web-tech-stack-and-realtime-sync-architecture.md)을 바탕으로, 외부 인터넷에 공개되는 `https://<host>.ts.net:8443` 환경의 인증·인가 및 보안 정책을 어떻게 확정할 것인가?

세부 결정 항목:
1. **Google OAuth 2.0 로그인 플로우**: 서버 사이드 Authorization Code 플로우 vs ID 토큰 검증 방식을 선택하고, 미승인 구글 계정 접근 시 차단 화면 및 감사 로그 정책을 결정한다.
2. **가족 이메일 화이트리스트 및 권한 관리 방식**: 초기 관리자 부트스트랩(설정 파일/환경변수) 이후 화이트리스트 및 트래커별 권한 매핑을 설정 파일(`settings.toml` 등)로 관리할지, 앱 내 관리자 UI에서 동적으로 관리할지 결정한다.
3. **장기 세션 유지 및 퍼블릭 보안 정책**: 명절·본가 방문 시에만 간헐적으로 접속해 직접 기록·타이머를 조작하는 조부모님·고모가 매번 재로그인 불편을 겪지 않도록 하는 장기 세션 정책(HttpOnly 쿠키 만료 기간, 슬라이딩 갱신, 즉시 권한 회수 방법)과 퍼블릭 엔드포인트 보호 장치(Rate Limit 등)를 결정한다.
