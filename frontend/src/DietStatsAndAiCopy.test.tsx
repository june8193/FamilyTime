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
      id: 42,
      tracker_id: null,
      category: 'diet',
      code: 'water',
      name: '수분',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 3,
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
      display_order: 4,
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
        total_water_ml: 5600,
        avg_daily_water_ml: 800,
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
          water_ml: 1200,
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
      drink_types: [
        { drink_type: '맥주', count: 2, days: 2, share_pct: 66.7 },
        { drink_type: '소주', count: 1, days: 1, share_pct: 33.3 },
      ],
    },
  } as unknown as TrackerStatsResponse & { diet: Record<string, unknown> }
}

describe('Diet TodaySummaryCard, StatsDashboard, and AI copy', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders diet TodaySummaryCard with conditional calories and opens AI 식단 복사 modal', async () => {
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
          markdown: '# 내 식단 식단 일지\n\n## 요약\n- 식사·간식: 총 3건 (식사 2건 · 간식 1건)',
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
    expect(within(summaryCard).getByText('3건')).toBeInTheDocument()
    expect(within(summaryCard).getByText('오늘 수분')).toBeInTheDocument()
    expect(within(summaryCard).getByText('1,200ml')).toBeInTheDocument()
    expect(within(summaryCard).getByText('이번 주 음주')).toBeInTheDocument()
    expect(within(summaryCard).getByText('2일')).toBeInTheDocument()
    expect(within(summaryCard).queryByText(/kcal/i)).not.toBeInTheDocument()

    const aiCopyBtn = within(summaryCard).getByRole('button', { name: 'AI 식단 복사' })
    await user.click(aiCopyBtn)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('# 내 식단 식단 일지')
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))
    unmount()

    // When calories ARE recorded today, secondary calorie display appears
    hasCalories = true
    render(
      <TrackerShell
        member={{ id: 1, email: 'dieter@family.org', display_name: '준', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={createInMemoryTrackerTransport({ trackers: [DIET_TRACKER] })}
      />,
    )
    await user.click(within(await screen.findByTestId('desktop-sidebar')).getByRole('button', { name: '요약·통계' }))
    await waitFor(() => {
      expect(within(screen.getByTestId('today-summary-card')).getByText(/620kcal/)).toBeInTheDocument()
    })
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
    expect(within(dashboard).getByText('일평균 수분')).toBeInTheDocument()
    expect(within(dashboard).getByText('800ml')).toBeInTheDocument()
    expect(within(dashboard).getByText('925kcal')).toBeInTheDocument()

    expect(within(dashboard).getByText('주별 음주 빈도')).toBeInTheDocument()
    expect(within(dashboard).getByText('2일 · 3건')).toBeInTheDocument()
    expect(within(dashboard).getByText('4일 · 5건')).toBeInTheDocument()

    expect(within(dashboard).getByText('주종별 분포')).toBeInTheDocument()
    expect(within(dashboard).getByText('맥주')).toBeInTheDocument()
    expect(within(dashboard).getByText('2건 · 2일 (66.7%)')).toBeInTheDocument()

    expect(within(dashboard).getByText('일별 수분 · 식사 · 칼로리 추이')).toBeInTheDocument()
    expect(within(dashboard).getByText('1,200ml · 식사 2 · 간식 1 · 620kcal')).toBeInTheDocument()

    expect(within(dashboard).getByText('식사 구분별 분포')).toBeInTheDocument()
    expect(within(dashboard).getByText('아침')).toBeInTheDocument()
    expect(within(dashboard).getByText('3건 (50%)')).toBeInTheDocument()
  })
})
