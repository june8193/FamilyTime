import { useCallback, useEffect, useState } from 'react'
import { appMetadata } from 'virtual:app-metadata'
import { FeatureShowcase } from './FeatureShowcase'
import {
  AndroidInstallIllustration,
  BrandMark,
  IosInstallIllustration,
} from './GuideIllustrations'
import { FAQ_ITEMS, SMALL_FEATURES, START_STEPS } from './guideContent'
import { handleTabListKeyDown } from './tabListKeyboard'
import { useResettableTimeout } from './useResettableTimeout'

type OsKey = 'ios' | 'android'
const OS_KEYS: readonly OsKey[] = ['ios', 'android']

export function GuidePage() {
  const [osTab, setOsTab] = useState<OsKey>('ios')
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [showBackToTop, setShowBackToTop] = useState(false)
  const toastTimer = useResettableTimeout()

  const showToast = useCallback(
    (message: string) => {
      setToastMessage(message)
      toastTimer.schedule(() => {
        setToastMessage(null)
      }, 2600)
    },
    [toastTimer],
  )

  useEffect(() => {
    const updateVisibility = () => {
      const scrollTop = window.scrollY || document.documentElement.scrollTop || 0
      setShowBackToTop(scrollTop > 240)
    }

    updateVisibility()
    window.addEventListener('scroll', updateVisibility, { passive: true })
    return () => window.removeEventListener('scroll', updateVisibility)
  }, [])

  const scrollToTop = () => {
    const prefersReducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' })
  }

  return (
    <div id="ft-guide-root" className="ft-guide-root">
      <div role="status" aria-live="polite" className="ft-toast-region">
        {toastMessage && <div className="ft-toast">{toastMessage}</div>}
      </div>

      <button
        type="button"
        aria-label="맨 위로 이동"
        hidden={!showBackToTop}
        onClick={scrollToTop}
        className="ft-back-to-top"
      >
        <svg
          viewBox="0 0 20 20"
          className="ft-back-to-top-icon"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M10 15V5M5.5 9.5L10 5l4.5 4.5" />
        </svg>
        <span>TOP</span>
      </button>
      <nav className="ft-nav-sticky" aria-label="안내 페이지 메뉴">
        <div className="ft-nav-inner">
          <a href="#ft-top" className="ft-brand-link">
            <BrandMark />
            <span className="ft-brand-name">FamilyTime</span>
          </a>

          <div className="ft-topbar-links">
            <a href="#start">시작하기</a>
            <a href="#features">사용법</a>
            <a href="#faq">FAQ</a>
          </div>

          <a href="/" className="ft-btn ft-btn-accent ft-btn-sm">
            앱 열기
          </a>
        </div>

        <div className="ft-mobile-subnav">
          <a href="#start">시작하기</a>
          <a href="#features">사용법</a>
          <a href="#faq">FAQ</a>
        </div>
      </nav>

      <main className="ft-container">
        <section id="ft-top" className="ft-section">
          <div className="ft-hero-grid">
            <div className="ft-stack-md">
              <span className="ft-badge ft-accent-soft">우리 가족 전용 일상 기록장</span>
              <h1 className="ft-hero-title">
                우리 가족 하루를,
                <br />
                따로 묻지 않아도
                <br />
                한눈에.
              </h1>
              <p className="ft-lead">
                수유·낮잠부터 식단·운동까지, 한 사람이 남기면 다른 사람 화면에도 바로 보여요.
                광고나 복잡한 설정 없이 편하게 써보세요.
              </p>

              <div className="ft-trust-row">
                <span className="ft-trust-chip">🔒 우리 가족만 접근</span>
                <span className="ft-trust-chip">🌿 광고 없음</span>
                <span className="ft-trust-chip">✨ 실시간 함께 보기</span>
              </div>

              <div className="ft-hero-actions">
                <a href="/" className="ft-btn ft-btn-accent">
                  FamilyTime 열기
                </a>
                <a href="#start" className="ft-btn ft-btn-subtle">
                  1분 시작 보기 ↓
                </a>
              </div>
            </div>

            <div className="ft-card ft-card-elevated ft-card-bordered ft-stack-sm">
              <div className="ft-row-between">
                <div>
                  <p className="ft-text-xs ft-text-muted">예시 화면 · 오늘의 기록</p>
                  <p className="ft-card-title-lg">우리 아이 하루</p>
                </div>
                <span className="ft-badge ft-timer-surface ft-live-badge">
                  <span className="ft-dot ft-live-dot" aria-hidden="true" />
                  함께 보는 중
                </span>
              </div>

              <div className="ft-metric-strip">
                <div>
                  <p className="ft-metric-label">마지막 수유</p>
                  <p className="ft-metric-value">2시간 전</p>
                </div>
                <div>
                  <p className="ft-metric-label">기저귀</p>
                  <p className="ft-metric-value">45분 전</p>
                </div>
                <div>
                  <p className="ft-metric-label">낮잠 합계</p>
                  <p className="ft-metric-value">2h 10m</p>
                </div>
              </div>

              <div className="ft-timeline">
                <div className="ft-timeline-row">
                  <div className="ft-timeline-main">
                    <span className="ft-timeline-icon ft-accent-soft" aria-hidden="true">
                      🍼
                    </span>
                    <div className="ft-min-0">
                      <p className="ft-timeline-title ft-truncate">분유 120ml</p>
                      <p className="ft-timeline-meta">오후 2:10 · 엄마</p>
                    </div>
                  </div>
                  <span className="ft-timeline-tag">수정 가능</span>
                </div>

                <div className="ft-timeline-row">
                  <div className="ft-timeline-main">
                    <span className="ft-timeline-icon ft-timer-surface" aria-hidden="true">
                      😴
                    </span>
                    <div className="ft-min-0">
                      <p className="ft-timeline-title ft-truncate">낮잠 1시간 20분</p>
                      <p className="ft-timeline-meta">오후 12:30 · 아빠</p>
                    </div>
                  </div>
                  <span className="ft-timeline-tag">완료</span>
                </div>

                <div className="ft-timeline-row">
                  <div className="ft-timeline-main">
                    <span className="ft-timeline-icon ft-subtle" aria-hidden="true">
                      🌳
                    </span>
                    <div className="ft-min-0">
                      <p className="ft-timeline-title ft-truncate">동네 산책 30분</p>
                      <p className="ft-timeline-meta">오전 10:40 · 아빠</p>
                    </div>
                  </div>
                  <span className="ft-timeline-tag">완료</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="start" className="ft-section ft-stack-lg">
          <div className="ft-section-head">
            <p className="ft-eyebrow">시작하기</p>
            <h2 className="ft-section-title">처음 1분이면 충분해요</h2>
            <p className="ft-section-desc">
              앱스토어에서 따로 내려받을 필요 없이, 딱 세 단계만 따라 하면 돼요.
            </p>
          </div>

          <div className="ft-steps-grid">
            {START_STEPS.map((step) => (
              <div key={step.number} className="ft-card ft-card-soft ft-stack-xs">
                <div className="ft-step-head">
                  <span className="ft-step-num ft-accent-soft">{step.number}</span>
                  <h3 className="ft-card-title">{step.title}</h3>
                </div>
                <p className="ft-text-xs ft-text-secondary ft-leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>

          <div className="ft-card ft-card-lg ft-card-soft ft-card-bordered ft-stack-md">
            <div className="ft-os-header">
              <h3 className="ft-card-title">홈 화면에 앱처럼 꺼내두기</h3>
              <div
                role="tablist"
                aria-label="휴대폰 종류 선택"
                className="ft-segmented"
                onKeyDown={(event) => handleTabListKeyDown(event, OS_KEYS, osTab, setOsTab)}
              >
                <button
                  id="os-tab-ios"
                  type="button"
                  role="tab"
                  aria-selected={osTab === 'ios'}
                  aria-controls="os-panel-ios"
                  tabIndex={osTab === 'ios' ? 0 : -1}
                  onClick={() => setOsTab('ios')}
                  className="ft-segmented-tab"
                >
                  iPhone (Safari)
                </button>
                <button
                  id="os-tab-android"
                  type="button"
                  role="tab"
                  aria-selected={osTab === 'android'}
                  aria-controls="os-panel-android"
                  tabIndex={osTab === 'android' ? 0 : -1}
                  onClick={() => setOsTab('android')}
                  className="ft-segmented-tab"
                >
                  Android (Chrome)
                </button>
              </div>
            </div>

            <div
              id="os-panel-ios"
              role="tabpanel"
              aria-labelledby="os-tab-ios"
              hidden={osTab !== 'ios'}
              className="ft-os-grid"
            >
              <ol className="ft-os-list">
                <li>
                  <span className="ft-os-num">1</span>
                  <span>
                    먼저 <strong>Safari 브라우저</strong>에서{' '}
                    <strong>FamilyTime 메인 화면(앱 열기)</strong>으로 이동해요.
                  </span>
                </li>
                <li>
                  <span className="ft-os-num">2</span>
                  <span>
                    화면 아래 가운데에 있는 <strong>공유 버튼 (네모 위 화살표)</strong>을 눌러 주세요.
                  </span>
                </li>
                <li>
                  <span className="ft-os-num">3</span>
                  <span>
                    메뉴를 살짝 내려 <strong>‘홈 화면에 추가’</strong>를 선택하고 오른쪽 위{' '}
                    <strong>‘추가’</strong>를 누르면 끝이에요!
                  </span>
                </li>
              </ol>
              <div className="ft-os-visual">
                <IosInstallIllustration />
              </div>
            </div>

            <div
              id="os-panel-android"
              role="tabpanel"
              aria-labelledby="os-tab-android"
              hidden={osTab !== 'android'}
              className="ft-os-grid"
            >
              <ol className="ft-os-list">
                <li>
                  <span className="ft-os-num">1</span>
                  <span>
                    <strong>Chrome 브라우저</strong>에서{' '}
                    <strong>FamilyTime 메인 화면(앱 열기)</strong>으로 이동해요.
                  </span>
                </li>
                <li>
                  <span className="ft-os-num">2</span>
                  <span>
                    오른쪽 위 <strong>점 세 개(⋮) 메뉴</strong>를 눌러 주세요.
                  </span>
                </li>
                <li>
                  <span className="ft-os-num">3</span>
                  <span>
                    <strong>‘앱 설치’</strong> 또는 <strong>‘홈 화면에 추가’</strong>를 누르면 바탕화면에
                    앱 아이콘이 생겨요.
                  </span>
                </li>
              </ol>
              <div className="ft-os-visual">
                <AndroidInstallIllustration />
              </div>
            </div>
          </div>

          <div className="ft-warn-card">
            <span className="ft-warn-icon" aria-hidden="true">
              💡
            </span>
            <div className="ft-stack-2xs ft-text-xs ft-leading-relaxed">
              <p className="ft-warn-title">잠깐! 카톡에서 바로 눌렀다면 두 가지만 확인해 주세요</p>
              <p>
                ① 카카오톡 안의 브라우저에서는 <strong>구글 로그인</strong>이나{' '}
                <strong>홈 화면 추가</strong>가 막힐 때가 있어요. 오른쪽 아래(또는 위){' '}
                <strong>⋮ / Safari 아이콘</strong>을 눌러{' '}
                <strong>‘다른 브라우저로 열기’</strong>로 먼저 옮겨 주세요.
              </p>
              <p>
                ② 이 안내 페이지가 아닌{' '}
                <strong>
                  실제 앱 화면(
                  <a href="/" className="ft-inline-link">
                    FamilyTime 열기
                  </a>
                  )
                </strong>
                으로 이동한 뒤 <strong>‘홈 화면에 추가’</strong>를 눌러야 바로 기록장이 열려요!
              </p>
            </div>
          </div>
        </section>

        <FeatureShowcase onShowToast={showToast} />

        <section className="ft-section ft-stack-md">
          <div className="ft-section-head">
            <p className="ft-eyebrow">소소한 배려</p>
            <h2 className="ft-section-title">알아두면 편한 작은 기능들</h2>
          </div>

          <div className="ft-small-grid">
            {SMALL_FEATURES.map((item) => (
              <div key={item.title} className="ft-card ft-card-soft ft-stack-2xs">
                <p className="ft-card-title">
                  {item.emoji} {item.title}
                </p>
                <p className="ft-text-xs ft-text-secondary ft-leading-relaxed">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        <section id="faq" className="ft-section ft-stack-md">
          <div className="ft-section-head">
            <p className="ft-eyebrow">궁금한 점</p>
            <h2 className="ft-section-title">자주 묻는 질문</h2>
          </div>

          <div className="ft-faq-card ft-card-soft ft-card-bordered">
            {FAQ_ITEMS.map((item) => (
              <details key={item.question} className="ft-faq" open={item.defaultOpen}>
                <summary className="ft-faq-summary">
                  <span>{item.question}</span>
                  <svg
                    viewBox="0 0 20 20"
                    className="ft-faq-chevron"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 7.5l5 5 5-5" />
                  </svg>
                </summary>
                <p className="ft-faq-answer">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="ft-section ft-section-last ft-stack-lg">
          <div className="ft-bottom-cta ft-accent-soft ft-stack-sm">
            <h2 className="ft-cta-title">오늘부터 조금 더 편하게 남겨 보세요.</h2>
            <p className="ft-cta-desc">
              따로 묻고 챙기는 수고는 줄이고, 함께 보내는 시간에 집중할 수 있게 만들었어요.
            </p>
            <div className="ft-cta-actions">
              <a href="/" className="ft-btn ft-btn-accent">
                FamilyTime 바로 열기
              </a>
              <a href="#start" className="ft-btn ft-btn-surface ft-btn-sm-text">
                홈 화면 추가 다시 보기
              </a>
            </div>
          </div>

          <footer className="ft-footer">
            <div className="ft-footer-brand">
              <span className="ft-footer-name">FamilyTime</span>
              <span aria-hidden="true">·</span>
              <span className="ft-mono">{`v${appMetadata.version}`}</span>
            </div>
            <div className="ft-footer-links">
              <a href="/privacy">개인정보처리방침</a>
              <a href="/terms">서비스 약관</a>
            </div>
          </footer>
        </section>
      </main>
    </div>
  )
}
