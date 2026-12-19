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

const WORKOUT_ACTIVITY_TYPES = [
  {
    id: 21,
    tracker_id: null,
    category: 'workout',
    code: 'cardio',
    name: '유산소',
    source_type: 'built-in',
    supports_timer: true,
    display_order: 1,
    field_schema: null,
  },
]

interface MockOptions {
  category?: string
  myRole?: 'Owner' | 'Editor' | 'Viewer'
  aiCopyRequests?: string[]
  onAiCopy?: (url: string) => Response | Promise<Response>
}

function mockFetchForTimelineCopy(options: MockOptions = {}) {
  const {
    category = 'workout',
    myRole = 'Viewer',
    aiCopyRequests = [],
    onAiCopy,
  } = options

  const trackerName = category === 'babycare' ? '장현 육아' : '장현 운동'
  const activityTypes =
    category === 'babycare'
      ? [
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
        ]
      : WORKOUT_ACTIVITY_TYPES

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/me') {
      return jsonResponse({ id: 1, email: 'mom@family.org', display_name: '엄마', is_system_admin: false })
    }
    if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
    if (url === '/api/subjects') {
      return jsonResponse([
        {
          id: 10,
          name: '장현',
          birth_date: '2026-08-19',
          trackers: [{ id: 200, subject_id: 10, category, name: trackerName, my_role: myRole }],
        },
      ])
    }
    if (url === '/api/trackers/200') {
      return jsonResponse({
        id: 200,
        subject_id: 10,
        category,
        name: trackerName,
        my_role: myRole,
        subject: { id: 10, name: '장현', birth_date: '2026-08-19' },
        created_at: '2026-08-19T00:00:00Z',
        updated_at: '2026-08-19T00:00:00Z',
        activity_types: activityTypes,
      })
    }
    if (url === '/api/trackers/200/entries') {
      return jsonResponse({ items: [], next_cursor: null, has_more: false })
    }
    if (url === '/api/trackers/200/timers') {
      return jsonResponse([])
    }
    if (url === '/api/trackers/200/entries/prefill') {
      return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
    }
    if (url === '/api/trackers/200/notices') {
      return jsonResponse([])
    }
    if (url.startsWith('/api/trackers/200/stats/ai-copy')) {
      aiCopyRequests.push(url)
      if (onAiCopy) {
        return await onAiCopy(url)
      }
      const parsed = new URL(url, 'http://localhost')
      const preset = parsed.searchParams.get('preset') ?? 'last_24h'
      return jsonResponse({
        tracker_id: 200,
        preset,
        start_at: '2026-12-16 11:00',
        end_at: '2026-12-17 11:00',
        markdown: `# ${trackerName} 일과\n기간: ${preset} 범위\n\n## 요약\n- 총 기록: 1건\n- 유산소: 1회 (총 30분)`,
      })
    }
    if (url.startsWith('/api/trackers/200/stats')) {
      return jsonResponse({
        tracker_id: 200,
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
        routine_days: [{ date: '2026-12-17', label: '12/17', blocks: [] }],
      })
    }
    return jsonResponse({ detail: `Unhandled ${url}` }, 404)
  })
}

describe('타임라인 헤더 일과 복사 스플릿 버튼 및 원클릭 24시간 복사·모달 폴백', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders split copy buttons in timeline header for non-babycare Viewer tracker and opens modal with generic subtitle', async () => {
    const aiCopyRequests: string[] = []
    mockFetchForTimelineCopy({ category: 'workout', myRole: 'Viewer', aiCopyRequests })

    const user = userEvent.setup()
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    const copyBtn = within(timeline).getByRole('button', { name: '일과 복사' })
    const periodBtn = within(timeline).getByRole('button', { name: '기간' })
    expect(copyBtn).toBeInTheDocument()
    expect(periodBtn).toBeInTheDocument()

    await user.click(periodBtn)

    const dialog = await screen.findByRole('dialog', { name: 'AI 상담용 일과 복사' })
    expect(within(dialog).getByText('완료된 기록만 구조화된 마크다운으로 정리합니다.')).toBeInTheDocument()
  })

  it('copies last_24h routine on one-click using writeText fallback, prevents duplicate clicks, and shows status toast', async () => {
    const aiCopyRequests: string[] = []
    let resolveAiCopy!: (res: Response) => void
    mockFetchForTimelineCopy({
      category: 'workout',
      myRole: 'Editor',
      aiCopyRequests,
      onAiCopy: () =>
        new Promise<Response>((resolve) => {
          resolveAiCopy = resolve
        }),
    })

    const user = userEvent.setup()
    const writeTextMock = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    const copyBtn = within(timeline).getByRole('button', { name: '일과 복사' })

    await user.click(copyBtn)
    await waitFor(() => {
      expect(aiCopyRequests).toHaveLength(1)
    })
    expect(aiCopyRequests[0]).toContain('preset=last_24h')
    expect(copyBtn).toBeDisabled()

    // Duplicate click while in flight should be ignored
    await user.click(copyBtn)
    expect(aiCopyRequests).toHaveLength(1)

    resolveAiCopy(
      jsonResponse({
        tracker_id: 200,
        preset: 'last_24h',
        start_at: '2026-12-16 11:00',
        end_at: '2026-12-17 11:00',
        markdown: '# 장현 운동 일과\n\n## 요약\n- 총 기록: 1건',
      }),
    )

    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith('# 장현 운동 일과\n\n## 요약\n- 총 기록: 1건')
    })
    const toastRegion = screen.getByRole('region', { name: '알림' })
    expect(within(toastRegion).getByRole('status')).toHaveTextContent(
      '최근 24시간 일과가 클립보드에 복사되었습니다.',
    )
    expect(copyBtn).toBeEnabled()
  })

  it('uses synchronous ClipboardItem Promise<Blob> with navigator.clipboard.write when supported', async () => {
    let resolveAiCopy!: (res: Response) => void
    mockFetchForTimelineCopy({
      category: 'babycare',
      myRole: 'Owner',
      onAiCopy: () =>
        new Promise<Response>((resolve) => {
          resolveAiCopy = resolve
        }),
    })

    const user = userEvent.setup()
    const originalClipboardItem = globalThis.ClipboardItem
    const originalWrite = navigator.clipboard.write

    class MockClipboardItem {
      readonly items: Record<string, Blob | Promise<Blob>>
      constructor(items: Record<string, Blob | Promise<Blob>>) {
        this.items = items
      }
    }
    let capturedBlobPromise: Promise<Blob> | null = null
    const writeMock = vi.fn(async (items: ClipboardItem[]) => {
      const first = items[0] as unknown as MockClipboardItem
      capturedBlobPromise = first.items['text/plain'] as Promise<Blob>
      await capturedBlobPromise
    })

    Object.defineProperty(globalThis, 'ClipboardItem', {
      configurable: true,
      writable: true,
      value: MockClipboardItem,
    })
    Object.defineProperty(navigator.clipboard, 'write', {
      configurable: true,
      writable: true,
      value: writeMock,
    })

    try {
      render(<App />)

      const timeline = await screen.findByTestId('entries-timeline')
      const copyBtn = within(timeline).getByRole('button', { name: '일과 복사' })

      await user.click(copyBtn)

      // clipboard.write must be invoked synchronously before the ai-copy fetch resolves
      expect(writeMock).toHaveBeenCalledTimes(1)
      expect(capturedBlobPromise).toBeInstanceOf(Promise)

      resolveAiCopy(
        jsonResponse({
          tracker_id: 200,
          preset: 'last_24h',
          start_at: '2026-12-16 11:00',
          end_at: '2026-12-17 11:00',
          markdown: '# 장현 육아 일과\n\n## 요약\n- 총 분유량: 160ml',
        }),
      )

      const resolvedBlob = await capturedBlobPromise!
      expect(resolvedBlob).toBeInstanceOf(Blob)
      expect(resolvedBlob.type).toBe('text/plain')
      expect(await resolvedBlob.text()).toBe('# 장현 육아 일과\n\n## 요약\n- 총 분유량: 160ml')

      await waitFor(() => {
        const toastRegion = screen.getByRole('region', { name: '알림' })
        expect(within(toastRegion).getByRole('status')).toHaveTextContent(
          '최근 24시간 일과가 클립보드에 복사되었습니다.',
        )
      })
    } finally {
      Object.defineProperty(globalThis, 'ClipboardItem', {
        configurable: true,
        writable: true,
        value: originalClipboardItem,
      })
      Object.defineProperty(navigator.clipboard, 'write', {
        configurable: true,
        writable: true,
        value: originalWrite,
      })
    }
  })

  it('shows alert toast and does not open modal when ai-copy API fails', async () => {
    mockFetchForTimelineCopy({
      category: 'workout',
      myRole: 'Editor',
      onAiCopy: () => jsonResponse({ detail: 'Internal Server Error' }, 500),
    })

    const user = userEvent.setup()
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByRole('button', { name: '일과 복사' }))

    await waitFor(() => {
      const toastRegion = screen.getByRole('region', { name: '알림' })
      expect(within(toastRegion).getByRole('alert')).toHaveTextContent(
        '일과를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.',
      )
    })
    expect(screen.queryByRole('dialog', { name: 'AI 상담용 일과 복사' })).not.toBeInTheDocument()
  })

  it('auto-opens modal with preloaded last_24h result and failure guidance when clipboard write fails', async () => {
    const aiCopyRequests: string[] = []
    mockFetchForTimelineCopy({
      category: 'diet',
      myRole: 'Viewer',
      aiCopyRequests,
      onAiCopy: () =>
        jsonResponse({
          tracker_id: 200,
          preset: 'last_24h',
          start_at: '2026-12-16 11:00',
          end_at: '2026-12-17 11:00',
          markdown: '# 장현 식단 일과\n\n## 요약\n- 총 기록: 2건',
        }),
    })

    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValueOnce(new Error('NotAllowedError'))
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByRole('button', { name: '일과 복사' }))

    const dialog = await screen.findByRole('dialog', { name: 'AI 상담용 일과 복사' })
    expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('# 장현 식단 일과')
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      '클립보드 복사에 실패했습니다. 아래 텍스트를 직접 선택해 복사해주세요.',
    )
    expect(aiCopyRequests).toHaveLength(1)
  })

  it('prevents wrapping under largeTextMode and preserves TodaySummaryCard AI 일과 복사 coexistence on babycare tracker', async () => {
    localStorage.setItem('familytime:large-text', 'true')
    mockFetchForTimelineCopy({ category: 'babycare', myRole: 'Owner' })

    const user = userEvent.setup()
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    const heading = within(timeline).getByRole('heading', { name: '타임라인' })
    const copyBtn = within(timeline).getByRole('button', { name: '일과 복사' })
    const periodBtn = within(timeline).getByRole('button', { name: '기간' })

    expect(heading.className).toContain('shrink-0')
    expect(heading.className).toContain('whitespace-nowrap')
    expect(copyBtn.className).toContain('shrink-0')
    expect(copyBtn.className).toContain('whitespace-nowrap')
    expect(periodBtn.className).toContain('shrink-0')
    expect(periodBtn.className).toContain('whitespace-nowrap')

    // Switch to 요약·통계 and verify TodaySummaryCard button still opens the modal
    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))
    const summaryCard = await screen.findByTestId('today-summary-card')
    await user.click(within(summaryCard).getByRole('button', { name: 'AI 일과 복사' }))
    expect(await screen.findByRole('dialog', { name: 'AI 상담용 일과 복사' })).toBeInTheDocument()
  })
})
