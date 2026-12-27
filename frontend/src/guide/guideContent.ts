export interface SmallFeatureItem {
  emoji: string
  title: string
  description: string
}

export interface StartStepItem {
  number: string
  title: string
  description: string
}

export const START_STEPS: readonly StartStepItem[] = [
  {
    number: '1',
    title: 'Google 계정으로 로그인',
    description:
      '미리 등록해 둔 가족 Google 계정으로 한 번만 로그인하면 오래 유지돼요. 비밀번호를 따로 외울 필요가 없어요.',
  },
  {
    number: '2',
    title: '홈 화면에 앱처럼 추가',
    description:
      '아래 안내를 보고 휴대폰 바탕화면에 아이콘을 꺼내 두세요. 다음부턴 아이콘만 톡 눌러 바로 열 수 있어요.',
  },
  {
    number: '3',
    title: '기록 하나 눌러보기',
    description:
      '수유·기저귀·식사 중 아무 버튼이나 한 번만 눌러 저장해 보세요. 곧바로 상대방 휴대폰에도 같이 보여요.',
  },
]

export type CopyPeriodKey = 'today' | '3d' | '7d'

export interface CopyPeriodOption {
  key: CopyPeriodKey
  label: string
  sample: string
}

export const AI_COPY_PERIODS: readonly CopyPeriodOption[] = [
  {
    key: 'today',
    label: '오늘',
    sample: `[우리 아이 하루 요약 · 오늘 예시]
- 07:20 기상 (컨디션 좋음)
- 08:00 분유 140ml
- 10:15 낮잠 50분
- 12:30 이유식 80g
- 13:25 기저귀 (소변)
- 14:10 분유 120ml`,
  },
  {
    key: '3d',
    label: '3일',
    sample: `[우리 아이 최근 3일 요약 · 예시]
- 1일 평균 수유: 760ml (5회)
- 1일 평균 낮잠: 2시간 10분
- 대변: 매일 1회 · 컨디션 양호
- 메모: 오후 이유식 양 조금 늘려도 잘 먹음`,
  },
  {
    key: '7d',
    label: '7일',
    sample: `[우리 아이 최근 7일 요약 · 예시]
- 주간 평균 수유: 745ml / 일
- 주간 평균 낮잠: 2시간 15분 / 일
- 특이사항: 밤잠 시작이 평균 20분 빨라짐
- 진료 메모: 목요일 영유아 검진 예정`,
  },
]

export interface FaqItem {
  question: string
  answer: string
  defaultOpen?: boolean
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    question: '다른 사람도 우리 가족 기록을 볼 수 있나요?',
    answer:
      '아니요, 전혀 볼 수 없어요. 미리 허락해 둔 가족 Google 계정으로 로그인한 사람만 실제 기록을 볼 수 있고, 검색엔진에도 올라가지 않게 막아 두었어요.',
    defaultOpen: true,
  },
  {
    question: '기록장마다 엄마·아빠 권한이 다른가요?',
    answer:
      '네, 육아 기록장은 함께 적고 고칠 수 있게, 개인 식단이나 운동 기록장은 서로 편하게 보기만 할 수 있게 나눌 수 있어요. 필요하면 언제든 바꿀 수 있으니 편하게 말씀해 주세요.',
  },
  {
    question: '잘못 누른 기록은 어떻게 고치거나 지우나요?',
    answer:
      '타임라인에서 잘못 누른 기록을 톡 누르면 상세 창이 열려요. 시간·양·메모를 고치고 ‘저장’을 누르거나, 맨 아래 ‘삭제’로 지우면 바로 반영돼요.',
  },
  {
    question: '타이머를 켜 둔 채 앱을 닫으면 기록이 사라지나요?',
    answer:
      '걱정하지 않으셔도 돼요! 시작 시간이 안전하게 저장되어 있어서 화면을 끄거나 앱을 닫아도 타이머는 계속 흘러요. 나중에 다시 열어 종료하시면 됩니다.',
  },
  {
    question: '방금 적은 기록이 상대방 화면에 바로 안 보여요.',
    answer:
      '보통 1~2초 안에 자동으로 맞춰지지만, 잠깐 와이파이가 흔들렸을 땐 화면을 아래로 살짝 당겨 새로고침하거나 앱을 다시 열어 주시면 바로 최신 상태로 보여요.',
  },
  {
    question: '카톡에서 링크를 눌렀더니 로그인이 안 되거나 이상해요.',
    answer:
      '카카오톡 안의 작은 브라우저는 보안 정책 때문에 Google 로그인이나 홈 화면 추가가 막혀 있어요. 우측 하단(또는 상단) ⋮ / 나침반 버튼을 눌러 ‘다른 브라우저로 열기’(Safari 또는 Chrome)로 열어 주세요.',
  },
  {
    question: 'AI 연동(MCP)을 켜면 내 기록이 아무 AI에게나 공개되나요?',
    answer:
      '아니요! 내가 허락한 가족 계정으로 직접 연결한 AI 앱(예: Claude, Antigravity)만 접근할 수 있고, 기록장별 권한도 그대로 지켜져요. 설정에서 버튼 하나로 언제든 연결을 바로 해제할 수 있습니다.',
  },
]

export const SMALL_FEATURES: readonly SmallFeatureItem[] = [
  {
    emoji: '📌',
    title: '트래커 공지',
    description:
      '병원 예약일, 약 먹일 시간, 준비물 같은 중요한 메모를 기록장 맨 위에 고정해 둘 수 있어요.',
  },
  {
    emoji: '🗓',
    title: '일과 가이드',
    description:
      '평소 챙기는 루틴을 부드러운 카드로 알려줘요. 오늘만 건너뛰고 싶을 땐 ‘오늘 해제’를 누르면 돼요.',
  },
  {
    emoji: '👥',
    title: '가족별 권한',
    description:
      '기록장마다 ‘함께 기록하기’와 ‘눈으로 보기만 하기’를 다르게 정해서 실수로 덮어쓸 걱정을 줄여요.',
  },
  {
    emoji: '🌙',
    title: '다크 모드',
    description:
      '밤중 수유할 때 눈이 부시지 않도록, 기기의 다크 모드 설정에 맞춰 어두운 종이 톤으로 자동 전환돼요.',
  },
]
