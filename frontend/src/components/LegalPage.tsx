import { useDocumentTitle } from '../hooks/useDocumentTitle'

export type LegalPageVariant = 'privacy' | 'terms'

interface LegalSection {
  title: string
  paragraphs: string[]
}

const EFFECTIVE_DATE = '2026년 12월 17일'

const LEGAL_CONTENT: Record<
  LegalPageVariant,
  { title: string; siblingHref: string; siblingLabel: string; sections: LegalSection[] }
> = {
  privacy: {
    title: '개인정보처리방침',
    siblingHref: '/terms',
    siblingLabel: '서비스 약관',
    sections: [
      {
        title: '1. 수집하는 개인정보 항목',
        paragraphs: [
          'FamilyTime은 Google OAuth 2.0 로그인(openid, email, profile 범위)을 통해 이메일 주소, 이메일 인증 여부, 이름(호칭) 정보를 확인합니다.',
          '또한 서비스 이용 과정에서 사용자가 직접 입력하는 육아·식단·운동 등의 일상 기록 및 타이머 데이터를 저장합니다.',
        ],
      },
      {
        title: '2. 개인정보의 이용 목적',
        paragraphs: [
          '수집된 이메일 및 이름 정보는 사전 등록된 가족 화이트리스트 구성원 여부를 확인하고, HttpOnly 세션 쿠키를 통해 로그인 상태를 유지하는 데에만 사용됩니다.',
          '사용자가 기록한 일상 데이터는 허가된 가족 구성원 간 공유 및 통계 조회 기능을 제공하기 위해 사용됩니다.',
        ],
      },
      {
        title: '3. 보관 기간 및 파기',
        paragraphs: [
          '모든 데이터는 운영자가 관리하는 자체 호스팅 SQLite 서버에 보관됩니다.',
          'Google OAuth 액세스 토큰은 로그인 시 신원 확인 직후 별도로 저장하지 않고 즉시 폐기하며, 계정 삭제 요청 또는 서비스 운영 종료 시 관련 개인정보를 지체 없이 파기합니다.',
        ],
      },
      {
        title: '4. 제3자 제공 및 외부 공유',
        paragraphs: [
          'FamilyTime은 이용자의 개인정보를 외부에 판매, 임대, 광고 목적으로 활용하거나 제3자에게 제공하지 않습니다.',
        ],
      },
      {
        title: '5. 이용자의 권리 및 문의',
        paragraphs: [
          '이용자는 언제든지 가족 시스템 관리자에게 계정 비활성화, 활성 세션 종료 또는 개인정보 삭제를 요청할 수 있습니다.',
          '개인정보 처리와 관련한 문의는 Google OAuth 동의 화면에 안내된 지원 이메일을 통해 연락해 주시기 바랍니다.',
        ],
      },
    ],
  },
  terms: {
    title: '서비스 약관',
    siblingHref: '/privacy',
    siblingLabel: '개인정보처리방침',
    sections: [
      {
        title: '1. 목적 및 서비스 성격',
        paragraphs: [
          '본 약관은 FamilyTime(이하 "서비스")의 이용 조건 및 운영에 관한 기본 사항을 정합니다.',
          '서비스는 사전 승인된 가족 구성원이 육아·식단·운동 등의 일상 기록과 실시간 타이머를 함께 관리하고 공유하는 비공개 라이프로그 서비스입니다.',
        ],
      },
      {
        title: '2. 이용 자격 및 계정',
        paragraphs: [
          '서비스는 Google 로그인을 통해 본인 확인을 마친 계정 중 시스템 관리자가 가족 화이트리스트에 등록한 구성원만 이용할 수 있습니다.',
          '이용자는 타인의 계정을 도용하거나 허가되지 않은 방식으로 서비스에 접근해서는 안 됩니다.',
        ],
      },
      {
        title: '3. 서비스 운영 및 변경',
        paragraphs: [
          '본 서비스는 개인·가족 단위로 자체 호스팅되어 운영되며, 데이터 백업, 유지보수 또는 기능 개선을 위해 일시 중단되거나 내용이 변경될 수 있습니다.',
        ],
      },
      {
        title: '4. 이용자의 책임 및 접근 제한',
        paragraphs: [
          '이용자는 가족 간 공유에 적합한 내용만 기록해야 하며, 보안 또는 운영상 필요한 경우 시스템 관리자가 계정을 비활성화하거나 활성 세션을 종료할 수 있습니다.',
        ],
      },
      {
        title: '5. 면책 및 약관 변경',
        paragraphs: [
          '본 서비스는 비상업적 가족용 서비스로서 관련 법령이 허용하는 범위 내에서 운영상 손해에 대한 책임을 제한합니다.',
          '약관 내용이 변경되는 경우 본 페이지를 통해 공지합니다.',
        ],
      },
    ],
  },
}

export function LegalPage({ variant }: { variant: LegalPageVariant }) {
  const doc = LEGAL_CONTENT[variant]
  useDocumentTitle(variant === 'privacy' ? '개인정보처리방침' : '이용약관')

  return (
    <main className="min-h-screen bg-[var(--ft-bg-canvas)] px-4 py-10 text-[var(--ft-text-primary)]">
      <article className="mx-auto max-w-2xl rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-6 shadow-sm sm:p-8">
        <div className="flex items-center justify-between border-b border-[var(--ft-border)] pb-4">
          <span className="text-sm font-semibold tracking-tight text-[var(--ft-text-primary)]">FamilyTime</span>
          <a
            href="/"
            className="text-sm font-medium text-[var(--ft-text-secondary)] transition hover:text-[var(--ft-text-primary)]"
          >
            ← 앱으로 돌아가기
          </a>
        </div>

        <header className="mt-6">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ft-text-primary)]">{doc.title}</h1>
          <p className="mt-1.5 text-xs text-[var(--ft-text-muted)]">시행일: {EFFECTIVE_DATE}</p>
        </header>

        <div className="mt-6 space-y-6">
          {doc.sections.map((section) => (
            <section key={section.title}>
              <h2 className="text-base font-semibold text-[var(--ft-text-primary)]">{section.title}</h2>
              <div className="mt-2 space-y-2 text-sm leading-relaxed text-[var(--ft-text-secondary)]">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer className="mt-8 flex items-center justify-between border-t border-[var(--ft-border)] pt-4 text-xs text-[var(--ft-text-muted)]">
          <a href="/" className="transition hover:text-[var(--ft-text-primary)]">
            FamilyTime 홈
          </a>
          <a href={doc.siblingHref} className="transition hover:text-[var(--ft-text-primary)]">
            {doc.siblingLabel}
          </a>
        </footer>
      </article>
    </main>
  )
}
