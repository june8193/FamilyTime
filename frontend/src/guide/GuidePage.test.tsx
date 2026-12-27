import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { appMetadata } from 'virtual:app-metadata'
import { GuidePage } from './GuidePage'

const guideCss = readFileSync(resolve(import.meta.dirname, 'guide.css'), 'utf8')

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('GuidePage', () => {
  it('renders production guide structure, navigation links, footer links, version, and dummy-only copy without studio chrome', () => {
    render(<GuidePage />)

    // Hero & main heading
    expect(
      screen.getByRole('heading', { level: 1, name: /우리 가족 하루를/ }),
    ).toBeInTheDocument()

    // App entry links point to /
    const appLinks = screen.getAllByRole('link', { name: /앱 열기|FamilyTime 열기|FamilyTime 바로 열기/ })
    expect(appLinks.length).toBeGreaterThanOrEqual(4)
    for (const link of appLinks) {
      expect(link).toHaveAttribute('href', '/')
    }

    // Footer legal links and app version
    const privacyLink = screen.getByRole('link', { name: '개인정보처리방침' })
    const termsLink = screen.getByRole('link', { name: '서비스 약관' })
    expect(privacyLink).toHaveAttribute('href', '/privacy')
    expect(termsLink).toHaveAttribute('href', '/terms')
    expect(screen.getByText(`v${appMetadata.version}`)).toBeInTheDocument()

    // No prototype studio toolbar or KakaoTalk preview panel
    expect(screen.queryByRole('group', { name: '화면 크기 전환' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '미리보기 테마 전환' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /카톡 공유 미리보기/ })).not.toBeInTheDocument()

    // Privacy: zero real family names or emails
    const bodyText = document.body.textContent ?? ''
    expect(bodyText).not.toMatch(/장현|현이|장준|준이|@gmail\.com|@/)
  })

  it('switches home-screen install guide between iPhone (Safari) and Android (Chrome)', async () => {
    const user = userEvent.setup()
    render(<GuidePage />)

    const iosTab = screen.getByRole('tab', { name: 'iPhone (Safari)' })
    const androidTab = screen.getByRole('tab', { name: 'Android (Chrome)' })

    expect(iosTab).toHaveAttribute('aria-selected', 'true')
    expect(androidTab).toHaveAttribute('aria-selected', 'false')
    expect(screen.getByText(/공유 버튼 \(네모 위 화살표\)/)).toBeVisible()
    expect(screen.queryByText(/점 세 개\(⋮\) 메뉴/)).not.toBeVisible()

    await user.click(androidTab)

    expect(iosTab).toHaveAttribute('aria-selected', 'false')
    expect(androidTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/점 세 개\(⋮\) 메뉴/)).toBeVisible()
    expect(screen.queryByText(/공유 버튼 \(네모 위 화살표\)/)).not.toBeVisible()

    // Keyboard arrow navigation cycles tabs with roving tabIndex
    androidTab.focus()
    await user.keyboard('{ArrowRight}')
    expect(iosTab).toHaveAttribute('aria-selected', 'true')
    expect(iosTab).toHaveFocus()
    expect(iosTab).toHaveAttribute('tabIndex', '0')
    expect(androidTab).toHaveAttribute('tabIndex', '-1')
  })

  it('switches between all 5 core feature tabs and renders theme-aware screenshots with lazy loading', async () => {
    const user = userEvent.setup()
    render(<GuidePage />)

    const expectedTabs = [
      {
        tab: screen.getByRole('tab', { name: /육아/ }),
        panelId: 'feat-panel-baby',
        alt: /육아 기록장 실제 앱 화면/,
        lazy: false,
      },
      {
        tab: screen.getByRole('tab', { name: /식단\/수면/ }),
        panelId: 'feat-panel-diet',
        alt: /식단·수면 기록장 실제 앱 화면/,
        lazy: true,
      },
      {
        tab: screen.getByRole('tab', { name: /운동/ }),
        panelId: 'feat-panel-workout',
        alt: /운동 기록장 실제 앱 화면/,
        lazy: true,
      },
      {
        tab: screen.getByRole('tab', { name: /실시간 타이머/ }),
        panelId: 'feat-panel-timer',
        alt: /실시간 타이머 실제 앱 화면/,
        lazy: true,
      },
      {
        tab: screen.getByRole('tab', { name: /AI 연동/ }),
        panelId: 'feat-panel-aicopy',
        alt: /AI 상담용 일과 복사 실제 앱 화면/,
        lazy: true,
      },
    ]

    const lightSrcs = new Set<string>()
    const darkSrcs = new Set<string>()

    for (const { panelId, alt, lazy } of expectedTabs) {
      const panel = document.getElementById(panelId)
      expect(panel).not.toBeNull()

      const picture = panel!.querySelector('picture')
      expect(picture).not.toBeNull()

      const darkSource = picture!.querySelector('source[media="(prefers-color-scheme: dark)"]')
      expect(darkSource).not.toBeNull()
      const darkSrc = darkSource!.getAttribute('srcset') ?? ''
      expect(darkSrc).toMatch(/\.webp|data:image\/webp/i)
      darkSrcs.add(darkSrc)

      const img = picture!.querySelector('img')
      expect(img).not.toBeNull()
      const imgAlt = img!.getAttribute('alt') ?? ''
      expect(imgAlt).toMatch(alt)
      expect(imgAlt).not.toMatch(/장현|현이|장준|준이|@gmail\.com|@/)

      const lightSrc = img!.getAttribute('src') ?? ''
      expect(lightSrc).toMatch(/\.webp|data:image\/webp/i)
      expect(lightSrc).not.toBe(darkSrc)
      lightSrcs.add(lightSrc)

      expect(img).toHaveAttribute('width', '780')
      expect(img).toHaveAttribute('height', '1688')
      if (lazy) {
        expect(img).toHaveAttribute('loading', 'lazy')
      } else {
        expect(img).not.toHaveAttribute('loading', 'lazy')
      }
      expect(img).toHaveAttribute('decoding', 'async')
    }

    // All 5 tabs reference 5 distinct light and 5 distinct dark assets
    expect(lightSrcs.size).toBe(5)
    expect(darkSrcs.size).toBe(5)

    const [babyTab, dietTab, workoutTab, timerTab, aiTab] = expectedTabs.map((item) => item.tab)

    expect(babyTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/마지막으로 언제 먹었지\?/)).toBeVisible()

    await user.click(dietTab)
    expect(dietTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('가볍게 남기는 하루 밥상과 잠')).toBeVisible()
    expect(screen.queryByText(/마지막으로 언제 먹었지\?/)).not.toBeVisible()

    await user.click(workoutTab)
    expect(workoutTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/오늘 할 운동을 보고/)).toBeVisible()

    await user.click(timerTab)
    expect(timerTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/엄마가 켜고 아빠가 꺼도 괜찮아요/)).toBeVisible()

    await user.click(aiTab)
    expect(aiTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/복사해서 바로 묻거나/)).toBeVisible()

    // Keyboard navigation cycles across feature tabs
    aiTab.focus()
    await user.keyboard('{ArrowRight}')
    expect(babyTab).toHaveAttribute('aria-selected', 'true')
    expect(babyTab).toHaveFocus()

    // Footnote describes dummy-data real app screenshots
    expect(screen.getByText(/더미 데이터로 캡처한 실제 앱 화면/)).toBeInTheDocument()
  })

  it('switches AI integration between clipboard copy periods and MCP direct integration', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(<GuidePage />)

    await user.click(screen.getByRole('tab', { name: /AI 연동/ }))

    const copyTab = screen.getByRole('tab', { name: /클립보드 복사/ })
    const mcpTab = screen.getByRole('tab', { name: /MCP 직접 연동/ })
    expect(copyTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/우리 아이 하루 요약 · 오늘 예시/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: '3일' }))
    expect(screen.getByText(/우리 아이 최근 3일 요약 · 예시/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: '7일' }))
    expect(screen.getByText(/우리 아이 최근 7일 요약 · 예시/)).toBeVisible()

    await user.click(screen.getByRole('button', { name: '복사해보기' }))
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('최근 7일 요약'))
    expect(screen.getByRole('status')).toHaveTextContent(/예시 일과 요약이 복사됐어요/)
    expect(screen.getByRole('button', { name: /복사됐어요/ })).toBeVisible()

    // Switching period immediately resets stale copied button label
    await user.click(screen.getByRole('button', { name: '3일' }))
    expect(screen.getByRole('button', { name: '복사해보기' })).toBeVisible()

    // Fallback when clipboard rejects
    writeText.mockRejectedValueOnce(new Error('denied'))
    await user.click(screen.getByRole('button', { name: '복사해보기' }))
    expect(screen.getByRole('status')).toHaveTextContent(/직접 선택해 복사|길게 눌러 복사/)

    // Switch to MCP tab
    await user.click(mcpTab)
    expect(mcpTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('이번 주 우리 아이 낮잠 패턴 어땠어?')).toBeVisible()
    expect(screen.getByText(/임시 일과 가이드 등록됨/)).toBeVisible()
    expect(screen.queryByText(/우리 아이 최근 3일 요약/)).not.toBeVisible()
  })

  it('renders 7 accessible FAQ accordion items with the first open by default and toggles expand/collapse', async () => {
    const user = userEvent.setup()
    render(<GuidePage />)

    const faqSection = screen.getByRole('heading', { level: 2, name: '자주 묻는 질문' }).closest('section')
    expect(faqSection).not.toBeNull()
    const detailsItems = faqSection!.querySelectorAll('details')
    expect(detailsItems).toHaveLength(7)
    expect(detailsItems[0]).toHaveAttribute('open')
    expect(detailsItems[6]).not.toHaveAttribute('open')

    await user.click(screen.getByText('AI 연동(MCP)을 켜면 내 기록이 아무 AI에게나 공개되나요?'))
    expect(detailsItems[6]).toHaveAttribute('open')
    expect(screen.getByText(/설정에서 버튼 하나로 언제든 연결을 바로 해제/)).toBeVisible()

    await user.click(screen.getByText('다른 사람도 우리 가족 기록을 볼 수 있나요?'))
    expect(detailsItems[0]).not.toHaveAttribute('open')
  })

  it('shows floating TOP button after scrolling down and scrolls smoothly to top', async () => {
    const user = userEvent.setup()
    const scrollToMock = vi.fn()
    Object.defineProperty(window, 'scrollTo', {
      configurable: true,
      value: scrollToMock,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: 0,
    })

    render(<GuidePage />)

    expect(screen.queryByRole('button', { name: '맨 위로 이동' })).not.toBeInTheDocument()

    act(() => {
      Object.defineProperty(window, 'scrollY', {
        configurable: true,
        writable: true,
        value: 320,
      })
      window.dispatchEvent(new Event('scroll'))
    })

    const topBtn = screen.getByRole('button', { name: '맨 위로 이동' })
    expect(topBtn).toBeVisible()
    await user.click(topBtn)
    expect(scrollToMock).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('derives toast vertical offset from the floating TOP button CSS tokens so they never overlap', () => {
    const normalizedCss = guideCss.replace(/\s+/g, ' ')
    expect(normalizedCss).toContain('--ft-top-btn-bottom: 20px;')
    expect(normalizedCss).toContain('--ft-top-btn-height: 44px;')
    expect(normalizedCss).toContain(
      'var(--ft-top-btn-bottom) + var(--ft-top-btn-height) + 12px + env(safe-area-inset-bottom, 0px)',
    )
    expect(normalizedCss).toContain(
      'bottom: calc(var(--ft-top-btn-bottom) + env(safe-area-inset-bottom, 0px));',
    )
    expect(normalizedCss).toContain('height: var(--ft-top-btn-height);')
  })
})
