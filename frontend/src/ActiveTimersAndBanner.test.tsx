import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import { TransportError } from './transport/trackerTransport'
import type {
  ActivityTypeItem,
  EntryItem,
  MemberProfile,
  TrackerDetail,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

function setVisibilityState(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

const NINE_ACTIVITY_TYPES: ActivityTypeItem[] = [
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

function makeEntry(overrides: Partial<EntryItem> = {}): EntryItem {
  return {
    id: 1,
    tracker_id: 100,
    activity_type_id: 3,
    activity_type_code: 'formula',
    activity_type_name: '분유',
    started_at: new Date('2026-12-17T14:00:00').toISOString(),
    ended_at: new Date('2026-12-17T14:00:00').toISOString(),
    memo: null,
    details: { amount_ml: 140 },
    created_by: 1,
    created_by_name: '아빠',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: new Date('2026-12-17T14:00:00').toISOString(),
    updated_at: new Date('2026-12-17T14:00:00').toISOString(),
    ...overrides,
  }
}

function makeSeed(entries: EntryItem[] = []) {
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      category: 'babycare',
      name: '장현 육아',
      birth_date: '2026-06-15',
      my_role: 'Editor',
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: NINE_ACTIVITY_TYPES,
    },
  ]
  return { trackers, entries }
}

describe('Active Timers, SSE sync, conflict handling, overdue correction, and elapsed banner', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('handles 409/404 timer conflicts with toasts, SSE push, and visibilitychange/online resync', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00'))

    const transport = createInMemoryTrackerTransport(makeSeed())
    const subscribeSpy = vi.spyOn(transport, 'subscribeTrackerEvents')
    const origStartTimer = transport.startTimer.bind(transport)
    const origCancelTimer = transport.cancelTimer.bind(transport)

    let conflictTimerId = 0
    vi.spyOn(transport, 'startTimer').mockImplementationOnce(async (trackerId, payload) => {
      const created = await origStartTimer(trackerId, {
        ...payload,
        started_at: new Date('2026-12-17T11:40:00').toISOString(),
      })
      conflictTimerId = created.id
      throw new TransportError('이미 아빠님이 수면 타이머를 진행 중입니다', 409)
    })

    vi.spyOn(transport, 'stopTimer').mockImplementationOnce(async (trackerId, timerId) => {
      await origCancelTimer(trackerId, timerId)
      throw new TransportError('이미 종료된 기록입니다', 409)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('quick-action-bar')
    expect(subscribeSpy).toHaveBeenCalledWith(
      100,
      expect.any(Function),
      expect.objectContaining({ onReconnect: expect.any(Function) }),
    )

    // Try starting sleep timer directly -> 409 conflict toast + auto sync shows timer
    await user.click(within(quickBar).getByRole('button', { name: /수면/ }))

    expect(await screen.findByText(/이미 아빠님이 수면 타이머를 진행 중입니다/)).toBeInTheDocument()
    const timerBanner = await screen.findByTestId(`active-timer-${conflictTimerId}`)
    expect(timerBanner).toBeInTheDocument()

    // Re-clicking active sleep in quick bar opens ActiveTimerSheet directly instead of startTimer
    await user.click(within(quickBar).getByRole('button', { name: /수면/ }))
    const reclickSheet = await screen.findByRole('dialog', { name: '수면 타이머 보정' })
    await user.click(within(reclickSheet).getByRole('button', { name: '닫기' }))

    // Duplicate stop (409) -> toast + snapshot resync removes banner
    await user.click(within(timerBanner).getByRole('button', { name: '종료' }))
    expect(await screen.findByText(/이미 종료된 기록입니다/)).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByTestId(`active-timer-${conflictTimerId}`)).not.toBeInTheDocument()
    })

    // SSE push brings in a new active timer
    const bfTimer = await origStartTimer(100, {
      activity_type_id: 2,
      started_at: new Date('2026-12-17T11:55:00').toISOString(),
      memo: null,
      details: { side: '좌' },
    })
    act(() => {
      transport.emitEvent(100, 'tracker_updated')
    })
    expect(await screen.findByTestId(`active-timer-${bfTimer.id}`)).toBeInTheDocument()

    // visibilitychange & online trigger snapshot resync
    await origCancelTimer(100, bfTimer.id)
    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => {
      expect(screen.queryByTestId(`active-timer-${bfTimer.id}`)).not.toBeInTheDocument()
    })
  })

  it('flags overdue timers without auto-stopping and opens end-time correction / cancel sheet', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T20:00:00'))

    const sleepStart = new Date('2026-12-17T05:00:00') // 15h ago (> 14h threshold)
    const bfStart = new Date('2026-12-17T17:30:00') // 2.5h ago (> 2h threshold)
    const transport = createInMemoryTrackerTransport(
      makeSeed([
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
      ]),
    )

    let stoppedPayload: Record<string, unknown> | null = null
    let cancelledId: number | null = null
    const origStopTimer = transport.stopTimer.bind(transport)
    const origCancelTimer = transport.cancelTimer.bind(transport)

    vi.spyOn(transport, 'stopTimer').mockImplementation(async (trackerId, timerId, payload) => {
      stoppedPayload = (payload ?? {}) as Record<string, unknown>
      return origStopTimer(trackerId, timerId, payload)
    })
    vi.spyOn(transport, 'cancelTimer').mockImplementation(async (trackerId, timerId) => {
      cancelledId = timerId
      return origCancelTimer(trackerId, timerId)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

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
    const endedInput = within(sleepSheet).getByLabelText('종료 시각 (선택)')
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

    const transport = createInMemoryTrackerTransport(
      makeSeed([
        {
          id: 71,
          tracker_id: 100,
          activity_type_id: 3,
          activity_type_code: 'formula',
          activity_type_name: '분유',
          started_at: new Date('2026-12-17T12:30:00').toISOString(),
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
          ended_at: new Date('2026-12-17T11:30:00').toISOString(),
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
          started_at: new Date('2026-12-17T13:15:00').toISOString(),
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
          started_at: new Date('2026-12-17T09:00:00').toISOString(),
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
      ]),
    )

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const banner = await screen.findByTestId('elapsed-summary-banner')
    expect(banner.className).not.toContain('border')
    expect(banner.className).not.toContain('shadow-sm')

    const mealLabel = within(banner).getByText('마지막 식사')
    expect(mealLabel).toBeInTheDocument()
    expect(await within(banner).findByText('1시간 30분 전')).toBeInTheDocument()
    const mealMetric = mealLabel.closest('[data-testid="elapsed-pill"]')
    expect(mealMetric?.className).toContain('shrink-0')
    expect(mealMetric?.className).not.toContain('min-w-0')
    expect(mealMetric?.className).not.toContain('rounded-full')
    expect(mealMetric?.className).not.toContain('border')
    expect(mealMetric?.className).not.toContain('shadow-2xs')
    expect(mealMetric?.parentElement?.className).toContain('divide-x')
    expect(within(banner).getByText('마지막 수면')).toBeInTheDocument()
    expect(within(banner).getByText('2시간 30분 전')).toBeInTheDocument()
    expect(within(banner).getByText('마지막 기저귀')).toBeInTheDocument()
    expect(within(banner).getByText('45분 전')).toBeInTheDocument()

    expect(mealLabel.className).not.toContain('truncate')

    // Customize banner via trailing icon button: uncheck 마지막 기저귀, check 목욕
    const configBtn = within(banner).getByRole('button', { name: '경과 요약 항목 설정' })
    expect(configBtn).toHaveClass('ft-touch-target')
    expect(configBtn.className).not.toContain('rounded-full')
    expect(configBtn.className).not.toContain('border')
    await user.click(configBtn)
    const customDialog = screen.getByRole('dialog', { name: /경과 요약 항목 설정/ })
    expect(customDialog.tagName).toBe('DIALOG')
    expect(customDialog).not.toHaveAttribute('role')
    expect(customDialog).not.toHaveAttribute('aria-modal')
    expect(customDialog).toHaveAttribute('aria-labelledby')
    await user.click(within(customDialog).getByLabelText('마지막 기저귀'))
    await user.click(within(customDialog).getByLabelText('마지막 목욕'))
    await user.click(within(customDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /경과 요약 항목 설정/ })).not.toBeInTheDocument()
    })
    expect(within(banner).queryByText('마지막 기저귀')).not.toBeInTheDocument()
    expect(within(banner).getByText('마지막 목욕')).toBeInTheDocument()
    expect(within(banner).getByText('5시간 전')).toBeInTheDocument()

    // B-plan allows unchecking all items in draft before saving/cancelling
    await user.click(within(banner).getByRole('button', { name: '경과 요약 항목 설정' }))
    const minDialog = await screen.findByRole('dialog', { name: /경과 요약 항목 설정/ })
    await user.click(within(minDialog).getByLabelText('마지막 식사'))
    await user.click(within(minDialog).getByLabelText('마지막 수면'))
    const lastCheckbox = within(minDialog).getByLabelText('마지막 목욕') as HTMLInputElement
    expect(lastCheckbox).toBeChecked()
    await user.click(lastCheckbox)
    expect(lastCheckbox).not.toBeChecked()
    await user.click(within(minDialog).getByRole('button', { name: '취소' }))
  })

  it('pauses Active Timer 1s interval when hidden and immediately resyncs + resumes on visible', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:10'))

    const transport = createInMemoryTrackerTransport(
      makeSeed([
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
      ]),
    )

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const timerBanner = await screen.findByTestId('active-timer-71')
    expect(within(timerBanner).getByText('0분 10초')).toBeInTheDocument()

    await act(async () => {})

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(within(timerBanner).getByText('0분 11초')).toBeInTheDocument()

    act(() => {
      setVisibilityState('hidden')
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000)
    })
    expect(within(timerBanner).getByText('0분 11초')).toBeInTheDocument()

    act(() => {
      setVisibilityState('visible')
    })
    expect(within(timerBanner).getByText('0분 16초')).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(within(timerBanner).getByText('0분 17초')).toBeInTheDocument()
  })

  it('pauses ElapsedSummaryBanner 60s interval when hidden and immediately resyncs + resumes on visible', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:10:00'))

    const transport = createInMemoryTrackerTransport(
      makeSeed([
        {
          id: 81,
          tracker_id: 100,
          activity_type_id: 1,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: new Date('2026-12-17T11:30:00').toISOString(),
          ended_at: new Date('2026-12-17T12:00:00').toISOString(),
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
      ]),
    )

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const banner = await screen.findByTestId('elapsed-summary-banner')
    expect(await within(banner).findByText('10분 전')).toBeInTheDocument()

    await act(async () => {})

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000)
    })
    expect(within(banner).getByText('11분 전')).toBeInTheDocument()

    act(() => {
      setVisibilityState('hidden')
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20 * 60_000)
    })
    expect(within(banner).getByText('11분 전')).toBeInTheDocument()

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

    const transport = createInMemoryTrackerTransport(makeSeed([ongoingSleep, completedSleep]))
    const user = userEvent.setup()
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByTestId('entry-row-701'))
    const timerSheet = await screen.findByRole('dialog', { name: '수면 타이머 보정' })
    await user.click(within(timerSheet).getByRole('button', { name: '닫기' }))

    await user.click(within(timeline).getByTestId('entry-row-702'))
    const detailModal = await screen.findByRole('dialog', { name: '수면 상세' })
    await user.click(within(detailModal).getAllByRole('button', { name: '닫기' })[0])
  })

  it('optimistically updates QuickActionBar, ActiveTimerBanner, and EntryTimeline on start/stop/non-timer clicks with pending protection and rollback', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const origCreateEntry = transport.createEntry.bind(transport)
    const origStartTimer = transport.startTimer.bind(transport)
    const origStopTimer = transport.stopTimer.bind(transport)

    let resolveCreate!: (entry: EntryItem) => void
    let resolveStart!: (entry: EntryItem) => void
    let rejectStop!: (err: unknown) => void

    vi.spyOn(transport, 'createEntry').mockImplementationOnce(
      (trackerId, payload) =>
        new Promise<EntryItem>((resolve) => {
          resolveCreate = async () => resolve(await origCreateEntry(trackerId, payload))
        }),
    )
    vi.spyOn(transport, 'startTimer').mockImplementationOnce(
      (trackerId, payload) =>
        new Promise<EntryItem>((resolve) => {
          resolveStart = async () => resolve(await origStartTimer(trackerId, payload))
        }),
    )

    const user = userEvent.setup()
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('quick-action-bar')
    const sleepBtn = within(quickBar).getByRole('button', { name: /수면/ })
    const bfBtn = within(quickBar).getByRole('button', { name: /모유수유/ })
    const formulaBtn = within(quickBar).getByRole('button', { name: /분유/ })

    // 1. Start sleep timer -> banner & timeline update immediately, only sleepBtn disabled
    await user.click(sleepBtn)
    expect(sleepBtn).toBeDisabled()
    expect(bfBtn).not.toBeDisabled()
    expect(formulaBtn).not.toBeDisabled()

    const bannerSection = screen.getByTestId('active-timers-section')
    const pendingBanner = bannerSection.querySelector('[data-pending="true"]')
    expect(pendingBanner).not.toBeNull()
    for (const btn of within(pendingBanner as HTMLElement).getAllByRole('button')) {
      expect(btn).toBeDisabled()
    }

    // 2. Click non-timer formula concurrently while sleep start is still pending
    await user.click(formulaBtn)
    expect(formulaBtn).not.toBeDisabled()
    const timeline = screen.getByTestId('entries-timeline')
    expect(timeline.querySelectorAll('[data-pending="true"]')).toHaveLength(2)

    // 3. Resolve both -> pending protection clears
    await act(async () => {
      resolveStart({} as EntryItem)
      resolveCreate({} as EntryItem)
    })
    await waitFor(() => {
      expect(sleepBtn).not.toBeDisabled()
      expect(timeline.querySelectorAll('[data-pending="true"]')).toHaveLength(0)
    })

    // 4. Stop timer optimistically removes banner, and rolls back on failure
    vi.spyOn(transport, 'stopTimer').mockImplementationOnce(
      () =>
        new Promise<EntryItem>((_, reject) => {
          rejectStop = reject
        }),
    )
    const activeBanner = screen.getByTestId('active-timers-section')
    await user.click(within(activeBanner).getByRole('button', { name: '종료' }))
    expect(screen.queryByTestId('active-timers-section')).not.toBeInTheDocument()

    await act(async () => {
      rejectStop(new TransportError('종료 실패', 500))
    })
    expect(await screen.findByText('종료 실패')).toBeInTheDocument()
    expect(screen.getByTestId('active-timers-section')).toBeInTheDocument()

    // Ensure origStopTimer works normally
    const stopRes = await origStopTimer(100, (await transport.listTimers(100))[0].id, {})
    expect(stopRes.ended_at).not.toBeNull()
  })

  it('closes modal after single save response, preserves inline error on 422/409, and performs 0ms optimistic delete and undo with rollback', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T15:00:00'))

    const transport = createInMemoryTrackerTransport(
      makeSeed([
        makeEntry({ id: 801 }),
        makeEntry({
          id: 802,
          activity_type_id: 1,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: new Date('2026-12-17T14:30:00').toISOString(),
          ended_at: null,
          details: { sleep_type: '낮잠' },
          created_at: new Date('2026-12-17T14:30:00').toISOString(),
          updated_at: new Date('2026-12-17T14:30:00').toISOString(),
        }),
      ]),
    )

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const timeline = await screen.findByTestId('entries-timeline')
    expect(within(timeline).getByText(/140ml/)).toBeInTheDocument()

    getTrackerSpy.mockClear()
    listEntriesSpy.mockClear()

    // 1. EntryDetailModal: 422 keeps modal open with inline error, then valid save closes after 1 response without 8-API refresh
    await user.click(within(timeline).getByText(/140ml/))
    const detailDialog = await screen.findByRole('dialog', { name: '분유 상세' })
    const amountInput = within(detailDialog).getByLabelText('수유량 (ml, 선택)')
    await user.clear(amountInput)
    await user.type(amountInput, '180')

    transport.failNext('updateEntry', new TransportError('수유량 형식이 올바르지 않습니다.', 422))
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))
    expect(await within(detailDialog).findByText('수유량 형식이 올바르지 않습니다.')).toBeInTheDocument()
    expect(amountInput).toHaveValue(180)

    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '분유 상세' })).not.toBeInTheDocument()
    })
    expect(within(timeline).getByText(/180ml/)).toBeInTheDocument()
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()

    // 2. EntryDetailModal: 0ms optimistic delete + undo restore
    await user.click(within(timeline).getByText(/180ml/))
    const deleteDialog = await screen.findByRole('dialog', { name: '분유 상세' })
    let resolveDelete!: () => void
    const origDelete = transport.deleteEntry.bind(transport)
    vi.spyOn(transport, 'deleteEntry').mockImplementationOnce(
      (trackerId, entryId) =>
        new Promise<void>((resolve) => {
          resolveDelete = async () => {
            await origDelete(trackerId, entryId)
            resolve()
          }
        }),
    )

    await user.click(within(deleteDialog).getByRole('button', { name: '삭제' }))
    await user.click(within(screen.getByRole('dialog', { name: '기록을 삭제할까요?' })).getByRole('button', { name: '삭제 확인' }))

    expect(screen.queryByRole('dialog', { name: '분유 상세' })).not.toBeInTheDocument()
    expect(within(timeline).queryByText(/180ml/)).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: '실행 취소' })).toBeInTheDocument()

    await act(async () => {
      resolveDelete()
    })

    await user.click(screen.getByRole('button', { name: '실행 취소' }))
    expect(await within(timeline).findByText(/180ml/)).toBeInTheDocument()

    // 3. ActiveTimerSheet: 409 conflict keeps sheet open with inline error
    const timerBanner = screen.getByTestId('active-timer-802')
    await user.click(within(timerBanner).getByRole('button', { name: /수면/ }))
    const timerSheet = await screen.findByRole('dialog', { name: '수면 타이머 보정' })
    transport.failNext('stopTimer', new TransportError('이미 종료된 타이머입니다.', 409))
    await user.click(within(timerSheet).getByRole('button', { name: '보정 후 종료' }))
    expect(await within(timerSheet).findByText('이미 종료된 타이머입니다.')).toBeInTheDocument()
  })

  it('automatically loads older entries via IntersectionObserver sentinel and recovers via retry button', async () => {
    let observerCallback: IntersectionObserverCallback | null = null
    const originalIO = globalThis.IntersectionObserver
    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null
      readonly rootMargin = ''
      readonly scrollMargin = ''
      readonly thresholds = []
      constructor(cb: IntersectionObserverCallback) {
        observerCallback = cb
      }
      observe = vi.fn()
      unobserve = vi.fn()
      disconnect = vi.fn()
      takeRecords = () => []
    }
    globalThis.IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver

    try {
      const baseMs = Date.parse('2026-12-17T00:00:00Z')
      const seededEntries: EntryItem[] = Array.from({ length: 60 }, (_, idx) => ({
        id: 1000 + idx,
        tracker_id: 100,
        activity_type_id: 2,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: new Date(baseMs + idx * 60_000).toISOString(),
        ended_at: new Date(baseMs + idx * 60_000).toISOString(),
        memo: null,
        details: { amount_ml: 100 + idx },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date(baseMs + idx * 60_000).toISOString(),
        updated_at: new Date(baseMs + idx * 60_000).toISOString(),
      }))

      const transport = createInMemoryTrackerTransport(makeSeed(seededEntries))
      const user = userEvent.setup()

      render(
        <TrackerShell
          member={MEMBER}
          isAdminRoute={false}
          onLogout={vi.fn(async () => {})}
          transport={transport}
        />,
      )

      const timeline = await screen.findByTestId('entries-timeline')
      expect(within(timeline).getAllByTestId(/^entry-row-/)).toHaveLength(50)
      const sentinel = within(timeline).getByTestId('timeline-load-more-sentinel')

      // Trigger loadMore failure first
      transport.failNext('listEntries', new TransportError('이전 기록 로드 실패', 500))
      await act(async () => {
        observerCallback?.(
          [{ isIntersecting: true, target: sentinel } as unknown as IntersectionObserverEntry],
          {} as IntersectionObserver,
        )
      })

      expect(await within(timeline).findByText('이전 기록 로드 실패')).toBeInTheDocument()
      const retryBtn = within(timeline).getByRole('button', { name: '다시 시도' })
      await user.click(retryBtn)

      await waitFor(() => {
        expect(within(timeline).getAllByTestId(/^entry-row-/)).toHaveLength(60)
      })
      expect(within(timeline).queryByTestId('timeline-load-more-sentinel')).not.toBeInTheDocument()
    } finally {
      globalThis.IntersectionObserver = originalIO
    }
  })

  it('uses server elapsed_summary_keys instead of localStorage, hides banner on [], and resets to null via 기본값 복원', async () => {
    localStorage.setItem('familytime:elapsed-banner:100', JSON.stringify(['bath']))
    const seed = makeSeed()
    seed.trackers[0].elapsed_summary_keys = ['__meal__', 'bath']
    const transport = createInMemoryTrackerTransport(seed)
    const user = userEvent.setup()

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const banner = await screen.findByTestId('elapsed-summary-banner')
    expect(within(banner).getByText('마지막 식사')).toBeInTheDocument()
    expect(within(banner).getByText('마지막 목욕')).toBeInTheDocument()
    expect(within(banner).queryByText('마지막 수면')).not.toBeInTheDocument()

    await user.click(within(banner).getByRole('button', { name: '경과 요약 항목 설정' }))
    const dialog = await screen.findByRole('dialog', { name: '경과 요약 항목 설정' })

    // Reset to defaults (null)
    await user.click(within(dialog).getByRole('button', { name: '기본값 복원' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '경과 요약 항목 설정' })).not.toBeInTheDocument()
    })
    expect((await transport.getTracker(100)).elapsed_summary_keys).toBeNull()
    const updatedBanner = await screen.findByTestId('elapsed-summary-banner')
    expect(within(updatedBanner).getByText('마지막 수면')).toBeInTheDocument()
    expect(within(updatedBanner).getByText('마지막 기저귀')).toBeInTheDocument()

    // Uncheck all items and save [] to hide banner
    await user.click(within(updatedBanner).getByRole('button', { name: '경과 요약 항목 설정' }))
    const hideDialog = await screen.findByRole('dialog', { name: '경과 요약 항목 설정' })
    for (const checkbox of within(hideDialog).getAllByRole('checkbox')) {
      if ((checkbox as HTMLInputElement).checked) {
        await user.click(checkbox)
      }
    }
    await user.click(within(hideDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByTestId('elapsed-summary-banner')).not.toBeInTheDocument()
    })
    expect((await transport.getTracker(100)).elapsed_summary_keys).toEqual([])
  })

  it('hides ElapsedSummaryBanner config button for Viewer and filters inactive or unknown Activity Type codes', async () => {
    const seed = makeSeed()
    seed.trackers[0].my_role = 'Viewer'
    seed.trackers[0].activity_types = [
      ...NINE_ACTIVITY_TYPES,
      {
        id: 99,
        tracker_id: 100,
        category: 'babycare',
        code: 'custom_inactive',
        name: '비활성 활동',
        source_type: 'custom',
        supports_timer: false,
        is_active: false,
        display_order: 10,
        field_schema: null,
      },
    ]
    seed.trackers[0].elapsed_summary_keys = ['__meal__', 'custom_inactive', 'unknown_code', 'sleep']

    const transport = createInMemoryTrackerTransport(seed)
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const banner = await screen.findByTestId('elapsed-summary-banner')
    expect(within(banner).getByText('마지막 식사')).toBeInTheDocument()
    expect(within(banner).getByText('마지막 수면')).toBeInTheDocument()
    expect(within(banner).queryByText('비활성 활동')).not.toBeInTheDocument()
    expect(within(banner).queryByText('custom_inactive')).not.toBeInTheDocument()
    expect(within(banner).queryByText('unknown_code')).not.toBeInTheDocument()
    expect(within(banner).queryByRole('button', { name: '경과 요약 항목 설정' })).not.toBeInTheDocument()
  })
})
