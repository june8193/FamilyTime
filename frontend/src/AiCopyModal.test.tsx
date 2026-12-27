import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const BABY_ACTIVITY_TYPES = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 3, field_schema: null },
]

function mockFetchForAiCopy(aiCopyRequests: string[]) {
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
        activity_types: BABY_ACTIVITY_TYPES,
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
    if (url.startsWith('/api/trackers/100/stats/ai-copy')) {
      aiCopyRequests.push(url)
      const parsed = new URL(url, 'http://localhost')
      const preset = parsed.searchParams.get('preset') ?? 'last_24h'
      const startDate = parsed.searchParams.get('start_date')
      const endDate = parsed.searchParams.get('end_date')
      const periodLine =
        preset === 'custom' && startDate && endDate
          ? `기간: ${startDate} 00:00 ~ ${endDate} 23:59`
          : `기간: ${preset} 범위`
      return jsonResponse({
        tracker_id: 100,
        preset,
        start_at: '2026-12-16 11:00',
        end_at: '2026-12-17 11:00',
        markdown: `# 장현 육아 일과 (생후 120일 / 3개월)\n${periodLine}\n\n## 요약\n- 총 분유량: 160ml (1회)\n\n## 2026-12-16\n- 16:00 분유 160ml — 잘 먹음`,
      })
    }
    if (url.startsWith('/api/trackers/100/stats')) {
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
    return jsonResponse({ detail: `Unhandled ${url}` }, 404)
  })
}

describe('AI 상담용 하루 일과 구조화 마크다운 클립보드 복사 UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('opens from desktop right summary and mobile header, switches presets/custom range, and copies markdown to clipboard with toast', async () => {
    const aiCopyRequests: string[] = []
    mockFetchForAiCopy(aiCopyRequests)

    const user = userEvent.setup()
    const writeTextMock = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    await waitFor(() => {
      expect(screen.getByTestId('today-summary-card')).toBeInTheDocument()
    })

    // Open from TodaySummaryCard in 요약·통계 view
    const summaryCard = screen.getByTestId('today-summary-card')
    await user.click(within(summaryCard).getByRole('button', { name: 'AI 일과 복사' }))

    const dialog = await screen.findByRole('dialog', { name: 'AI 상담용 일과 복사' })
    expect(dialog.tagName).toBe('DIALOG')
    expect(dialog).not.toHaveAttribute('role')
    expect(dialog).not.toHaveAttribute('aria-modal')
    expect(dialog).toHaveAttribute('aria-labelledby')
    expect(dialog).toHaveAttribute('closedby', 'any')

    const preview = within(dialog).getByTestId('ai-copy-preview')
    expect(preview.tagName).toBe('PRE')
    expect(preview).toHaveAttribute('tabindex', '0')
    expect(preview).toHaveAttribute('role', 'region')
    expect(preview).toHaveAttribute('aria-labelledby')
    expect(preview.querySelector('code')).not.toBeNull()

    await waitFor(() => {
      expect(preview).toHaveTextContent('# 장현 육아 일과 (생후 120일 / 3개월)')
    })
    expect(aiCopyRequests.some((u) => u.includes('preset=last_24h'))).toBe(true)

    // Switch to '오늘' preset
    await user.click(within(dialog).getByRole('button', { name: '오늘' }))
    await waitFor(() => {
      expect(aiCopyRequests.some((u) => u.includes('preset=today'))).toBe(true)
    })
    expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('기간: today 범위')

    // Switch to '직접 선택' and enter custom range
    await user.click(within(dialog).getByRole('button', { name: '직접 선택' }))
    const startInput = within(dialog).getByLabelText('시작일')
    const endInput = within(dialog).getByLabelText('종료일')
    await user.clear(startInput)
    await user.type(startInput, '2026-12-10')
    await user.clear(endInput)
    await user.type(endInput, '2026-12-12')

    await waitFor(() => {
      const expectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone
      expect(
        aiCopyRequests.some(
          (u) =>
            u.includes('preset=custom') &&
            u.includes('start_date=2026-12-10') &&
            u.includes('end_date=2026-12-12') &&
            (!expectedTz ||
              new URL(u, 'http://localhost').searchParams.get('time_zone') === expectedTz),
        ),
      ).toBe(true)
    })
    expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent(
      '기간: 2026-12-10 00:00 ~ 2026-12-12 23:59',
    )

    // Copy to clipboard: inline role="status" shows immediately while background toast waits until dialog closes
    await user.click(within(dialog).getByRole('button', { name: '클립보드 복사' }))
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1)
    })
    expect(writeTextMock.mock.calls[0]?.[0]).toContain('# 장현 육아 일과 (생후 120일 / 3개월)')
    expect(within(dialog).getByRole('status')).toHaveTextContent('클립보드에 복사되었습니다.')
    expect(screen.queryByRole('region', { name: '알림' })).not.toBeInTheDocument()

    // Clipboard failure also surfaces via modal inline role="status"
    writeTextMock.mockRejectedValueOnce(new Error('Clipboard denied'))
    await user.click(within(dialog).getByRole('button', { name: '클립보드 복사' }))
    await waitFor(() => {
      expect(within(dialog).getByRole('status')).toHaveTextContent(
        '클립보드 복사에 실패했습니다. 아래 텍스트를 직접 선택해 복사해주세요.',
      )
    })

    // Esc closes the native dialog and flushes the queued Top-Layer toast
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'AI 상담용 일과 복사' })).not.toBeInTheDocument()
    const toastRegion = await screen.findByRole('region', { name: '알림' })
    expect(within(toastRegion).getByRole('status')).toHaveTextContent('클립보드에 복사되었습니다.')
  })

  it('stacks custom start/end date inputs to 1 column on mobile (2 cols on sm+) and prevents action button wrapping', async () => {
    const aiCopyRequests: string[] = []
    mockFetchForAiCopy(aiCopyRequests)

    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '요약·통계' }))

    const summaryCard = await screen.findByTestId('today-summary-card')
    await user.click(within(summaryCard).getByRole('button', { name: 'AI 일과 복사' }))

    const dialog = await screen.findByRole('dialog', { name: 'AI 상담용 일과 복사' })
    await user.click(within(dialog).getByRole('button', { name: '직접 선택' }))

    const startInput = within(dialog).getByLabelText('시작일')
    const endInput = within(dialog).getByLabelText('종료일')
    expect(startInput.className).toContain('min-w-0')
    expect(startInput.className).toContain('max-w-full')
    expect(endInput.className).toContain('min-w-0')
    expect(endInput.className).toContain('max-w-full')

    const customGrid = startInput.closest('div.grid') as HTMLElement
    expect(customGrid.className).toContain('grid-cols-1')
    expect(customGrid.className).toContain('sm:grid-cols-2')

    for (const label of ['닫기', '취소', '클립보드 복사']) {
      const btn = within(dialog).getByRole('button', { name: label })
      expect(btn.className).toContain('shrink-0')
      expect(btn.className).toContain('whitespace-nowrap')
    }
  })
})
