import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { RoutineBlockStrip } from './components/RoutineBlockStrip'
import { TodaySummaryCard } from './components/TodaySummaryCard'
import type { TrackerStatsResponse } from './types/stats'
import type { ActivityTypeItem } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const NINE_ACTIVITY_TYPES = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, display_order: 2, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 3, field_schema: null },
  { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, display_order: 4, field_schema: null },
  { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, display_order: 5, field_schema: null },
]

function buildStatsResponse(days: number, endDate: string): TrackerStatsResponse {
  const start = new Date(`${endDate}T00:00:00Z`)
  start.setUTCDate(start.getUTCDate() - (days - 1))
  const startDate = start.toISOString().slice(0, 10)
  const daily = Array.from({ length: days }, (_, idx) => {
    const d = new Date(start)
    d.setUTCDate(start.getUTCDate() + idx)
    const dateStr = d.toISOString().slice(0, 10)
    const mmdd = `${dateStr.slice(5, 7)}/${dateStr.slice(8, 10)}`
    return {
      date: dateStr,
      label: mmdd,
      night_sleep_minutes: 540,
      nap_sleep_minutes: 180,
      total_sleep_minutes: 720,
      formula_ml: 760,
      formula_count: 4,
      breastfeeding_count: 1,
      breastfeeding_minutes: 15,
      baby_food_count: 1,
      meal_count: 6,
      diaper_pee_count: 4,
      diaper_poop_count: 1,
      diaper_mixed_count: 1,
      diaper_total_count: 6,
    }
  })

  return {
    tracker_id: 100,
    start_date: startDate,
    end_date: endDate,
    days,
    kpi: {
      avg_daily_sleep_minutes: 720,
      avg_night_sleep_minutes: 540,
      avg_nap_sleep_minutes: 180,
      avg_night_bedtime: '21:30',
      avg_night_waketime: '06:30',
      avg_meal_interval_minutes: 195,
      avg_daily_formula_ml: 760,
      total_formula_ml: 760 * days,
      total_meal_count: 6 * days,
      total_diaper_count: 6 * days,
    },
    daily,
    routine_days: daily.map((item) => ({
      date: item.date,
      label: item.label,
      blocks: [
        { kind: 'night_sleep', label: '밤잠', start_minute: 0, end_minute: 390, is_point: false },
        { kind: 'formula', label: '분유 160ml', start_minute: 480, end_minute: 495, is_point: true },
        { kind: 'nap_sleep', label: '낮잠', start_minute: 780, end_minute: 870, is_point: false },
        { kind: 'diaper', label: '기저귀(소변)', start_minute: 900, end_minute: 915, is_point: true },
      ],
    })),
  }
}

function mockStatsFetch(statsRequests?: string[]) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/me') {
      return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
    }
    if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
    if (url === '/api/trackers') {
      return jsonResponse([
        {
          id: 100,
          category: 'babycare',
          name: '장현 육아',
          birth_date: '2026-08-19',
          my_role: 'Editor',
        },
      ])
    }
    if (url === '/api/trackers/100') {
      return jsonResponse({
        id: 100,
        category: 'babycare',
        name: '장현 육아',
        birth_date: '2026-08-19',
        my_role: 'Editor',
        created_at: '2026-08-19T00:00:00Z',
        updated_at: '2026-08-19T00:00:00Z',
        activity_types: NINE_ACTIVITY_TYPES,
      })
    }
    if (url === '/api/trackers/100/entries') {
      return jsonResponse({ items: [], next_cursor: null, has_more: false })
    }
    if (url === '/api/trackers/100/timers') {
      return jsonResponse([])
    }
    if (url === '/api/trackers/100/entries/prefill') {
      return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
    }
    if (url.startsWith('/api/trackers/100/stats')) {
      statsRequests?.push(url)
      const parsed = new URL(url, 'http://localhost')
      const days = Number(parsed.searchParams.get('days') ?? '7')
      const endDate = parsed.searchParams.get('end_date') ?? '2026-12-17'
      return jsonResponse(buildStatsResponse(days, endDate))
    }
    return jsonResponse({ detail: 'Unhandled' }, 404)
  })
}

describe('Statistics tab 5-chart dashboard and desktop right summary', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('switches to 통계 tab, supports 7/14/30d presets and < > navigation, and renders all 5 stat views', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    const statsRequests: string[] = []
    mockStatsFetch(statsRequests)

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    const dashboard = await screen.findByTestId('stats-dashboard')
    expect(within(dashboard).getByText('2026-12-11 ~ 2026-12-17')).toBeInTheDocument()

    expect(within(dashboard).getByText('일 평균 총 수면시간')).toBeInTheDocument()
    expect(within(dashboard).getAllByText('12시간').length).toBeGreaterThanOrEqual(1)
    expect(within(dashboard).getByText('21:30 ~ 06:30')).toBeInTheDocument()
    expect(within(dashboard).getByText('3시간 15분')).toBeInTheDocument()
    expect(within(dashboard).getByText('760ml')).toBeInTheDocument()

    expect(within(dashboard).getByText('24시간 일과 블록')).toBeInTheDocument()
    expect(within(dashboard).getByText('일별 수면 추이')).toBeInTheDocument()
    expect(within(dashboard).getByText('일별 분유량 · 식사 횟수 추이')).toBeInTheDocument()
    expect(within(dashboard).getByText('일별 기저귀 추이')).toBeInTheDocument()
    expect(within(dashboard).getAllByText('12/17').length).toBeGreaterThanOrEqual(1)

    await user.click(within(dashboard).getByRole('button', { name: '14일' }))
    await waitFor(() => {
      expect(within(dashboard).getByText('2026-12-04 ~ 2026-12-17')).toBeInTheDocument()
    })

    await user.click(within(dashboard).getByRole('button', { name: '이전 기간' }))
    await waitFor(() => {
      expect(within(dashboard).getByText('2026-11-20 ~ 2026-12-03')).toBeInTheDocument()
    })

    await user.click(within(dashboard).getByRole('button', { name: '30일' }))
    await waitFor(() => {
      expect(statsRequests.some((u) => u.includes('days=30'))).toBe(true)
    })
  })

  it('renders today summary KPI and 24h routine block preview inside 요약·통계 view', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    mockStatsFetch()

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    const summaryCard = await screen.findByTestId('today-summary-card')
    await waitFor(() => {
      expect(within(summaryCard).getByText('오늘 요약')).toBeInTheDocument()
      expect(within(summaryCard).getByText('12시간')).toBeInTheDocument()
    })
    expect(within(summaryCard).getByText('2026-12-17')).toBeInTheDocument()
    expect(within(summaryCard).getByText('760ml · 6회')).toBeInTheDocument()
    expect(within(summaryCard).getByText('6회')).toBeInTheDocument()
    expect(within(summaryCard).getByText('24시간 일과 블록 미리보기')).toBeInTheDocument()
    expect(within(summaryCard).getByRole('group', { name: '24시간 일과 블록' })).toBeInTheDocument()
  })

  it('switches between 기록 and 요약·통계 via primary nav with aria-current="page" and passes time_zone', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    const statsRequests: string[] = []
    mockStatsFetch(statsRequests)

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    const logNavBtn = await within(sidebar).findByRole('button', { name: '기록' })
    const summaryNavBtn = within(sidebar).getByRole('button', { name: '요약·통계' })

    expect(logNavBtn).toHaveAttribute('aria-current', 'page')
    expect(summaryNavBtn).not.toHaveAttribute('aria-current')
    expect(document.querySelector('[hidden="until-found"]')).toBeNull()
    expect(statsRequests).toHaveLength(0)

    await user.click(summaryNavBtn)
    expect(summaryNavBtn).toHaveAttribute('aria-current', 'page')
    expect(logNavBtn).not.toHaveAttribute('aria-current')

    const dashboard = await screen.findByTestId('stats-dashboard')
    await user.click(within(dashboard).getByRole('button', { name: '14일' }))
    await waitFor(() => {
      expect(within(dashboard).getByText('2026-12-04 ~ 2026-12-17')).toBeInTheDocument()
    })

    const expectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (expectedTz) {
      expect(
        statsRequests.every(
          (u) => new URL(u, 'http://localhost').searchParams.get('time_zone') === expectedTz,
        ),
      ).toBe(true)
    }

    await user.click(logNavBtn)
    expect(logNavBtn).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByTestId('stats-dashboard')).not.toBeInTheDocument()
  })

  it('exposes sleep/diaper breakdowns and interactive 24h routine blocks without title-only reliance', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    mockStatsFetch()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByText('일별 수면 추이')).toBeInTheDocument()
    })

    // No title attributes anywhere inside stats dashboard (no mouse-hover-only tooltips)
    expect(dashboard.querySelectorAll('[title]')).toHaveLength(0)

    // Sleep and diaper breakdowns are visibly and accessibly exposed
    expect(within(dashboard).getAllByText(/밤잠 9시간 · 낮잠 3시간/).length).toBeGreaterThanOrEqual(1)
    expect(within(dashboard).getAllByText(/6회 \(소변 4 · 대변 1 · 혼합 1\)/).length).toBeGreaterThanOrEqual(1)

    // 24h routine block strip exposes keyboard/touch buttons with label + time range
    const nightSleepButtons = within(dashboard).getAllByRole('button', {
      name: '밤잠 · 00:00 ~ 06:30 (6시간 30분)',
    })
    expect(nightSleepButtons.length).toBeGreaterThanOrEqual(1)
    await user.click(nightSleepButtons[0])
    expect(within(dashboard).getByText('밤잠 · 00:00 ~ 06:30 (6시간 30분)')).toBeInTheDocument()
    expect(nightSleepButtons[0]).toHaveAttribute('aria-pressed', 'true')

    // Point event (formula) formats single timestamp
    const formulaButtons = within(dashboard).getAllByRole('button', {
      name: '분유 160ml · 08:00',
    })
    expect(formulaButtons.length).toBeGreaterThanOrEqual(1)
  })

  it('applies customized activity and subtype colors to RoutineBlockStrip and TodaySummaryCard', async () => {
    const customActivityTypes: ActivityTypeItem[] = [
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
        color: 'violet',
        subtype_colors: { 밤잠: 'pink', 낮잠: 'yellow' },
      },
      {
        id: 2,
        tracker_id: null,
        category: 'babycare',
        code: 'breastfeeding',
        name: '모유수유',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 2,
        field_schema: null,
        color: 'rose',
        subtype_colors: { 좌: 'sky' },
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
        color: 'cyan',
      },
      {
        id: 5,
        tracker_id: null,
        category: 'babycare',
        code: 'diaper',
        name: '기저귀',
        source_type: 'built-in',
        supports_timer: false,
        display_order: 5,
        field_schema: null,
        color: 'olive',
        subtype_colors: { 대변: 'brown' },
      },
    ]

    render(
      <RoutineBlockStrip
        activityTypes={customActivityTypes}
        blocks={[
          { kind: 'night_sleep', label: '밤잠', start_minute: 0, end_minute: 360, is_point: false, subtype: '밤잠' },
          { kind: 'nap_sleep', label: '낮잠', start_minute: 780, end_minute: 870, is_point: false, subtype: '낮잠' },
          { kind: 'formula', label: '분유 160ml', start_minute: 480, end_minute: 495, is_point: true },
          { kind: 'breastfeeding', label: '모유수유', start_minute: 600, end_minute: 620, is_point: false, subtype: '좌' },
          { kind: 'diaper', label: '기저귀(대변)', start_minute: 900, end_minute: 915, is_point: true, subtype: '대변' },
        ]}
      />,
    )

    expect(screen.getByRole('button', { name: '밤잠 · 00:00 ~ 06:00 (6시간)' })).toHaveAttribute('data-activity-color', 'pink')
    expect(screen.getByRole('button', { name: '낮잠 · 13:00 ~ 14:30 (1시간 30분)' })).toHaveAttribute('data-activity-color', 'yellow')
    expect(screen.getByRole('button', { name: '분유 160ml · 08:00' })).toHaveAttribute('data-activity-color', 'cyan')
    expect(screen.getByRole('button', { name: '모유수유 · 10:00 ~ 10:20 (20분)' })).toHaveAttribute('data-activity-color', 'sky')
    expect(screen.getByRole('button', { name: '기저귀(대변) · 15:00' })).toHaveAttribute('data-activity-color', 'brown')

    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse({
        ...buildStatsResponse(1, '2026-12-17'),
        routine_days: [
          {
            date: '2026-12-17',
            label: '12/17',
            blocks: [
              { kind: 'diaper', label: '기저귀(대변)', start_minute: 900, end_minute: 915, is_point: true, subtype: '대변' },
            ],
          },
        ],
      }),
    )

    render(
      <TodaySummaryCard
        trackerId={100}
        refreshTrigger="0"
        activityTypes={customActivityTypes}
      />,
    )

    const summaryCard = await screen.findByTestId('today-summary-card')
    expect(
      await within(summaryCard).findByRole('button', { name: '기저귀(대변) · 15:00' }),
    ).toHaveAttribute('data-activity-color', 'brown')
  })

  it('syncs customized colors to StatsDashboard legend, sleep/formula bars, and preserves uncustomized diaper 3-color split', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    const customizedTypes: ActivityTypeItem[] = [
      { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null, color: 'violet', subtype_colors: { 밤잠: 'pink', 낮잠: 'yellow' } },
      { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, display_order: 2, field_schema: null, color: 'rose' },
      { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 3, field_schema: null, color: 'cyan' },
      { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, display_order: 4, field_schema: null, color: 'indigo' },
      { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, display_order: 5, field_schema: null, color: 'olive', subtype_colors: { 대변: 'brown' } },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') {
        return jsonResponse([
          {
            id: 100,
            category: 'babycare',
            name: '장현 육아',
            birth_date: '2026-08-19',
            my_role: 'Editor',
          },
        ])
      }
      if (url === '/api/trackers/100') {
        return jsonResponse({
          id: 100,
          category: 'babycare',
          name: '장현 육아',
          birth_date: '2026-08-19',
          my_role: 'Editor',
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
          activity_types: customizedTypes,
        })
      }
      if (url === '/api/trackers/100/entries' || url === '/api/trackers/100/timers') {
        return jsonResponse([])
      }
      if (url === '/api/trackers/100/entries/prefill') {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
      }
      if (url.startsWith('/api/trackers/100/stats')) {
        const parsed = new URL(url, 'http://localhost')
        const days = Number(parsed.searchParams.get('days') ?? '7')
        const endDate = parsed.searchParams.get('end_date') ?? '2026-12-17'
        const base = buildStatsResponse(days, endDate)
        return jsonResponse({
          ...base,
          routine_days: base.routine_days.map((day) => ({
            ...day,
            blocks: [
              { kind: 'night_sleep', label: '밤잠', start_minute: 0, end_minute: 390, is_point: false, subtype: '밤잠' },
              { kind: 'formula', label: '분유 160ml', start_minute: 480, end_minute: 495, is_point: true },
              { kind: 'nap_sleep', label: '낮잠', start_minute: 780, end_minute: 870, is_point: false, subtype: '낮잠' },
              { kind: 'diaper', label: '기저귀(대변)', start_minute: 900, end_minute: 915, is_point: true, subtype: '대변' },
            ],
          })),
        })
      }
      return jsonResponse({ detail: 'Unhandled' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByText('일별 수면 추이')).toBeInTheDocument()
    })

    // Legend swatches reflect customized colors
    expect(within(dashboard).getByTestId('routine-legend-night_sleep')).toHaveAttribute('data-activity-color', 'pink')
    expect(within(dashboard).getByTestId('routine-legend-nap_sleep')).toHaveAttribute('data-activity-color', 'yellow')
    expect(within(dashboard).getByTestId('routine-legend-formula')).toHaveAttribute('data-activity-color', 'cyan')
    expect(within(dashboard).getByTestId('routine-legend-breastfeeding')).toHaveAttribute('data-activity-color', 'rose')
    expect(within(dashboard).getByTestId('routine-legend-baby_food')).toHaveAttribute('data-activity-color', 'indigo')
    expect(within(dashboard).getByTestId('routine-legend-diaper')).toHaveAttribute('data-activity-color', 'olive')

    // RoutineBlockStrip inside TodaySummaryCard & StatsDashboard receives activityTypes
    const summaryCard = screen.getByTestId('today-summary-card')
    expect(
      await within(summaryCard).findByRole('button', { name: '기저귀(대변) · 15:00' }),
    ).toHaveAttribute('data-activity-color', 'brown')
    expect(
      within(dashboard).getAllByRole('button', { name: '기저귀(대변) · 15:00' })[0],
    ).toHaveAttribute('data-activity-color', 'brown')

    // Daily sleep & formula bars use customized colors
    expect(within(dashboard).getAllByTestId('daily-sleep-night-bar')[0]).toHaveAttribute('data-activity-color', 'pink')
    expect(within(dashboard).getAllByTestId('daily-sleep-nap-bar')[0]).toHaveAttribute('data-activity-color', 'yellow')
    expect(within(dashboard).getAllByTestId('daily-formula-bar')[0]).toHaveAttribute('data-activity-color', 'cyan')

    // Daily diaper bars: customized subtype ('대변' -> brown) uses data-activity-color, uncustomized ('소변'/'혼합') keep teal/purple
    const peeBar = within(dashboard).getAllByTestId('daily-diaper-pee-bar')[0]
    const poopBar = within(dashboard).getAllByTestId('daily-diaper-poop-bar')[0]
    const mixedBar = within(dashboard).getAllByTestId('daily-diaper-mixed-bar')[0]
    expect(peeBar).not.toHaveAttribute('data-activity-color')
    expect(peeBar).toHaveClass('bg-teal-400')
    expect(poopBar).toHaveAttribute('data-activity-color', 'brown')
    expect(mixedBar).not.toHaveAttribute('data-activity-color')
    expect(mixedBar).toHaveClass('bg-purple-500')
  })

  it('renders daily sleep/formula/diaper trend rows as single-DOM 2-row mobile stack (w-full bar) restoring 1-row on sm+', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    mockStatsFetch()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByText('일별 수면 추이')).toBeInTheDocument()
    })

    const sleepCard = within(dashboard).getByText('일별 수면 추이').closest('div.lg\\:rounded-2xl') as HTMLElement
    const firstSleepRow = within(sleepCard).getAllByRole('listitem')[0]
    expect(firstSleepRow.className).toContain('flex-col')
    expect(firstSleepRow.className).toContain('sm:flex-row')

    // Single DOM node for date and summary (no duplicate rendering)
    expect(within(firstSleepRow).getAllByText('12/11')).toHaveLength(1)
    expect(within(firstSleepRow).getAllByText('12시간 (밤잠 9시간 · 낮잠 3시간)')).toHaveLength(1)

    const dateEl = within(firstSleepRow).getByText('12/11')
    const summaryEl = within(firstSleepRow).getByText('12시간 (밤잠 9시간 · 낮잠 3시간)')
    const headerRow = dateEl.parentElement as HTMLElement
    expect(headerRow).toBe(summaryEl.parentElement)
    expect(headerRow.className).toContain('justify-between')
    expect(headerRow.className).toContain('sm:contents')
    expect(dateEl.className).toContain('sm:order-1')
    expect(summaryEl.className).toContain('sm:order-3')
    expect(summaryEl.className).not.toContain('w-44')

    const barTrack = within(dashboard).getAllByTestId('daily-sleep-night-bar')[0].parentElement as HTMLElement
    expect(barTrack.className).toContain('w-full')
    expect(barTrack.className).toContain('sm:order-2')
    expect(barTrack.className).toContain('sm:flex-1')

    // Formula & diaper rows also keep single DOM nodes
    const formulaCard = within(dashboard).getByText('일별 분유량 · 식사 횟수 추이').closest('div.lg\\:rounded-2xl') as HTMLElement
    const firstFormulaRow = within(formulaCard).getAllByRole('listitem')[0]
    expect(within(firstFormulaRow).getAllByText('12/11')).toHaveLength(1)
    expect(within(firstFormulaRow).getAllByText('760ml · 6회')).toHaveLength(1)

    const diaperCard = within(dashboard).getByText('일별 기저귀 추이').closest('div.lg\\:rounded-2xl') as HTMLElement
    const firstDiaperRow = within(diaperCard).getAllByRole('listitem')[0]
    expect(within(firstDiaperRow).getAllByText('12/11')).toHaveLength(1)
    expect(within(firstDiaperRow).getAllByText('6회 (소변 4 · 대변 1 · 혼합 1)')).toHaveLength(1)
  })

  it('protects period preset buttons, date range navigator, and 4-col KPI grid at 320px/360px viewports', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    mockStatsFetch()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByText('2026-12-11 ~ 2026-12-17')).toBeInTheDocument()
    })

    for (const label of ['7일', '14일', '30일']) {
      const btn = within(dashboard).getByRole('button', { name: label })
      expect(btn.className).toContain('shrink-0')
      expect(btn.className).toContain('whitespace-nowrap')
    }

    const prevBtn = within(dashboard).getByRole('button', { name: '이전 기간' })
    const nextBtn = within(dashboard).getByRole('button', { name: '다음 기간' })
    expect(prevBtn.className).toContain('shrink-0')
    expect(nextBtn.className).toContain('shrink-0')

    const rangeSpan = within(dashboard).getByText('2026-12-11 ~ 2026-12-17')
    expect(rangeSpan.className).toContain('whitespace-nowrap')

    const kpiLabel = within(dashboard).getByText('일 평균 총 수면시간')
    const kpiCard = kpiLabel.closest('div.rounded-2xl') as HTMLElement
    expect(kpiCard.className).toContain('min-w-0')
    const kpiGrid = kpiCard.parentElement as HTMLElement
    expect(kpiGrid.className).toContain('grid-cols-1')
    expect(kpiGrid.className).toContain('min-[360px]:grid-cols-2')
    expect(kpiGrid.className).toContain('sm:grid-cols-4')
  })

  it('prevents AI 일과 복사 button vertical wrapping and adapts TodaySummaryCard 3-col KPI grid below 360px', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse(buildStatsResponse(1, '2026-12-17')),
    )

    render(
      <TodaySummaryCard
        trackerId={100}
        refreshTrigger="0"
        onOpenAiCopy={() => {}}
      />,
    )

    const summaryCard = await screen.findByTestId('today-summary-card')
    const aiCopyBtn = await within(summaryCard).findByRole('button', { name: 'AI 일과 복사' })
    expect(aiCopyBtn.className).toContain('shrink-0')
    expect(aiCopyBtn.className).toContain('whitespace-nowrap')
    expect(aiCopyBtn).toHaveClass('ft-touch-target', 'rounded-lg', 'text-[var(--ft-accent-text)]')
    expect(aiCopyBtn).not.toHaveClass('border')

    const totalSleepLabel = await within(summaryCard).findByText('총 수면')
    const kpiItem = totalSleepLabel.closest('div.rounded-xl') as HTMLElement
    expect(kpiItem.className).toContain('min-w-0')
    expect(kpiItem).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(kpiItem).not.toHaveClass('border')
    const kpiGrid = kpiItem.parentElement as HTMLElement
    expect(kpiGrid.className).toContain('grid-cols-2')
    expect(kpiGrid.className).toContain('min-[360px]:grid-cols-3')
  })

  it('renders borderless bg-subtle KPI tiles for general category in TodaySummaryCard', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse({
        tracker_id: 200,
        category: 'general',
        start_date: '2026-12-17',
        end_date: '2026-12-17',
        days: 1,
        kpi: {
          avg_daily_sleep_minutes: 0,
          avg_night_sleep_minutes: 0,
          avg_nap_sleep_minutes: 0,
          avg_night_bedtime: null,
          avg_night_waketime: null,
          avg_meal_interval_minutes: null,
          avg_daily_formula_ml: 0,
          total_formula_ml: 0,
          total_meal_count: 0,
          total_diaper_count: 0,
        },
        daily: [],
        routine_days: [],
        general: {
          kpi: {
            total_entry_count: 3,
            active_days: 1,
            avg_daily_entry_count: 3,
            total_duration_minutes: 45,
          },
          daily: [
            {
              date: '2026-12-17',
              label: '12/17',
              entry_count: 3,
              duration_minutes: 45,
            },
          ],
          by_activity_type: [],
        },
      }),
    )

    render(<TodaySummaryCard trackerId={200} refreshTrigger="0" />)

    const summaryCard = await screen.findByTestId('today-summary-card')
    for (const label of ['오늘 기록', '총 소요 시간', '활동 유형']) {
      const tile = (await within(summaryCard).findByText(label)).closest('div.rounded-xl') as HTMLElement
      expect(tile).toHaveClass('bg-[var(--ft-bg-subtle)]')
      expect(tile).not.toHaveClass('border')
    }
  })

  it('flattens 요약·통계 sections to Edge-to-Edge dividers below lg while keeping 4-col KPI inner tiles and desktop cards', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    mockStatsFetch()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    const summarySections = await screen.findByTestId('summary-view-sections')
    expect(summarySections).toHaveClass('divide-y', 'divide-[var(--ft-border)]', 'lg:divide-y-0', 'lg:space-y-4')

    const summaryCard = await screen.findByTestId('today-summary-card')
    expect(summaryCard).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(summaryCard).toHaveClass('px-4', 'lg:rounded-2xl', 'lg:border', 'lg:shadow-sm')

    const dashboard = await screen.findByTestId('stats-dashboard')
    expect(dashboard).toHaveClass('divide-y', 'divide-[var(--ft-border)]', 'lg:divide-y-0', 'lg:space-y-4')

    const periodBar = within(dashboard).getByRole('group', { name: '조회 기간 프리셋' }).parentElement as HTMLElement
    expect(periodBar).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(periodBar).toHaveClass('px-4', 'lg:rounded-2xl', 'lg:border', 'lg:shadow-sm')

    const kpiTile = (await within(dashboard).findByText('일 평균 총 수면시간')).closest('div.rounded-2xl') as HTMLElement
    expect(kpiTile).toHaveClass('rounded-2xl', 'border')
    const kpiSection = kpiTile.parentElement?.parentElement as HTMLElement
    expect(kpiSection).toHaveClass('px-4', 'lg:px-0')

    for (const heading of ['24시간 일과 블록', '일별 수면 추이', '일별 분유량 · 식사 횟수 추이', '일별 기저귀 추이']) {
      const chartSection = within(dashboard).getByText(heading).closest('div.lg\\:rounded-2xl') as HTMLElement
      expect(chartSection).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
      expect(chartSection).toHaveClass('px-4', 'lg:rounded-2xl', 'lg:border', 'lg:shadow-sm')
    }
  })
})
