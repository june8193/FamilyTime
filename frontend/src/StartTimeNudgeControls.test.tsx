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
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 2, field_schema: null },
]

const DIET_TYPES: ActivityTypeItem[] = [
  { id: 11, tracker_id: null, category: 'diet', code: 'meal', name: '식사', source_type: 'built-in', supports_timer: false, display_order: 1, field_schema: null },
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

function makeTracker(overrides: Partial<TrackerDetail>): TrackerDetail {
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

describe('Start time nudge stepper and now button E2E via TrackerShell', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('nudges completed Entry start time in EntryDetailModal, auto-adjusts ended_at on reversal, and reflects saved time in timeline', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T18:10:30'))

    const sleepEntry = makeEntry({
      id: 10,
      started_at: new Date('2026-12-18T17:55:00').toISOString(),
      ended_at: new Date('2026-12-18T18:02:00').toISOString(),
      details: { sleep_type: '낮잠' },
    })

    const transport = createInMemoryTrackerTransport({
      trackers: [makeTracker({ night_sleep_start: '18:00', night_sleep_end: '05:00' })],
      entries: [sleepEntry],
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

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByTestId('entry-row-10'))

    const dialog = await screen.findByRole('dialog', { name: /수면 상세/ })
    const startGroup = within(dialog).getByRole('group', { name: '시작 시각 상대 증감' })
    const sleepGroup = within(dialog).getByRole('group', { name: '수면 구분 (18:00~05:00 밤잠 자동 제안)' })

    // +10분 moves 17:55 -> 18:05, pushes ended_at 18:02 -> 18:05, and syncs sleep_type to 밤잠
    await user.click(within(startGroup).getByRole('button', { name: '+10분' }))
    expect(within(dialog).getByLabelText('시작 시각')).toHaveValue('2026-12-18T18:05')
    expect(within(dialog).getByLabelText('종료 시각 (선택)')).toHaveValue('2026-12-18T18:05')
    expect(within(dialog).getByRole('status')).toHaveTextContent('종료 시각')
    expect(within(sleepGroup).getByRole('radio', { name: '밤잠' })).toBeChecked()

    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const saved = await transport.listEntries(100)
    expect(saved.items[0].started_at).toBe(new Date('2026-12-18T18:05:00').toISOString())
    expect(saved.items[0].ended_at).toBe(new Date('2026-12-18T18:05:00').toISOString())
    expect(saved.items[0].details).toEqual({ sleep_type: '밤잠' })
    expect(within(timeline).getByTestId('entry-row-10')).toHaveTextContent('18:05')
    expect(within(timeline).getByTestId('entry-row-10')).toHaveTextContent('밤잠')
  })

  it('nudges running Active Timer start time backward by -10분 and persists via progress save', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T15:00:00'))

    const runningSleep = makeEntry({
      id: 20,
      started_at: new Date('2026-12-18T14:55:00').toISOString(),
      ended_at: null,
      details: { sleep_type: '낮잠' },
    })

    const transport = createInMemoryTrackerTransport({
      trackers: [makeTracker({})],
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

    const banner = await screen.findByTestId('active-timer-20')
    await user.click(within(banner).getByRole('button', { name: /수면/ }))

    const sheet = await screen.findByRole('dialog', { name: /수면 타이머 보정/ })
    const startGroup = within(sheet).getByRole('group', { name: '시작 시각 상대 증감' })
    await user.click(within(startGroup).getByRole('button', { name: '-10분' }))
    expect(within(sheet).getByLabelText('시작 시각')).toHaveValue('2026-12-18T14:45')

    await user.click(within(sheet).getByRole('button', { name: '진행 정보 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timers = await transport.listTimers(100)
    expect(timers[0].started_at).toBe(new Date('2026-12-18T14:45:00').toISOString())
  })

  it('supports start time nudge in QuickEntryModal for diet meal (with meal_type auto-sync) and hides controls for Viewer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T16:05:00'))

    const transport = createInMemoryTrackerTransport({
      trackers: [
        makeTracker({ id: 200, category: 'diet', name: '식단', activity_types: DIET_TYPES }),
      ],
      entries: [],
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

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: /식사/ }))

    const mealDialog = await screen.findByRole('dialog', { name: /식사 기록/ })
    const mealGroup = within(mealDialog).getByRole('group', { name: '식사 구분 (시간대별 자동 제안)' })
    const startGroup = within(mealDialog).getByRole('group', { name: '시작 시각 상대 증감' })
    expect(within(mealGroup).getByRole('radio', { name: '저녁' })).toBeChecked()

    // -10분 moves 16:05 -> 15:55 and auto-syncs meal_type to 점심
    await user.click(within(startGroup).getByRole('button', { name: '-10분' }))
    expect(within(mealDialog).getByLabelText('시작 시각')).toHaveValue('2026-12-18T15:55')
    expect(within(mealGroup).getByRole('radio', { name: '점심' })).toBeChecked()

    await user.click(within(mealDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const dietEntries = await transport.listEntries(200)
    expect(dietEntries.items[0].started_at).toBe(new Date('2026-12-18T15:55:00').toISOString())
    expect(dietEntries.items[0].details).toEqual({ meal_type: '점심' })
    unmount()

    // Viewer RBAC check
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [makeTracker({ id: 100, my_role: 'Viewer' })],
      entries: [makeEntry({ id: 30 })],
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
    await user.click(within(viewerTimeline).getByTestId('entry-row-30'))
    const viewerDialog = await screen.findByRole('dialog', { name: /수면 상세/ })
    expect(within(viewerDialog).queryByRole('button', { name: '시작 시각 지금' })).not.toBeInTheDocument()
    expect(within(viewerDialog).queryByRole('group', { name: '시작 시각 상대 증감' })).not.toBeInTheDocument()
  })

  it('renders start time nudge and now controls inside QuickEntryModal for workout benchmark, workout regular, and general categories', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T16:10:00'))

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const onCreateBenchmark = vi.fn(async () => null)
    const { unmount } = render(
      <QuickEntryModal
        activityType={{
          id: 21,
          tracker_id: 300,
          category: 'workout',
          code: 'benchmark',
          name: '턱걸이',
          source_type: 'built-in',
          supports_timer: false,
          display_order: 1,
          field_schema: null,
        }}
        benchmarkContext={{ unit: '회', previousPr: 10, todayValue: null }}
        onClose={vi.fn()}
        onCreateEntry={onCreateBenchmark}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    const benchmarkDialog = screen.getByRole('dialog', { name: '턱걸이 기록' })
    expect(within(benchmarkDialog).getByLabelText('측정 시각')).toHaveValue('2026-12-18T16:10')
    await user.click(
      within(within(benchmarkDialog).getByRole('group', { name: '측정 시각 상대 증감' })).getByRole(
        'button',
        { name: '-10분' },
      ),
    )
    expect(within(benchmarkDialog).getByLabelText('측정 시각')).toHaveValue('2026-12-18T16:00')
    await user.click(within(benchmarkDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => expect(onCreateBenchmark).toHaveBeenCalledTimes(1))
    expect(onCreateBenchmark).toHaveBeenCalledWith(
      expect.objectContaining({
        started_at: new Date('2026-12-18T16:00:00').toISOString(),
      }),
    )
    unmount()

    const { unmount: unmountWorkout } = render(
      <QuickEntryModal
        activityType={{
          id: 22,
          tracker_id: 300,
          category: 'workout',
          code: 'squat',
          name: '스쿼트',
          source_type: 'custom',
          supports_timer: true,
          display_order: 2,
          field_schema: null,
        }}
        onClose={vi.fn()}
        onCreateEntry={vi.fn(async () => null)}
        onStartTimer={vi.fn(async () => null)}
      />,
    )
    const workoutDialog = screen.getByRole('dialog', { name: '스쿼트 기록' })
    expect(within(workoutDialog).getByRole('group', { name: '시작 시각 상대 증감' })).toBeInTheDocument()
    expect(within(workoutDialog).getByRole('button', { name: '시작 시각 지금' })).toBeInTheDocument()
    unmountWorkout()

    render(
      <QuickEntryModal
        activityType={{
          id: 31,
          tracker_id: 400,
          category: 'general',
          code: 'memo',
          name: '메모',
          source_type: 'built-in',
          supports_timer: false,
          display_order: 1,
          field_schema: null,
        }}
        onClose={vi.fn()}
        onCreateEntry={vi.fn(async () => null)}
        onStartTimer={vi.fn(async () => null)}
      />,
    )
    const generalDialog = screen.getByRole('dialog', { name: '메모 기록' })
    expect(within(generalDialog).getByRole('group', { name: '시작 시각 상대 증감' })).toBeInTheDocument()
    expect(within(generalDialog).getByRole('button', { name: '시작 시각 지금' })).toBeInTheDocument()
  })
})
