import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { QuickEntryModal } from './components/QuickEntryModal'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type {
  ActivityTypeItem,
  EntryItem,
  MemberProfile,
  RoutineRuleItem,
  TrackerDetail,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

const ACTIVITY_TYPES: ActivityTypeItem[] = [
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
    id: 3,
    tracker_id: null,
    category: 'babycare',
    code: 'formula',
    name: '분유',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 2,
    field_schema: null,
  },
  {
    id: 4,
    tracker_id: null,
    category: 'babycare',
    code: 'baby_food',
    name: '이유식',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 3,
    field_schema: null,
  },
]

function makeRule(overrides: Partial<RoutineRuleItem> = {}): RoutineRuleItem {
  return {
    id: 1,
    tracker_id: 100,
    name: '기본 제한 규칙',
    intent: 'restricted',
    rule_type: 'daily_window',
    source_activity_type_ids: [],
    target_activity_type_ids: [3],
    anchor: null,
    min_minutes: null,
    max_minutes: null,
    active_window_start: null,
    active_window_end: null,
    daily_start: '00:00',
    daily_end: '23:59',
    message: '제한 시간입니다',
    is_enabled: true,
    display_order: 0,
    created_by: 2,
    updated_by: 2,
    created_at: '2026-12-18T00:00:00Z',
    updated_at: '2026-12-18T00:00:00Z',
    ...overrides,
  }
}

function makeEntry(overrides: Partial<EntryItem> = {}): EntryItem {
  return {
    id: 10,
    tracker_id: 100,
    activity_type_id: 3,
    activity_type_code: 'formula',
    activity_type_name: '분유',
    started_at: '2026-12-18T09:00:00Z',
    ended_at: '2026-12-18T09:00:00Z',
    memo: null,
    details: {},
    created_by: 2,
    created_by_name: '엄마',
    updated_by: 2,
    updated_by_name: '엄마',
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-18T09:00:00Z',
    updated_at: '2026-12-18T09:00:00Z',
    ...overrides,
  }
}

function stubMemberDirectoryFetch() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/trackers/100/members' || url === '/api/members/directory') {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    throw new Error(`Unexpected fetch in transport test: ${url}`)
  })
}

function renderShell(options: {
  rules?: RoutineRuleItem[]
  entries?: EntryItem[]
  activityTypes?: ActivityTypeItem[]
  category?: TrackerDetail['category']
} = {}) {
  const tracker: TrackerDetail = {
    id: 100,
    category: options.category ?? 'babycare',
    name: '장현 육아',
    birth_date: '2026-06-15',
    my_role: 'Editor',
    created_at: '2026-06-15T00:00:00Z',
    updated_at: '2026-06-15T00:00:00Z',
    activity_types: options.activityTypes ?? ACTIVITY_TYPES,
  }
  const transport = createInMemoryTrackerTransport({
    trackers: [tracker],
    entries: options.entries ?? [],
    routineRules: options.rules ?? [],
  })
  const createEntrySpy = vi.spyOn(transport, 'createEntry')
  const startTimerSpy = vi.spyOn(transport, 'startTimer')

  render(
    <TrackerShell
      member={MEMBER}
      isAdminRoute={false}
      onLogout={vi.fn(async () => {})}
      transport={transport}
    />,
  )

  return { transport, createEntrySpy, startTimerSpy }
}

describe('Restricted rule confirmation modal across all entry points', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('intercepts quick action direct entry (consecutive_days restricted), aborts on 취소, and saves on 그래도 기록하기', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T12:00:00'))
    stubMemberDirectoryFetch()

    const ointmentType: ActivityTypeItem = {
      id: 201,
      tracker_id: 100,
      category: 'babycare',
      code: 'custom_ointment',
      name: '연고',
      source_type: 'custom',
      supports_timer: false,
      display_order: 4,
      field_schema: null,
    }
    const rules = [
      makeRule({
        id: 20,
        name: '연고 휴약 기간',
        rule_type: 'consecutive_days',
        source_activity_type_ids: [201],
        target_activity_type_ids: [],
        daily_start: null,
        daily_end: null,
        max_consecutive_days: 2,
        rest_days: 2,
        message: '휴약 기간 중에는 사용을 피해주세요.',
      }),
    ]
    const entries = [
      makeEntry({
        id: 1,
        activity_type_id: 201,
        activity_type_code: 'custom_ointment',
        activity_type_name: '연고',
        started_at: '2026-12-16T09:00:00',
        ended_at: '2026-12-16T09:00:00',
      }),
      makeEntry({
        id: 2,
        activity_type_id: 201,
        activity_type_code: 'custom_ointment',
        activity_type_name: '연고',
        started_at: '2026-12-17T09:00:00',
        ended_at: '2026-12-17T09:00:00',
      }),
    ]

    const { createEntrySpy } = renderShell({
      activityTypes: [...ACTIVITY_TYPES, ointmentType],
      rules,
      entries,
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const quickBar = await screen.findByTestId('quick-action-bar')
    const ointmentBtn = within(quickBar).getByRole('button', { name: /연고/ })
    expect(within(ointmentBtn).getByText('제한')).toBeInTheDocument()

    // Click quick action -> opens confirmation dialog instead of saving
    await user.click(ointmentBtn)
    const dialog = await screen.findByRole('dialog', { name: /연고 제한 규칙 확인/i })
    expect(within(dialog).getByText('연고 휴약 기간')).toBeInTheDocument()
    expect(within(dialog).getByText(/휴약 1\/2일차/)).toBeInTheDocument()
    expect(within(dialog).getByText('휴약 기간 중에는 사용을 피해주세요.')).toBeInTheDocument()
    expect(createEntrySpy).not.toHaveBeenCalled()

    // Cancel -> closes dialog, does not create entry
    await user.click(within(dialog).getByRole('button', { name: '취소' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /연고 제한 규칙 확인/i })).not.toBeInTheDocument()
    })
    expect(createEntrySpy).not.toHaveBeenCalled()

    // Click again -> confirm -> creates entry
    await user.click(ointmentBtn)
    const dialog2 = await screen.findByRole('dialog', { name: /연고 제한 규칙 확인/i })
    await user.click(within(dialog2).getByRole('button', { name: '그래도 기록하기' }))
    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByRole('dialog', { name: /연고 제한 규칙 확인/i })).not.toBeInTheDocument()
  })

  it('intercepts quick action direct timer start (daily_window restricted) and starts timer only after confirmation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T14:00:00'))
    stubMemberDirectoryFetch()

    const rules = [
      makeRule({
        id: 21,
        name: '오후 수면 제한',
        rule_type: 'daily_window',
        target_activity_type_ids: [1],
        daily_start: '13:00',
        daily_end: '15:00',
        message: '이 시간에는 낮잠을 피해주세요.',
      }),
    ]
    const { startTimerSpy } = renderShell({ rules })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const quickBar = await screen.findByTestId('quick-action-bar')
    const sleepBtn = within(quickBar).getByRole('button', { name: /수면/ })

    await user.click(sleepBtn)
    const dialog = await screen.findByRole('dialog', { name: /수면 제한 규칙 확인/i })
    expect(within(dialog).getByText('오후 수면 제한')).toBeInTheDocument()
    expect(within(dialog).getByText('13:00 ~ 15:00')).toBeInTheDocument()
    expect(startTimerSpy).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: '취소' }))
    expect(startTimerSpy).not.toHaveBeenCalled()

    await user.click(sleepBtn)
    const dialog2 = await screen.findByRole('dialog', { name: /수면 제한 규칙 확인/i })
    await user.click(within(dialog2).getByRole('button', { name: '그래도 기록하기' }))
    await waitFor(() => {
      expect(startTimerSpy).toHaveBeenCalledTimes(1)
    })
  })

  it('checks select detail filters in QuickEntryModal: saves non-matching options immediately and warns only on matching option', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T12:00:00'))
    stubMemberDirectoryFetch()

    const strengthType: ActivityTypeItem = {
      id: 301,
      tracker_id: 1,
      category: 'workout',
      code: 'squat_custom',
      name: '근력 운동',
      source_type: 'custom',
      supports_timer: false,
      standalone: true,
      display_order: 1,
      template_fields: { sets: true, reps: false, memo: true },
      field_schema: [
        { key: 'exercise_name', label: '종목명', type: 'text', required: false },
        { key: 'body_part', label: '부위', type: 'select', required: false, options: ['가슴', '등', '하체'] },
      ],
    }
    const rules = [
      makeRule({
        id: 22,
        name: '하체 휴약 기간',
        rule_type: 'consecutive_days',
        source_activity_type_ids: [301],
        source_activity_filters: { '301': { body_part: ['하체'] } },
        target_activity_type_ids: [],
        target_activity_filters: {},
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: null,
        daily_end: null,
        max_consecutive_days: 2,
        rest_days: 1,
        message: '하체는 하루 쉬어가세요.',
      }),
    ]
    const entries = [
      makeEntry({
        id: 30,
        activity_type_id: 301,
        activity_type_code: 'squat_custom',
        activity_type_name: '근력 운동',
        started_at: '2026-12-16T10:00:00',
        ended_at: '2026-12-16T10:30:00',
        details: { exercise_name: '스쿼트', body_part: '하체', sets: [{ weight_kg: 60, reps: 10 }] },
      }),
      makeEntry({
        id: 31,
        activity_type_id: 301,
        activity_type_code: 'squat_custom',
        activity_type_name: '근력 운동',
        started_at: '2026-12-17T10:00:00',
        ended_at: '2026-12-17T10:30:00',
        details: { exercise_name: '스쿼트', body_part: '하체', sets: [{ weight_kg: 60, reps: 10 }] },
      }),
    ]

    const { createEntrySpy } = renderShell({
      category: 'workout',
      activityTypes: [strengthType],
      rules,
      entries,
    })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const quickBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(quickBar).getByRole('button', { name: /근력 운동/ }))

    const quickModal = await screen.findByRole('dialog', { name: /근력 운동 기록/i })

    await user.type(within(quickModal).getByLabelText(/종목명/), '스쿼트')
    await user.type(within(quickModal).getByPlaceholderText('횟수'), '10')
    await user.click(within(quickModal).getByRole('radio', { name: '하체' }))
    await user.click(within(quickModal).getByRole('button', { name: '기록 저장' }))

    const confirmDialog = await screen.findByRole('dialog', { name: /근력 운동 제한 규칙 확인/i })
    expect(within(confirmDialog).getByText('하체 휴약 기간')).toBeInTheDocument()
    expect(createEntrySpy).not.toHaveBeenCalled()

    // Cancel confirmation -> QuickEntryModal stays open
    await user.click(within(confirmDialog).getByRole('button', { name: '취소' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /근력 운동 제한 규칙 확인/i })).not.toBeInTheDocument()
    })
    expect(screen.getByRole('dialog', { name: /근력 운동 기록/i })).toBeInTheDocument()
    expect(createEntrySpy).not.toHaveBeenCalled()

    // Switch to non-matching option '가슴' -> saves immediately without confirmation dialog
    await user.click(within(quickModal).getByRole('radio', { name: '가슴' }))
    await user.click(within(quickModal).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByRole('dialog', { name: /근력 운동 제한 규칙 확인/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: /근력 운동 기록/i })).not.toBeInTheDocument()

    // Open QuickEntryModal again, choose '하체', confirm -> saves
    await user.click(within(quickBar).getByRole('button', { name: /근력 운동/ }))
    const quickModal2 = await screen.findByRole('dialog', { name: /근력 운동 기록/i })
    await user.type(within(quickModal2).getByLabelText(/종목명/), '런지')
    await user.type(within(quickModal2).getByPlaceholderText('횟수'), '10')
    await user.click(within(quickModal2).getByRole('radio', { name: '하체' }))
    await user.click(within(quickModal2).getByRole('button', { name: '기록 저장' }))
    const confirmDialog2 = await screen.findByRole('dialog', { name: /근력 운동 제한 규칙 확인/i })
    await user.click(within(confirmDialog2).getByRole('button', { name: '그래도 기록하기' }))

    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(2)
    })
  })

  it('intercepts QuickEntryModal 타이머 시작 when supports_timer is true', async () => {
    const user = userEvent.setup()
    const timerCustomType: ActivityTypeItem = {
      id: 202,
      tracker_id: 100,
      category: 'babycare',
      code: 'custom_care',
      name: '케어',
      source_type: 'custom',
      supports_timer: true,
      display_order: 5,
      field_schema: [
        {
          key: 'kind',
          label: '종류',
          type: 'select',
          required: false,
          options: ['스테로이드', '보습제'],
        },
      ],
    }
    const onCreateEntry = vi.fn(async () => null)
    const onStartTimer = vi.fn(async () => null)
    const confirmRestrictedAction = vi
      .fn<
        (activityTypeId: number, details: Record<string, unknown> | null) => Promise<boolean>
      >()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)

    render(
      <QuickEntryModal
        activityType={timerCustomType}
        onClose={vi.fn()}
        onCreateEntry={onCreateEntry}
        onStartTimer={onStartTimer}
        confirmRestrictedAction={confirmRestrictedAction}
      />,
    )

    await user.click(screen.getByRole('radio', { name: '스테로이드' }))
    await user.click(screen.getByRole('button', { name: '타이머 시작' }))

    expect(confirmRestrictedAction).toHaveBeenCalledWith(202, { kind: '스테로이드' })
    expect(onStartTimer).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '타이머 시작' }))
    await waitFor(() => {
      expect(onStartTimer).toHaveBeenCalledTimes(1)
    })
  })

  it('lists all matching restricted rules together when multiple rules are active (elapsed_interval + count_interval)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T14:00:00'))
    stubMemberDirectoryFetch()

    const rules = [
      makeRule({
        id: 30,
        name: '분유 최소 간격 제한',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [3],
        target_activity_type_ids: [],
        anchor: 'start',
        min_minutes: 0,
        max_minutes: 120,
        daily_start: null,
        daily_end: null,
        message: '2시간 이내 재수유 주의',
      }),
      makeRule({
        id: 31,
        name: '분유 횟수 제한',
        rule_type: 'count_interval',
        source_activity_type_ids: [1],
        target_activity_type_ids: [3],
        target_count: 1,
        daily_start: null,
        daily_end: null,
        message: '수면 후 1회 도달',
      }),
    ]
    const entries = [
      makeEntry({
        id: 41,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-12-18T12:30:00',
        ended_at: '2026-12-18T12:30:00',
      }),
      makeEntry({
        id: 40,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T13:00:00',
        ended_at: '2026-12-18T13:30:00',
      }),
    ]

    const { createEntrySpy } = renderShell({ rules, entries })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: /분유/ }))

    const dialog = await screen.findByRole('dialog', { name: /분유 제한 규칙 확인/i })
    expect(within(dialog).getByText('분유 최소 간격 제한')).toBeInTheDocument()
    expect(within(dialog).getByText('분유 횟수 제한')).toBeInTheDocument()
    expect(within(dialog).getByText('2시간 이내 재수유 주의')).toBeInTheDocument()
    expect(within(dialog).getByText('수면 후 1회 도달')).toBeInTheDocument()
    expect(createEntrySpy).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: '그래도 기록하기' }))
    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(1)
    })
  })
})
