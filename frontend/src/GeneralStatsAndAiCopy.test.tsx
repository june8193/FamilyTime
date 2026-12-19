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

const GENERAL_TRACKER: TrackerDetail = {
  id: 300,
  category: 'general',
  name: '일상 습관',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  activity_types: [
    {
      id: 30,
      tracker_id: 300,
      category: 'general',
      code: 'custom_reading',
      name: '독서',
      source_type: 'custom',
      supports_timer: true,
      display_order: 1,
      field_schema: null,
    },
    {
      id: 31,
      tracker_id: 300,
      category: 'general',
      code: 'custom_supplement',
      name: '영양제',
      source_type: 'custom',
      supports_timer: false,
      display_order: 2,
      field_schema: null,
    },
  ],
}

const GENERAL_STATS_RESPONSE: TrackerStatsResponse = {
  tracker_id: 300,
  category: 'general',
  start_date: '2026-12-14',
  end_date: '2026-12-20',
  days: 7,
  daily: [],
  routine_days: [],
  general: {
    kpi: {
      total_entries: 6,
      active_days: 4,
      weekly_active_days: 4.0,
      total_duration_minutes: 105,
    },
    by_activity_type: [
      {
        code: 'custom_reading',
        name: '독서',
        count: 4,
        total_duration_minutes: 105,
        share_pct: 66.7,
      },
      {
        code: 'custom_supplement',
        name: '영양제',
        count: 2,
        total_duration_minutes: 0,
        share_pct: 33.3,
      },
    ],
    weekly: [
      {
        week_start: '2026-12-14',
        label: '12/14~',
        active_days: 4,
        entry_count: 6,
        duration_minutes: 105,
      },
    ],
    daily: [
      {
        date: '2026-12-19',
        label: '12/19',
        entry_count: 2,
        duration_minutes: 45,
      },
      {
        date: '2026-12-20',
        label: '12/20',
        entry_count: 4,
        duration_minutes: 60,
      },
    ],
  },
}

describe('General tracker summary, stats dashboard, and AI copy', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('enables 요약·통계 tab for general tracker and renders general KPIs, activity distribution, weekly and daily bars', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [GENERAL_TRACKER],
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/300/stats?')) {
        return jsonResponse(GENERAL_STATS_RESPONSE)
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
      expect(within(dashboard).getByText('총 기록 횟수')).toBeInTheDocument()
    })

    // KPI cards
    expect(within(dashboard).getByText('6건')).toBeInTheDocument()
    expect(within(dashboard).getByText('4일')).toBeInTheDocument()
    expect(within(dashboard).getByText('주 4일')).toBeInTheDocument()
    expect(within(dashboard).getByText('1시간 45분')).toBeInTheDocument()

    // Sections
    expect(within(dashboard).getByText('활동 유형별 분포')).toBeInTheDocument()
    expect(within(dashboard).getByText('독서')).toBeInTheDocument()
    expect(within(dashboard).getByText('영양제')).toBeInTheDocument()
    expect(within(dashboard).getByText('주별 기록 일수')).toBeInTheDocument()
    expect(within(dashboard).getByText('일별 기록 추이')).toBeInTheDocument()

    // TodaySummaryCard renders general summary + AI 복사 button
    const todayCard = screen.getByTestId('today-summary-card')
    expect(within(todayCard).getByRole('button', { name: /AI.*복사/ })).toBeInTheDocument()
  })

  it('opens AI copy modal from general summary, switches preset, and copies general markdown', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [GENERAL_TRACKER],
    })
    const requestedPresets: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/300/stats/ai-copy?')) {
        const parsed = new URL(url, 'http://localhost')
        const preset = parsed.searchParams.get('preset') ?? 'last_24h'
        requestedPresets.push(preset)
        return jsonResponse({
          tracker_id: 300,
          preset,
          start_at: '2026-12-14 00:00',
          end_at: '2026-12-20 21:00',
          markdown:
            preset === 'last_7d'
              ? '# 일상 습관 기록\n## 요약\n- 총 기록: 6건 · 활동 일수: 4일'
              : '# 일상 습관 기록\n## 요약\n- 총 기록: 2건 · 활동 일수: 1일',
        })
      }
      if (url.includes('/api/trackers/300/stats?')) {
        return jsonResponse(GENERAL_STATS_RESPONSE)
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
    const aiCopyBtn = await within(todayCard).findByRole('button', { name: /AI.*복사/ })
    await user.click(aiCopyBtn)

    const dialog = await screen.findByRole('dialog', { name: 'AI 상담용 일과 복사' })
    expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('총 기록: 2건')

    await user.click(within(dialog).getByRole('button', { name: '최근 7일' }))
    await waitFor(() => {
      expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('총 기록: 6건')
    })
    expect(requestedPresets).toContain('last_7d')

    await user.click(within(dialog).getByRole('button', { name: '클립보드 복사' }))
    expect(writeText).toHaveBeenCalledWith('# 일상 습관 기록\n## 요약\n- 총 기록: 6건 · 활동 일수: 4일')
  })
})
