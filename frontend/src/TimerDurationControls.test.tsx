import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickEntryModal } from './components/QuickEntryModal'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type { ActivityTypeItem, EntryItem, MemberProfile, TrackerDetail } from './types/tracker'

const EDITOR_MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

const VIEWER_MEMBER: MemberProfile = {
  id: 3,
  email: 'aunt@family.org',
  display_name: '고모',
  is_system_admin: false,
}

const BABYCARE_TYPES: ActivityTypeItem[] = [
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
  {
    id: 2,
    tracker_id: null,
    category: 'babycare',
    code: 'formula',
    name: '분유',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 2,
    field_schema: null,
  },
]

function makeEntry(overrides: Partial<EntryItem> = {}): EntryItem {
  const startIso = new Date('2026-12-18T14:00:00').toISOString()
  return {
    id: 1,
    tracker_id: 100,
    activity_type_id: 1,
    activity_type_code: 'sleep',
    activity_type_name: '수면',
    started_at: startIso,
    ended_at: new Date('2026-12-18T14:30:00').toISOString(),
    memo: null,
    details: { sleep_type: '낮잠' },
    created_by: 2,
    created_by_name: '엄마',
    updated_by: 2,
    updated_by_name: '엄마',
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: startIso,
    updated_at: startIso,
    ...overrides,
  }
}

function makeTracker(overrides: Partial<TrackerDetail> = {}): TrackerDetail {
  return {
    id: 100,
    category: 'babycare',
    name: '장현 육아',
    birth_date: '2026-06-15',
    my_role: 'Editor',
    created_at: '2026-06-15T00:00:00Z',
    updated_at: '2026-06-15T00:00:00Z',
    activity_types: BABYCARE_TYPES,
    ...overrides,
  }
}

describe('Timer duration stepper and end time now button E2E via TrackerShell', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('adjusts running Active Timer via end 지금 and duration stepper then stops with correction', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))

    const runningSleep = makeEntry({
      id: 21,
      started_at: new Date('2026-12-18T15:00:00').toISOString(),
      ended_at: null,
      details: { sleep_type: '낮잠' },
    })

    const transport = createInMemoryTrackerTransport({
      trackers: [makeTracker()],
      entries: [runningSleep],
    })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    render(
      <TrackerShell
        member={EDITOR_MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const banner = await screen.findByTestId('active-timer-21')
    await user.click(within(banner).getByRole('button', { name: /수면/ }))

    const sheet = await screen.findByRole('dialog', { name: /수면 타이머 보정/ })
    expect(within(sheet).getByRole('button', { name: '종료 시각 지금' })).toBeInTheDocument()
    expect(within(sheet).queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()

    // Click end 지금 -> 15:30, then -5 -> 15:25 (25분)
    await user.click(within(sheet).getByRole('button', { name: '종료 시각 지금' }))
    expect(within(sheet).getByLabelText('종료 시각 (선택)')).toHaveValue('2026-12-18T15:30')
    expect(within(sheet).getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30분')

    const durationGroup = within(sheet).getByRole('group', { name: '소요 시간 조절' })
    await user.click(within(durationGroup).getByRole('button', { name: '-5' }))
    expect(within(sheet).getByLabelText('종료 시각 (선택)')).toHaveValue('2026-12-18T15:25')
    expect(within(sheet).getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 25분')

    await user.click(within(sheet).getByRole('button', { name: '보정 후 종료' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    expect(await transport.listTimers(100)).toHaveLength(0)
    const saved = await transport.listEntries(100)
    expect(saved.items[0].ended_at).toBe(new Date('2026-12-18T15:25:00').toISOString())

    const timeline = await screen.findByTestId('entries-timeline')
    expect(within(timeline).getByTestId('entry-row-21')).toHaveTextContent('15:00 ~ 15:25 (25분)')
  })

  it('adjusts completed Entry duration in EntryDetailModal with 삭제 coexistence, hides on non-timer, and respects Viewer RBAC', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T16:00:00'))

    const sleepEntry = makeEntry({
      id: 31,
      started_at: new Date('2026-12-18T14:00:00').toISOString(),
      ended_at: new Date('2026-12-18T14:30:00').toISOString(),
      details: { sleep_type: '낮잠' },
    })
    const formulaEntry = makeEntry({
      id: 32,
      activity_type_id: 2,
      activity_type_code: 'formula',
      activity_type_name: '분유',
      started_at: new Date('2026-12-18T13:00:00').toISOString(),
      ended_at: null,
      details: { amount_ml: 160 },
    })

    const transport = createInMemoryTrackerTransport({
      trackers: [makeTracker()],
      entries: [sleepEntry, formulaEntry],
    })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const { unmount } = render(
      <TrackerShell
        member={EDITOR_MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const timeline = await screen.findByTestId('entries-timeline')

    // Non-timer entry hides end 지금 and duration stepper
    await user.click(within(timeline).getByTestId('entry-row-32'))
    const formulaDialog = await screen.findByRole('dialog', { name: /분유 상세/ })
    expect(within(formulaDialog).queryByRole('button', { name: '종료 시각 지금' })).not.toBeInTheDocument()
    expect(within(formulaDialog).queryByRole('group', { name: '소요 시간 조절' })).not.toBeInTheDocument()
    await user.click(within(formulaDialog).getAllByRole('button', { name: '닫기' })[0])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // Timer entry supports duration stepper + 지금 + 삭제 coexistence
    await user.click(within(timeline).getByTestId('entry-row-31'))
    const sleepDialog = await screen.findByRole('dialog', { name: /수면 상세/ })
    expect(within(sleepDialog).getByRole('button', { name: '종료 시각 지금' })).toBeInTheDocument()
    expect(within(sleepDialog).getByRole('button', { name: '종료 시각 삭제' })).toBeInTheDocument()

    const durationGroup = within(sleepDialog).getByRole('group', { name: '소요 시간 조절' })
    await user.click(within(durationGroup).getByRole('button', { name: '+30' }))
    expect(within(sleepDialog).getByLabelText('종료 시각 (선택)')).toHaveValue('2026-12-18T15:00')
    expect(within(sleepDialog).getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 1시간')

    await user.click(within(sleepDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    const updated = (await transport.listEntries(100)).items.find((e) => e.id === 31)
    expect(updated?.ended_at).toBe(new Date('2026-12-18T15:00:00').toISOString())
    expect(within(timeline).getByTestId('entry-row-31')).toHaveTextContent('14:00 ~ 15:00 (1시간)')
    unmount()

    // Viewer RBAC hides 지금 & duration stepper while preserving entry-duration-display
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [makeTracker({ my_role: 'Viewer' })],
      entries: [sleepEntry],
    })
    render(
      <TrackerShell
        member={VIEWER_MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={viewerTransport}
      />,
    )

    const viewerTimeline = await screen.findByTestId('entries-timeline')
    await user.click(within(viewerTimeline).getByTestId('entry-row-31'))
    const viewerDialog = await screen.findByRole('dialog', { name: /수면 상세/ })
    expect(within(viewerDialog).queryByRole('button', { name: '종료 시각 지금' })).not.toBeInTheDocument()
    expect(within(viewerDialog).queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()
    expect(within(viewerDialog).queryByRole('group', { name: '소요 시간 조절' })).not.toBeInTheDocument()
    expect(within(viewerDialog).getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30분')
  })

  it('auto-fills ended_at via duration stepper when creating a new timer Entry in QuickEntryModal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T16:00:00'))

    const onCreateEntry = vi.fn(async () => null)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    render(
      <QuickEntryModal
        activityType={BABYCARE_TYPES[0]}
        onClose={vi.fn()}
        onCreateEntry={onCreateEntry}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: /수면 기록/ })
    await user.click(
      within(within(dialog).getByRole('group', { name: '시작 시각 상대 증감' })).getByRole('button', {
        name: '-1H',
      }),
    )
    expect(within(dialog).getByLabelText('시작 시각')).toHaveValue('2026-12-18T15:00')
    expect(within(dialog).getByLabelText('종료 시각 (선택)')).toHaveValue('')

    // Clicking +30 from empty endedAt auto-fills 15:30 (30분)
    await user.click(
      within(within(dialog).getByRole('group', { name: '소요 시간 조절' })).getByRole('button', {
        name: '+30',
      }),
    )
    expect(within(dialog).getByLabelText('종료 시각 (선택)')).toHaveValue('2026-12-18T15:30')
    expect(within(dialog).getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30분')
    expect(within(dialog).getByRole('button', { name: '종료 시각 지금' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '종료 시각 삭제' })).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => expect(onCreateEntry).toHaveBeenCalledTimes(1))

    expect(onCreateEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        started_at: new Date('2026-12-18T15:00:00').toISOString(),
        ended_at: new Date('2026-12-18T15:30:00').toISOString(),
      }),
    )
  })

  it('starts Active Timer at exact click timestamp even when modal started_at is truncated or modified', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T16:00:42.500'))

    const onStartTimer = vi.fn(async () => null)
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    render(
      <QuickEntryModal
        activityType={BABYCARE_TYPES[0]}
        onClose={vi.fn()}
        onCreateEntry={vi.fn(async () => null)}
        onStartTimer={onStartTimer}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: /수면 기록/ })
    expect(within(dialog).getByLabelText('시작 시각')).toHaveValue('2026-12-18T16:00')

    // User nudges start time back to a past minute in the modal
    await user.click(
      within(within(dialog).getByRole('group', { name: '시작 시각 상대 증감' })).getByRole('button', {
        name: '-1H',
      }),
    )
    expect(within(dialog).getByLabelText('시작 시각')).toHaveValue('2026-12-18T15:00')

    // Advance clock before clicking 타이머 시작 to prove click-time ISO is used
    const clickTime = new Date('2026-12-18T16:01:15.250')
    vi.setSystemTime(clickTime)

    await user.click(within(dialog).getByRole('button', { name: '타이머 시작' }))
    await waitFor(() => expect(onStartTimer).toHaveBeenCalledTimes(1))

    expect(onStartTimer).toHaveBeenCalledWith(
      expect.objectContaining({
        started_at: clickTime.toISOString(),
      }),
    )
  })
})
