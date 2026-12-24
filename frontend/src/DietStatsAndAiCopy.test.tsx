import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type { TrackerStatsResponse } from './types/stats'
import type { TrackerDetail } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const DIET_TRACKER: TrackerDetail = {
  id: 400,
  category: 'diet',
  name: '내 식단',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  activity_types: [
    {
      id: 40,
      tracker_id: null,
      category: 'diet',
      code: 'meal',
      name: '식사',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 1,
      field_schema: null,
    },
    {
      id: 41,
      tracker_id: null,
      category: 'diet',
      code: 'snack',
      name: '간식',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 2,
      field_schema: null,
    },
    {
      id: 43,
      tracker_id: null,
      category: 'diet',
      code: 'alcohol',
      name: '음주',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 3,
      field_schema: null,
    },
  ],
}

function makeDietStatsResponse(hasCalories: boolean): TrackerStatsResponse & {
  diet: Record<string, unknown>
} {
  return {
    tracker_id: 400,
    category: 'diet',
    start_date: '2026-12-14',
    end_date: '2026-12-20',
    days: 7,
    daily: [],
    routine_days: [],
    diet: {
      kpi: {
        active_days: 4,
        total_meals: 6,
        total_snacks: 3,
        total_calories_kcal: hasCalories ? 1850 : 0,
        calorie_recorded_days: hasCalories ? 2 : 0,
        avg_recorded_day_calories_kcal: hasCalories ? 925 : null,
        alcohol_days: 2,
        alcohol_count: 3,
        this_week_alcohol_days: 2,
        this_week_alcohol_count: 3,
        this_month_alcohol_days: 4,
        this_month_alcohol_count: 5,
      },
      weekly: [
        {
          week_start: '2026-12-14',
          label: '12/14~',
          alcohol_days: 2,
          alcohol_count: 3,
        },
      ],
      monthly_alcohol: [
        { month: '2026-07', label: '7월', alcohol_days: 1, alcohol_count: 1 },
        { month: '2026-08', label: '8월', alcohol_days: 0, alcohol_count: 0 },
        { month: '2026-09', label: '9월', alcohol_days: 2, alcohol_count: 2 },
        { month: '2026-10', label: '10월', alcohol_days: 3, alcohol_count: 4 },
        { month: '2026-11', label: '11월', alcohol_days: 1, alcohol_count: 1 },
        { month: '2026-12', label: '12월', alcohol_days: 4, alcohol_count: 5 },
      ],
      daily: [
        {
          date: '2026-12-20',
          label: '12/20',
          meal_count: 2,
          snack_count: 1,
          calories_kcal: hasCalories ? 620 : 0,
          has_calories: hasCalories,
          alcohol_count: 1,
          alcohol_day: true,
        },
      ],
      meal_types: [
        { meal_type: '아침', count: 2, share_pct: 33.3 },
        { meal_type: '점심', count: 3, share_pct: 50.0 },
        { meal_type: '저녁', count: 1, share_pct: 16.7 },
      ],
    },
  } as unknown as TrackerStatsResponse & { diet: Record<string, unknown> }
}

describe('Diet TodaySummaryCard, StatsDashboard, and AI copy', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders diet TodaySummaryCard with 3 tiles, conditional calories, midnight-split sleep, and opens AI 식단/수면 복사 modal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0))
    try {
      const user = userEvent.setup()
      let hasCalories = false

      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = typeof input === 'string' ? input : input.toString()
        if (url.includes('/api/trackers/400/stats/ai-copy')) {
          return jsonResponse({
            tracker_id: 400,
            preset: 'last_24h',
            start_at: '2026-12-19 13:00',
            end_at: '2026-12-20 13:00',
            markdown: '# 내 식단 식단/수면 일지\n\n## 요약\n- 식사·간식: 총 3건 (식사 2건 · 간식 1건)',
          })
        }
        if (url.includes('/api/trackers/400/stats')) {
          return jsonResponse(makeDietStatsResponse(hasCalories))
        }
        return jsonResponse({ detail: 'not mocked' }, 404)
      })

      const transport = createInMemoryTrackerTransport({ trackers: [DIET_TRACKER] })
      const { unmount } = render(
        <TrackerShell
          member={{ id: 1, email: 'dieter@family.org', display_name: '준', is_system_admin: false }}
          isAdminRoute={false}
          onLogout={vi.fn().mockResolvedValue(undefined)}
          transport={transport}
        />,
      )

      const sidebar = await screen.findByTestId('desktop-sidebar')
      await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

      const summaryCard = await screen.findByTestId('today-summary-card')
      await waitFor(() => {
        expect(within(summaryCard).getByText('오늘 식사·간식')).toBeInTheDocument()
      })
      expect(within(summaryCard).getByRole('heading', { name: '오늘 식단/수면 요약' })).toBeInTheDocument()
      expect(within(summaryCard).getByText('3건')).toBeInTheDocument()
      expect(within(summaryCard).getByText('오늘 수면')).toBeInTheDocument()
      expect(within(summaryCard).getByText('0분')).toBeInTheDocument()
      expect(within(summaryCard).queryByText('오늘 수분')).not.toBeInTheDocument()
      expect(within(summaryCard).getByText('이번 주 음주')).toBeInTheDocument()
      expect(within(summaryCard).getByText('2일')).toBeInTheDocument()
      expect(within(summaryCard).queryByText(/kcal/i)).not.toBeInTheDocument()

      const aiCopyBtn = within(summaryCard).getByRole('button', { name: 'AI 식단/수면 복사' })
      await user.click(aiCopyBtn)
      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('# 내 식단 식단/수면 일지')
      await user.click(within(dialog).getByRole('button', { name: '닫기' }))
      unmount()

      // When calories ARE recorded today and overnight sleep exists, show both
      hasCalories = true
      const overnightStart = new Date(2026, 11, 19, 23, 30, 0).toISOString()
      const overnightEnd = new Date(2026, 11, 20, 7, 0, 0).toISOString()
      const dietWithSleep: TrackerDetail = {
        ...DIET_TRACKER,
        activity_types: [
          ...DIET_TRACKER.activity_types,
          {
            id: 44,
            tracker_id: null,
            category: 'diet',
            code: 'sleep',
            name: '수면',
            source_type: 'built-in',
            supports_timer: true,
            display_order: 4,
            field_schema: null,
          },
        ],
      }
      render(
        <TrackerShell
          member={{ id: 1, email: 'dieter@family.org', display_name: '준', is_system_admin: false }}
          isAdminRoute={false}
          onLogout={vi.fn().mockResolvedValue(undefined)}
          transport={createInMemoryTrackerTransport({
            trackers: [dietWithSleep],
            entries: [
              {
                id: 901,
                tracker_id: 400,
                activity_type_id: 44,
                activity_type_code: 'sleep',
                activity_type_name: '수면',
                started_at: overnightStart,
                ended_at: overnightEnd,
                memo: null,
                details: { sleep_type: '밤잠' },
                created_by: 1,
                created_by_name: '준',
                updated_by: null,
                updated_by_name: null,
                deleted_at: null,
                deleted_by: null,
                deleted_by_name: null,
                created_at: overnightStart,
                updated_at: overnightEnd,
              },
            ],
          })}
        />,
      )
      await user.click(within(await screen.findByTestId('desktop-sidebar')).getByRole('button', { name: '요약·통계' }))
      await waitFor(() => {
        const card = screen.getByTestId('today-summary-card')
        expect(within(card).getByText(/620kcal/)).toBeInTheDocument()
        expect(within(card).getByText('7시간')).toBeInTheDocument()
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders diet StatsDashboard with weekly/monthly alcohol KPIs, 6-month trend, drink types, daily trend, and meal types', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      if (url.includes('/api/trackers/400/stats')) {
        return jsonResponse(makeDietStatsResponse(true))
      }
      return jsonResponse({ detail: 'not mocked' }, 404)
    })

    render(
      <TrackerShell
        member={{ id: 1, email: 'dieter@family.org', display_name: '준', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={createInMemoryTrackerTransport({ trackers: [DIET_TRACKER] })}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByText('최근 6개월 음주 추이')).toBeInTheDocument()
    })

    expect(within(dashboard).getByText('이번 주 음주')).toBeInTheDocument()
    expect(within(dashboard).getByText('이번 달 음주')).toBeInTheDocument()
    expect(within(dashboard).getByText('식사 · 간식')).toBeInTheDocument()
    expect(within(dashboard).getByText('9건')).toBeInTheDocument()
    expect(within(dashboard).queryByText('일평균 수분')).not.toBeInTheDocument()
    expect(within(dashboard).getByText('925kcal')).toBeInTheDocument()

    expect(within(dashboard).getByText('주별 음주 빈도')).toBeInTheDocument()
    expect(within(dashboard).getByText('2일 · 3건')).toBeInTheDocument()
    expect(within(dashboard).getByText('4일 · 5건')).toBeInTheDocument()

    expect(within(dashboard).queryByText('주종별 분포')).not.toBeInTheDocument()

    expect(within(dashboard).getByText('일별 식사 · 간식 · 칼로리 추이')).toBeInTheDocument()
    expect(within(dashboard).getByText('식사 2 · 간식 1 · 620kcal')).toBeInTheDocument()

    expect(within(dashboard).getByText('식사 구분별 분포')).toBeInTheDocument()
    expect(within(dashboard).getByText('아침')).toBeInTheDocument()
    expect(within(dashboard).getByText('3건 (50%)')).toBeInTheDocument()
  })

  it('renders weekly/monthly diet calendar with meal/alcohol indicators, period shift, and selected-day entries', async () => {
    const user = userEvent.setup()
    const requestedUrls: string[] = []

    const makeWeekDaily = (dates: string[]) =>
      dates.map((d) => {
        if (d === '2026-12-15') {
          return {
            date: d,
            label: '12/15',
            meal_count: 1,
            snack_count: 0,
            calories_kcal: 450,
            has_calories: true,
            alcohol_count: 1,
            alcohol_day: true,
            entries: [
              {
                id: 101,
                activity_type_id: 40,
                code: 'meal',
                name: '식사',
                started_at: '2026-12-15T08:30:00+09:00',
                ended_at: '2026-12-15T08:30:00+09:00',
                details: { meal_type: '아침', menu: '오트밀', calories_kcal: 450 },
                memo: '단백질 추가',
              },
              {
                id: 103,
                activity_type_id: 43,
                code: 'alcohol',
                name: '음주',
                started_at: '2026-12-15T20:00:00+09:00',
                ended_at: '2026-12-15T20:00:00+09:00',
                details: { drink_type: '맥주', amount: '500ml' },
                memo: null,
              },
            ],
          }
        }
        return {
          date: d,
          label: d.slice(5).replace('-', '/'),
          meal_count: 0,
          snack_count: 0,
          calories_kcal: 0,
          has_calories: false,
          alcohol_count: 0,
          alcohol_day: false,
          entries: [],
        }
      })

    const weekDates = [
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
      requestedUrls.push(url)
      if (url.includes('/api/trackers/400/stats')) {
        const parsed = new URL(url, 'http://localhost')
        const start = parsed.searchParams.get('start_date') ?? '2026-12-14'
        const end = parsed.searchParams.get('end_date') ?? '2026-12-20'
        const spanDays = Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) + 1
        const base = makeDietStatsResponse(true)
        if (spanDays > 7) {
          const monthDates = Array.from({ length: spanDays }, (_, i) => {
            const dayNum = String(i + 1).padStart(2, '0')
            return `${start.slice(0, 7)}-${dayNum}`
          })
          return jsonResponse({
            ...base,
            start_date: start,
            end_date: end,
            days: spanDays,
            diet: {
              ...base.diet,
              daily: makeWeekDaily(monthDates),
            },
          })
        }
        return jsonResponse({
          ...base,
          start_date: start,
          end_date: end,
          days: 7,
          diet: {
            ...base.diet,
            daily: makeWeekDaily(weekDates),
          },
        })
      }
      return jsonResponse({ detail: 'not mocked' }, 404)
    })

    render(
      <TrackerShell
        member={{ id: 1, email: 'dieter@family.org', display_name: '준', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={createInMemoryTrackerTransport({ trackers: [DIET_TRACKER] })}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByTestId('diet-calendar-grid')).toBeInTheDocument()
    })

    // Week / Month toggle buttons instead of 7일/14일/30일
    expect(within(dashboard).getByRole('button', { name: '주간' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dashboard).getByRole('button', { name: '월간' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(dashboard).queryByRole('button', { name: '7일' })).not.toBeInTheDocument()

    // 7 day cells in weekly view
    const calendarGrid = within(dashboard).getByTestId('diet-calendar-grid')
    const dayButtons = within(calendarGrid).getAllByRole('button')
    expect(dayButtons).toHaveLength(7)

    // 2026-12-15 shows meal and alcohol indicators (no water)
    const dec15Button = within(calendarGrid).getByRole('button', { name: /2026-12-15/ })
    expect(dec15Button.querySelector('[data-diet-indicator="meal"]')).toBeInTheDocument()
    expect(dec15Button.querySelector('[data-diet-indicator="water"]')).not.toBeInTheDocument()
    expect(dec15Button.querySelector('[data-diet-indicator="alcohol"]')).toBeInTheDocument()

    // Click 2026-12-15 -> shows selected day's diet entries
    await user.click(dec15Button)
    const selectedCard = within(dashboard).getByTestId('diet-selected-day-entries')
    expect(within(selectedCard).getByText('2026-12-15 식단 내역')).toBeInTheDocument()
    expect(within(selectedCard).getByText('2건')).toBeInTheDocument()
    expect(within(selectedCard).getByText('아침 · 오트밀 · 450kcal')).toBeInTheDocument()
    expect(within(selectedCard).getByText('단백질 추가')).toBeInTheDocument()
    expect(within(selectedCard).getByText('맥주 · 500ml')).toBeInTheDocument()

    // Click empty day 2026-12-14 -> shows empty state
    await user.click(within(calendarGrid).getByRole('button', { name: /2026-12-14/ }))
    expect(within(selectedCard).getByText('2026-12-14 식단 내역')).toBeInTheDocument()
    expect(within(selectedCard).getByText('기록된 식단 내역이 없습니다.')).toBeInTheDocument()

    // Existing summary metrics remain below
    expect(within(dashboard).getByText('이번 주 음주')).toBeInTheDocument()
    expect(within(dashboard).getByText('일별 식사 · 간식 · 칼로리 추이')).toBeInTheDocument()
    expect(within(dashboard).getByText('식사 구분별 분포')).toBeInTheDocument()

    // Switch to 월간 mode and shift period with '<'
    await user.click(within(dashboard).getByRole('button', { name: '월간' }))
    await waitFor(() => {
      expect(within(within(dashboard).getByTestId('diet-calendar-grid')).getAllByRole('button').length).toBeGreaterThan(28)
    })

    const countBeforeShift = requestedUrls.length
    await user.click(within(dashboard).getByRole('button', { name: '이전 기간' }))
    await waitFor(() => {
      expect(requestedUrls.length).toBeGreaterThan(countBeforeShift)
    })
  })
})
