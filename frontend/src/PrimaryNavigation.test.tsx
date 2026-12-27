import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { TRACKER_ROLES, type TrackerRole } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const BABY_ACTIVITY_TYPES = [
  {
    id: 1,
    tracker_id: null,
    category: 'babycare',
    code: 'sleep',
    name: '수면',
    source_type: 'built-in',
    supports_timer: true,
    display_order: 1,
    field_schema: null,
  },
  {
    id: 3,
    tracker_id: null,
    category: 'babycare',
    code: 'formula',
    name: '분유',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 3,
    field_schema: null,
  },
]

interface MockFetchOptions {
  isSystemAdmin?: boolean
  includeFitnessTracker?: boolean
  primaryTrackerRole?: TrackerRole
  timers?: unknown[]
  entries?: unknown[]
  statsRequests?: string[]
  unacknowledgedErrorCount?: number
}

function mockNavigationFetch(options: MockFetchOptions = {}) {
  const {
    isSystemAdmin = true,
    includeFitnessTracker = false,
    primaryTrackerRole = 'Owner',
    timers = [],
    entries = [],
    statsRequests,
    unacknowledgedErrorCount = 0,
  } = options

  const trackers = [
    {
      id: 100,
      category: 'babycare',
      name: '장현 육아',
      birth_date: '2026-08-19',
      my_role: primaryTrackerRole,
    },
    ...(includeFitnessTracker
      ? [
          {
            id: 101,
            category: 'workout',
            name: '장현 운동',
            birth_date: null,
            my_role: 'Viewer',
          },
        ]
      : []),
  ]

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/me') {
      return jsonResponse({
        id: 1,
        email: isSystemAdmin ? 'root@family.org' : 'dad@family.org',
        display_name: '아빠',
        is_system_admin: isSystemAdmin,
      })
    }
    if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
    if (url === '/api/trackers') {
      return jsonResponse(trackers)
    }
    if (url === '/api/trackers/100') {
      return jsonResponse({
        id: 100,
        category: 'babycare',
        name: '장현 육아',
        birth_date: '2026-08-19',
        my_role: primaryTrackerRole,
        activity_types: BABY_ACTIVITY_TYPES,
      })
    }
    if (url === '/api/trackers/101' && includeFitnessTracker) {
      return jsonResponse({
        id: 101,
        category: 'workout',
        name: '장현 운동',
        birth_date: null,
        my_role: 'Viewer',
        activity_types: [],
      })
    }
    if (url === '/api/trackers/100/timers') return jsonResponse(timers)
    if (url === '/api/trackers/100/entries') {
      return jsonResponse({ items: entries, next_cursor: null, has_more: false })
    }
    if (url.endsWith('/entries')) {
      return jsonResponse({ items: [], next_cursor: null, has_more: false })
    }
    if (url.endsWith('/timers')) return jsonResponse([])
    if (url.endsWith('/entries/prefill')) {
      return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: 160 })
    }
    if (url === '/api/admin/members') return jsonResponse([])
    if (url.startsWith('/api/trackers/100/members') || url === '/api/members/directory') {
      return jsonResponse([])
    }
    if (url.startsWith('/api/trackers/100/stats')) {
      statsRequests?.push(url)
      return jsonResponse({
        tracker_id: 100,
        start_date: '2026-12-17',
        end_date: '2026-12-17',
        days: 1,
        kpi: {
          avg_daily_sleep_minutes: 720,
          avg_night_sleep_minutes: 540,
          avg_nap_sleep_minutes: 180,
          avg_night_bedtime: '21:30',
          avg_night_waketime: '06:30',
          avg_meal_interval_minutes: 180,
          avg_daily_formula_ml: 760,
          total_formula_ml: 760,
          total_meal_count: 5,
          total_diaper_count: 6,
        },
        daily: [
          {
            date: '2026-12-17',
            label: '12/17',
            night_sleep_minutes: 540,
            nap_sleep_minutes: 180,
            total_sleep_minutes: 720,
            formula_ml: 760,
            formula_count: 5,
            breastfeeding_count: 0,
            breastfeeding_minutes: 0,
            baby_food_count: 0,
            meal_count: 5,
            diaper_pee_count: 4,
            diaper_poop_count: 1,
            diaper_mixed_count: 1,
            diaper_total_count: 6,
          },
        ],
        routine_days: [{ date: '2026-12-17', label: '12/17', blocks: [] }],
      })
    }
    if (url === '/api/admin/logs/summary') {
      return jsonResponse({ unacknowledged_error_count: unacknowledgedErrorCount })
    }
    return jsonResponse({}, 404)
  })
}

describe('Single-focus 4-view separation, whitelist isolation, and tracker-switch fallback', () => {
  afterEach(() => {
    localStorage.clear()
    window.history.pushState({}, '', '/')
    vi.restoreAllMocks()
  })

  it('separates 기록, 요약·통계, 트래커 설정, 앱 설정 views, removes aux-column, and isolates whitelist to 앱 설정 > 가족 계정', async () => {
    const statsRequests: string[] = []
    mockNavigationFetch({ isSystemAdmin: true, statsRequests })

    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    const mainColumn = screen.getByTestId('main-column')

    expect(screen.queryByTestId('aux-column')).not.toBeInTheDocument()
    expect(within(sidebar).queryByRole('group', { name: '화면 테마' })).not.toBeInTheDocument()
    expect(within(sidebar).getByRole('button', { name: '로그아웃' })).toBeInTheDocument()

    // Default view is 기록: whitelist & stats are NOT rendered, stats API NOT fetched
    expect(await within(mainColumn).findByRole('heading', { name: '장현 육아' })).toBeInTheDocument()
    expect(within(mainColumn).queryByText('가족 화이트리스트 관리')).not.toBeInTheDocument()
    expect(within(mainColumn).queryByTestId('today-summary-card')).not.toBeInTheDocument()
    expect(statsRequests).toHaveLength(0)

    // Switch to 요약·통계 -> TodaySummaryCard + StatsDashboard appear and stats API is fetched
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))
    expect(await within(mainColumn).findByTestId('today-summary-card')).toBeInTheDocument()
    expect(await within(mainColumn).findByTestId('stats-dashboard')).toBeInTheDocument()
    expect(statsRequests.length).toBeGreaterThan(0)

    // Switch to 앱 설정 -> AppSettingsView appears with version badge in sidebar, then switch to 가족 계정 tab
    const appSettingsBtn = within(sidebar).getByRole('button', { name: /앱 설정/ })
    expect(appSettingsBtn).toHaveTextContent(/v\d+\.\d+\.\d+/)
    await user.click(appSettingsBtn)
    const appSettingsView = await within(mainColumn).findByTestId('app-settings-view')
    expect(within(appSettingsView).getByRole('tab', { name: '화면 · 계정' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await user.click(within(appSettingsView).getByRole('tab', { name: '가족 계정' }))
    expect(await within(mainColumn).findByText('가족 화이트리스트 관리')).toBeInTheDocument()
  })

  it('auto-selects 앱 설정 > 가족 계정 tab on /admin for System Admin and falls back to 기록 when switching to disallowed tracker views', async () => {
    window.history.pushState({}, '', '/admin')
    mockNavigationFetch({ isSystemAdmin: true, includeFitnessTracker: true })

    const user = userEvent.setup()
    render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    const appSettingsView = await within(mainColumn).findByTestId('app-settings-view')
    expect(within(appSettingsView).getByRole('tab', { name: '가족 계정' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(await within(mainColumn).findByText('가족 화이트리스트 관리')).toBeInTheDocument()

    const sidebar = screen.getByTestId('desktop-sidebar')
    expect(within(sidebar).queryByText('대상자 · 트래커')).not.toBeInTheDocument()
    expect(within(sidebar).getByText('육아')).toBeInTheDocument()
    expect(within(sidebar).getByText('운동')).toBeInTheDocument()
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    expect(await within(mainColumn).findByLabelText('트래커 이름')).toBeInTheDocument()

    await user.click(within(sidebar).getByRole('button', { name: /장현 운동/ }))
    expect(await within(mainColumn).findByRole('heading', { name: '장현 운동' })).toBeInTheDocument()
    expect(within(mainColumn).queryByLabelText('트래커 이름')).not.toBeInTheDocument()
    expect(within(sidebar).getByRole('button', { name: '요약·통계' })).toBeInTheDocument()
    expect(within(sidebar).queryByRole('button', { name: '트래커 설정' })).not.toBeInTheDocument()
  })

  it('allows clicking quick actions and timeline entries while an Active Timer is running without hidden tab overlays', async () => {
    mockNavigationFetch({
      isSystemAdmin: false,
      timers: [
        {
          id: 501,
          tracker_id: 100,
          activity_type_id: 1,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: new Date().toISOString(),
          ended_at: null,
          details: {},
          memo: null,
          created_by: 1,
          created_by_name: '아빠',
          updated_by: null,
          updated_by_name: null,
          updated_at: new Date().toISOString(),
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
        },
      ],
      entries: [
        {
          id: 601,
          tracker_id: 100,
          activity_type_id: 3,
          activity_type_code: 'formula',
          activity_type_name: '분유',
          started_at: '2026-12-17T08:00:00',
          ended_at: '2026-12-17T08:00:00',
          details: { amount_ml: 160 },
          memo: null,
          created_by: 1,
          created_by_name: '아빠',
          updated_by: null,
          updated_by_name: null,
          updated_at: '2026-12-17T08:00:00',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
        },
      ],
    })

    const user = userEvent.setup()
    render(<App />)

    expect(await screen.findByText(/진행 중/)).toBeInTheDocument()
    expect(document.querySelector('[hidden="until-found"]')).toBeNull()

    await user.click(screen.getByRole('button', { name: '수면' }))
    expect(await screen.findByRole('dialog', { name: '수면 타이머 보정' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '닫기' }))

    await user.click(screen.getByRole('button', { name: /160ml/ }))
    expect(await screen.findByRole('dialog', { name: /분유/ })).toBeInTheDocument()
  })

  it('renders mobile bottom tab bar with allowed views, tracker switcher bottom sheet, and member/logout popover without theme toggle', async () => {
    mockNavigationFetch({ isSystemAdmin: true, includeFitnessTracker: true })

    const user = userEvent.setup()
    render(<App />)

    const bottomNav = await screen.findByTestId('mobile-bottom-nav')
    expect(await within(bottomNav).findByRole('button', { name: '기록' })).toHaveAttribute('aria-current', 'page')
    expect(within(bottomNav).getByRole('button', { name: '요약·통계' })).toBeInTheDocument()
    expect(within(bottomNav).getByRole('button', { name: '트래커 설정' })).toBeInTheDocument()
    expect(within(bottomNav).getByRole('button', { name: '앱 설정' })).toBeInTheDocument()

    await user.click(within(bottomNav).getByRole('button', { name: '앱 설정' }))
    expect(await screen.findByTestId('app-settings-view')).toBeInTheDocument()
    expect(within(bottomNav).getByRole('button', { name: '앱 설정' })).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('mobile-tracker-trigger')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('mobile-header')).getByText('앱 설정')).toBeInTheDocument()

    await user.click(within(bottomNav).getByRole('button', { name: '기록' }))
    const trackerTrigger = await screen.findByTestId('mobile-tracker-trigger')
    await user.click(trackerTrigger)
    const trackerSheet = await screen.findByRole('dialog', { name: /트래커 선택/ })
    await user.click(within(trackerSheet).getByRole('button', { name: /장현 운동/ }))

    await waitFor(() => {
      expect(within(bottomNav).getByRole('button', { name: '요약·통계' })).toBeInTheDocument()
      expect(within(bottomNav).queryByRole('button', { name: '트래커 설정' })).not.toBeInTheDocument()
      expect(within(bottomNav).getByRole('button', { name: '앱 설정' })).toBeInTheDocument()
    })

    expect(screen.queryByTestId('mobile-member-trigger')).not.toBeInTheDocument()
  })

  it('exposes 앱 설정 in desktop sidebar and mobile bottom nav for non-admin Member with zero trackers', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({
          id: 2,
          email: 'member@family.org',
          display_name: '엄마',
          is_system_admin: false,
        })
      }
      if (url === '/api/trackers') {
        return jsonResponse([])
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    const bottomNav = screen.getByTestId('mobile-bottom-nav')

    const sidebarAppSettings = await within(sidebar).findByRole('button', { name: /앱 설정/ })
    expect(sidebarAppSettings).toHaveTextContent(/v\d+\.\d+\.\d+/)
    expect(within(bottomNav).getByRole('button', { name: '앱 설정' })).toBeInTheDocument()

    await user.click(sidebarAppSettings)
    const appSettingsView = await screen.findByTestId('app-settings-view')
    expect(within(appSettingsView).queryByRole('tab', { name: '가족 계정' })).not.toBeInTheDocument()
  })

  it('renders borderless tracker trigger with category badge, ghost notice action, translucent blur header, omits member trigger, and uses compact bottom nav padding', async () => {
    mockNavigationFetch({ isSystemAdmin: true, includeFitnessTracker: true })

    render(<App />)

    const mobileHeader = await screen.findByTestId('mobile-header')
    expect(mobileHeader).toHaveClass('ft-mobile-top-header', 'bg-[var(--ft-bg-surface)]/95', 'backdrop-blur')

    const trackerTrigger = await screen.findByTestId('mobile-tracker-trigger')
    expect(trackerTrigger).toHaveClass('min-w-0', 'ft-touch-target')
    expect(trackerTrigger).not.toHaveClass('rounded-full', 'border')
    expect(trackerTrigger.querySelector('.truncate')).not.toBeNull()

    const categoryBadge = within(trackerTrigger).getByText('육아').parentElement
    expect(categoryBadge).toHaveClass('rounded-md')
    expect(categoryBadge).not.toHaveClass('rounded-full', 'border')
    expect(categoryBadge?.querySelector('svg')).not.toBeNull()

    expect(screen.queryByTestId('mobile-member-trigger')).not.toBeInTheDocument()
    const noticeBtn = within(mobileHeader).getByRole('button', { name: '+ 공지' })
    expect(noticeBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(noticeBtn).not.toHaveClass('rounded-full', 'border')

    const bottomNav = screen.getByTestId('mobile-bottom-nav')
    expect(bottomNav).toHaveClass('px-1')
    for (const label of ['기록', '요약·통계', '트래커 설정', '앱 설정']) {
      const btn = within(bottomNav).getByRole('button', { name: label })
      expect(btn).toHaveClass('px-1')
      expect(btn.querySelector('.truncate')).not.toBeNull()
    }
  })

  it('removes outer padding below lg breakpoint, highlights active bottom nav icon with a pill capsule, and shows admin unread error badge on mobile 앱 설정', async () => {
    mockNavigationFetch({ isSystemAdmin: true, unacknowledgedErrorCount: 4 })

    const user = userEvent.setup()
    render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    const layoutWrapper = mainColumn.parentElement
    expect(layoutWrapper).toHaveClass('px-0', 'py-0', 'lg:grid', 'lg:px-4', 'lg:py-6')

    const bottomNav = screen.getByTestId('mobile-bottom-nav')
    const logBtn = await within(bottomNav).findByRole('button', { name: '기록' })
    const activePill = within(logBtn).getByTestId('mobile-nav-active-pill')
    expect(activePill).toHaveClass('rounded-full', 'bg-[var(--ft-accent-soft)]')

    const appSettingsBtn = within(bottomNav).getByRole('button', { name: /앱 설정/ })
    expect(await within(appSettingsBtn).findByTestId('unread-error-badge')).toHaveTextContent('4')
    expect(within(appSettingsBtn).queryByTestId('mobile-nav-active-pill')).not.toBeInTheDocument()

    await user.click(appSettingsBtn)
    expect(within(logBtn).queryByTestId('mobile-nav-active-pill')).not.toBeInTheDocument()
    expect(within(appSettingsBtn).getByTestId('mobile-nav-active-pill')).toHaveClass(
      'rounded-full',
      'bg-[var(--ft-accent-soft)]',
    )
  })

  it('adapts mobile top header per active view context (log/summary/settings/app-settings) and hides redundant body header below lg', async () => {
    mockNavigationFetch({ isSystemAdmin: true, includeFitnessTracker: true })

    const user = userEvent.setup()
    render(<App />)

    const mobileHeader = await screen.findByTestId('mobile-header')
    const bottomNav = screen.getByTestId('mobile-bottom-nav')

    // 1. 기록 view: Tracker + Subject·월령 + 공지 button; body header hidden below lg
    await within(mobileHeader).findByText('장현 육아')
    const logTrigger = within(mobileHeader).getByTestId('mobile-tracker-trigger')
    expect(logTrigger).toHaveTextContent('장현 육아')
    expect(within(mobileHeader).getByText(/생후 \d+(개월|일)/)).toBeInTheDocument()
    expect(within(mobileHeader).getByRole('button', { name: '+ 공지' })).toBeInTheDocument()
    const bodyHeading = within(screen.getByTestId('main-column')).getByRole('heading', { name: '장현 육아' })
    expect(bodyHeading.parentElement).toHaveClass('sr-only', 'lg:not-sr-only')
    expect(bodyHeading.closest('section')).toHaveClass('lg:flex')
    expect(bodyHeading.closest('section')).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')

    // 2. 요약·통계 view: Tracker + Subject·월령, no + 공지
    await user.click(within(bottomNav).getByRole('button', { name: '요약·통계' }))
    const summaryTrigger = within(mobileHeader).getByTestId('mobile-tracker-trigger')
    expect(summaryTrigger).toHaveTextContent('장현 육아')
    expect(within(mobileHeader).getByText(/생후 \d+(개월|일)/)).toBeInTheDocument()
    expect(within(mobileHeader).queryByRole('button', { name: '+ 공지' })).not.toBeInTheDocument()

    // 3. 트래커 설정 view: title + compact tracker trigger
    await user.click(within(bottomNav).getByRole('button', { name: '트래커 설정' }))
    expect(within(mobileHeader).getByText('트래커 설정')).toBeInTheDocument()
    expect(within(mobileHeader).getByTestId('mobile-tracker-trigger')).toBeInTheDocument()

    // 4. 앱 설정 view: title only, tracker trigger hidden
    await user.click(within(bottomNav).getByRole('button', { name: '앱 설정' }))
    expect(within(mobileHeader).getByText('앱 설정')).toBeInTheDocument()
    expect(within(mobileHeader).queryByTestId('mobile-tracker-trigger')).not.toBeInTheDocument()

    // 5. Viewer tracker in 기록 view: 읽기 전용 badge in mobile header
    await user.click(within(bottomNav).getByRole('button', { name: '기록' }))
    await user.click(within(mobileHeader).getByTestId('mobile-tracker-trigger'))
    const sheet = await screen.findByRole('dialog', { name: /트래커 선택/ })
    await user.click(within(sheet).getByRole('button', { name: /장현 운동/ }))
    await waitFor(() => {
      expect(within(mobileHeader).getByText('읽기 전용')).toBeInTheDocument()
    })
    expect(within(mobileHeader).queryByRole('button', { name: '+ 공지' })).not.toBeInTheDocument()
  })

  it('renders a skip link before mobile header and desktop sidebar connected to #main-content', async () => {
    mockNavigationFetch({ isSystemAdmin: true, includeFitnessTracker: true })

    render(<App />)

    const skipLink = await screen.findByRole('link', { name: '본문으로 건너뛰기' })
    const mobileHeader = screen.getByTestId('mobile-header')
    const desktopSidebar = screen.getByTestId('desktop-sidebar')
    const main = screen.getByRole('main')

    expect(skipLink).toHaveAttribute('href', '#main-content')
    expect(skipLink).toHaveClass('visually-hidden')
    expect(main).toHaveAttribute('id', 'main-content')
    expect(
      skipLink.compareDocumentPosition(mobileHeader) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      skipLink.compareDocumentPosition(desktopSidebar) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('exposes exactly one h1 heading on every active primary view (log, summary, settings, app-settings)', async () => {
    mockNavigationFetch({ isSystemAdmin: true, includeFitnessTracker: true })

    const user = userEvent.setup()
    render(<App />)

    const mainNav = await screen.findByRole('navigation', { name: '주 메뉴' })

    // 1. 기록 view
    await waitFor(() => {
      const h1s = screen.getAllByRole('heading', { level: 1 })
      expect(h1s).toHaveLength(1)
      expect(h1s[0]).toHaveTextContent('장현 육아')
    })

    // 2. 요약·통계 view
    await user.click(within(mainNav).getByRole('button', { name: '요약·통계' }))
    await waitFor(() => {
      const h1s = screen.getAllByRole('heading', { level: 1 })
      expect(h1s).toHaveLength(1)
      expect(h1s[0]).toHaveTextContent(/장현 육아.*요약/)
    })

    // 3. 트래커 설정 view
    await user.click(within(mainNav).getByRole('button', { name: '트래커 설정' }))
    await waitFor(() => {
      const h1s = screen.getAllByRole('heading', { level: 1 })
      expect(h1s).toHaveLength(1)
      expect(h1s[0]).toHaveTextContent('트래커 설정')
    })

    // 4. 앱 설정 view
    await user.click(within(screen.getByTestId('desktop-sidebar')).getByRole('button', { name: /앱 설정/ }))
    await waitFor(() => {
      const h1s = screen.getAllByRole('heading', { level: 1 })
      expect(h1s).toHaveLength(1)
      expect(h1s[0]).toHaveTextContent('앱 설정')
    })
  })

  it('renders 사용법 안내 link (/guide) directly under 앱 설정 in desktop sidebar with help icon and consistent focus ring', async () => {
    mockNavigationFetch({ isSystemAdmin: false })

    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    const appSettingsBtn = within(sidebar).getByRole('button', { name: /앱 설정/ })
    const guideLink = within(sidebar).getByRole('link', { name: '사용법 안내' })

    expect(guideLink).toHaveAttribute('href', '/guide')
    expect(appSettingsBtn.nextElementSibling).toBe(guideLink)
    expect(guideLink.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(guideLink).toHaveClass(
      'rounded-xl',
      'text-xs',
      'font-semibold',
      'focus-visible:outline-2',
      'focus-visible:outline-offset-2',
      'focus-visible:outline-[var(--ft-accent)]',
    )
    expect(appSettingsBtn).toHaveClass(
      'focus-visible:outline-2',
      'focus-visible:outline-offset-2',
      'focus-visible:outline-[var(--ft-accent)]',
    )
  })

  it('renders 사용법 link (/guide) in mobile header only on 앱 설정 view and hides it on log, summary, and settings views', async () => {
    mockNavigationFetch({ isSystemAdmin: false })

    const user = userEvent.setup()
    render(<App />)

    const mobileHeader = await screen.findByTestId('mobile-header')
    const bottomNav = screen.getByTestId('mobile-bottom-nav')

    // 기록 view: hidden, + 공지 preserved
    await within(mobileHeader).findByText('장현 육아')
    expect(within(mobileHeader).queryByRole('link', { name: '사용법' })).not.toBeInTheDocument()
    expect(within(mobileHeader).getByRole('button', { name: '+ 공지' })).toBeInTheDocument()

    // 요약·통계 view: hidden
    await user.click(within(bottomNav).getByRole('button', { name: '요약·통계' }))
    expect(within(mobileHeader).queryByRole('link', { name: '사용법' })).not.toBeInTheDocument()

    // 트래커 설정 view: hidden
    await user.click(within(bottomNav).getByRole('button', { name: '트래커 설정' }))
    expect(within(mobileHeader).getByText('트래커 설정')).toBeInTheDocument()
    expect(within(mobileHeader).queryByRole('link', { name: '사용법' })).not.toBeInTheDocument()

    // 앱 설정 view: visible on the right with help icon and ghost button styling
    await user.click(within(bottomNav).getByRole('button', { name: '앱 설정' }))
    const heading = within(mobileHeader).getByText('앱 설정')
    const mobileGuideLink = within(mobileHeader).getByRole('link', { name: '사용법' })
    expect(mobileGuideLink).toHaveAttribute('href', '/guide')
    expect(mobileGuideLink.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(mobileGuideLink).toHaveClass('ft-touch-target', 'rounded-lg', 'text-xs', 'font-semibold')
    expect(
      heading.compareDocumentPosition(mobileGuideLink) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it.each(TRACKER_ROLES)(
    'exposes /guide entry points in desktop sidebar and mobile 앱 설정 header for %s Tracker Role',
    async (role) => {
      mockNavigationFetch({ isSystemAdmin: false, primaryTrackerRole: role })

      const user = userEvent.setup()
      render(<App />)

      const sidebar = await screen.findByTestId('desktop-sidebar')
      expect(within(sidebar).getByRole('link', { name: '사용법 안내' })).toHaveAttribute(
        'href',
        '/guide',
      )

      const mobileHeader = screen.getByTestId('mobile-header')
      expect(within(mobileHeader).queryByRole('link', { name: '사용법' })).not.toBeInTheDocument()
      if (role === 'Viewer') {
        expect(await within(mobileHeader).findByText('읽기 전용')).toBeInTheDocument()
      }

      const bottomNav = screen.getByTestId('mobile-bottom-nav')
      await user.click(within(bottomNav).getByRole('button', { name: '앱 설정' }))
      expect(within(mobileHeader).getByRole('link', { name: '사용법' })).toHaveAttribute(
        'href',
        '/guide',
      )
    },
  )
})
