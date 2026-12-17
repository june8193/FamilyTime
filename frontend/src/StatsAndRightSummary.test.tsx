import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { TrackerStatsResponse } from './types/stats'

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
    if (url === '/api/subjects') {
      return jsonResponse([
        {
          id: 10,
          name: '장현',
          birth_date: '2026-08-19',
          trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Editor' }],
        },
      ])
    }
    if (url === '/api/trackers/100') {
      return jsonResponse({
        id: 100,
        subject_id: 10,
        category: 'babycare',
        name: '장현 육아',
        my_role: 'Editor',
        subject: { id: 10, name: '장현', birth_date: '2026-08-19' },
        created_at: '2026-08-19T00:00:00Z',
        updated_at: '2026-08-19T00:00:00Z',
        activity_types: NINE_ACTIVITY_TYPES,
      })
    }
    if (url === '/api/trackers/100/entries' || url === '/api/trackers/100/timers') {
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

    const statsTab = await screen.findByRole('tab', { name: '통계' })
    await user.click(statsTab)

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

  it('renders today summary KPI and 24h routine block preview in desktop right auxiliary column', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    mockStatsFetch()

    render(<App />)

    const auxColumn = await screen.findByTestId('aux-column')
    await waitFor(() => {
      expect(within(auxColumn).getByText('오늘 요약')).toBeInTheDocument()
      expect(within(auxColumn).getByText('12시간')).toBeInTheDocument()
    })
    expect(within(auxColumn).getByText('2026-12-17')).toBeInTheDocument()
    expect(within(auxColumn).getByText('760ml · 6회')).toBeInTheDocument()
    expect(within(auxColumn).getByText('6회')).toBeInTheDocument()
    expect(within(auxColumn).getByText('24시간 일과 블록 미리보기')).toBeInTheDocument()
    expect(within(auxColumn).getByRole('group', { name: '24시간 일과 블록' })).toBeInTheDocument()
  })

  it('supports Arrow/Home/End roving focus, hidden="until-found" + beforematch, and preserves stats period without refetch', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    const statsRequests: string[] = []
    mockStatsFetch(statsRequests)

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const timelineTab = await screen.findByRole('tab', { name: '타임라인' })
    const statsTab = screen.getByRole('tab', { name: '통계' })

    // No redundant aria-controls; roving tabIndex on tabs
    expect(timelineTab).not.toHaveAttribute('aria-controls')
    expect(statsTab).not.toHaveAttribute('aria-controls')
    expect(timelineTab).toHaveAttribute('aria-selected', 'true')
    expect(timelineTab).toHaveAttribute('tabindex', '0')
    expect(statsTab).toHaveAttribute('aria-selected', 'false')
    expect(statsTab).toHaveAttribute('tabindex', '-1')

    // Both tabpanels exist in DOM; inactive panel uses hidden="until-found"
    const panels = screen.getAllByRole('tabpanel', { hidden: true })
    expect(panels).toHaveLength(2)
    const timelinePanel = panels.find((p) => p.getAttribute('aria-labelledby') === timelineTab.id)
    const statsPanel = panels.find((p) => p.getAttribute('aria-labelledby') === statsTab.id)
    expect(timelinePanel).toBeDefined()
    expect(statsPanel).toBeDefined()
    expect(timelinePanel).not.toHaveAttribute('hidden')
    expect(statsPanel).toHaveAttribute('hidden', 'until-found')

    // Keyboard navigation: ArrowRight -> 통계, ArrowLeft -> 타임라인, End -> 통계, Home -> 타임라인
    timelineTab.focus()
    await user.keyboard('{ArrowRight}')
    expect(statsTab).toHaveFocus()
    expect(statsTab).toHaveAttribute('aria-selected', 'true')
    expect(statsTab).toHaveAttribute('tabindex', '0')
    expect(timelineTab).toHaveAttribute('tabindex', '-1')
    expect(statsPanel).not.toHaveAttribute('hidden')
    expect(timelinePanel).toHaveAttribute('hidden', 'until-found')

    await user.keyboard('{ArrowLeft}')
    expect(timelineTab).toHaveFocus()
    expect(timelineTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{End}')
    expect(statsTab).toHaveFocus()
    expect(statsTab).toHaveAttribute('aria-selected', 'true')

    // Change stats period to 14일 and navigate to 이전 기간
    const dashboard = await screen.findByTestId('stats-dashboard')
    await user.click(within(dashboard).getByRole('button', { name: '14일' }))
    await waitFor(() => {
      expect(within(dashboard).getByText('2026-12-04 ~ 2026-12-17')).toBeInTheDocument()
    })
    await user.click(within(dashboard).getByRole('button', { name: '이전 기간' }))
    await waitFor(() => {
      expect(within(dashboard).getByText('2026-11-20 ~ 2026-12-03')).toBeInTheDocument()
    })
    const requestsBeforeSwitch = statsRequests.length

    // Switch back to 타임라인 via Home key, then back to 통계 via beforematch event
    statsTab.focus()
    await user.keyboard('{Home}')
    expect(timelineTab).toHaveFocus()
    expect(timelineTab).toHaveAttribute('aria-selected', 'true')
    expect(statsPanel).toHaveAttribute('hidden', 'until-found')

    statsPanel!.dispatchEvent(new Event('beforematch', { bubbles: true }))
    await waitFor(() => {
      expect(statsTab).toHaveAttribute('aria-selected', 'true')
    })
    expect(statsPanel).not.toHaveAttribute('hidden')

    // Period selection and date range are preserved without any duplicate /stats fetch
    expect(within(dashboard).getByText('2026-11-20 ~ 2026-12-03')).toBeInTheDocument()
    expect(within(dashboard).getByRole('button', { name: '14일' })).toHaveAttribute('aria-pressed', 'true')
    expect(statsRequests.length).toBe(requestsBeforeSwitch)
    const expectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone
    if (expectedTz) {
      expect(
        statsRequests.every(
          (u) => new URL(u, 'http://localhost').searchParams.get('time_zone') === expectedTz,
        ),
      ).toBe(true)
    }
  })

  it('exposes sleep/diaper breakdowns and interactive 24h routine blocks without title-only reliance', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    mockStatsFetch()
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const statsTab = await screen.findByRole('tab', { name: '통계' })
    await user.click(statsTab)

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
      name: '밤잠 (00:00 ~ 06:30)',
    })
    expect(nightSleepButtons.length).toBeGreaterThanOrEqual(1)
    await user.click(nightSleepButtons[0])
    expect(within(dashboard).getByText('밤잠 · 00:00 ~ 06:30')).toBeInTheDocument()
    expect(nightSleepButtons[0]).toHaveAttribute('aria-pressed', 'true')

    // Point event (formula) formats single timestamp
    const formulaButtons = within(dashboard).getAllByRole('button', {
      name: '분유 160ml (08:00)',
    })
    expect(formulaButtons.length).toBeGreaterThanOrEqual(1)
  })
})
