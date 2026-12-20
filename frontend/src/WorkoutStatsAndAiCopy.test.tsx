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

const WORKOUT_TRACKER: TrackerDetail = {
  id: 200,
  category: 'workout',
  name: '내 운동',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  activity_types: [
    {
      id: 20,
      tracker_id: null,
      category: 'workout',
      code: 'strength',
      name: '근력 운동',
      source_type: 'built-in',
      supports_timer: true,
      display_order: 1,
      field_schema: null,
    },
    {
      id: 21,
      tracker_id: null,
      category: 'workout',
      code: 'cardio',
      name: '유산소',
      source_type: 'built-in',
      supports_timer: true,
      display_order: 2,
      field_schema: null,
    },
    {
      id: 22,
      tracker_id: null,
      category: 'workout',
      code: 'mobility',
      name: '스트레칭/회복',
      source_type: 'built-in',
      supports_timer: true,
      display_order: 3,
      field_schema: null,
    },
  ],
}

const WORKOUT_STATS_RESPONSE: TrackerStatsResponse = {
  tracker_id: 200,
  category: 'workout',
  start_date: '2026-12-14',
  end_date: '2026-12-20',
  days: 7,
  daily: [],
  routine_days: [],
  workout: {
    kpi: {
      active_days: 3,
      weekly_frequency: 3.0,
      total_workouts: 4,
      total_sets: 12,
      total_volume_kg: 3450,
      total_cardio_minutes: 45,
      total_cardio_distance_km: 6.5,
      total_cardio_calories_kcal: 410,
      total_mobility_count: 1,
      total_mobility_minutes: 15,
    },
    weekly: [
      {
        week_start: '2026-12-14',
        label: '12/14~',
        active_days: 3,
        workout_count: 4,
        total_sets: 12,
        total_volume_kg: 3450,
      },
    ],
    daily: [
      {
        date: '2026-12-19',
        label: '12/19',
        workout_count: 2,
        total_sets: 6,
        total_volume_kg: 1800,
        cardio_minutes: 30,
        cardio_distance_km: 4.5,
        cardio_calories_kcal: 280,
        mobility_minutes: 0,
      },
      {
        date: '2026-12-20',
        label: '12/20',
        workout_count: 2,
        total_sets: 6,
        total_volume_kg: 1650,
        cardio_minutes: 15,
        cardio_distance_km: 2.0,
        cardio_calories_kcal: 130,
        mobility_minutes: 15,
      },
    ],
    body_parts: [
      {
        body_part: '가슴',
        sets: 8,
        volume_kg: 2450,
        set_share_pct: 66.7,
        volume_share_pct: 71.0,
      },
      {
        body_part: '등',
        sets: 4,
        volume_kg: 1000,
        set_share_pct: 33.3,
        volume_share_pct: 29.0,
      },
    ],
    cardio_summary: {
      session_count: 2,
      total_minutes: 45,
      total_distance_km: 6.5,
      total_calories_kcal: 410,
    },
  },
}

describe('Workout tracker summary, stats dashboard, and AI copy', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('enables 요약·통계 tab for workout tracker and renders workout KPIs, daily bars, body-part distribution, and cardio summary', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/200/stats?')) {
        return jsonResponse(WORKOUT_STATS_RESPONSE)
      }
      return jsonResponse({ detail: 'Not found' }, 404)
    })

    const user = userEvent.setup()
    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    const summaryTab = within(sidebar).getByRole('button', { name: '요약·통계' })
    await user.click(summaryTab)

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByText('주간 운동 빈도')).toBeInTheDocument()
    })

    // KPI cards
    expect(within(dashboard).getByText('주 3회')).toBeInTheDocument()
    expect(within(dashboard).getByText('12세트')).toBeInTheDocument()
    expect(within(dashboard).getByText('3,450kg')).toBeInTheDocument()

    // Sections
    expect(within(dashboard).getByText('일별 볼륨 · 세트 추이')).toBeInTheDocument()
    expect(within(dashboard).getByText('부위별 세트 · 볼륨 분포')).toBeInTheDocument()
    expect(within(dashboard).getByText('가슴')).toBeInTheDocument()
    expect(within(dashboard).getByText('유산소 · 회복 요약')).toBeInTheDocument()
    expect(within(dashboard).getByText('6.5km')).toBeInTheDocument()
    expect(within(dashboard).getByText('410kcal')).toBeInTheDocument()

    // TodaySummaryCard renders workout summary + AI 복사 button
    const todayCard = screen.getByTestId('today-summary-card')
    expect(within(todayCard).getByRole('button', { name: /AI/ })).toBeInTheDocument()
  })

  it('opens AI workout diary modal from workout summary, switches preset, and copies markdown', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })
    const requestedPresets: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/200/stats/ai-copy?')) {
        const parsed = new URL(url, 'http://localhost')
        const preset = parsed.searchParams.get('preset') ?? 'last_24h'
        requestedPresets.push(preset)
        return jsonResponse({
          tracker_id: 200,
          preset,
          start_at: '2026-12-14 00:00',
          end_at: '2026-12-20 21:00',
          markdown:
            preset === 'last_7d'
              ? '# 내 운동 운동 일지\n## 요약\n- 운동 일수: 3일 (주 3.0회)'
              : '# 내 운동 운동 일지\n## 요약\n- 운동 일수: 1일 (주 1.0회)',
        })
      }
      if (url.includes('/api/trackers/200/stats?')) {
        return jsonResponse(WORKOUT_STATS_RESPONSE)
      }
      return jsonResponse({ detail: 'Not found' }, 404)
    })

    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const todayCard = await screen.findByTestId('today-summary-card')
    const aiCopyBtn = await within(todayCard).findByRole('button', { name: 'AI 운동 복사' })
    await user.click(aiCopyBtn)

    const dialog = await screen.findByRole('dialog', { name: 'AI 상담용 일과 복사' })
    expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('운동 일수: 1일')

    await user.click(within(dialog).getByRole('button', { name: '최근 7일' }))
    await waitFor(() => {
      expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('운동 일수: 3일')
    })
    expect(requestedPresets).toContain('last_7d')

    await user.click(within(dialog).getByRole('button', { name: '클립보드 복사' }))
    expect(writeText).toHaveBeenCalledWith('# 내 운동 운동 일지\n## 요약\n- 운동 일수: 3일 (주 3.0회)')
  })

  it('renders all-time benchmark PR card with best record, latest measurement, and delta', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })
    const statsWithBenchmarks: TrackerStatsResponse = {
      ...WORKOUT_STATS_RESPONSE,
      workout: {
        ...WORKOUT_STATS_RESPONSE.workout!,
        benchmarks: [
          {
            exercise_name: '푸시업',
            unit: '회',
            best_value: 35,
            best_date: '2026-12-20',
            latest_value: 35,
            latest_date: '2026-12-20',
            previous_value: 30,
            delta: 5,
            test_count: 3,
          },
          {
            exercise_name: '스쿼트 1RM',
            unit: 'kg',
            best_value: 120,
            best_date: '2026-11-10',
            latest_value: 118,
            latest_date: '2026-12-19',
            previous_value: 120,
            delta: -2,
            test_count: 2,
          },
          {
            exercise_name: '플랭크',
            unit: '초',
            best_value: 90,
            best_date: '2026-12-18',
            latest_value: 90,
            latest_date: '2026-12-18',
            previous_value: null,
            delta: null,
            test_count: 1,
          },
        ],
      },
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/200/stats?')) {
        return jsonResponse(statsWithBenchmarks)
      }
      return jsonResponse({ detail: 'Not found' }, 404)
    })

    const user = userEvent.setup()
    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByText('종목별 기록 측정(PR)')).toBeInTheDocument()
    })

    const prSection = within(dashboard).getByTestId('workout-benchmark-pr-card')
    expect(within(prSection).getByText('푸시업')).toBeInTheDocument()
    expect(within(prSection).getAllByText('35회')).toHaveLength(2)
    expect(within(prSection).getByText('+5회')).toBeInTheDocument()
    expect(within(prSection).getByText('스쿼트 1RM')).toBeInTheDocument()
    expect(within(prSection).getByText('120kg')).toBeInTheDocument()
    expect(within(prSection).getByText('118kg')).toBeInTheDocument()
    expect(within(prSection).getByText('-2kg')).toBeInTheDocument()
    expect(within(prSection).getByText('2026-11-10')).toBeInTheDocument()
    expect(within(prSection).getByText('2026-12-19')).toBeInTheDocument()
    expect(within(prSection).getByText('플랭크')).toBeInTheDocument()
    expect(within(prSection).getAllByText('90초')).toHaveLength(2)
    expect(within(prSection).getAllByText('2026-12-18')).toHaveLength(2)
  })
})
