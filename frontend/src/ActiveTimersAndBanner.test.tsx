import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { EntryItem } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function setVisibilityState(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

const NINE_ACTIVITY_TYPES = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, display_order: 2, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 3, field_schema: null },
  { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, display_order: 4, field_schema: null },
  { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, display_order: 5, field_schema: null },
  { id: 6, tracker_id: null, category: 'babycare', code: 'medication', name: '투약', source_type: 'built-in', supports_timer: false, display_order: 6, field_schema: null },
  { id: 7, tracker_id: null, category: 'babycare', code: 'hospital', name: '병원', source_type: 'built-in', supports_timer: false, display_order: 7, field_schema: null },
  { id: 8, tracker_id: null, category: 'babycare', code: 'bath', name: '목욕', source_type: 'built-in', supports_timer: false, display_order: 8, field_schema: null },
  { id: 9, tracker_id: null, category: 'babycare', code: 'memo', name: '메모', source_type: 'built-in', supports_timer: false, display_order: 9, field_schema: null },
]

class MockEventSource {
  static instances: MockEventSource[] = []
  url: string
  listeners = new Map<string, Set<(ev: MessageEvent) => void>>()
  closed = false

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(type: string, cb: (ev: MessageEvent) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(cb)
  }

  removeEventListener(type: string, cb: (ev: MessageEvent) => void) {
    this.listeners.get(type)?.delete(cb)
  }

  emit(type: string, data: unknown) {
    const ev = new MessageEvent(type, { data: JSON.stringify(data) })
    for (const cb of this.listeners.get(type) ?? []) {
      cb(ev)
    }
  }

  close() {
    this.closed = true
  }
}

function handleBaseTrackerRoutes(url: string, method: string): Response | null {
  if (url === '/api/me') {
    return jsonResponse({ id: 2, email: 'mom@family.org', display_name: '엄마', is_system_admin: false })
  }
  if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
  if (url === '/api/subjects') {
    return jsonResponse([
      {
        id: 10,
        name: '장현',
        birth_date: '2026-06-15',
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
      subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: NINE_ACTIVITY_TYPES,
    })
  }
  if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
    return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
  }
  return null
}

describe('Active Timers, SSE sync, conflict handling, overdue correction, and elapsed banner', () => {
  beforeEach(() => {
    localStorage.clear()
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
  })

  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('handles 409/404 timer conflicts with toasts, SSE push, and visibilitychange/online resync', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    let activeTimers: EntryItem[] = []
    let entries: EntryItem[] = []
    let stopStatus: 200 | 409 | 404 = 200

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseTrackerRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') {
        return jsonResponse(entries)
      }
      if (url === '/api/trackers/100/timers' && method === 'GET') {
        return jsonResponse(activeTimers)
      }
      if (url === '/api/trackers/100/timers/start' && method === 'POST') {
        activeTimers = [
          {
            id: 50,
            tracker_id: 100,
            activity_type_id: 1,
            activity_type_code: 'sleep',
            activity_type_name: '수면',
            started_at: new Date('2026-12-17T11:40:00').toISOString(),
            ended_at: null,
            memo: null,
            details: { sleep_type: '낮잠' },
            created_by: 1,
            created_by_name: '아빠',
            updated_by: 1,
            updated_by_name: '아빠',
            deleted_at: null,
            deleted_by: null,
            deleted_by_name: null,
            created_at: new Date('2026-12-17T11:40:00').toISOString(),
            updated_at: new Date('2026-12-17T11:40:00').toISOString(),
          },
        ]
        return jsonResponse(
          {
            detail: {
              code: 'ACTIVE_TIMER_CONFLICT',
              message: '이미 아빠님이 수면 타이머를 진행 중입니다',
              entry_id: 50,
              started_at: activeTimers[0].started_at,
              display_name: '아빠',
              activity_type_name: '수면',
            },
          },
          409,
        )
      }
      if (url === '/api/trackers/100/timers/50/stop' && method === 'POST') {
        if (stopStatus === 409) {
          activeTimers = []
          return jsonResponse(
            { detail: { code: 'TIMER_ALREADY_ENDED', message: '이미 종료된 기록입니다' } },
            409,
          )
        }
        return jsonResponse(activeTimers[0], 200)
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const quickBar = await screen.findByTestId('quick-action-bar')
    expect(MockEventSource.instances[0]?.url).toBe('/api/trackers/100/events')

    // Try starting sleep timer directly -> 409 conflict toast + auto sync shows 아빠's timer
    await user.click(within(quickBar).getByRole('button', { name: /수면/ }))

    expect(await screen.findByText(/이미 아빠님이 수면 타이머를 진행 중입니다/)).toBeInTheDocument()
    const timerBanner = await screen.findByTestId('active-timer-50')
    expect(timerBanner).toHaveTextContent('아빠')

    // Re-clicking active sleep in quick bar opens ActiveTimerSheet directly instead of POST timers/start
    await user.click(within(quickBar).getByRole('button', { name: /수면/ }))
    const reclickSheet = await screen.findByRole('dialog', { name: '수면 타이머 보정' })
    await user.click(within(reclickSheet).getByRole('button', { name: '닫기' }))

    // Duplicate stop (409) -> toast + snapshot resync removes banner
    stopStatus = 409
    await user.click(within(timerBanner).getByRole('button', { name: '종료' }))
    expect(await screen.findByText(/이미 종료된 기록입니다/)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByTestId('active-timer-50')).not.toBeInTheDocument()
    })

    // SSE push brings in a new active timer
    activeTimers = [
      {
        id: 51,
        tracker_id: 100,
        activity_type_id: 2,
        activity_type_code: 'breastfeeding',
        activity_type_name: '모유수유',
        started_at: new Date('2026-12-17T11:55:00').toISOString(),
        ended_at: null,
        memo: null,
        details: { side: '좌' },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T11:55:00').toISOString(),
        updated_at: new Date('2026-12-17T11:55:00').toISOString(),
      },
    ]
    act(() => {
      MockEventSource.instances[0].emit('tracker_updated', { tracker_id: 100, reason: 'timer_started' })
    })
    expect(await screen.findByTestId('active-timer-51')).toBeInTheDocument()

    // visibilitychange & online trigger snapshot resync
    activeTimers = []
    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => {
      expect(screen.queryByTestId('active-timer-51')).not.toBeInTheDocument()
    })
  })

  it('flags overdue timers without auto-stopping and opens end-time correction / cancel sheet', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T20:00:00'))

    const sleepStart = new Date('2026-12-17T05:00:00') // 15h ago (> 14h threshold)
    const bfStart = new Date('2026-12-17T17:30:00') // 2.5h ago (> 2h threshold)
    let activeTimers: EntryItem[] = [
      {
        id: 61,
        tracker_id: 100,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: sleepStart.toISOString(),
        ended_at: null,
        memo: null,
        details: { sleep_type: '낮잠' },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: sleepStart.toISOString(),
        updated_at: sleepStart.toISOString(),
      },
      {
        id: 62,
        tracker_id: 100,
        activity_type_code: 'breastfeeding',
        activity_type_id: 2,
        activity_type_name: '모유수유',
        started_at: bfStart.toISOString(),
        ended_at: null,
        memo: null,
        details: { side: '좌' },
        created_by: 2,
        created_by_name: '엄마',
        updated_by: 2,
        updated_by_name: '엄마',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: bfStart.toISOString(),
        updated_at: bfStart.toISOString(),
      },
    ]

    let stoppedPayload: Record<string, unknown> | null = null
    let cancelledId: number | null = null

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseTrackerRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse(activeTimers)
      if (url === '/api/trackers/100/timers/61/stop' && method === 'POST') {
        stoppedPayload = JSON.parse(String(init?.body)) as Record<string, unknown>
        activeTimers = activeTimers.filter((t) => t.id !== 61)
        return jsonResponse({ ...activeTimers[0], id: 61, ended_at: stoppedPayload.ended_at }, 200)
      }
      if (url === '/api/trackers/100/timers/62' && method === 'DELETE') {
        cancelledId = 62
        activeTimers = activeTimers.filter((t) => t.id !== 62)
        return jsonResponse({ id: 62, deleted_at: new Date().toISOString() }, 200)
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const sleepBanner = await screen.findByTestId('active-timer-61')
    const bfBanner = await screen.findByTestId('active-timer-62')
    expect(sleepBanner).toHaveAttribute('data-overdue', 'true')
    expect(sleepBanner).toHaveTextContent('종료를 잊으셨나요?')
    expect(bfBanner).toHaveAttribute('data-overdue', 'true')
    expect(bfBanner).toHaveTextContent('종료를 잊으셨나요?')

    // Tapping [종료] on overdue sleep timer opens correction sheet instead of auto-stopping
    await user.click(within(sleepBanner).getByRole('button', { name: '종료' }))
    expect(stoppedPayload).toBeNull()

    const sleepSheet = screen.getByRole('dialog', { name: /수면 타이머 보정/ })
    const endedInput = within(sleepSheet).getByLabelText(/종료 시각/)
    await user.clear(endedInput)
    await user.type(endedInput, '2026-12-17T06:30')
    await user.click(within(sleepSheet).getByRole('button', { name: '보정 후 종료' }))

    await waitFor(() => {
      expect(stoppedPayload).not.toBeNull()
    })
    expect(stoppedPayload!.ended_at).toBe(new Date('2026-12-17T06:30').toISOString())

    // Tapping banner body on bf timer opens sheet and allows cancelling timer
    await user.click(within(bfBanner).getByRole('button', { name: /모유수유/ }))
    const bfSheet = screen.getByRole('dialog', { name: /모유수유 타이머 보정/ })
    expect(bfSheet.tagName).toBe('DIALOG')
    expect(bfSheet).not.toHaveAttribute('role')
    expect(bfSheet).not.toHaveAttribute('aria-modal')
    expect(bfSheet).toHaveAttribute('aria-labelledby')
    expect(bfSheet).toHaveAttribute('closedby', 'any')
    await user.click(within(bfSheet).getByRole('button', { name: '타이머 취소' }))

    await waitFor(() => {
      expect(cancelledId).toBe(62)
    })
  })

  it('displays customizable elapsed summary banner with unified meal, sleep, and diaper cards without truncation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T14:00:00'))

    const entries: EntryItem[] = [
      {
        id: 71,
        tracker_id: 100,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: new Date('2026-12-17T12:30:00').toISOString(), // 1시간 30분 전
        ended_at: new Date('2026-12-17T12:30:00').toISOString(),
        memo: null,
        details: { amount_ml: 160 },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T12:30:00').toISOString(),
        updated_at: new Date('2026-12-17T12:30:00').toISOString(),
      },
      {
        id: 72,
        tracker_id: 100,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: new Date('2026-12-17T10:00:00').toISOString(),
        ended_at: new Date('2026-12-17T11:30:00').toISOString(), // 2시간 30분 전
        memo: null,
        details: { sleep_type: '낮잠' },
        created_by: 2,
        created_by_name: '엄마',
        updated_by: 2,
        updated_by_name: '엄마',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T10:00:00').toISOString(),
        updated_at: new Date('2026-12-17T11:30:00').toISOString(),
      },
      {
        id: 73,
        tracker_id: 100,
        activity_type_id: 5,
        activity_type_code: 'diaper',
        activity_type_name: '기저귀',
        started_at: new Date('2026-12-17T13:15:00').toISOString(), // 45분 전
        ended_at: new Date('2026-12-17T13:15:00').toISOString(),
        memo: null,
        details: { diaper_type: '소변' },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T13:15:00').toISOString(),
        updated_at: new Date('2026-12-17T13:15:00').toISOString(),
      },
      {
        id: 74,
        tracker_id: 100,
        activity_type_id: 8,
        activity_type_code: 'bath',
        activity_type_name: '목욕',
        started_at: new Date('2026-12-17T09:00:00').toISOString(), // 5시간 전
        ended_at: new Date('2026-12-17T09:00:00').toISOString(),
        memo: null,
        details: {},
        created_by: 2,
        created_by_name: '엄마',
        updated_by: 2,
        updated_by_name: '엄마',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T09:00:00').toISOString(),
        updated_at: new Date('2026-12-17T09:00:00').toISOString(),
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseTrackerRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const banner = await screen.findByTestId('elapsed-summary-banner')
    // Compact pill strip without outer card border/box
    expect(banner.className).not.toContain('border')
    expect(banner.className).not.toContain('shadow-sm')

    const mealLabel = within(banner).getByText('마지막 식사')
    expect(mealLabel).toBeInTheDocument()
    expect(await within(banner).findByText('1시간 30분 전')).toBeInTheDocument()
    expect(mealLabel.closest('[data-testid="elapsed-pill"]')?.className).toContain('rounded-full')
    expect(within(banner).getByText('마지막 수면')).toBeInTheDocument()
    expect(within(banner).getByText('2시간 30분 전')).toBeInTheDocument()
    expect(within(banner).getByText('마지막 기저귀')).toBeInTheDocument()
    expect(within(banner).getByText('45분 전')).toBeInTheDocument()

    // Ensure labels do not use truncate class
    expect(mealLabel.className).not.toContain('truncate')

    // Customize banner via trailing icon button: uncheck 마지막 기저귀, check 목욕
    await user.click(within(banner).getByRole('button', { name: '경과 요약 항목 설정' }))
    const customDialog = screen.getByRole('dialog', { name: /경과 요약 항목 설정/ })
    expect(customDialog.tagName).toBe('DIALOG')
    expect(customDialog).not.toHaveAttribute('role')
    expect(customDialog).not.toHaveAttribute('aria-modal')
    expect(customDialog).toHaveAttribute('aria-labelledby')
    await user.click(within(customDialog).getByLabelText('마지막 기저귀'))
    await user.click(within(customDialog).getByLabelText('마지막 목욕'))
    await user.click(within(customDialog).getByRole('button', { name: '저장' }))

    expect(within(banner).queryByText('마지막 기저귀')).not.toBeInTheDocument()
    expect(within(banner).getByText('마지막 목욕')).toBeInTheDocument()
    expect(within(banner).getByText('5시간 전')).toBeInTheDocument()

    // Minimum 1 item must remain selected
    await user.click(within(banner).getByRole('button', { name: '경과 요약 항목 설정' }))
    const minDialog = screen.getByRole('dialog', { name: /경과 요약 항목 설정/ })
    await user.click(within(minDialog).getByLabelText('마지막 식사'))
    await user.click(within(minDialog).getByLabelText('마지막 수면'))
    const lastCheckbox = within(minDialog).getByLabelText('마지막 목욕') as HTMLInputElement
    expect(lastCheckbox).toBeChecked()
    await user.click(lastCheckbox)
    expect(lastCheckbox).toBeChecked()
    await user.click(within(minDialog).getByRole('button', { name: '취소' }))
  })

  it('pauses Active Timer 1s interval when hidden and immediately resyncs + resumes on visible', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:10'))

    const activeTimers: EntryItem[] = [
      {
        id: 71,
        tracker_id: 100,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: new Date('2026-12-17T12:00:00').toISOString(),
        ended_at: null,
        memo: null,
        details: { sleep_type: '낮잠' },
        created_by: 2,
        created_by_name: '엄마',
        updated_by: 2,
        updated_by_name: '엄마',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T12:00:00').toISOString(),
        updated_at: new Date('2026-12-17T12:00:00').toISOString(),
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseTrackerRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse(activeTimers)
      return jsonResponse({}, 404)
    })

    render(<App />)

    const timerBanner = await screen.findByTestId('active-timer-71')
    expect(within(timerBanner).getByText('00:10')).toBeInTheDocument()

    // Flush pending effects so 1s interval is registered before advancing
    await act(async () => {})

    // Normal 1s tick while visible
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(within(timerBanner).getByText('00:11')).toBeInTheDocument()

    // Switch to hidden: interval should pause (no ticks while hidden)
    act(() => {
      setVisibilityState('hidden')
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(within(timerBanner).getByText('00:11')).toBeInTheDocument()

    // Switch back to visible: immediately resyncs Date.now() to 00:00:16, then resumes 1s interval
    act(() => {
      setVisibilityState('visible')
    })
    expect(within(timerBanner).getByText('00:16')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(within(timerBanner).getByText('00:17')).toBeInTheDocument()
  })

  it('pauses ElapsedSummaryBanner 60s interval when hidden and immediately resyncs + resumes on visible', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:10:00'))

    const entries: EntryItem[] = [
      {
        id: 81,
        tracker_id: 100,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: new Date('2026-12-17T11:30:00').toISOString(),
        ended_at: new Date('2026-12-17T12:00:00').toISOString(), // 10분 전
        memo: null,
        details: { sleep_type: '낮잠' },
        created_by: 2,
        created_by_name: '엄마',
        updated_by: 2,
        updated_by_name: '엄마',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T11:30:00').toISOString(),
        updated_at: new Date('2026-12-17T12:00:00').toISOString(),
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseTrackerRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      return jsonResponse({}, 404)
    })

    render(<App />)

    const banner = await screen.findByTestId('elapsed-summary-banner')
    expect(await within(banner).findByText('10분 전')).toBeInTheDocument()

    await act(async () => {})

    // Normal 60s tick while visible
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(within(banner).getByText('11분 전')).toBeInTheDocument()

    // Switch to hidden: 60s interval pauses
    act(() => {
      setVisibilityState('hidden')
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20 * 60_000)
    })
    expect(within(banner).getByText('11분 전')).toBeInTheDocument()

    // Switch back to visible: immediately resyncs Date.now() to 31분 전, then resumes 60s interval
    act(() => {
      setVisibilityState('visible')
    })
    expect(within(banner).getByText('31분 전')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(within(banner).getByText('32분 전')).toBeInTheDocument()
  })

  it('opens ActiveTimerSheet for ongoing timer row in timeline and EntryDetailModal for completed entry row', async () => {
    const ongoingSleep: EntryItem = {
      id: 701,
      tracker_id: 100,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-17T10:00:00Z',
      ended_at: null,
      memo: null,
      details: { sleep_type: '낮잠' },
      created_by: 1,
      created_by_name: '아빠',
      updated_by: 1,
      updated_by_name: '아빠',
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-17T10:00:00Z',
      updated_at: '2026-12-17T10:00:00Z',
    }
    const completedSleep: EntryItem = {
      ...ongoingSleep,
      id: 702,
      started_at: '2026-12-17T06:00:00Z',
      ended_at: '2026-12-17T08:00:00Z',
      details: { sleep_type: '밤잠' },
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseTrackerRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') {
        return jsonResponse([ongoingSleep, completedSleep])
      }
      if (url === '/api/trackers/100/timers' && method === 'GET') {
        return jsonResponse([ongoingSleep])
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByTestId('entry-row-701'))
    const timerSheet = await screen.findByRole('dialog', { name: '수면 타이머 보정' })
    await user.click(within(timerSheet).getByRole('button', { name: '닫기' }))

    await user.click(within(timeline).getByTestId('entry-row-702'))
    const detailModal = await screen.findByRole('dialog', { name: '수면 상세' })
    await user.click(within(detailModal).getAllByRole('button', { name: '닫기' })[0])
  })
})
