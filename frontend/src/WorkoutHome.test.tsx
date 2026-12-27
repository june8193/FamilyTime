import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import { TransportError } from './transport/trackerTransport'
import type {
  ActivityTypeItem,
  MemberProfile,
  TrackerDetail,
  WorkoutMuscleGroup,
  WorkoutRoutine,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'jun@family.org',
  display_name: '장준',
  is_system_admin: false,
}

const WORKOUT_ACTIVITIES: ActivityTypeItem[] = [
  {
    id: 201,
    tracker_id: 20,
    category: 'workout',
    code: 'pushup',
    name: '푸시업',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    standalone: true,
    template_fields: { sets: false, reps: true, memo: true },
    display_order: 1,
    field_schema: null,
  },
  {
    id: 202,
    tracker_id: 20,
    category: 'workout',
    code: 'bench',
    name: '벤치프레스',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    standalone: false,
    template_fields: { sets: true, reps: false, memo: true },
    display_order: 2,
    field_schema: null,
  },
]

const WORKOUT_TRACKER: TrackerDetail = {
  id: 20,
  category: 'workout',
  name: '내 운동',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
  activity_types: WORKOUT_ACTIVITIES,
}

const BABYCARE_TRACKER: TrackerDetail = {
  id: 10,
  category: 'babycare',
  name: '장현 육아',
  birth_date: '2026-06-15',
  my_role: 'Owner',
  night_sleep_start: '19:00',
  night_sleep_end: '06:00',
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
  activity_types: [
    {
      id: 101,
      tracker_id: 10,
      category: 'babycare',
      code: 'feeding',
      name: '분유',
      source_type: 'built-in',
      supports_timer: false,
      is_active: true,
      display_order: 1,
      field_schema: null,
    },
  ],
}

function getRoutineItemRow(container: HTMLElement, activityName: string): HTMLElement {
  const row = within(container).getByText(activityName).closest('li')
  if (!row) throw new Error(`Routine item row not found for ${activityName}`)
  return row
}

function expectTwoTierMultiActionRow(
  row: HTMLElement,
  {
    statusText,
    buttons,
    expectProgressBar = false,
  }: { statusText: string; buttons: readonly string[]; expectProgressBar?: boolean },
): void {
  const statusEl = within(row).getByText(statusText)
  const statusWrapper = statusEl.parentElement!
  const firstBtn = within(row).getByRole('button', { name: buttons[0] })
  const actionBar = firstBtn.parentElement!

  expect(row).toHaveClass('min-w-0', 'max-w-full')
  expect(statusWrapper).not.toHaveClass('shrink-0')
  expect(statusWrapper).toHaveClass('min-w-0', 'max-w-full', 'flex-wrap')
  expect(actionBar).not.toHaveClass('shrink-0')
  expect(actionBar).toHaveClass('flex-wrap', 'justify-end', 'min-w-0', 'max-w-full')
  expect(actionBar).not.toBe(statusWrapper)
  expect(actionBar).not.toContainElement(statusEl)
  for (const label of buttons) {
    expect(actionBar).toContainElement(within(row).getByRole('button', { name: label }))
  }
  if (expectProgressBar) {
    const progressBar = within(row).getByRole('progressbar')
    expect(
      statusWrapper.compareDocumentPosition(progressBar) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      progressBar.compareDocumentPosition(actionBar) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  } else {
    expect(
      statusWrapper.compareDocumentPosition(actionBar) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  }
}

function expectCompactSingleActionRow(
  row: HTMLElement,
  {
    statusText,
    buttonName,
    expectDisabled = false,
  }: { statusText: string; buttonName: string; expectDisabled?: boolean },
): HTMLElement {
  const statusEl = within(row).getByText(statusText)
  const btn = within(row).getByRole('button', { name: buttonName })
  if (expectDisabled) {
    expect(btn).toBeDisabled()
  }
  expect(row).toHaveClass('min-w-0', 'max-w-full')
  expect(btn.parentElement).toBe(statusEl.parentElement)
  expect(btn.parentElement).not.toHaveClass('shrink-0')
  expect(btn.parentElement).toHaveClass('min-w-0', 'max-w-full', 'flex-wrap')
  return btn
}

function makeWorkoutActivityType(
  overrides: Partial<ActivityTypeItem> & Pick<ActivityTypeItem, 'id' | 'code' | 'name'>,
): ActivityTypeItem {
  return {
    tracker_id: 20,
    category: 'workout',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    standalone: false,
    template_fields: { sets: false, reps: true, memo: true },
    display_order: 1,
    field_schema: null,
    ...overrides,
  }
}

function makeWorkoutRoutine(
  overrides: Partial<WorkoutRoutine> & Pick<WorkoutRoutine, 'id' | 'name' | 'items'>,
): WorkoutRoutine {
  return {
    tracker_id: 20,
    routine_type: 'regular',
    color: 'teal',
    memo: null,
    display_order: 1,
    activated_date: '2026-12-20',
    created_by: 1,
    updated_by: 1,
    created_at: '2026-12-19T00:00:00Z',
    updated_at: '2026-12-19T00:00:00Z',
    ...overrides,
  }
}

function makeWorkoutTestEntry(
  id: number,
  activityType: ActivityTypeItem,
  details: Record<string, unknown>,
  startedAt: string,
  endedAt: string | null = startedAt,
) {
  return {
    id,
    tracker_id: 20,
    activity_type_id: activityType.id,
    activity_type_code: activityType.code,
    activity_type_name: activityType.name,
    started_at: startedAt,
    ended_at: endedAt,
    memo: null,
    details,
    created_by: 1,
    created_by_name: '장준',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: startedAt,
    updated_at: startedAt,
  }
}

describe('Workout home unified today section', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('removes babycare elapsed banner, routine guide, and quick-action bar on workout home while keeping them on babycare', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER, BABYCARE_TRACKER],
    })

    const { rerender } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const todaySection = await screen.findByTestId('workout-today-section')
    expect(todaySection).toBeInTheDocument()
    expect(screen.queryByTestId('elapsed-summary-banner')).not.toBeInTheDocument()
    expect(screen.queryByTestId('routine-guide-section')).not.toBeInTheDocument()
    expect(screen.queryByTestId('quick-action-bar')).not.toBeInTheDocument()

    // Switch to babycare tracker -> babycare home sections remain intact
    localStorage.setItem(`familytime:last-tracker:${MEMBER.id}`, String(BABYCARE_TRACKER.id))
    rerender(
      <TrackerShell
        key="babycare"
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    await waitFor(() => {
      expect(screen.getByTestId('quick-action-bar')).toBeInTheDocument()
      expect(screen.getByTestId('elapsed-summary-banner')).toBeInTheDocument()
      expect(screen.queryByTestId('workout-today-section')).not.toBeInTheDocument()
    })
  })

  it('displays standby routine chips and standalone quick-log buttons in 오늘의 운동 top bar and logs standalone workout', async () => {
    const user = userEvent.setup()
    const hiddenStandalone: ActivityTypeItem = {
      id: 203,
      tracker_id: 20,
      category: 'workout',
      code: 'hidden_run',
      name: '숨긴러닝',
      source_type: 'custom',
      supports_timer: false,
      is_active: false,
      standalone: true,
      template_fields: { sets: false, reps: false, memo: true },
      display_order: 3,
      field_schema: null,
    }
    const routines: WorkoutRoutine[] = [
      {
        id: 1,
        tracker_id: 20,
        name: '홈트 GTG',
        routine_type: 'regular',
        color: 'emerald',
        memo: null,
        display_order: 1,
        activated_date: null,
        items: [
          {
            id: 11,
            routine_id: 1,
            activity_type_id: 201,
            goal_type: 'reps',
            goal_value: 100,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 2,
        tracker_id: 20,
        name: '체력 측정 (PR)',
        routine_type: 'benchmark',
        color: 'amber',
        memo: null,
        display_order: 2,
        activated_date: null,
        items: [
          {
            id: 12,
            routine_id: 2,
            activity_type_id: 201,
            goal_type: null,
            goal_value: null,
            metric_unit: '회',
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [...WORKOUT_ACTIVITIES, hiddenStandalone] }],
      workoutRoutines: routines,
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const topBar = await screen.findByTestId('workout-today-top-bar')
    expect(within(topBar).getByRole('button', { name: '+ 홈트 GTG' })).toBeInTheDocument()
    expect(within(topBar).getByRole('button', { name: '+ 체력 측정 (PR)' })).toBeInTheDocument()
    expect(within(topBar).getByRole('button', { name: '푸시업' })).toBeInTheDocument()
    expect(within(topBar).queryByRole('button', { name: '벤치프레스' })).not.toBeInTheDocument()
    expect(within(topBar).queryByRole('button', { name: '숨긴러닝' })).not.toBeInTheDocument()

    // Tap standalone activity -> opens QuickEntryModal -> save -> appears in timeline
    await user.click(within(topBar).getByRole('button', { name: '푸시업' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('횟수 (회, 선택)'), '25')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByText('25회')).toBeInTheDocument()
    })
  })

  it('activates multiple regular routines simultaneously, tracks reps/sets/minutes/count progress, and deactivates independently', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const runningActivity: ActivityTypeItem = {
      id: 204,
      tracker_id: 20,
      category: 'workout',
      code: 'running',
      name: '러닝',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, memo: true },
      display_order: 3,
      field_schema: null,
    }
    const stretchActivity: ActivityTypeItem = {
      id: 205,
      tracker_id: 20,
      category: 'workout',
      code: 'stretch',
      name: '스트레칭',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, memo: false },
      display_order: 4,
      field_schema: null,
    }

    const routines: WorkoutRoutine[] = [
      {
        id: 1,
        tracker_id: 20,
        name: '홈트 GTG',
        routine_type: 'regular',
        color: 'emerald',
        memo: '하루 틈틈이',
        display_order: 1,
        activated_date: null,
        items: [
          {
            id: 11,
            routine_id: 1,
            activity_type_id: 201,
            goal_type: 'reps',
            goal_value: 50,
            metric_unit: null,
            note: '틈틈이',
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 2,
        tracker_id: 20,
        name: '헬스 상체',
        routine_type: 'regular',
        color: 'indigo',
        memo: null,
        display_order: 2,
        activated_date: null,
        items: [
          {
            id: 21,
            routine_id: 2,
            activity_type_id: 202,
            goal_type: 'sets',
            goal_value: 3,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
          {
            id: 22,
            routine_id: 2,
            activity_type_id: 204,
            goal_type: 'minutes',
            goal_value: 30,
            metric_unit: null,
            note: null,
            display_order: 2,
          },
          {
            id: 23,
            routine_id: 2,
            activity_type_id: 205,
            goal_type: 'count',
            goal_value: 1,
            metric_unit: null,
            note: null,
            display_order: 3,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          activity_types: [...WORKOUT_ACTIVITIES, runningActivity, stretchActivity],
        },
      ],
      workoutRoutines: routines,
      entries: [
        {
          id: 901,
          tracker_id: 20,
          activity_type_id: 204,
          activity_type_code: 'running',
          activity_type_name: '러닝',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          ended_at: new Date(2026, 11, 20, 9, 20, 0).toISOString(),
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        },
        {
          id: 902,
          tracker_id: 20,
          activity_type_id: 205,
          activity_type_code: 'stretch',
          activity_type_name: '스트레칭',
          started_at: new Date(2026, 11, 20, 9, 30, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:30:00Z',
          updated_at: '2026-12-20T00:30:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const topBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(topBar).getByRole('button', { name: '+ 홈트 GTG' }))
    await user.click(within(topBar).getByRole('button', { name: '+ 헬스 상체' }))

    const card1 = await screen.findByTestId('workout-routine-card-1')
    const card2 = await screen.findByTestId('workout-routine-card-2')

    expect(within(card1).getByText('0 / 50회')).toBeInTheDocument()
    expect(within(card2).getByText('0 / 3세트')).toBeInTheDocument()
    expect(within(card2).getByText('20 / 30분')).toBeInTheDocument()
    expect(within(card2).getByText('1 / 1건')).toBeInTheDocument()

    // Click + 기록 on 푸시업 inside card1 -> log 50 reps -> card1 shows 50 / 50회 & 목표 달성
    await user.click(within(getRoutineItemRow(card1, '푸시업')).getByRole('button', { name: '+ 기록' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('횟수 (회, 선택)'), '50')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(card1).getByRole('button', { expanded: false })).toHaveTextContent(
        '목표 달성 · 1/1',
      )
    })

    // Expand completed routine card to inspect details & click 오늘 해제
    await user.click(within(card1).getByRole('button', { expanded: false }))
    await user.click(within(getRoutineItemRow(card1, '푸시업')).getByRole('button', { expanded: false }))
    expect(within(card1).getByText('50 / 50회')).toBeInTheDocument()
    expect(within(card1).getByText('목표 달성')).toBeInTheDocument()

    // Deactivate card1 -> returns to standby chip, card2 stays active
    await user.click(within(card1).getByRole('button', { name: '오늘 해제' }))
    await waitFor(() => {
      expect(screen.queryByTestId('workout-routine-card-1')).not.toBeInTheDocument()
      expect(screen.getByTestId('workout-routine-card-2')).toBeInTheDocument()
      expect(within(topBar).getByRole('button', { name: '+ 홈트 GTG' })).toBeInTheDocument()
    })
  })

  it('displays benchmark routine PRs and today values, opens prefilled PR modal, and updates PR and timeline on save', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const benchmarkRoutine: WorkoutRoutine = {
      id: 3,
      tracker_id: 20,
      name: '체력 측정 (PR)',
      routine_type: 'benchmark',
      color: 'amber',
      memo: '월간 테스트',
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 31,
          routine_id: 3,
          activity_type_id: 201,
          goal_type: null,
          goal_value: null,
          metric_unit: '회',
          note: '최대 횟수',
          display_order: 1,
        },
        {
          id: 32,
          routine_id: 3,
          activity_type_id: 202,
          goal_type: null,
          goal_value: null,
          metric_unit: 'kg',
          note: null,
          display_order: 2,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }

    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      workoutRoutines: [benchmarkRoutine],
      entries: [
        {
          id: 950,
          tracker_id: 20,
          activity_type_id: 201,
          activity_type_code: 'pushup',
          activity_type_name: '푸시업',
          started_at: new Date(2026, 11, 10, 10, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { is_benchmark: true, metric_value: 40, unit: '회' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-10T01:00:00Z',
          updated_at: '2026-12-10T01:00:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-3')
    expect(within(card).getByText('기록 측정')).toBeInTheDocument()
    expect(within(card).getByText('PR 40회')).toBeInTheDocument()
    expect(within(card).getByText('PR 없음')).toBeInTheDocument()
    expect(within(card).getAllByText('오늘 미측정')).toHaveLength(2)

    // Click + 측정 on 푸시업 -> opens PR-referenced modal prefilled with 40
    await user.click(within(getRoutineItemRow(card, '푸시업')).getByRole('button', { name: '+ 측정' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('기존 최고 기록(PR): 40회')).toBeInTheDocument()
    const metricInput = within(dialog).getByLabelText('측정값 (회)')
    expect(metricInput).toHaveValue(40)

    await user.clear(metricInput)
    await user.type(metricInput, '45')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByText('기록 측정 45회')).toBeInTheDocument()
    })

    await user.click(within(getRoutineItemRow(card, '푸시업')).getByRole('button', { expanded: false }))
    expect(within(card).getByText('PR 45회')).toBeInTheDocument()
    expect(within(card).getByText('오늘 45회')).toBeInTheDocument()
  })

  it('enforces Viewer read-only mode on workout home (hides activation/deactivation/settings and disables action buttons)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))

    const routines: WorkoutRoutine[] = [
      {
        id: 10,
        tracker_id: 20,
        name: '대기 루틴',
        routine_type: 'regular',
        color: null,
        memo: null,
        display_order: 1,
        activated_date: null,
        items: [],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 11,
        tracker_id: 20,
        name: '활성 루틴',
        routine_type: 'regular',
        color: 'emerald',
        memo: null,
        display_order: 2,
        activated_date: '2026-12-20',
        items: [
          {
            id: 101,
            routine_id: 11,
            activity_type_id: 201,
            goal_type: 'reps',
            goal_value: 30,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, my_role: 'Viewer' }],
      workoutRoutines: routines,
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const todaySection = await screen.findByTestId('workout-today-section')
    expect(within(todaySection).queryByRole('button', { name: '+ 대기 루틴' })).not.toBeInTheDocument()
    expect(within(todaySection).queryByRole('button', { name: '루틴 관리' })).not.toBeInTheDocument()
    expect(within(todaySection).queryByRole('button', { name: '오늘 해제' })).not.toBeInTheDocument()

    const standaloneBtn = within(todaySection).getByRole('button', { name: '푸시업' })
    expect(standaloneBtn).toBeDisabled()

    const activeCard = within(todaySection).getByTestId('workout-routine-card-11')
    expect(within(activeCard).getByText('0 / 30회')).toBeInTheDocument()
    expect(within(getRoutineItemRow(activeCard, '푸시업')).getByRole('button', { name: '+ 기록' })).toBeDisabled()
  })

  it('counts reps-only entry as 1 set toward goal_type sets while keeping sets-array length accumulation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const routines: WorkoutRoutine[] = [
      {
        id: 12,
        tracker_id: 20,
        name: 'GTG 세트 루틴',
        routine_type: 'regular',
        color: 'emerald',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          {
            id: 121,
            routine_id: 12,
            activity_type_id: 201,
            goal_type: 'sets',
            goal_value: 2,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
          {
            id: 122,
            routine_id: 12,
            activity_type_id: 202,
            goal_type: 'sets',
            goal_value: 3,
            metric_unit: null,
            note: null,
            display_order: 2,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      workoutRoutines: routines,
      entries: [
        {
          id: 910,
          tracker_id: 20,
          activity_type_id: 202,
          activity_type_code: 'squat',
          activity_type_name: '스쿼트',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          ended_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          memo: null,
          details: { sets: [{ reps: 10 }, { reps: 10 }, { reps: 10 }] },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-12')
    expect(within(card).getByText('0 / 2세트')).toBeInTheDocument()
    expect(within(card).getByText('3 / 3세트')).toBeInTheDocument()
    expect(within(card).queryByText('목표 달성')).not.toBeInTheDocument()

    // First reps-only entry (10회 -> +1세트)
    await user.click(within(getRoutineItemRow(card, '푸시업')).getByRole('button', { name: '+ 기록' }))
    let dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('횟수 (회, 선택)'), '10')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(card).getByText('1 / 2세트')).toBeInTheDocument()
      expect(within(card).queryByText('목표 달성')).not.toBeInTheDocument()
    })

    // Second reps-only entry (12회 -> +1세트, reaches 2 / 2세트 & 목표 달성)
    await user.click(within(getRoutineItemRow(card, '푸시업')).getByRole('button', { name: '+ 기록' }))
    dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('횟수 (회, 선택)'), '12')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(card).getByRole('button', { expanded: false })).toHaveTextContent(
        '목표 달성 · 2/2',
      )
    })

    await user.click(within(card).getByRole('button', { expanded: false }))
    expect(within(card).getByText('2 / 2세트')).toBeInTheDocument()
    expect(within(card).getByText('목표 달성')).toBeInTheDocument()
  })

  it('opens prefilled detail modal on + 기록 click and + 측정 modal on benchmark item, while keeping Viewer disabled', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const prefillPushup: ActivityTypeItem = {
      ...WORKOUT_ACTIVITIES[0],
      copy_previous_entry: true,
    }
    const routines: WorkoutRoutine[] = [
      {
        id: 21,
        tracker_id: 20,
        name: '상체 루틴',
        routine_type: 'regular',
        color: 'emerald',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          {
            id: 211,
            routine_id: 21,
            activity_type_id: 201,
            goal_type: 'sets',
            goal_value: 3,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 22,
        tracker_id: 20,
        name: 'PR 측정',
        routine_type: 'benchmark',
        color: 'amber',
        memo: null,
        display_order: 2,
        activated_date: '2026-12-20',
        items: [
          {
            id: 221,
            routine_id: 22,
            activity_type_id: 201,
            goal_type: null,
            goal_value: null,
            metric_unit: '회',
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [prefillPushup, WORKOUT_ACTIVITIES[1]] }],
      workoutRoutines: routines,
      entries: [
        {
          id: 960,
          tracker_id: 20,
          activity_type_id: 201,
          activity_type_code: 'pushup',
          activity_type_name: '푸시업',
          started_at: new Date(2026, 11, 19, 10, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { reps: 15 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-19T01:00:00Z',
          updated_at: '2026-12-19T01:00:00Z',
        },
      ],
    })

    const { rerender } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const regularCard = await screen.findByTestId('workout-routine-card-21')
    const regularRow = getRoutineItemRow(regularCard, '푸시업')
    await user.click(within(regularRow).getByRole('button', { name: '+ 기록' }))

    const dialog = await screen.findByRole('dialog')
    const repsInput = within(dialog).getByLabelText('횟수 (회, 선택)')
    expect(repsInput).toHaveValue(15)
    await user.clear(repsInput)
    await user.type(repsInput, '20')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(regularCard).getByText('1 / 3세트')).toBeInTheDocument()
      expect(screen.getByText('20회')).toBeInTheDocument()
    })

    const benchmarkCard = screen.getByTestId('workout-routine-card-22')
    const benchmarkRow = getRoutineItemRow(benchmarkCard, '푸시업')
    expect(within(benchmarkRow).queryByRole('button', { name: /^⚡/ })).not.toBeInTheDocument()
    expect(within(benchmarkRow).getByRole('button', { name: '+ 측정' })).toBeEnabled()

    // Viewer role disables both + 기록 and + 측정
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, my_role: 'Viewer', activity_types: [prefillPushup] }],
      workoutRoutines: routines,
    })
    rerender(
      <TrackerShell
        key="viewer-check"
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )
    const viewerRegularCard = await screen.findByTestId('workout-routine-card-21')
    expect(
      within(getRoutineItemRow(viewerRegularCard, '푸시업')).getByRole('button', { name: '+ 기록' }),
    ).toBeDisabled()
    const viewerBenchmarkCard = screen.getByTestId('workout-routine-card-22')
    expect(
      within(getRoutineItemRow(viewerBenchmarkCard, '푸시업')).getByRole('button', { name: '+ 측정' }),
    ).toBeDisabled()
  })

  it('shows one-tap button with priority label (reps -> sets -> 직전 기록) only for non-timer regular items with previous entry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))

    const runningActivity: ActivityTypeItem = {
      id: 204,
      tracker_id: 20,
      category: 'workout',
      code: 'running',
      name: '러닝',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, memo: true },
      display_order: 3,
      field_schema: null,
    }
    const stretchActivity: ActivityTypeItem = {
      id: 205,
      tracker_id: 20,
      category: 'workout',
      code: 'stretch',
      name: '스트레칭',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, memo: true },
      display_order: 4,
      field_schema: null,
    }
    const plankActivity: ActivityTypeItem = {
      id: 206,
      tracker_id: 20,
      category: 'workout',
      code: 'plank',
      name: '플랭크',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: true, memo: true },
      display_order: 5,
      field_schema: null,
    }

    const routines: WorkoutRoutine[] = [
      {
        id: 30,
        tracker_id: 20,
        name: '라벨 확인 루틴',
        routine_type: 'regular',
        color: 'emerald',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          {
            id: 301,
            routine_id: 30,
            activity_type_id: 201,
            goal_type: 'sets',
            goal_value: 3,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
          {
            id: 302,
            routine_id: 30,
            activity_type_id: 202,
            goal_type: 'sets',
            goal_value: 3,
            metric_unit: null,
            note: null,
            display_order: 2,
          },
          {
            id: 303,
            routine_id: 30,
            activity_type_id: 205,
            goal_type: 'count',
            goal_value: 1,
            metric_unit: null,
            note: null,
            display_order: 3,
          },
          {
            id: 304,
            routine_id: 30,
            activity_type_id: 204,
            goal_type: 'minutes',
            goal_value: 20,
            metric_unit: null,
            note: null,
            display_order: 4,
          },
          {
            id: 305,
            routine_id: 30,
            activity_type_id: 206,
            goal_type: 'sets',
            goal_value: 2,
            metric_unit: null,
            note: null,
            display_order: 5,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          activity_types: [...WORKOUT_ACTIVITIES, runningActivity, stretchActivity, plankActivity],
        },
      ],
      workoutRoutines: routines,
      entries: [
        {
          id: 971,
          tracker_id: 20,
          activity_type_id: 201,
          activity_type_code: 'pushup',
          activity_type_name: '푸시업',
          started_at: new Date(2026, 11, 19, 10, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { reps: 10 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-19T01:00:00Z',
          updated_at: '2026-12-19T01:00:00Z',
        },
        {
          id: 972,
          tracker_id: 20,
          activity_type_id: 202,
          activity_type_code: 'bench',
          activity_type_name: '벤치프레스',
          started_at: new Date(2026, 11, 19, 10, 5, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { sets: [{ reps: 8, weight_kg: 60 }, { reps: 8, weight_kg: 60 }] },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-19T01:05:00Z',
          updated_at: '2026-12-19T01:05:00Z',
        },
        {
          id: 973,
          tracker_id: 20,
          activity_type_id: 205,
          activity_type_code: 'stretch',
          activity_type_name: '스트레칭',
          started_at: new Date(2026, 11, 19, 10, 10, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-19T01:10:00Z',
          updated_at: '2026-12-19T01:10:00Z',
        },
        {
          id: 974,
          tracker_id: 20,
          activity_type_id: 204,
          activity_type_code: 'running',
          activity_type_name: '러닝',
          started_at: new Date(2026, 11, 19, 10, 15, 0).toISOString(),
          ended_at: new Date(2026, 11, 19, 10, 35, 0).toISOString(),
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-19T01:15:00Z',
          updated_at: '2026-12-19T01:15:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-30')
    expect(
      within(getRoutineItemRow(card, '푸시업')).getByRole('button', { name: '⚡ 10회' }),
    ).toBeInTheDocument()
    expect(
      within(getRoutineItemRow(card, '벤치프레스')).getByRole('button', { name: '⚡ 2세트' }),
    ).toBeInTheDocument()
    expect(
      within(getRoutineItemRow(card, '스트레칭')).getByRole('button', { name: '⚡ 직전 기록' }),
    ).toBeInTheDocument()
    expect(
      within(getRoutineItemRow(card, '러닝')).queryByRole('button', { name: /^⚡/ }),
    ).not.toBeInTheDocument()
    expect(
      within(getRoutineItemRow(card, '플랭크')).queryByRole('button', { name: /^⚡/ }),
    ).not.toBeInTheDocument()
  })

  it('saves immediately with memo: null on one-tap click, prevents duplicate taps, shows toast, and updates progress and timeline', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const routines: WorkoutRoutine[] = [
      {
        id: 40,
        tracker_id: 20,
        name: '원탭 GTG',
        routine_type: 'regular',
        color: 'emerald',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          {
            id: 401,
            routine_id: 40,
            activity_type_id: 201,
            goal_type: 'sets',
            goal_value: 2,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const baseTransport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      workoutRoutines: routines,
      entries: [
        {
          id: 980,
          tracker_id: 20,
          activity_type_id: 201,
          activity_type_code: 'pushup',
          activity_type_name: '푸시업',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          ended_at: null,
          memo: '이전 메모',
          details: { reps: 10 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        },
      ],
    })

    let resolveCreate!: () => void
    const originalCreateEntry = baseTransport.createEntry.bind(baseTransport)
    const createEntrySpy = vi.fn(
      (trackerId: number, payload: Parameters<typeof originalCreateEntry>[1]) =>
        new Promise<Awaited<ReturnType<typeof originalCreateEntry>>>((resolve, reject) => {
          resolveCreate = () => {
            void originalCreateEntry(trackerId, payload).then(resolve, reject)
          }
        }),
    )
    const transport = {
      ...baseTransport,
      createEntry: createEntrySpy,
    }

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-40')
    expect(within(card).getByText('1 / 2세트')).toBeInTheDocument()
    const row = getRoutineItemRow(card, '푸시업')
    const quickLogBtn = within(row).getByRole('button', { name: '⚡ 10회' })

    await user.click(quickLogBtn)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(createEntrySpy).toHaveBeenCalledTimes(1)
    expect(createEntrySpy).toHaveBeenCalledWith(
      20,
      expect.objectContaining({
        activity_type_id: 201,
        memo: null,
        details: { reps: 10 },
      }),
    )
    expect(quickLogBtn).toBeDisabled()

    // Duplicate tap while in-flight is ignored
    await user.click(quickLogBtn)
    expect(createEntrySpy).toHaveBeenCalledTimes(1)

    resolveCreate()

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(card).getByRole('button', { expanded: false })).toHaveTextContent(
        '목표 달성 · 1/1',
      )
      expect(screen.getByRole('status')).toHaveTextContent('푸시업 기록이 저장되었습니다.')
    })

    // Expand completed routine and item to verify 100% progress bar and re-enabled quick-log button
    await user.click(within(card).getByRole('button', { expanded: false }))
    const expandedRow = getRoutineItemRow(card, '푸시업')
    await user.click(within(expandedRow).getByRole('button', { expanded: false }))
    expect(within(card).getByText('2 / 2세트')).toBeInTheDocument()
    expect(within(card).getByText('목표 달성')).toBeInTheDocument()
    const progressBar = expandedRow.querySelector('[style*="width: 100%"]')
    expect(progressBar).not.toBeNull()

    // Timeline has 2 푸시업 entries (10회 each), and only the original one has '이전 메모'
    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getAllByText(/10회/)).toHaveLength(2)
    expect(within(timeline).getAllByText(/이전 메모/)).toHaveLength(1)
    expect(within(expandedRow).getByRole('button', { name: '⚡ 10회' })).toBeEnabled()
  })

  it('shows last-set elapsed badges on active regular routine header and item rows only for today entries', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 12, 0))

    const routines: WorkoutRoutine[] = [
      {
        id: 51,
        tracker_id: 20,
        name: '오늘 운동 루틴',
        routine_type: 'regular',
        color: 'emerald',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          {
            id: 511,
            routine_id: 51,
            activity_type_id: 201,
            goal_type: 'reps',
            goal_value: 50,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
          {
            id: 512,
            routine_id: 51,
            activity_type_id: 202,
            goal_type: 'sets',
            goal_value: 3,
            metric_unit: null,
            note: null,
            display_order: 2,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 52,
        tracker_id: 20,
        name: '미기록 루틴',
        routine_type: 'regular',
        color: 'indigo',
        memo: null,
        display_order: 2,
        activated_date: '2026-12-20',
        items: [
          {
            id: 521,
            routine_id: 52,
            activity_type_id: 202,
            goal_type: 'sets',
            goal_value: 3,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      workoutRoutines: routines,
      entries: [
        {
          id: 991,
          tracker_id: 20,
          activity_type_id: 201,
          activity_type_code: 'pushup',
          activity_type_name: '푸시업',
          started_at: new Date(2026, 11, 20, 10, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { reps: 20 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T01:00:00Z',
          updated_at: '2026-12-20T01:00:00Z',
        },
        {
          id: 992,
          tracker_id: 20,
          activity_type_id: 202,
          activity_type_code: 'bench',
          activity_type_name: '벤치프레스',
          started_at: new Date(2026, 11, 19, 10, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { sets: [{ reps: 10 }] },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-19T01:00:00Z',
          updated_at: '2026-12-19T01:00:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const activeCard = await screen.findByTestId('workout-routine-card-51')
    expect(within(activeCard).getByText('마지막 세트 12분 전')).toBeInTheDocument()
    expect(within(getRoutineItemRow(activeCard, '푸시업')).getByText('12분 전')).toBeInTheDocument()
    expect(within(getRoutineItemRow(activeCard, '벤치프레스')).queryByText(/전$/)).not.toBeInTheDocument()

    const unstartedCard = screen.getByTestId('workout-routine-card-52')
    expect(within(unstartedCard).queryByText(/마지막 세트/)).not.toBeInTheDocument()
    expect(within(getRoutineItemRow(unstartedCard, '벤치프레스')).queryByText(/전$/)).not.toBeInTheDocument()
  })

  it('shows last-set elapsed badges on benchmark routine using ended_at ?? started_at and omits unlogged items', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 20, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const benchmarkRoutine: WorkoutRoutine = {
      id: 53,
      tracker_id: 20,
      name: '체력 측정 루틴',
      routine_type: 'benchmark',
      color: 'amber',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 531,
          routine_id: 53,
          activity_type_id: 201,
          goal_type: null,
          goal_value: null,
          metric_unit: '회',
          note: null,
          display_order: 1,
        },
        {
          id: 532,
          routine_id: 53,
          activity_type_id: 202,
          goal_type: null,
          goal_value: null,
          metric_unit: 'kg',
          note: null,
          display_order: 2,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }

    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      workoutRoutines: [benchmarkRoutine],
      entries: [
        {
          id: 993,
          tracker_id: 20,
          activity_type_id: 201,
          activity_type_code: 'pushup',
          activity_type_name: '푸시업',
          started_at: new Date(2026, 11, 20, 10, 0, 0).toISOString(),
          ended_at: new Date(2026, 11, 20, 10, 15, 0).toISOString(),
          memo: null,
          details: { is_benchmark: true, metric_value: 45, unit: '회' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T01:00:00Z',
          updated_at: '2026-12-20T01:00:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-53')
    expect(within(card).getByText('마지막 세트 5분 전')).toBeInTheDocument()
    await user.click(within(getRoutineItemRow(card, '푸시업')).getByRole('button', { expanded: false }))
    expect(within(getRoutineItemRow(card, '푸시업')).getByText('5분 전')).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '벤치프레스')).queryByText(/전$/)).not.toBeInTheDocument()
  })

  it('shows 진행 중 on routine header and item row when an Active Timer is running for that activity', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 10, 0))

    const runningActivity: ActivityTypeItem = {
      id: 204,
      tracker_id: 20,
      category: 'workout',
      code: 'running',
      name: '러닝',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, memo: true },
      display_order: 3,
      field_schema: null,
    }

    const routine: WorkoutRoutine = {
      id: 54,
      tracker_id: 20,
      name: '유산소 루틴',
      routine_type: 'regular',
      color: 'emerald',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 541,
          routine_id: 54,
          activity_type_id: 204,
          goal_type: 'minutes',
          goal_value: 30,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 542,
          routine_id: 54,
          activity_type_id: 201,
          goal_type: 'reps',
          goal_value: 50,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [...WORKOUT_ACTIVITIES, runningActivity] }],
      workoutRoutines: [routine],
      entries: [
        {
          id: 994,
          tracker_id: 20,
          activity_type_id: 204,
          activity_type_code: 'running',
          activity_type_name: '러닝',
          started_at: new Date(2026, 11, 20, 10, 5, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T01:05:00Z',
          updated_at: '2026-12-20T01:05:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-54')
    expect(within(card).getByText('마지막 세트 진행 중')).toBeInTheDocument()
    const runningRow = getRoutineItemRow(card, '러닝')
    expect(within(runningRow).queryByText('진행 중')).not.toBeInTheDocument()
    expect(within(runningRow).getByRole('button', { name: /05:00/ })).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '푸시업')).queryByText(/전$|진행 중/)).not.toBeInTheDocument()
  })

  it('updates elapsed badges immediately to 방금 전 on quick-log or + 측정 and refreshes every 60 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const routines: WorkoutRoutine[] = [
      {
        id: 55,
        tracker_id: 20,
        name: '즉시 갱신 루틴',
        routine_type: 'regular',
        color: 'emerald',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          {
            id: 551,
            routine_id: 55,
            activity_type_id: 201,
            goal_type: 'sets',
            goal_value: 3,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 56,
        tracker_id: 20,
        name: '측정 갱신 루틴',
        routine_type: 'benchmark',
        color: 'amber',
        memo: null,
        display_order: 2,
        activated_date: '2026-12-20',
        items: [
          {
            id: 561,
            routine_id: 56,
            activity_type_id: 202,
            goal_type: null,
            goal_value: null,
            metric_unit: 'kg',
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      workoutRoutines: routines,
      entries: [
        {
          id: 995,
          tracker_id: 20,
          activity_type_id: 201,
          activity_type_code: 'pushup',
          activity_type_name: '푸시업',
          started_at: new Date(2026, 11, 19, 10, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { reps: 10 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-19T01:00:00Z',
          updated_at: '2026-12-19T01:00:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const regularCard = await screen.findByTestId('workout-routine-card-55')
    const benchmarkCard = screen.getByTestId('workout-routine-card-56')
    expect(within(regularCard).queryByText(/마지막 세트/)).not.toBeInTheDocument()
    expect(within(benchmarkCard).queryByText(/마지막 세트/)).not.toBeInTheDocument()

    // One-tap quick log -> immediately shows 방금 전
    await user.click(within(getRoutineItemRow(regularCard, '푸시업')).getByRole('button', { name: '⚡ 10회' }))
    await waitFor(() => {
      expect(within(regularCard).getByText('마지막 세트 방금 전')).toBeInTheDocument()
      expect(within(getRoutineItemRow(regularCard, '푸시업')).getByText('방금 전')).toBeInTheDocument()
    })

    // Advance 120 seconds (two 60s interval ticks) -> updates to 1분 전
    await vi.advanceTimersByTimeAsync(120_000)
    await waitFor(() => {
      expect(within(regularCard).getByText('마지막 세트 1분 전')).toBeInTheDocument()
      expect(within(getRoutineItemRow(regularCard, '푸시업')).getByText('1분 전')).toBeInTheDocument()
    })

    // Log benchmark item -> immediately shows 방금 전
    await user.click(within(getRoutineItemRow(benchmarkCard, '벤치프레스')).getByRole('button', { name: '+ 측정' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('측정값 (kg)'), '80')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(benchmarkCard).getByRole('button', { expanded: false })).toHaveTextContent(
        '측정 완료 · 1/1',
      )
    })
    await user.click(within(benchmarkCard).getByRole('button', { expanded: false }))
    await user.click(within(getRoutineItemRow(benchmarkCard, '벤치프레스')).getByRole('button', { expanded: false }))
    expect(within(benchmarkCard).getByText('마지막 세트 방금 전')).toBeInTheDocument()
    expect(within(getRoutineItemRow(benchmarkCard, '벤치프레스')).getByText('방금 전')).toBeInTheDocument()

    // Advance another 120 seconds -> regular is 3분 전, benchmark is 2분 전
    await vi.advanceTimersByTimeAsync(120_000)
    await waitFor(() => {
      expect(within(regularCard).getByText('마지막 세트 3분 전')).toBeInTheDocument()
      expect(within(getRoutineItemRow(regularCard, '푸시업')).getByText('3분 전')).toBeInTheDocument()
      expect(within(benchmarkCard).getByText('마지막 세트 2분 전')).toBeInTheDocument()
      expect(within(getRoutineItemRow(benchmarkCard, '벤치프레스')).getByText('2분 전')).toBeInTheDocument()
    })
  })

  it('renders muscle group target in default empty state, filters inline picker to active group activities, persists 0-set pending rows in localStorage, and allows × removal', async () => {
    const user = userEvent.setup()
    const muscleGroups: WorkoutMuscleGroup[] = [
      {
        id: 1,
        tracker_id: 20,
        name: '가슴',
        color: 'rose',
        display_order: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
      {
        id: 2,
        tracker_id: 20,
        name: '등',
        color: 'sky',
        display_order: 2,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]
    const activities: ActivityTypeItem[] = [
      {
        ...WORKOUT_ACTIVITIES[1],
        id: 202,
        name: '벤치프레스',
        muscle_group_id: 1,
      },
      {
        id: 204,
        tracker_id: 20,
        category: 'workout',
        code: 'incline_db_press',
        name: '인클라인 덤벨 프레스',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: false,
        muscle_group_id: 1,
        template_fields: { sets: true, reps: false, memo: true },
        display_order: 3,
        field_schema: null,
      },
      {
        id: 205,
        tracker_id: 20,
        category: 'workout',
        code: 'inactive_fly',
        name: '비활성 플라이',
        source_type: 'custom',
        supports_timer: false,
        is_active: false,
        standalone: false,
        muscle_group_id: 1,
        template_fields: { sets: true, reps: false, memo: true },
        display_order: 4,
        field_schema: null,
      },
      {
        id: 206,
        tracker_id: 20,
        category: 'workout',
        code: 'lat_pulldown',
        name: '랫풀다운',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: false,
        muscle_group_id: 2,
        template_fields: { sets: true, reps: false, memo: true },
        display_order: 5,
        field_schema: null,
      },
    ]
    const tracker: TrackerDetail = {
      ...WORKOUT_TRACKER,
      activity_types: activities,
    }
    const routines: WorkoutRoutine[] = [
      {
        id: 61,
        tracker_id: 20,
        name: '상체 분할',
        routine_type: 'regular',
        color: 'rose',
        memo: null,
        display_order: 1,
        activated_date: null,
        items: [
          {
            id: 610,
            routine_id: 61,
            activity_type_id: null,
            muscle_group_id: 1,
            goal_type: 'sets',
            goal_value: 12,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [tracker],
      muscleGroups,
      workoutRoutines: routines,
    })

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    // Activate standby routine
    const topBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(topBar).getByRole('button', { name: '+ 상체 분할' }))

    const card = await screen.findByTestId('workout-routine-card-61')
    expect(within(card).getByText('가슴')).toBeInTheDocument()
    expect(within(card).getByText('0 / 12세트')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: '+ 활동 추가' })).toBeInTheDocument()
    // Default empty state: no activity rows shown
    expect(within(card).queryByText('벤치프레스')).not.toBeInTheDocument()
    expect(within(card).queryByText('인클라인 덤벨 프레스')).not.toBeInTheDocument()

    // Open inline picker -> only active 가슴 activities appear
    await user.click(within(card).getByRole('button', { name: '+ 활동 추가' }))
    const picker = within(card).getByRole('region', { name: '가슴 활동 선택' })
    expect(within(picker).getByRole('button', { name: '벤치프레스' })).toBeInTheDocument()
    expect(within(picker).getByRole('button', { name: '인클라인 덤벨 프레스' })).toBeInTheDocument()
    expect(within(picker).queryByRole('button', { name: '비활성 플라이' })).not.toBeInTheDocument()
    expect(within(picker).queryByRole('button', { name: '랫풀다운' })).not.toBeInTheDocument()

    // Select 벤치프레스 -> added as 0-set pending row with × remove button
    await user.click(within(picker).getByRole('button', { name: '벤치프레스' }))
    expect(within(card).queryByRole('region', { name: '가슴 활동 선택' })).not.toBeInTheDocument()
    const benchRow = getRoutineItemRow(card, '벤치프레스')
    expect(within(benchRow).getByText('0세트')).toBeInTheDocument()
    expect(within(benchRow).getByRole('button', { name: '벤치프레스 제거' })).toBeInTheDocument()

    // Re-open picker -> 벤치프레스 is no longer listed
    await user.click(within(card).getByRole('button', { name: '+ 활동 추가' }))
    const picker2 = within(card).getByRole('region', { name: '가슴 활동 선택' })
    expect(within(picker2).queryByRole('button', { name: '벤치프레스' })).not.toBeInTheDocument()
    expect(within(picker2).getByRole('button', { name: '인클라인 덤벨 프레스' })).toBeInTheDocument()

    // Remove 벤치프레스 via × -> disappears from rows and returns to picker
    await user.click(within(benchRow).getByRole('button', { name: '벤치프레스 제거' }))
    expect(within(card).queryByRole('button', { name: '벤치프레스 제거' })).not.toBeInTheDocument()
    const picker3 = within(card).getByRole('region', { name: '가슴 활동 선택' })
    expect(within(picker3).getByRole('button', { name: '벤치프레스' })).toBeInTheDocument()

    // Add 벤치프레스 again and verify localStorage persistence across remount
    await user.click(within(picker3).getByRole('button', { name: '벤치프레스' }))
    expect(within(card).getByText('벤치프레스')).toBeInTheDocument()

    unmount()
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const remountedCard = await screen.findByTestId('workout-routine-card-61')
    expect(within(remountedCard).getByText('벤치프레스')).toBeInTheDocument()
    expect(within(getRoutineItemRow(remountedCard, '벤치프레스')).getByRole('button', { name: '벤치프레스 제거' })).toBeInTheDocument()
  })

  it('aggregates DB entries across muscle group activities, hides × on >=1 set or Active Timer, supports ⚡ quick-log/+ 기록/timer, and transitions to 목표 달성', async () => {
    const user = userEvent.setup()
    const now = new Date()
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    const yesterdayIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()
    const todayIso = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0).toISOString()

    const muscleGroups: WorkoutMuscleGroup[] = [
      {
        id: 1,
        tracker_id: 20,
        name: '가슴',
        color: 'rose',
        display_order: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]
    const activities: ActivityTypeItem[] = [
      {
        ...WORKOUT_ACTIVITIES[1],
        id: 202,
        name: '벤치프레스',
        muscle_group_id: 1,
      },
      {
        id: 204,
        tracker_id: 20,
        category: 'workout',
        code: 'incline_db_press',
        name: '인클라인 덤벨 프레스',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: true,
        muscle_group_id: 1,
        template_fields: { sets: true, reps: false, memo: true },
        display_order: 3,
        field_schema: null,
      },
      {
        id: 207,
        tracker_id: 20,
        category: 'workout',
        code: 'plank_hold',
        name: '플랭크 홀드',
        source_type: 'custom',
        supports_timer: true,
        is_active: true,
        standalone: false,
        muscle_group_id: 1,
        template_fields: { sets: false, reps: false, memo: false },
        display_order: 4,
        field_schema: null,
      },
    ]
    const tracker: TrackerDetail = {
      ...WORKOUT_TRACKER,
      activity_types: activities,
    }
    const routines: WorkoutRoutine[] = [
      {
        id: 62,
        tracker_id: 20,
        name: '가슴 집중',
        routine_type: 'regular',
        color: 'rose',
        memo: null,
        display_order: 1,
        activated_date: todayKey,
        items: [
          {
            id: 620,
            routine_id: 62,
            activity_type_id: null,
            muscle_group_id: 1,
            goal_type: 'sets',
            goal_value: 4,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [tracker],
      muscleGroups,
      workoutRoutines: routines,
      entries: [
        // Yesterday entry for 벤치프레스 -> enables ⚡ quick-log without counting toward today
        {
          id: 901,
          tracker_id: 20,
          activity_type_id: 202,
          activity_type_code: 'bench',
          activity_type_name: '벤치프레스',
          started_at: yesterdayIso,
          ended_at: null,
          memo: null,
          details: { sets: [{ weight_kg: 60, reps: 10 }, { weight_kg: 60, reps: 10 }] },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: yesterdayIso,
          updated_at: yesterdayIso,
        },
        // Today benchmark entry on 인클라인 덤벨 프레스 -> must be excluded from muscle group aggregation
        {
          id: 902,
          tracker_id: 20,
          activity_type_id: 204,
          activity_type_code: 'incline_db_press',
          activity_type_name: '인클라인 덤벨 프레스',
          started_at: todayIso,
          ended_at: null,
          memo: null,
          details: { is_benchmark: true, metric_value: 15, unit: '회' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: todayIso,
          updated_at: todayIso,
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-62')
    // Benchmark entry does not surface 인클라인 덤벨 프레스 or count toward 0 / 4세트
    expect(within(card).getByText('0 / 4세트')).toBeInTheDocument()
    expect(within(card).queryByText('인클라인 덤벨 프레스')).not.toBeInTheDocument()
    expect(within(card).queryByText('목표 달성')).not.toBeInTheDocument()

    // Add 벤치프레스 via inline picker, then one-tap ⚡ 2세트 quick-log
    await user.click(within(card).getByRole('button', { name: '+ 활동 추가' }))
    const picker = within(card).getByRole('region', { name: '가슴 활동 선택' })
    await user.click(within(picker).getByRole('button', { name: '벤치프레스' }))

    const benchRow = getRoutineItemRow(card, '벤치프레스')
    expect(within(benchRow).getByRole('button', { name: '벤치프레스 제거' })).toBeInTheDocument()
    await user.click(within(benchRow).getByRole('button', { name: '⚡ 2세트' }))

    await waitFor(() => {
      expect(within(card).getByText('2 / 4세트')).toBeInTheDocument()
      expect(within(card).getByText(/마지막 세트/)).toBeInTheDocument()
      expect(within(getRoutineItemRow(card, '벤치프레스')).getByText('2세트')).toBeInTheDocument()
      expect(
        within(getRoutineItemRow(card, '벤치프레스')).queryByRole('button', {
          name: '벤치프레스 제거',
        }),
      ).not.toBeInTheDocument()
    })

    // Log 인클라인 덤벨 프레스 via standalone button (+ detail modal) -> auto-appears in 가슴 without × and sums to 4 / 4세트 (목표 달성)
    const topBar = screen.getByTestId('workout-today-top-bar')
    await user.click(within(topBar).getByRole('button', { name: '인클라인 덤벨 프레스' }))
    const modal = await screen.findByRole('dialog')
    await user.click(within(modal).getByRole('button', { name: '+ 세트 추가' }))
    for (const repsInput of within(modal).getAllByLabelText(/횟수/)) {
      await user.type(repsInput, '10')
    }
    await user.click(within(modal).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(card).getByRole('button', { expanded: false })).toHaveTextContent(
        '목표 달성 · 1/1',
      )
    })
    // Expand completed routine and muscle group item to inspect child rows and add timer activity
    await user.click(within(card).getByRole('button', { expanded: false }))
    await user.click(within(getRoutineItemRow(card, '가슴')).getByRole('button', { expanded: false }))
    expect(within(card).getByText('4 / 4세트')).toBeInTheDocument()
    expect(within(card).getByText('목표 달성')).toBeInTheDocument()
    const inclineRow = getRoutineItemRow(card, '인클라인 덤벨 프레스')
    expect(within(inclineRow).getByText('2세트')).toBeInTheDocument()
    expect(within(inclineRow).queryByRole('button', { name: '인클라인 덤벨 프레스 제거' })).not.toBeInTheDocument()

    // Add timer-enabled 플랭크 홀드 and start timer via + 기록 -> × disappears and 진행 중 badge shows
    await user.click(within(card).getByRole('button', { name: '+ 활동 추가' }))
    const picker2 = within(card).getByRole('region', { name: '가슴 활동 선택' })
    await user.click(within(picker2).getByRole('button', { name: '플랭크 홀드' }))
    const plankRow = getRoutineItemRow(card, '플랭크 홀드')
    expect(within(plankRow).getByRole('button', { name: '플랭크 홀드 제거' })).toBeInTheDocument()
    await user.click(within(plankRow).getByRole('button', { name: '+ 기록' }))
    const timerModal = await screen.findByRole('dialog')
    await user.click(within(timerModal).getByRole('button', { name: '타이머 시작' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(card).getByText('마지막 세트 진행 중')).toBeInTheDocument()
      const runningPlankRow = getRoutineItemRow(card, '플랭크 홀드')
      expect(within(runningPlankRow).queryByText('진행 중')).not.toBeInTheDocument()
      expect(within(runningPlankRow).getByRole('button', { name: /00:00/ })).toBeInTheDocument()
      expect(
        within(runningPlankRow).queryByRole('button', { name: '플랭크 홀드 제거' }),
      ).not.toBeInTheDocument()
    })
  })

  it('accumulates seconds and minutes goals without double-counting or per-entry minute rounding', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))

    const ankleStretch: ActivityTypeItem = {
      id: 210,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_stretch',
      name: '발목 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: false,
        memo: true,
      },
      display_order: 3,
      field_schema: null,
    }
    const calfStretch: ActivityTypeItem = {
      id: 211,
      tracker_id: 20,
      category: 'workout',
      code: 'calf_stretch',
      name: '종아리 늘리기',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: false,
        memo: true,
      },
      display_order: 4,
      field_schema: null,
    }
    const routines: WorkoutRoutine[] = [
      {
        id: 70,
        tracker_id: 20,
        name: '가동성 루틴',
        routine_type: 'regular',
        color: 'teal',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          {
            id: 701,
            routine_id: 70,
            activity_type_id: 210,
            goal_type: 'seconds',
            goal_value: 90,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
          {
            id: 702,
            routine_id: 70,
            activity_type_id: 211,
            goal_type: 'minutes',
            goal_value: 2,
            metric_unit: null,
            note: null,
            display_order: 2,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [...WORKOUT_ACTIVITIES, ankleStretch, calfStretch] }],
      workoutRoutines: routines,
      entries: [
        // Entry with BOTH duration_seconds (30) and ended_at - started_at (300s): duration_seconds wins
        {
          id: 970,
          tracker_id: 20,
          activity_type_id: 210,
          activity_type_code: 'ankle_stretch',
          activity_type_name: '발목 스트레칭',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          ended_at: new Date(2026, 11, 20, 9, 5, 0).toISOString(),
          memo: null,
          details: { duration_seconds: 30 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        },
        // Completed Active Timer (45s) without duration_seconds
        {
          id: 971,
          tracker_id: 20,
          activity_type_id: 210,
          activity_type_code: 'ankle_stretch',
          activity_type_name: '발목 스트레칭',
          started_at: new Date(2026, 11, 20, 9, 10, 0).toISOString(),
          ended_at: new Date(2026, 11, 20, 9, 10, 45).toISOString(),
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:10:00Z',
          updated_at: '2026-12-20T00:10:00Z',
        },
        // Two 30s entries for minutes goal -> sums to 60s -> 1분 (not 0 or 2분)
        {
          id: 972,
          tracker_id: 20,
          activity_type_id: 211,
          activity_type_code: 'calf_stretch',
          activity_type_name: '종아리 늘리기',
          started_at: new Date(2026, 11, 20, 9, 20, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { duration_seconds: 30 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:20:00Z',
          updated_at: '2026-12-20T00:20:00Z',
        },
        {
          id: 973,
          tracker_id: 20,
          activity_type_id: 211,
          activity_type_code: 'calf_stretch',
          activity_type_name: '종아리 늘리기',
          started_at: new Date(2026, 11, 20, 9, 21, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { duration_seconds: 30 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:21:00Z',
          updated_at: '2026-12-20T00:21:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-70')
    expect(within(getRoutineItemRow(card, '발목 스트레칭')).getByText('75 / 90초')).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '종아리 늘리기')).getByText('1 / 2분')).toBeInTheDocument()
  })

  it('shows unit-aware left/right status badges for side-enabled individual and muscle-group child activities with both-sides highlight', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const makeSideActivity = (
      id: number,
      code: string,
      name: string,
      extra?: Partial<ActivityTypeItem>,
    ): ActivityTypeItem => ({
      id,
      tracker_id: 20,
      category: 'workout',
      code,
      name,
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: true,
        memo: true,
      },
      display_order: id,
      field_schema: null,
      ...extra,
    })

    const muscleGroups: WorkoutMuscleGroup[] = [
      {
        id: 50,
        tracker_id: 20,
        name: '하체',
        color: 'teal',
        display_order: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const activities: ActivityTypeItem[] = [
      makeSideActivity(301, 'sec_side', '발목 밀기'),
      makeSideActivity(302, 'min_side', '종아리 스트레칭'),
      makeSideActivity(303, 'rep_side', '원암 덤벨 로우', {
        template_fields: { sets: false, reps: true, duration_seconds: false, side: true, memo: true },
      }),
      makeSideActivity(304, 'set_side', '원레그 스쿼트', {
        template_fields: { sets: true, reps: false, duration_seconds: false, side: true, memo: true },
        muscle_group_id: 50,
      }),
      makeSideActivity(305, 'cnt_side', '고관절 열기'),
      makeSideActivity(306, 'none_side', '자유 균형잡기'),
      makeSideActivity(307, 'mg_pending_side', '사이드 플랭크', { muscle_group_id: 50 }),
      {
        id: 308,
        tracker_id: 20,
        category: 'workout',
        code: 'no_side',
        name: '양측 스트레칭',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: false,
        template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
        display_order: 308,
        field_schema: null,
      },
    ]

    const makeEntry = (
      id: number,
      activity: ActivityTypeItem,
      details: Record<string, unknown>,
    ) => ({
      id,
      tracker_id: 20,
      activity_type_id: activity.id,
      activity_type_code: activity.code,
      activity_type_name: activity.name,
      started_at: new Date(2026, 11, 20, 9, id - 1000, 0).toISOString(),
      ended_at: null,
      memo: null,
      details,
      created_by: 1,
      created_by_name: '장준',
      updated_by: 1,
      updated_by_name: '장준',
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    })

    const routines: WorkoutRoutine[] = [
      {
        id: 80,
        tracker_id: 20,
        name: '편측 루틴',
        routine_type: 'regular',
        color: 'teal',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          { id: 801, routine_id: 80, activity_type_id: 301, goal_type: 'seconds', goal_value: 60, metric_unit: null, note: null, display_order: 1 },
          { id: 802, routine_id: 80, activity_type_id: 302, goal_type: 'minutes', goal_value: 2, metric_unit: null, note: null, display_order: 2 },
          { id: 803, routine_id: 80, activity_type_id: 303, goal_type: 'reps', goal_value: 20, metric_unit: null, note: null, display_order: 3 },
          { id: 804, routine_id: 80, activity_type_id: null, muscle_group_id: 50, goal_type: 'sets', goal_value: 4, metric_unit: null, note: null, display_order: 4 },
          { id: 805, routine_id: 80, activity_type_id: 305, goal_type: 'count', goal_value: 2, metric_unit: null, note: null, display_order: 5 },
          { id: 806, routine_id: 80, activity_type_id: 306, goal_type: 'none', goal_value: null, metric_unit: null, note: null, display_order: 6 },
          { id: 807, routine_id: 80, activity_type_id: 308, goal_type: 'seconds', goal_value: 60, metric_unit: null, note: null, display_order: 7 },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: activities }],
      muscleGroups,
      workoutRoutines: routines,
      entries: [
        makeEntry(1001, activities[0], { side: '좌', duration_seconds: 30 }),
        makeEntry(1002, activities[1], { side: '좌', duration_seconds: 30 }),
        makeEntry(1003, activities[2], { side: '좌', reps: 10 }),
        makeEntry(1004, activities[2], { side: '우', reps: 10 }),
        makeEntry(1005, activities[3], { side: '좌', sets: [{ reps: 8 }, { reps: 8 }] }),
        makeEntry(1006, activities[4], { side: '좌', duration_seconds: 20 }),
        makeEntry(1007, activities[5], { side: '우', duration_seconds: 20 }),
        makeEntry(1008, activities[7], { duration_seconds: 30 }),
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-80')

    // seconds (incomplete - only left done)
    const secBadge = within(getRoutineItemRow(card, '발목 밀기')).getByText('좌 30초 · 우 0초')
    expect(secBadge).not.toHaveAttribute('data-side-complete')

    // minutes (30s rounds to 1분 on left)
    const minBadge = within(getRoutineItemRow(card, '종아리 스트레칭')).getByText('좌 1분 · 우 0분')
    expect(minBadge).not.toHaveAttribute('data-side-complete')

    // reps (both sides > 0 -> completed item collapsed by default, expand to check badge)
    await user.click(within(getRoutineItemRow(card, '원암 덤벨 로우')).getByRole('button', { expanded: false }))
    const repBadge = within(getRoutineItemRow(card, '원암 덤벨 로우')).getByText('좌 10회 · 우 10회')
    expect(repBadge).toHaveAttribute('data-side-complete', 'true')

    // muscle-group child activity row (sets)
    const mgSetBadge = within(getRoutineItemRow(card, '원레그 스쿼트')).getByText('좌 2세트 · 우 0세트')
    expect(mgSetBadge).not.toHaveAttribute('data-side-complete')

    // count & none
    expect(within(getRoutineItemRow(card, '고관절 열기')).getByText('좌 1 · 우 0')).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '자유 균형잡기')).getByText('좌 0 · 우 1')).toBeInTheDocument()

    // side: false activity does NOT render left/right badge and keeps ⚡ 직전 기록 label
    const noSideRow = getRoutineItemRow(card, '양측 스트레칭')
    expect(within(noSideRow).queryByText(/좌 .* · 우 /)).not.toBeInTheDocument()
    expect(within(noSideRow).getByRole('button', { name: '⚡ 직전 기록' })).toBeInTheDocument()

    // Pending muscle-group child activity with side: true shows 0/0 badge
    await user.click(within(card).getByRole('button', { name: '+ 활동 추가' }))
    const picker = within(card).getByRole('region', { name: '하체 활동 선택' })
    await user.click(within(picker).getByRole('button', { name: '사이드 플랭크' }))
    expect(within(getRoutineItemRow(card, '사이드 플랭크')).getByText('좌 0세트 · 우 0세트')).toBeInTheDocument()
  })

  it('shows opposite-side one-tap ⚡ labels, flips side immediately with memo: null, updates badge/progress/toast, and guards Viewer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const activities: ActivityTypeItem[] = [
      {
        id: 401,
        tracker_id: 20,
        category: 'workout',
        code: 'ankle_hold',
        name: '발목 밀기',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: false,
        template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
        display_order: 1,
        field_schema: null,
      },
      {
        id: 402,
        tracker_id: 20,
        category: 'workout',
        code: 'one_arm_row',
        name: '원암 로우',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: false,
        template_fields: { sets: false, reps: true, duration_seconds: false, side: true, memo: true },
        display_order: 2,
        field_schema: null,
      },
      {
        id: 403,
        tracker_id: 20,
        category: 'workout',
        code: 'pistol_squat',
        name: '원레그 스쿼트',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: false,
        template_fields: { sets: true, reps: false, duration_seconds: false, side: true, memo: true },
        display_order: 3,
        field_schema: null,
      },
      {
        id: 404,
        tracker_id: 20,
        category: 'workout',
        code: 'side_balance',
        name: '균형 서기',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: false,
        template_fields: { sets: false, reps: false, duration_seconds: false, side: true, memo: true },
        display_order: 4,
        field_schema: null,
      },
      {
        id: 405,
        tracker_id: 20,
        category: 'workout',
        code: 'no_prev_side',
        name: '종아리 늘리기',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: false,
        template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
        display_order: 5,
        field_schema: null,
      },
      {
        id: 406,
        tracker_id: 20,
        category: 'workout',
        code: 'side_timer',
        name: '사이드 홀드',
        source_type: 'custom',
        supports_timer: true,
        is_active: true,
        standalone: false,
        template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
        display_order: 6,
        field_schema: null,
      },
    ]

    const makeEntry = (id: number, activity: ActivityTypeItem, details: Record<string, unknown>, memo: string | null = null) => ({
      id,
      tracker_id: 20,
      activity_type_id: activity.id,
      activity_type_code: activity.code,
      activity_type_name: activity.name,
      started_at: new Date(2026, 11, 20, 9, id - 1100, 0).toISOString(),
      ended_at: null,
      memo,
      details,
      created_by: 1,
      created_by_name: '장준',
      updated_by: 1,
      updated_by_name: '장준',
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    })

    const routines: WorkoutRoutine[] = [
      {
        id: 90,
        tracker_id: 20,
        name: '반대편 루틴',
        routine_type: 'regular',
        color: 'teal',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: activities.map((a, idx) => ({
          id: 900 + idx,
          routine_id: 90,
          activity_type_id: a.id,
          goal_type: a.id === 401 ? 'seconds' : 'none',
          goal_value: a.id === 401 ? 60 : null,
          metric_unit: null,
          note: null,
          display_order: idx + 1,
        })),
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: activities }],
      workoutRoutines: routines,
      entries: [
        makeEntry(1101, activities[0], { side: '좌', duration_seconds: 30 }, '이전 메모'),
        makeEntry(1102, activities[1], { side: '좌', reps: 10 }),
        makeEntry(1103, activities[2], { side: '좌', sets: [{ reps: 8 }, { reps: 8 }, { reps: 8 }] }),
        makeEntry(1104, activities[3], { side: '좌' }),
        makeEntry(1105, activities[4], { duration_seconds: 30 }),
        makeEntry(1106, activities[5], { side: '좌', duration_seconds: 30 }),
      ],
    })

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-90')
    const ankleRow = getRoutineItemRow(card, '발목 밀기')
    expect(within(ankleRow).getByRole('button', { name: '⚡ 우 · 30초' })).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '원암 로우')).getByRole('button', { name: '⚡ 우 · 10회' })).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '원레그 스쿼트')).getByRole('button', { name: '⚡ 우 · 3세트' })).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '균형 서기')).getByRole('button', { name: '⚡ 우' })).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '종아리 늘리기')).getByRole('button', { name: '⚡ 좌 · 30초' })).toBeInTheDocument()
    expect(within(getRoutineItemRow(card, '사이드 홀드')).queryByRole('button', { name: /^⚡/ })).not.toBeInTheDocument()

    // One-tap ⚡ 우 · 30초 -> saves immediately without modal, completes 발목 밀기 (collapsed in-place) & shows toast
    await user.click(within(ankleRow).getByRole('button', { name: '⚡ 우 · 30초' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(ankleRow).getByRole('button', { expanded: false })).toHaveTextContent('60 / 60초')
      expect(within(card).getByText('목표 달성')).toBeInTheDocument()
      expect(screen.getByText('발목 밀기 기록이 저장되었습니다.')).toBeInTheDocument()
    })
    // Expand completed item to verify flipped quick-log button & both-sides badge
    await user.click(within(ankleRow).getByRole('button', { expanded: false }))
    expect(within(ankleRow).getByRole('button', { name: '⚡ 좌 · 30초' })).toBeInTheDocument()
    const badge = within(ankleRow).getByText('좌 30초 · 우 30초')
    expect(badge).toHaveAttribute('data-side-complete', 'true')
    expect(within(ankleRow).getByText('60 / 60초')).toBeInTheDocument()

    const savedEntries = await transport.listEntries(20, { limit: 100 })
    const newestAnkle = savedEntries.items.find((e) => e.activity_type_id === 401 && e.id !== 1101)
    expect(newestAnkle).toBeDefined()
    expect(newestAnkle?.memo).toBeNull()
    expect(newestAnkle?.details).toEqual({ side: '우', duration_seconds: 30 })

    // Viewer read-only: no ⚡ button shown
    unmount()
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, my_role: 'Viewer', activity_types: activities }],
      workoutRoutines: routines,
      entries: [makeEntry(1101, activities[0], { side: '좌', duration_seconds: 30 })],
    })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )
    const viewerCard = await screen.findByTestId('workout-routine-card-90')
    expect(within(viewerCard).queryByRole('button', { name: /^⚡/ })).not.toBeInTheDocument()
  })

  it('checks restricted rule confirmation against the flipped opposite side on one-tap quick-log and prevents duplicate taps', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const ankleActivity: ActivityTypeItem = {
      id: 410,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_rule',
      name: '발목 스트레칭',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const routines: WorkoutRoutine[] = [
      {
        id: 95,
        tracker_id: 20,
        name: '제한 규칙 루틴',
        routine_type: 'regular',
        color: 'teal',
        memo: null,
        display_order: 1,
        activated_date: '2026-12-20',
        items: [
          {
            id: 950,
            routine_id: 95,
            activity_type_id: 410,
            goal_type: 'seconds',
            goal_value: 60,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
        created_by: 1,
        updated_by: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [ankleActivity] }],
      workoutRoutines: routines,
      routineRules: [
        {
          id: 500,
          tracker_id: 20,
          name: '우측 주의',
          intent: 'restricted',
          rule_type: 'daily_window',
          source_activity_type_ids: [],
          target_activity_type_ids: [410],
          target_activity_filters: { '410': { side: ['우'] } },
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          daily_start: '00:00',
          daily_end: '23:59',
          message: '우측 발목 통증 주의',
          is_enabled: true,
          display_order: 0,
          created_by: 1,
          updated_by: 1,
          created_at: '2026-12-19T00:00:00Z',
          updated_at: '2026-12-19T00:00:00Z',
        },
      ],
      entries: [
        {
          id: 1201,
          tracker_id: 20,
          activity_type_id: 410,
          activity_type_code: 'ankle_rule',
          activity_type_name: '발목 스트레칭',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { side: '좌', duration_seconds: 30 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        },
      ],
    })

    const origCreateEntry = transport.createEntry.bind(transport)
    let resolveCreate!: () => void
    let createCalls = 0
    vi.spyOn(transport, 'createEntry').mockImplementation(async (trackerId, payload) => {
      createCalls += 1
      await new Promise<void>((resolve) => {
        resolveCreate = resolve
      })
      return origCreateEntry(trackerId, payload)
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-95')
    const row = getRoutineItemRow(card, '발목 스트레칭')
    await user.click(within(row).getByRole('button', { name: '⚡ 우 · 30초' }))

    // Restricted rule targeting flipped side ('우') pops confirmation modal
    const confirmDialog = await screen.findByRole('dialog')
    expect(within(confirmDialog).getByText(/우측 발목 통증 주의/)).toBeInTheDocument()
    await user.click(within(confirmDialog).getByRole('button', { name: '그래도 기록하기' }))

    // Wait for in-flight createEntry and verify button is disabled against duplicate taps
    await waitFor(() => {
      expect(createCalls).toBe(1)
      expect(within(row).getByRole('button', { name: '⚡ 우 · 30초' })).toBeDisabled()
    })
    resolveCreate()

    await waitFor(() => {
      expect(createCalls).toBe(1)
      expect(within(card).getByRole('button', { expanded: false })).toHaveTextContent(
        '목표 달성 · 1/1',
      )
    })
    await user.click(within(card).getByRole('button', { expanded: false }))
    const expandedRow = getRoutineItemRow(card, '발목 스트레칭')
    await user.click(within(expandedRow).getByRole('button', { expanded: false }))
    expect(within(expandedRow).getByRole('button', { name: '⚡ 좌 · 30초' })).toBeInTheDocument()
    expect(createCalls).toBe(1)
  })

  it('tracks goal_per_side progress per side with 50%+50% capped progress bar and achieves only when both sides meet goal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const ankleStretch: ActivityTypeItem = {
      id: 501,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_per_side',
      name: '발목 밀기',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 101,
      tracker_id: 20,
      name: '좌우 각각 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 1010,
          routine_id: 101,
          activity_type_id: 501,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [ankleStretch] }],
      workoutRoutines: [routine],
      entries: [
        {
          id: 2001,
          tracker_id: 20,
          activity_type_id: 501,
          activity_type_code: 'ankle_per_side',
          activity_type_name: '발목 밀기',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { side: '좌', duration_seconds: 60 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-101')
    const row = getRoutineItemRow(card, '발목 밀기')

    // Left is 60s (2x goal of 30s), Right is 0s -> bar capped at 50%, NOT achieved
    const leftBadge = within(row).getByText('좌 60/30초')
    const rightBadge = within(row).getByText('우 0/30초')
    expect(leftBadge).toHaveAttribute('data-side-complete', 'true')
    expect(rightBadge).not.toHaveAttribute('data-side-complete', 'true')
    expect(within(row).getByText('각 30초')).toBeInTheDocument()
    const progressBar = within(row).getByRole('progressbar')
    expect(progressBar).toHaveAttribute('aria-valuenow', '50')
    expect(within(card).queryByText('목표 달성')).not.toBeInTheDocument()

    // Log 15s on right -> 75%, still NOT achieved
    await user.click(within(row).getByRole('button', { name: '+ 기록' }))
    const dialog1 = await screen.findByRole('dialog')
    await user.click(within(dialog1).getByRole('radio', { name: '우' }))
    await user.clear(within(dialog1).getByLabelText('시간 (초, 선택)'))
    await user.type(within(dialog1).getByLabelText('시간 (초, 선택)'), '15')
    await user.click(within(dialog1).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(within(row).getByText('우 15/30초')).not.toHaveAttribute('data-side-complete', 'true')
      expect(within(row).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75')
      expect(within(card).queryByText('목표 달성')).not.toBeInTheDocument()
    })

    // Log another 15s on right -> total right 30s -> 100%, achieved!
    await user.click(within(row).getByRole('button', { name: '+ 기록' }))
    const dialog2 = await screen.findByRole('dialog')
    await user.click(within(dialog2).getByRole('radio', { name: '우' }))
    await user.clear(within(dialog2).getByLabelText('시간 (초, 선택)'))
    await user.type(within(dialog2).getByLabelText('시간 (초, 선택)'), '15')
    await user.click(within(dialog2).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(within(card).getByRole('button', { expanded: false })).toHaveTextContent(
        '목표 달성 · 1/1',
      )
    })
    await user.click(within(card).getByRole('button', { expanded: false }))
    const achievedRow = getRoutineItemRow(card, '발목 밀기')
    await user.click(within(achievedRow).getByRole('button', { expanded: false }))
    expect(within(achievedRow).getByText('좌 60/30초')).toHaveAttribute('data-side-complete', 'true')
    expect(within(achievedRow).getByText('우 30/30초')).toHaveAttribute('data-side-complete', 'true')
    expect(within(achievedRow).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    expect(within(card).getByText('목표 달성')).toBeInTheDocument()
  })

  it('falls back to total goal without error when side option is later disabled on an activity with goal_per_side', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const ankleNoSide: ActivityTypeItem = {
      id: 502,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_no_side',
      name: '발목 밀기',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 102,
      tracker_id: 20,
      name: '폴백 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 1020,
          routine_id: 102,
          activity_type_id: 502,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [ankleNoSide] }],
      workoutRoutines: [routine],
      entries: [
        {
          id: 2002,
          tracker_id: 20,
          activity_type_id: 502,
          activity_type_code: 'ankle_no_side',
          activity_type_name: '발목 밀기',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          ended_at: null,
          memo: null,
          details: { duration_seconds: 60 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        },
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-102')
    await user.click(within(card).getByRole('button', { expanded: false }))
    const row = getRoutineItemRow(card, '발목 밀기')
    await user.click(within(row).getByRole('button', { expanded: false }))
    expect(within(row).getByText('60 / 30초')).toBeInTheDocument()
    expect(within(row).queryByText(/각 30초/)).not.toBeInTheDocument()
    expect(within(row).queryByText(/좌 .*\/30초/)).not.toBeInTheDocument()
    expect(within(row).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    expect(within(card).getByText('목표 달성')).toBeInTheDocument()
  })

  it('renders dual ▶ 좌 / ▶ 우 and ▶ 시작 buttons on timer activities (individual & muscle group child), hides them for Viewer, hides ⚡ on timer activities, and applies recommendedSide emphasis rules', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const chestGroup: WorkoutMuscleGroup = {
      id: 60,
      tracker_id: 20,
      name: '코어',
      color: 'cyan',
      display_order: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const timerSideFresh: ActivityTypeItem = {
      id: 601,
      tracker_id: 20,
      category: 'workout',
      code: 'side_fresh',
      name: '신규 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const timerSideIncomplete: ActivityTypeItem = {
      id: 602,
      tracker_id: 20,
      category: 'workout',
      code: 'side_incomplete',
      name: '발목 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 2,
      field_schema: null,
    }
    const timerSideOpposite: ActivityTypeItem = {
      id: 603,
      tracker_id: 20,
      category: 'workout',
      code: 'side_opposite',
      name: '종아리 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 3,
      field_schema: null,
    }
    const timerNoSide: ActivityTypeItem = {
      id: 604,
      tracker_id: 20,
      category: 'workout',
      code: 'plank_timer',
      name: '플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
      display_order: 4,
      field_schema: null,
    }
    const mgTimerSide: ActivityTypeItem = {
      id: 605,
      tracker_id: 20,
      category: 'workout',
      code: 'side_plank_timer',
      name: '사이드 플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      muscle_group_id: 60,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 5,
      field_schema: null,
    }
    const mgTimerNoSide: ActivityTypeItem = {
      id: 606,
      tracker_id: 20,
      category: 'workout',
      code: 'hollow_hold_timer',
      name: '할로우 홀드',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      muscle_group_id: 60,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
      display_order: 6,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 201,
      tracker_id: 20,
      name: '타이머 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 2011,
          routine_id: 201,
          activity_type_id: 601,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 2012,
          routine_id: 201,
          activity_type_id: 602,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
        {
          id: 2013,
          routine_id: 201,
          activity_type_id: 603,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 3,
        },
        {
          id: 2014,
          routine_id: 201,
          activity_type_id: 604,
          goal_type: 'seconds',
          goal_value: 60,
          metric_unit: null,
          note: null,
          display_order: 4,
        },
        {
          id: 2015,
          routine_id: 201,
          activity_type_id: null,
          muscle_group_id: 60,
          goal_type: 'seconds',
          goal_value: 90,
          metric_unit: null,
          note: null,
          display_order: 5,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const baseEntries = [
      // 602: left achieved (30s), right incomplete (15s, latest was '우') -> incomplete '우' wins!
      {
        id: 3001,
        tracker_id: 20,
        activity_type_id: 602,
        activity_type_code: 'side_incomplete',
        activity_type_name: '발목 스트레칭',
        started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
        ended_at: new Date(2026, 11, 20, 9, 0, 30).toISOString(),
        memo: null,
        details: { side: '좌', duration_seconds: 30 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:00:00Z',
        updated_at: '2026-12-20T00:00:00Z',
      },
      {
        id: 3002,
        tracker_id: 20,
        activity_type_id: 602,
        activity_type_code: 'side_incomplete',
        activity_type_name: '발목 스트레칭',
        started_at: new Date(2026, 11, 20, 9, 5, 0).toISOString(),
        ended_at: new Date(2026, 11, 20, 9, 5, 15).toISOString(),
        memo: null,
        details: { side: '우', duration_seconds: 15 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:05:00Z',
        updated_at: '2026-12-20T00:05:00Z',
      },
      // 603: both achieved (30s each), latest was '좌' -> opposite '우' emphasized
      {
        id: 3003,
        tracker_id: 20,
        activity_type_id: 603,
        activity_type_code: 'side_opposite',
        activity_type_name: '종아리 스트레칭',
        started_at: new Date(2026, 11, 20, 9, 10, 0).toISOString(),
        ended_at: new Date(2026, 11, 20, 9, 10, 30).toISOString(),
        memo: null,
        details: { side: '우', duration_seconds: 30 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:10:00Z',
        updated_at: '2026-12-20T00:10:00Z',
      },
      {
        id: 3004,
        tracker_id: 20,
        activity_type_id: 603,
        activity_type_code: 'side_opposite',
        activity_type_name: '종아리 스트레칭',
        started_at: new Date(2026, 11, 20, 9, 12, 0).toISOString(),
        ended_at: new Date(2026, 11, 20, 9, 12, 30).toISOString(),
        memo: null,
        details: { side: '좌', duration_seconds: 30 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:12:00Z',
        updated_at: '2026-12-20T00:12:00Z',
      },
      // 605 (muscle group child): latest was '우' -> opposite '좌' emphasized
      {
        id: 3005,
        tracker_id: 20,
        activity_type_id: 605,
        activity_type_code: 'side_plank_timer',
        activity_type_name: '사이드 플랭크',
        started_at: new Date(2026, 11, 20, 9, 15, 0).toISOString(),
        ended_at: new Date(2026, 11, 20, 9, 15, 20).toISOString(),
        memo: null,
        details: { side: '우', duration_seconds: 20 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:15:00Z',
        updated_at: '2026-12-20T00:15:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          activity_types: [
            timerSideFresh,
            timerSideIncomplete,
            timerSideOpposite,
            timerNoSide,
            mgTimerSide,
            mgTimerNoSide,
          ],
        },
      ],
      muscleGroups: [chestGroup],
      workoutRoutines: [routine],
      entries: baseEntries,
    })

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-201')

    // 1. Fresh side activity (no latest, both 0): both neutral, no ⚡
    const freshRow = getRoutineItemRow(card, '신규 스트레칭')
    const freshLeft = within(freshRow).getByRole('button', { name: '▶ 좌' })
    const freshRight = within(freshRow).getByRole('button', { name: '▶ 우' })
    expect(freshLeft).not.toHaveAttribute('data-recommended')
    expect(freshRight).not.toHaveAttribute('data-recommended')
    expect(freshLeft.className).toBe(freshRight.className)
    expect(within(freshRow).queryByRole('button', { name: /^⚡/ })).not.toBeInTheDocument()
    expect(within(freshRow).getByRole('button', { name: '+ 기록' })).toBeInTheDocument()

    // 2. goal_per_side with only right incomplete: ▶ 우 emphasized even though latest was '우'
    const incRow = getRoutineItemRow(card, '발목 스트레칭')
    expect(within(incRow).getByRole('button', { name: '▶ 좌' })).not.toHaveAttribute('data-recommended')
    expect(within(incRow).getByRole('button', { name: '▶ 우' })).toHaveAttribute('data-recommended', 'true')

    // 3. Both sides achieved, latest was '좌': expand completed item and verify opposite ▶ 우 emphasized
    const oppRow = getRoutineItemRow(card, '종아리 스트레칭')
    await user.click(within(oppRow).getByRole('button', { expanded: false }))
    expect(within(oppRow).getByRole('button', { name: '▶ 좌' })).not.toHaveAttribute('data-recommended')
    expect(within(oppRow).getByRole('button', { name: '▶ 우' })).toHaveAttribute('data-recommended', 'true')

    // 4. Non-side timer activity: ▶ 시작 only, no ▶ 좌/▶ 우, no ⚡
    const plankRow = getRoutineItemRow(card, '플랭크')
    expect(within(plankRow).getByRole('button', { name: '▶ 시작' })).toBeInTheDocument()
    expect(within(plankRow).queryByRole('button', { name: '▶ 좌' })).not.toBeInTheDocument()
    expect(within(plankRow).queryByRole('button', { name: /^⚡/ })).not.toBeInTheDocument()

    // 5. Muscle group child side timer activity: ▶ 좌 emphasized (opposite of '우')
    const mgSideRow = getRoutineItemRow(card, '사이드 플랭크')
    expect(within(mgSideRow).getByRole('button', { name: '▶ 좌' })).toHaveAttribute('data-recommended', 'true')
    expect(within(mgSideRow).getByRole('button', { name: '▶ 우' })).not.toHaveAttribute('data-recommended')
    expect(within(mgSideRow).queryByRole('button', { name: /^⚡/ })).not.toBeInTheDocument()

    // 6. Add pending muscle group child non-side timer activity -> shows ▶ 시작
    const coreRow = getRoutineItemRow(card, '코어')
    await user.click(within(coreRow).getByRole('button', { name: '+ 활동 추가' }))
    await user.click(
      within(within(coreRow).getByRole('region', { name: '코어 활동 선택' })).getByRole('button', {
        name: '할로우 홀드',
      }),
    )
    const hollowRow = getRoutineItemRow(card, '할로우 홀드')
    expect(within(hollowRow).getByRole('button', { name: '▶ 시작' })).toBeInTheDocument()

    unmount()

    // 7. Viewer role hides all one-tap timer start buttons
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          my_role: 'Viewer',
          activity_types: [timerSideFresh, timerNoSide, mgTimerSide],
        },
      ],
      muscleGroups: [chestGroup],
      workoutRoutines: [routine],
      entries: baseEntries,
    })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )
    const viewerCard = await screen.findByTestId('workout-routine-card-201')
    expect(within(viewerCard).queryByRole('button', { name: '▶ 좌' })).not.toBeInTheDocument()
    expect(within(viewerCard).queryByRole('button', { name: '▶ 우' })).not.toBeInTheDocument()
    expect(within(viewerCard).queryByRole('button', { name: '▶ 시작' })).not.toBeInTheDocument()
  })

  it('starts optimistic Active Timer at 0분 00초 without modal on ▶ 좌/▶ 우/▶ 시작, preserves explicit side over copy_previous_entry, enforces restricted rule confirm, blocks duplicate taps, and rolls back on 409', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 5, 43))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const ankleStretch: ActivityTypeItem = {
      id: 701,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_timer_copy',
      name: '발목 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      copy_previous_entry: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const plank: ActivityTypeItem = {
      id: 702,
      tracker_id: 20,
      category: 'workout',
      code: 'plank_one_tap',
      name: '플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
      display_order: 2,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 301,
      tracker_id: 20,
      name: '원탭 루틴',
      routine_type: 'regular',
      color: 'indigo',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 3011,
          routine_id: 301,
          activity_type_id: 701,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 3012,
          routine_id: 301,
          activity_type_id: 702,
          goal_type: 'seconds',
          goal_value: 60,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [ankleStretch, plank] }],
      workoutRoutines: [routine],
      routineRules: [
        {
          id: 901,
          tracker_id: 20,
          name: '좌측 발목 주의',
          intent: 'restricted',
          rule_type: 'daily_window',
          source_activity_type_ids: [],
          target_activity_type_ids: [701],
          target_activity_filters: { '701': { side: ['좌'] } },
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          daily_start: '00:00',
          daily_end: '23:59',
          message: '왼쪽 발목 통증 시 주의',
          is_enabled: true,
          display_order: 0,
          created_by: 1,
          updated_by: 1,
          created_at: '2026-12-19T00:00:00Z',
          updated_at: '2026-12-19T00:00:00Z',
        },
      ],
      entries: [
        {
          id: 4001,
          tracker_id: 20,
          activity_type_id: 701,
          activity_type_code: 'ankle_timer_copy',
          activity_type_name: '발목 스트레칭',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
          ended_at: new Date(2026, 11, 20, 9, 0, 30).toISOString(),
          memo: '복사 메모',
          details: { side: '우', duration_seconds: 30 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:30Z',
        },
      ],
    })

    const origStartTimer = transport.startTimer.bind(transport)
    let resolveAnkleStart!: () => void
    const startTimerSpy = vi.spyOn(transport, 'startTimer').mockImplementationOnce(
      async (trackerId, payload) => {
        const created = await origStartTimer(trackerId, payload)
        return new Promise((resolve) => {
          resolveAnkleStart = () => resolve(created)
        })
      },
    )

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-301')
    const ankleRow = getRoutineItemRow(card, '발목 스트레칭')
    const plankRow = getRoutineItemRow(card, '플랭크')

    // Latest entry was '우' and left is 0/30, right is 30/30 -> ▶ 좌 is emphasized
    expect(within(ankleRow).getByRole('button', { name: '▶ 좌' })).toHaveAttribute('data-recommended', 'true')

    // 1. Clicking ▶ 좌 triggers restricted rule confirm -> cancel does not start timer
    await user.click(within(ankleRow).getByRole('button', { name: '▶ 좌' }))
    const warnDialog = await screen.findByRole('dialog')
    expect(within(warnDialog).getByText(/왼쪽 발목 통증 시 주의/)).toBeInTheDocument()
    await user.click(within(warnDialog).getByRole('button', { name: '취소' }))
    expect(startTimerSpy).not.toHaveBeenCalled()

    // 2. Clicking ▶ 좌 again and confirming starts optimistic timer at 0분 00초 with { side: '좌' } (overriding copy_previous_entry '우')
    await user.click(within(ankleRow).getByRole('button', { name: '▶ 좌' }))
    const warnDialog2 = await screen.findByRole('dialog')
    const clickBeforeMs = Date.now()
    await user.click(within(warnDialog2).getByRole('button', { name: '그래도 기록하기' }))
    const clickAfterMs = Date.now()

    await waitFor(() => {
      expect(startTimerSpy).toHaveBeenCalledTimes(1)
    })
    const sentAnklePayload = startTimerSpy.mock.calls[0][1]
    const sentStartedMs = new Date(sentAnklePayload.started_at).getTime()
    expect(sentStartedMs).toBeGreaterThanOrEqual(clickBeforeMs)
    expect(sentStartedMs).toBeLessThanOrEqual(clickAfterMs)
    expect(new Date(sentAnklePayload.started_at).getSeconds()).toBe(43)
    expect(sentAnklePayload.details).toEqual({ duration_seconds: 30, side: '좌' })
    expect(sentAnklePayload.memo).toBe('복사 메모')

    // ActiveTimerBanner immediately shows 0분 00초 and no QuickEntryModal opened
    const banner = await screen.findByTestId('active-timers-section')
    expect(within(banner).getByText('0분 00초')).toBeInTheDocument()
    expect(within(banner).getByText('30초 · 좌측')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // 3. While in-flight, ▶ buttons are gone and + 기록 is disabled to prevent duplicate actions
    expect(within(ankleRow).queryByRole('button', { name: '▶ 좌' })).not.toBeInTheDocument()
    expect(within(ankleRow).queryByRole('button', { name: '▶ 우' })).not.toBeInTheDocument()
    expect(within(ankleRow).getByRole('button', { name: '+ 기록' })).toBeDisabled()
    expect(startTimerSpy).toHaveBeenCalledTimes(1)
    resolveAnkleStart()
    await waitFor(() => {
      expect(within(banner).queryByText('동기화 중...')).not.toBeInTheDocument()
    })

    // 4. Non-side ▶ 시작 with server 409 rolls back optimistic timer and shows toast
    startTimerSpy.mockRejectedValueOnce(new TransportError('이미 진행 중인 타이머가 있습니다.', 409))
    await user.click(within(plankRow).getByRole('button', { name: '▶ 시작' }))
    await waitFor(() => {
      expect(startTimerSpy).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('alert')).toHaveTextContent('이미 진행 중인 타이머가 있습니다.')
    })
    expect(within(banner).queryByText('플랭크')).not.toBeInTheDocument()
    expect(within(plankRow).getByRole('button', { name: '▶ 시작' })).toBeInTheDocument()
  })

  it('replaces ▶ buttons and static 진행 중/타이머 보기 with live 1-second inline elapsed (with 좌/우 prefix) and 종료 controls on direct and muscle group child rows', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))

    const coreGroup: WorkoutMuscleGroup = {
      id: 70,
      tracker_id: 20,
      name: '코어',
      color: 'cyan',
      display_order: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const ankleStretch: ActivityTypeItem = {
      id: 801,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_running',
      name: '발목 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const mgSidePlank: ActivityTypeItem = {
      id: 802,
      tracker_id: 20,
      category: 'workout',
      code: 'mg_side_plank_running',
      name: '사이드 플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      muscle_group_id: 70,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 2,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 401,
      tracker_id: 20,
      name: '실행 중 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 4011,
          routine_id: 401,
          activity_type_id: 801,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 4012,
          routine_id: 401,
          activity_type_id: null,
          muscle_group_id: 70,
          goal_type: 'seconds',
          goal_value: 60,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const runningTimers = [
      {
        id: 5001,
        tracker_id: 20,
        activity_type_id: 801,
        activity_type_code: 'ankle_running',
        activity_type_name: '발목 스트레칭',
        started_at: new Date(2026, 11, 20, 9, 59, 45).toISOString(),
        ended_at: null,
        memo: null,
        details: { side: '좌' },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:59:45Z',
        updated_at: '2026-12-20T00:59:45Z',
      },
      {
        id: 5002,
        tracker_id: 20,
        activity_type_id: 802,
        activity_type_code: 'mg_side_plank_running',
        activity_type_name: '사이드 플랭크',
        started_at: new Date(2026, 11, 20, 9, 59, 50).toISOString(),
        ended_at: null,
        memo: null,
        details: { side: '우' },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:59:50Z',
        updated_at: '2026-12-20T00:59:50Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [ankleStretch, mgSidePlank] }],
      muscleGroups: [coreGroup],
      workoutRoutines: [routine],
      entries: runningTimers,
    })
    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-401')
    const ankleRow = getRoutineItemRow(card, '발목 스트레칭')
    const mgRow = getRoutineItemRow(card, '사이드 플랭크')

    // Individual row: ▶ buttons, static 진행 중 badge, and 타이머 보기 removed; inline elapsed & 종료 shown in 2-tier action bar
    expect(within(ankleRow).queryByRole('button', { name: '▶ 좌' })).not.toBeInTheDocument()
    expect(within(ankleRow).queryByRole('button', { name: '▶ 우' })).not.toBeInTheDocument()
    expect(within(ankleRow).queryByRole('button', { name: '타이머 보기' })).not.toBeInTheDocument()
    expect(within(ankleRow).queryByText('진행 중')).not.toBeInTheDocument()
    expectTwoTierMultiActionRow(ankleRow, {
      statusText: '각 30초',
      buttons: ['좌 00:15', '종료', '+ 기록'],
      expectProgressBar: true,
    })

    // Muscle group child row: same inline controls without static 진행 중 / 타이머 보기
    expect(within(mgRow).queryByRole('button', { name: '▶ 좌' })).not.toBeInTheDocument()
    expect(within(mgRow).queryByRole('button', { name: '타이머 보기' })).not.toBeInTheDocument()
    expect(within(mgRow).queryByText('진행 중')).not.toBeInTheDocument()
    expectTwoTierMultiActionRow(mgRow, {
      statusText: '0초',
      buttons: ['우 00:10', '종료', '+ 기록'],
    })

    // Routine header keeps 마지막 세트 진행 중
    expect(within(card).getByText('마지막 세트 진행 중')).toBeInTheDocument()

    // Ticks every 1 second (flush mount effect first, matching ActiveTimersAndBanner test pattern)
    await act(async () => {})
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    expect(within(ankleRow).getByRole('button', { name: /좌 00:16/ })).toBeInTheDocument()
    expect(within(mgRow).getByRole('button', { name: /우 00:11/ })).toBeInTheDocument()

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(within(ankleRow).getByRole('button', { name: /좌 00:18/ })).toBeInTheDocument()
    expect(within(mgRow).getByRole('button', { name: /우 00:13/ })).toBeInTheDocument()

    unmount()

    // Viewer shows live elapsed time but hides 종료 and 타이머 보기
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [
        { ...WORKOUT_TRACKER, my_role: 'Viewer', activity_types: [ankleStretch, mgSidePlank] },
      ],
      muscleGroups: [coreGroup],
      workoutRoutines: [routine],
      entries: runningTimers,
    })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )
    const viewerCard = await screen.findByTestId('workout-routine-card-401')
    const viewerAnkleRow = getRoutineItemRow(viewerCard, '발목 스트레칭')
    expect(within(viewerAnkleRow).queryByRole('button', { name: '타이머 보기' })).not.toBeInTheDocument()
    expect(within(viewerAnkleRow).queryByRole('button', { name: '종료' })).not.toBeInTheDocument()
    expect(within(viewerAnkleRow).queryByText('진행 중')).not.toBeInTheDocument()
    expect(within(viewerAnkleRow).getByRole('button', { name: /좌 00:18/ })).toBeInTheDocument()
  })

  it('stops timer inline to restore start buttons and flip recommendedSide, branches overdue 종료 to ActiveTimerSheet, and opens ActiveTimerSheet on elapsed tap', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const ankleStretch: ActivityTypeItem = {
      id: 811,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_inline_stop',
      name: '발목 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const overduePlank: ActivityTypeItem = {
      id: 812,
      tracker_id: 20,
      category: 'workout',
      code: 'plank_overdue',
      name: '플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
      display_order: 2,
      field_schema: null,
    }
    const calfStretch: ActivityTypeItem = {
      id: 813,
      tracker_id: 20,
      category: 'workout',
      code: 'calf_sheet',
      name: '종아리 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 3,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 402,
      tracker_id: 20,
      name: '인라인 제어 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 4021,
          routine_id: 402,
          activity_type_id: 811,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 4022,
          routine_id: 402,
          activity_type_id: 812,
          goal_type: 'seconds',
          goal_value: 60,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
        {
          id: 4023,
          routine_id: 402,
          activity_type_id: 813,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 3,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [ankleStretch, overduePlank, calfStretch] }],
      workoutRoutines: [routine],
      entries: [
        {
          id: 5101,
          tracker_id: 20,
          activity_type_id: 811,
          activity_type_code: 'ankle_inline_stop',
          activity_type_name: '발목 스트레칭',
          started_at: new Date(2026, 11, 20, 9, 59, 40).toISOString(),
          ended_at: null,
          memo: null,
          details: { side: '좌' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:59:40Z',
          updated_at: '2026-12-20T00:59:40Z',
        },
        {
          id: 5102,
          tracker_id: 20,
          activity_type_id: 812,
          activity_type_code: 'plank_overdue',
          activity_type_name: '플랭크',
          // 4h 0m 05s ago -> overdue (> 4h default threshold)
          started_at: new Date(2026, 11, 20, 5, 59, 55).toISOString(),
          ended_at: null,
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-19T20:59:55Z',
          updated_at: '2026-12-19T20:59:55Z',
        },
        {
          id: 5103,
          tracker_id: 20,
          activity_type_id: 813,
          activity_type_code: 'calf_sheet',
          activity_type_name: '종아리 스트레칭',
          started_at: new Date(2026, 11, 20, 9, 59, 50).toISOString(),
          ended_at: null,
          memo: null,
          details: { side: '우' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:59:50Z',
          updated_at: '2026-12-20T00:59:50Z',
        },
      ],
    })
    const stopTimerSpy = vi.spyOn(transport, 'stopTimer')
    const cancelTimerSpy = vi.spyOn(transport, 'cancelTimer')

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-402')
    const ankleRow = getRoutineItemRow(card, '발목 스트레칭')
    const plankRow = getRoutineItemRow(card, '플랭크')
    const calfRow = getRoutineItemRow(card, '종아리 스트레칭')

    // 1. Direct inline 종료 on active non-overdue timer stops immediately, restores ▶ 좌/▶ 우, updates progress & flips recommendedSide to 우
    await user.click(within(ankleRow).getByRole('button', { name: '종료' }))
    await waitFor(() => {
      expect(stopTimerSpy).toHaveBeenCalledTimes(1)
      expect(stopTimerSpy).toHaveBeenCalledWith(20, 5101, {})
      expect(within(ankleRow).getByRole('button', { name: '▶ 좌' })).toBeInTheDocument()
      expect(within(ankleRow).getByRole('button', { name: '▶ 우' })).toHaveAttribute(
        'data-recommended',
        'true',
      )
      expect(within(ankleRow).getByText('좌 20/30초')).toBeInTheDocument()
    })

    // 2. Overdue timer 종료 opens ActiveTimerSheet instead of calling stopTimer
    await user.click(within(plankRow).getByRole('button', { name: '종료' }))
    const overdueDialog = await screen.findByRole('dialog')
    expect(within(overdueDialog).getByRole('heading', { name: '플랭크 타이머 보정' })).toBeInTheDocument()
    expect(stopTimerSpy).toHaveBeenCalledTimes(1)
    await user.click(within(overdueDialog).getByRole('button', { name: '닫기' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // 3. Tapping inline elapsed button opens ActiveTimerSheet where timer can be cancelled
    await user.click(within(calfRow).getByRole('button', { name: /우 00:10/ }))
    const sheetDialog = await screen.findByRole('dialog')
    expect(
      within(sheetDialog).getByRole('heading', { name: '종아리 스트레칭 타이머 보정' }),
    ).toBeInTheDocument()
    await user.click(within(sheetDialog).getByRole('button', { name: '타이머 취소' }))
    await waitFor(() => {
      expect(cancelTimerSpy).toHaveBeenCalledTimes(1)
      expect(cancelTimerSpy).toHaveBeenCalledWith(20, 5103)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(within(calfRow).getByRole('button', { name: '▶ 좌' })).toBeInTheDocument()
    })
  })

  it('disables inline timer controls with aria-busy while timer is in pendingEntryIds and keeps Viewer elapsed button read-only without 종료', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const plank: ActivityTypeItem = {
      id: 821,
      tracker_id: 20,
      category: 'workout',
      code: 'plank_pending',
      name: '플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 403,
      tracker_id: 20,
      name: '동기화 잠금 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 4031,
          routine_id: 403,
          activity_type_id: 821,
          goal_type: 'seconds',
          goal_value: 60,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const runningTimer = {
      id: 5201,
      tracker_id: 20,
      activity_type_id: 821,
      activity_type_code: 'plank_pending',
      activity_type_name: '플랭크',
      started_at: new Date(2026, 11, 20, 9, 59, 37).toISOString(),
      ended_at: null,
      memo: null,
      details: {},
      created_by: 1,
      created_by_name: '장준',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-20T00:59:37Z',
      updated_at: '2026-12-20T00:59:37Z',
    }

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [plank] }],
      workoutRoutines: [routine],
      entries: [],
    })
    const origStartTimer = transport.startTimer.bind(transport)
    let resolveStart!: () => void
    const startTimerSpy = vi.spyOn(transport, 'startTimer').mockImplementationOnce(
      async (trackerId, payload) => {
        const started = await origStartTimer(trackerId, payload)
        return new Promise((resolve) => {
          resolveStart = () => resolve(started)
        })
      },
    )

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-403')
    const plankRow = getRoutineItemRow(card, '플랭크')

    // Trigger optimistic start -> temp timer enters pendingEntryIds while in-flight
    await user.click(within(plankRow).getByRole('button', { name: '▶ 시작' }))
    await waitFor(() => {
      expect(startTimerSpy).toHaveBeenCalledTimes(1)
      const pendingElapsedBtn = within(plankRow).getByRole('button', { name: '00:00' })
      const pendingStopBtn = within(plankRow).getByRole('button', { name: '종료' })
      expect(pendingElapsedBtn).toBeDisabled()
      expect(pendingElapsedBtn).toHaveAttribute('aria-busy', 'true')
      expect(pendingStopBtn).toBeDisabled()
      expect(pendingStopBtn).toHaveAttribute('aria-busy', 'true')
      expect(within(plankRow).getByRole('button', { name: '+ 기록' })).toBeDisabled()
    })

    resolveStart()
    await waitFor(() => {
      const activeElapsedBtn = within(plankRow).getByRole('button', { name: '00:00' })
      const activeStopBtn = within(plankRow).getByRole('button', { name: '종료' })
      expect(activeElapsedBtn).toBeEnabled()
      expect(activeElapsedBtn).not.toHaveAttribute('aria-busy')
      expect(activeStopBtn).toBeEnabled()
      expect(activeStopBtn).not.toHaveAttribute('aria-busy')
    })

    unmount()

    // Viewer role: live elapsed visible without 종료, tapping elapsed opens read-only ActiveTimerSheet
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, my_role: 'Viewer', activity_types: [plank] }],
      workoutRoutines: [routine],
      entries: [runningTimer],
    })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )
    const viewerCard = await screen.findByTestId('workout-routine-card-403')
    const viewerPlankRow = getRoutineItemRow(viewerCard, '플랭크')
    expect(within(viewerPlankRow).queryByRole('button', { name: '종료' })).not.toBeInTheDocument()
    const viewerElapsedBtn = within(viewerPlankRow).getByRole('button', { name: '00:23' })
    await user.click(viewerElapsedBtn)
    const readOnlySheet = await screen.findByRole('dialog')
    expect(
      within(readOnlySheet).getByRole('heading', { name: '플랭크 타이머 보정' }),
    ).toBeInTheDocument()
    expect(within(readOnlySheet).queryByRole('button', { name: '타이머 취소' })).not.toBeInTheDocument()
    expect(within(readOnlySheet).queryByRole('button', { name: '보정 후 종료' })).not.toBeInTheDocument()
  })

  it('refreshes nowMs immediately when a running timer appears after idle time with no active timers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const plank: ActivityTypeItem = {
      id: 831,
      tracker_id: 20,
      category: 'workout',
      code: 'plank_idle_sync',
      name: '플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 404,
      tracker_id: 20,
      name: '대기 후 타이머 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 4041,
          routine_id: 404,
          activity_type_id: 831,
          goal_type: 'seconds',
          goal_value: 60,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [plank] }],
      workoutRoutines: [routine],
      entries: [],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-404')
    const plankRow = getRoutineItemRow(card, '플랭크')
    expect(within(plankRow).getByRole('button', { name: '▶ 시작' })).toBeInTheDocument()

    // Idle for 5 minutes with no running timers, then start a timer with a start time 25s earlier
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    const origStartTimer = transport.startTimer.bind(transport)
    vi.spyOn(transport, 'startTimer').mockImplementationOnce(async (trackerId, payload) =>
      origStartTimer(trackerId, {
        ...payload,
        started_at: new Date(Date.now() - 25_000).toISOString(),
      }),
    )

    await user.click(within(plankRow).getByRole('button', { name: '▶ 시작' }))
    await waitFor(() => {
      // Must reflect fresh Date.now() immediately (00:25), not stale mount-time clock (00:00)
      expect(within(plankRow).getByRole('button', { name: '00:25' })).toBeInTheDocument()
    })
  })

  it('uses two-tier wrapped layout without combined shrink-0 wrapper for multi-action direct rows and keeps single-action direct rows compact', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))

    const sideTimer: ActivityTypeItem = {
      id: 901,
      tracker_id: 20,
      category: 'workout',
      code: 'side_timer_layout',
      name: '종아리 스트레칭 아주 긴 종목명',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const plainTimer: ActivityTypeItem = {
      id: 902,
      tracker_id: 20,
      category: 'workout',
      code: 'plain_timer_layout',
      name: '플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
      display_order: 2,
      field_schema: null,
    }
    const quickLogActivity: ActivityTypeItem = {
      id: 903,
      tracker_id: 20,
      category: 'workout',
      code: 'quick_layout',
      name: '푸시업',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: true, memo: true },
      display_order: 3,
      field_schema: null,
    }
    const singleActionActivity: ActivityTypeItem = {
      id: 904,
      tracker_id: 20,
      category: 'workout',
      code: 'single_layout',
      name: '턱걸이',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      template_fields: { sets: false, reps: true, memo: true },
      display_order: 4,
      field_schema: null,
    }
    const regularRoutine: WorkoutRoutine = {
      id: 501,
      tracker_id: 20,
      name: '레이아웃 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 5011,
          routine_id: 501,
          activity_type_id: 901,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: '양쪽 번갈아',
          display_order: 1,
        },
        {
          id: 5012,
          routine_id: 501,
          activity_type_id: 902,
          goal_type: 'seconds',
          goal_value: 60,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
        {
          id: 5013,
          routine_id: 501,
          activity_type_id: 903,
          goal_type: 'reps',
          goal_value: 50,
          metric_unit: null,
          note: null,
          display_order: 3,
        },
        {
          id: 5014,
          routine_id: 501,
          activity_type_id: 904,
          goal_type: 'reps',
          goal_value: 20,
          metric_unit: null,
          note: null,
          display_order: 4,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const benchmarkRoutine: WorkoutRoutine = {
      id: 502,
      tracker_id: 20,
      name: '측정 루틴',
      routine_type: 'benchmark',
      color: 'amber',
      memo: null,
      display_order: 2,
      activated_date: '2026-12-20',
      items: [
        {
          id: 5021,
          routine_id: 502,
          activity_type_id: 904,
          goal_type: null,
          goal_value: null,
          metric_unit: '회',
          note: null,
          display_order: 1,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const entries = [
      {
        id: 6001,
        tracker_id: 20,
        activity_type_id: 903,
        activity_type_code: 'quick_layout',
        activity_type_name: '푸시업',
        started_at: new Date(2026, 11, 19, 9, 0, 0).toISOString(),
        ended_at: new Date(2026, 11, 19, 9, 1, 0).toISOString(),
        memo: null,
        details: { reps: 15 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          activity_types: [sideTimer, plainTimer, quickLogActivity, singleActionActivity],
        },
      ],
      workoutRoutines: [regularRoutine, benchmarkRoutine],
      entries,
    })

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const regularCard = await screen.findByTestId('workout-routine-card-501')

    // Multi-action rows: tier 1 (info + status) -> progressbar -> tier 2 (right-aligned wrapped action bar)
    const multiActionSpecs = [
      { name: '종아리 스트레칭 아주 긴 종목명', statusText: '각 30초', buttons: ['▶ 좌', '▶ 우', '+ 기록'] },
      { name: '플랭크', statusText: '0 / 60초', buttons: ['▶ 시작', '+ 기록'] },
      { name: '푸시업', statusText: '0 / 50회', buttons: ['⚡ 15회', '+ 기록'] },
    ]
    for (const spec of multiActionSpecs) {
      expectTwoTierMultiActionRow(getRoutineItemRow(regularCard, spec.name), {
        statusText: spec.statusText,
        buttons: spec.buttons,
        expectProgressBar: true,
      })
    }

    // Single-action direct regular row (+ 기록 only): compact 1-line layout, no shrink-0 wrapper
    expectCompactSingleActionRow(getRoutineItemRow(regularCard, '턱걸이'), {
      statusText: '0 / 20회',
      buttonName: '+ 기록',
    })

    // Single-action benchmark row (+ 측정 only): compact 1-line layout, no shrink-0 wrapper
    const benchCard = screen.getByTestId('workout-routine-card-502')
    expectCompactSingleActionRow(getRoutineItemRow(benchCard, '턱걸이'), {
      statusText: 'PR 없음',
      buttonName: '+ 측정',
    })

    unmount()

    // Viewer mode: only disabled + 기록 button -> compact 1-line layout without shrink-0 wrapper
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          my_role: 'Viewer',
          activity_types: [sideTimer],
        },
      ],
      workoutRoutines: [{ ...regularRoutine, items: [regularRoutine.items[0]] }],
      entries: [],
    })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )
    const viewerCard = await screen.findByTestId('workout-routine-card-501')
    expectCompactSingleActionRow(getRoutineItemRow(viewerCard, '종아리 스트레칭 아주 긴 종목명'), {
      statusText: '각 30초',
      buttonName: '+ 기록',
      expectDisabled: true,
    })
  })

  it('uses two-tier wrapped layout without combined shrink-0 wrapper for multi-action muscle group child rows and keeps header and single-action child rows compact', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const coreGroup: WorkoutMuscleGroup = {
      id: 80,
      tracker_id: 20,
      name: '코어',
      color: 'cyan',
      display_order: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const mgSideTimer: ActivityTypeItem = {
      id: 951,
      tracker_id: 20,
      category: 'workout',
      code: 'mg_side_timer_layout',
      name: '사이드 플랭크',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      standalone: false,
      muscle_group_id: 80,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 1,
      field_schema: null,
    }
    const mgQuickLog: ActivityTypeItem = {
      id: 952,
      tracker_id: 20,
      category: 'workout',
      code: 'mg_quick_layout',
      name: '크런치',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      muscle_group_id: 80,
      template_fields: { sets: false, reps: true, memo: true },
      display_order: 2,
      field_schema: null,
    }
    const mgPendingNoTimer: ActivityTypeItem = {
      id: 953,
      tracker_id: 20,
      category: 'workout',
      code: 'mg_pending_layout',
      name: '데드버그',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      muscle_group_id: 80,
      template_fields: { sets: false, reps: true, memo: true },
      display_order: 3,
      field_schema: null,
    }
    const mgSingleAction: ActivityTypeItem = {
      id: 954,
      tracker_id: 20,
      category: 'workout',
      code: 'mg_single_layout',
      name: '버드독',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      standalone: false,
      muscle_group_id: 80,
      template_fields: { sets: false, reps: true, memo: true },
      display_order: 4,
      field_schema: null,
    }
    const routine: WorkoutRoutine = {
      id: 503,
      tracker_id: 20,
      name: '부위 레이아웃 루틴',
      routine_type: 'regular',
      color: 'cyan',
      memo: null,
      display_order: 1,
      activated_date: '2026-12-20',
      items: [
        {
          id: 5031,
          routine_id: 503,
          activity_type_id: null,
          muscle_group_id: 80,
          goal_type: 'seconds',
          goal_value: 90,
          metric_unit: null,
          note: '집중',
          display_order: 1,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const entries = [
      {
        id: 6101,
        tracker_id: 20,
        activity_type_id: 951,
        activity_type_code: 'mg_side_timer_layout',
        activity_type_name: '사이드 플랭크',
        started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
        ended_at: new Date(2026, 11, 20, 9, 0, 20).toISOString(),
        memo: null,
        details: { side: '좌', duration_seconds: 20 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:00:00Z',
        updated_at: '2026-12-20T00:00:20Z',
      },
      {
        id: 6102,
        tracker_id: 20,
        activity_type_id: 952,
        activity_type_code: 'mg_quick_layout',
        activity_type_name: '크런치',
        started_at: new Date(2026, 11, 20, 9, 5, 0).toISOString(),
        ended_at: new Date(2026, 11, 20, 9, 5, 30).toISOString(),
        memo: null,
        details: { reps: 12 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T00:05:00Z',
        updated_at: '2026-12-20T00:05:30Z',
      },
    ]

    // Use a separate transport where 954 is recorded today but has NO latestByActivity entry
    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          activity_types: [mgSideTimer, mgQuickLog, mgPendingNoTimer, mgSingleAction],
        },
      ],
      muscleGroups: [coreGroup],
      workoutRoutines: [routine],
      entries: [
        ...entries,
        {
          id: 6103,
          tracker_id: 20,
          activity_type_id: 954,
          activity_type_code: 'mg_single_layout',
          activity_type_name: '버드독',
          started_at: new Date(2026, 11, 20, 9, 10, 0).toISOString(),
          ended_at: new Date(2026, 11, 20, 9, 10, 15).toISOString(),
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T00:10:00Z',
          updated_at: '2026-12-20T00:10:15Z',
        },
      ],
    })
    const origGetPrefill = transport.getPrefill.bind(transport)
    vi.spyOn(transport, 'getPrefill').mockImplementation(async (trackerId) => {
      const prefill = await origGetPrefill(trackerId)
      const latestByActivity = { ...prefill.latest_by_activity }
      delete latestByActivity['954']
      return { ...prefill, latest_by_activity: latestByActivity }
    })

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-503')
    const mgRow = getRoutineItemRow(card, '코어')

    // Header row (+ 활동 추가 only): compact 1-line layout, no shrink-0 wrapper
    const addActivityBtn = expectCompactSingleActionRow(mgRow, {
      statusText: '65 / 90초',
      buttonName: '+ 활동 추가',
    })

    // Add pending child row (데드버그 -> + 기록 & × remove = 2 buttons -> 2-tier)
    await user.click(addActivityBtn)
    await user.click(
      within(within(mgRow).getByRole('region', { name: '코어 활동 선택' })).getByRole('button', {
        name: '데드버그',
      }),
    )

    const multiChildSpecs = [
      { name: '사이드 플랭크', statusText: '20초', buttons: ['▶ 좌', '▶ 우', '+ 기록'] },
      { name: '크런치', statusText: '30초', buttons: ['⚡ 12회', '+ 기록'] },
      { name: '데드버그', statusText: '0초', buttons: ['+ 기록', '데드버그 제거'] },
    ]
    for (const spec of multiChildSpecs) {
      expectTwoTierMultiActionRow(getRoutineItemRow(mgRow, spec.name), {
        statusText: spec.statusText,
        buttons: spec.buttons,
      })
    }

    // Single-action child row (버드독 -> + 기록 only): compact 1-line layout, no shrink-0 wrapper
    expectCompactSingleActionRow(getRoutineItemRow(mgRow, '버드독'), {
      statusText: '15초',
      buttonName: '+ 기록',
    })

    unmount()

    // Viewer mode on muscle group child row: single disabled + 기록 stays compact 1-line
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          my_role: 'Viewer',
          activity_types: [mgSideTimer],
        },
      ],
      muscleGroups: [coreGroup],
      workoutRoutines: [routine],
      entries: [entries[0]],
    })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )
    const viewerCard = await screen.findByTestId('workout-routine-card-503')
    expectCompactSingleActionRow(getRoutineItemRow(viewerCard, '사이드 플랭크'), {
      statusText: '20초',
      buttonName: '+ 기록',
      expectDisabled: true,
    })
  })

  it('collapses completed regular, goal_per_side, muscle_group, and benchmark items in-place into 1-line summaries while keeping goal_type none uncollapsed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))

    const coreGroup: WorkoutMuscleGroup = {
      id: 90,
      tracker_id: 20,
      name: '코어',
      color: 'cyan',
      display_order: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const pushup = makeWorkoutActivityType({ id: 1001, code: 'c_pushup', name: '푸시업', display_order: 1 })
    const ankleStretch = makeWorkoutActivityType({
      id: 1002,
      code: 'c_ankle',
      name: '발목 스트레칭',
      supports_timer: true,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 2,
    })
    const plank = makeWorkoutActivityType({
      id: 1003,
      code: 'c_plank',
      name: '플랭크',
      muscle_group_id: 90,
      template_fields: { sets: false, reps: false, duration_seconds: true, memo: true },
      display_order: 3,
    })
    const freeMobility = makeWorkoutActivityType({
      id: 1004,
      code: 'c_mobility',
      name: '자유 가동성',
      template_fields: { sets: false, reps: false, memo: true },
      display_order: 4,
    })
    const halfSideStretch = makeWorkoutActivityType({
      id: 1005,
      code: 'c_half_side',
      name: '어깨 스트레칭',
      supports_timer: true,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: true, memo: true },
      display_order: 5,
    })
    const pullup = makeWorkoutActivityType({ id: 1006, code: 'c_pullup', name: '턱걸이', display_order: 6 })

    const regularRoutine = makeWorkoutRoutine({
      id: 601,
      name: '혼합 루틴',
      items: [
        {
          id: 6011,
          routine_id: 601,
          activity_type_id: 1001,
          goal_type: 'reps',
          goal_value: 20,
          metric_unit: null,
          note: '숨겨질 메모1',
          display_order: 1,
        },
        {
          id: 6012,
          routine_id: 601,
          activity_type_id: 1002,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: '숨겨질 메모2',
          display_order: 2,
        },
        {
          id: 6013,
          routine_id: 601,
          activity_type_id: null,
          muscle_group_id: 90,
          goal_type: 'seconds',
          goal_value: 60,
          metric_unit: null,
          note: '숨겨질 메모3',
          display_order: 3,
        },
        {
          id: 6014,
          routine_id: 601,
          activity_type_id: 1004,
          goal_type: 'none',
          goal_value: null,
          metric_unit: null,
          note: '보여야 할 메모',
          display_order: 4,
        },
        {
          id: 6015,
          routine_id: 601,
          activity_type_id: 1005,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 5,
        },
      ],
    })
    const benchmarkRoutine = makeWorkoutRoutine({
      id: 602,
      name: 'PR 혼합 루틴',
      routine_type: 'benchmark',
      color: 'amber',
      display_order: 2,
      items: [
        {
          id: 6021,
          routine_id: 602,
          activity_type_id: 1001,
          goal_type: null,
          goal_value: null,
          metric_unit: '회',
          note: 'PR 숨김 메모',
          display_order: 1,
        },
        {
          id: 6022,
          routine_id: 602,
          activity_type_id: 1006,
          goal_type: null,
          goal_value: null,
          metric_unit: '회',
          note: null,
          display_order: 2,
        },
      ],
    })
    const startedAt = new Date(2026, 11, 20, 9, 0, 0).toISOString()
    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          ...WORKOUT_TRACKER,
          activity_types: [pushup, ankleStretch, plank, freeMobility, halfSideStretch, pullup],
        },
      ],
      muscleGroups: [coreGroup],
      workoutRoutines: [regularRoutine, benchmarkRoutine],
      entries: [
        makeWorkoutTestEntry(7001, pushup, { reps: 20 }, startedAt),
        makeWorkoutTestEntry(7002, ankleStretch, { side: '좌', duration_seconds: 30 }, startedAt),
        makeWorkoutTestEntry(7003, ankleStretch, { side: '우', duration_seconds: 30 }, startedAt),
        makeWorkoutTestEntry(7004, plank, { duration_seconds: 60 }, startedAt),
        makeWorkoutTestEntry(7005, freeMobility, {}, startedAt),
        makeWorkoutTestEntry(7006, halfSideStretch, { side: '좌', duration_seconds: 30 }, startedAt),
        makeWorkoutTestEntry(7007, pushup, { is_benchmark: true, metric_value: 35, unit: '회' }, startedAt),
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const regularCard = await screen.findByTestId('workout-routine-card-601')
    // Order preserved in-place
    const rows = within(regularCard).getAllByRole('listitem')
    expect(rows).toHaveLength(5)
    expect(within(rows[0]).getByText('푸시업')).toBeInTheDocument()
    expect(within(rows[1]).getByText('발목 스트레칭')).toBeInTheDocument()
    expect(within(rows[2]).getByText('코어')).toBeInTheDocument()
    expect(within(rows[3]).getByText('자유 가동성')).toBeInTheDocument()
    expect(within(rows[4]).getByText('어깨 스트레칭')).toBeInTheDocument()

    // Completed direct regular item collapsed
    const pushupBtn = within(rows[0]).getByRole('button', { expanded: false })
    expect(pushupBtn).toHaveTextContent('✓')
    expect(pushupBtn).toHaveTextContent('푸시업')
    expect(pushupBtn).toHaveTextContent('20 / 20회')
    expect(within(rows[0]).queryByRole('progressbar')).not.toBeInTheDocument()
    expect(within(rows[0]).queryByText('숨겨질 메모1')).not.toBeInTheDocument()
    expect(within(rows[0]).queryByRole('button', { name: '+ 기록' })).not.toBeInTheDocument()

    // Completed goal_per_side item collapsed
    const ankleBtn = within(rows[1]).getByRole('button', { expanded: false })
    expect(ankleBtn).toHaveTextContent('✓')
    expect(ankleBtn).toHaveTextContent('발목 스트레칭')
    expect(ankleBtn).toHaveTextContent('각 30초')
    expect(within(rows[1]).queryByRole('progressbar')).not.toBeInTheDocument()
    expect(within(rows[1]).queryByText('숨겨질 메모2')).not.toBeInTheDocument()
    expect(within(rows[1]).queryByRole('button', { name: '▶ 좌' })).not.toBeInTheDocument()

    // Completed muscle group item collapsed (with color dot, child rows hidden)
    const coreBtn = within(rows[2]).getByRole('button', { expanded: false })
    expect(coreBtn).toHaveTextContent('✓')
    expect(coreBtn).toHaveTextContent('코어')
    expect(coreBtn).toHaveTextContent('60 / 60초')
    expect(coreBtn.querySelector('[data-activity-color="cyan"]')).not.toBeNull()
    expect(within(rows[2]).queryByRole('progressbar')).not.toBeInTheDocument()
    expect(within(rows[2]).queryByText('숨겨질 메모3')).not.toBeInTheDocument()
    expect(within(rows[2]).queryByText('플랭크')).not.toBeInTheDocument()
    expect(within(rows[2]).queryByRole('button', { name: '+ 활동 추가' })).not.toBeInTheDocument()

    // goal_type: 'none' stays uncollapsed even with entries recorded
    expect(within(rows[3]).queryByRole('button', { expanded: false })).not.toBeInTheDocument()
    expect(within(rows[3]).getByText('보여야 할 메모')).toBeInTheDocument()
    expect(within(rows[3]).getByRole('button', { name: '+ 기록' })).toBeInTheDocument()

    // goal_per_side with only one side met stays uncollapsed
    expect(within(rows[4]).queryByRole('button', { expanded: false })).not.toBeInTheDocument()
    expect(within(rows[4]).getByRole('progressbar')).toBeInTheDocument()
    expect(within(rows[4]).getByRole('button', { name: '▶ 우' })).toBeInTheDocument()

    // PR routine: measured item collapsed, unmeasured item stays expanded
    const benchCard = screen.getByTestId('workout-routine-card-602')
    const benchRows = within(benchCard).getAllByRole('listitem')
    expect(benchRows).toHaveLength(2)
    const benchPushupBtn = within(benchRows[0]).getByRole('button', { expanded: false })
    expect(benchPushupBtn).toHaveTextContent('✓')
    expect(benchPushupBtn).toHaveTextContent('푸시업')
    expect(benchPushupBtn).toHaveTextContent('오늘 35회')
    expect(within(benchRows[0]).queryByText('PR 숨김 메모')).not.toBeInTheDocument()
    expect(within(benchRows[0]).queryByRole('button', { name: '+ 측정' })).not.toBeInTheDocument()
    expect(within(benchRows[1]).getByText('오늘 미측정')).toBeInTheDocument()
    expect(within(benchRows[1]).getByRole('button', { name: '+ 측정' })).toBeInTheDocument()
  })

  it('expands a collapsed completed item with a re-collapse button and auto-collapses when a new Entry or same-value PR measurement is saved', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const coreGroup: WorkoutMuscleGroup = {
      id: 91,
      tracker_id: 20,
      name: '복부',
      color: 'cyan',
      display_order: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const pushup = makeWorkoutActivityType({ id: 1011, code: 'e_pushup', name: '푸시업', display_order: 1 })
    const crunch = makeWorkoutActivityType({
      id: 1012,
      code: 'e_crunch',
      name: '크런치',
      muscle_group_id: 91,
      display_order: 2,
    })
    const unfinished = makeWorkoutActivityType({ id: 1013, code: 'e_squat', name: '스쿼트', display_order: 3 })
    const regularRoutine = makeWorkoutRoutine({
      id: 611,
      name: '확장 테스트 루틴',
      color: 'emerald',
      items: [
        {
          id: 6111,
          routine_id: 611,
          activity_type_id: 1011,
          goal_type: 'reps',
          goal_value: 20,
          metric_unit: null,
          note: '추가 세트 가능',
          display_order: 1,
        },
        {
          id: 6112,
          routine_id: 611,
          activity_type_id: null,
          muscle_group_id: 91,
          goal_type: 'reps',
          goal_value: 15,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
        {
          id: 6113,
          routine_id: 611,
          activity_type_id: 1013,
          goal_type: 'reps',
          goal_value: 30,
          metric_unit: null,
          note: null,
          display_order: 3,
        },
      ],
    })
    const benchmarkRoutine = makeWorkoutRoutine({
      id: 612,
      name: 'PR 확장 테스트 루틴',
      routine_type: 'benchmark',
      color: 'amber',
      display_order: 2,
      items: [
        {
          id: 6121,
          routine_id: 612,
          activity_type_id: 1011,
          goal_type: null,
          goal_value: null,
          metric_unit: '회',
          note: null,
          display_order: 1,
        },
        {
          id: 6122,
          routine_id: 612,
          activity_type_id: 1013,
          goal_type: null,
          goal_value: null,
          metric_unit: '회',
          note: null,
          display_order: 2,
        },
      ],
    })
    const startedAt = new Date(2026, 11, 20, 9, 0, 0).toISOString()
    const prStartedAt = new Date(2026, 11, 20, 8, 30, 0).toISOString()
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [pushup, crunch, unfinished] }],
      muscleGroups: [coreGroup],
      workoutRoutines: [regularRoutine, benchmarkRoutine],
      entries: [
        makeWorkoutTestEntry(7101, pushup, { reps: 20 }, startedAt),
        makeWorkoutTestEntry(7102, crunch, { reps: 15 }, startedAt),
        makeWorkoutTestEntry(7103, pushup, { is_benchmark: true, metric_value: 35, unit: '회' }, prStartedAt),
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const regularCard = await screen.findByTestId('workout-routine-card-611')
    const pushupRow = getRoutineItemRow(regularCard, '푸시업')
    const coreRow = getRoutineItemRow(regularCard, '복부')

    // 1. Expand 푸시업 -> full UI + ▴ collapse button -> manually re-collapse
    await user.click(within(pushupRow).getByRole('button', { expanded: false }))
    expect(within(pushupRow).getByText('추가 세트 가능')).toBeInTheDocument()
    expect(within(pushupRow).getByRole('progressbar')).toBeInTheDocument()
    const collapsePushupBtn = within(pushupRow).getByRole('button', {
      name: '푸시업 접기',
      expanded: true,
    })
    await user.click(collapsePushupBtn)
    expect(within(pushupRow).getByRole('button', { expanded: false })).toHaveTextContent('20 / 20회')
    expect(within(pushupRow).queryByRole('button', { name: '+ 기록' })).not.toBeInTheDocument()

    // 2. Expand 푸시업 again and log extra 20 reps via quick-log -> auto-collapses with 40 / 20회
    await user.click(within(pushupRow).getByRole('button', { expanded: false }))
    await user.click(within(pushupRow).getByRole('button', { name: '⚡ 20회' }))
    await waitFor(() => {
      const collapsedBtn = within(pushupRow).getByRole('button', { expanded: false })
      expect(collapsedBtn).toHaveTextContent('40 / 20회')
      expect(within(pushupRow).queryByRole('button', { name: '+ 기록' })).not.toBeInTheDocument()
    })

    // 3. Expand 복부 muscle group item -> child row visible + ▴ collapse button -> re-collapse
    await user.click(within(coreRow).getByRole('button', { expanded: false }))
    expect(within(coreRow).getByText('크런치')).toBeInTheDocument()
    await user.click(within(coreRow).getByRole('button', { name: '복부 접기', expanded: true }))
    expect(within(coreRow).queryByText('크런치')).not.toBeInTheDocument()
    expect(within(coreRow).getByRole('button', { expanded: false })).toHaveTextContent('15 / 15회')

    // 4. Expand completed PR item and re-measure with SAME value (35) -> auto-collapses
    const benchCard = screen.getByTestId('workout-routine-card-612')
    const benchPushupRow = getRoutineItemRow(benchCard, '푸시업')
    await user.click(within(benchPushupRow).getByRole('button', { expanded: false }))
    await user.click(within(benchPushupRow).getByRole('button', { name: '+ 측정' }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      const collapsedBtn = within(benchPushupRow).getByRole('button', { expanded: false })
      expect(collapsedBtn).toHaveTextContent('오늘 35회')
      expect(within(benchPushupRow).queryByRole('button', { name: '+ 측정' })).not.toBeInTheDocument()
    })
  })

  it('collapses fully completed regular and benchmark routine cards behind heading disclosure buttons without summary tags, while keeping mixed goal_type none routines expanded with 목표 달성 badge', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const pushup = makeWorkoutActivityType({ id: 1021, code: 'r_pushup', name: '푸시업', display_order: 1 })
    const squat = makeWorkoutActivityType({ id: 1022, code: 'r_squat', name: '스쿼트', display_order: 2 })
    const mobility = makeWorkoutActivityType({
      id: 1023,
      code: 'r_mobility',
      name: '자유 스트레칭',
      template_fields: { sets: false, reps: false, memo: true },
      display_order: 3,
    })

    const doneRegularRoutine = makeWorkoutRoutine({
      id: 621,
      name: '완료 일반 루틴',
      color: 'emerald',
      memo: '숨겨질 루틴 메모',
      items: [
        {
          id: 6211,
          routine_id: 621,
          activity_type_id: 1021,
          goal_type: 'reps',
          goal_value: 20,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 6212,
          routine_id: 621,
          activity_type_id: 1022,
          goal_type: 'reps',
          goal_value: 30,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
      ],
    })
    const mixedRegularRoutine = makeWorkoutRoutine({
      id: 622,
      name: '목표없음 혼재 루틴',
      color: 'indigo',
      display_order: 2,
      items: [
        {
          id: 6221,
          routine_id: 622,
          activity_type_id: 1021,
          goal_type: 'reps',
          goal_value: 20,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 6222,
          routine_id: 622,
          activity_type_id: 1023,
          goal_type: 'none',
          goal_value: null,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
      ],
    })
    const doneBenchRoutine = makeWorkoutRoutine({
      id: 623,
      name: '완료 PR 루틴',
      routine_type: 'benchmark',
      color: 'amber',
      display_order: 3,
      items: [
        {
          id: 6231,
          routine_id: 623,
          activity_type_id: 1021,
          goal_type: null,
          goal_value: null,
          metric_unit: '회',
          note: null,
          display_order: 1,
        },
      ],
    })

    const startedAt = new Date(2026, 11, 20, 9, 0, 0).toISOString()
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [pushup, squat, mobility] }],
      workoutRoutines: [doneRegularRoutine, mixedRegularRoutine, doneBenchRoutine],
      entries: [
        makeWorkoutTestEntry(7201, pushup, { reps: 20 }, startedAt),
        makeWorkoutTestEntry(7202, squat, { reps: 30 }, startedAt),
        makeWorkoutTestEntry(7203, pushup, { is_benchmark: true, metric_value: 30, unit: '회' }, startedAt),
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    // 1. Completed regular routine card is collapsed behind <h3><button aria-expanded="false"> (no <summary>)
    const doneRegularCard = await screen.findByTestId('workout-routine-card-621')
    expect(doneRegularCard.querySelector('summary')).toBeNull()
    const regularHeading = within(doneRegularCard).getByRole('heading', { level: 3 })
    const regularToggle = within(regularHeading).getByRole('button', { expanded: false })
    expect(regularToggle).toHaveTextContent('✓')
    expect(regularToggle).toHaveTextContent('완료 일반 루틴')
    expect(regularToggle).toHaveTextContent('목표 달성 · 2/2')
    expect(within(doneRegularCard).queryByText('숨겨질 루틴 메모')).not.toBeInTheDocument()
    expect(within(doneRegularCard).queryByRole('button', { name: '오늘 해제' })).not.toBeInTheDocument()
    expect(within(doneRegularCard).queryByRole('list')).not.toBeInTheDocument()

    // Expand regular routine -> shows items and 오늘 해제, re-collapse hides them
    await user.click(regularToggle)
    const expandedRegularHeading = within(doneRegularCard).getByRole('heading', { level: 3 })
    expect(within(expandedRegularHeading).getByRole('button', { expanded: true })).toBeInTheDocument()
    expect(within(doneRegularCard).getByText('숨겨질 루틴 메모')).toBeInTheDocument()
    expect(within(doneRegularCard).getByRole('button', { name: '오늘 해제' })).toBeInTheDocument()
    expect(within(doneRegularCard).getAllByRole('listitem')).toHaveLength(2)
    await user.click(within(expandedRegularHeading).getByRole('button', { expanded: true }))
    expect(within(doneRegularCard).queryByRole('button', { name: '오늘 해제' })).not.toBeInTheDocument()

    // 2. Mixed routine with goal_type: 'none' keeps 목표 달성 badge and stays expanded
    const mixedCard = screen.getByTestId('workout-routine-card-622')
    expect(within(mixedCard).getByText('목표 달성')).toBeInTheDocument()
    expect(within(mixedCard).getByRole('button', { name: '오늘 해제' })).toBeInTheDocument()
    expect(within(getRoutineItemRow(mixedCard, '자유 스트레칭')).getByRole('button', { name: '+ 기록' })).toBeInTheDocument()
    expect(within(getRoutineItemRow(mixedCard, '푸시업')).getByRole('button', { expanded: false })).toBeInTheDocument()

    // 3. Completed benchmark routine card is collapsed with 측정 완료 · 1/1
    const doneBenchCard = screen.getByTestId('workout-routine-card-623')
    expect(doneBenchCard.querySelector('summary')).toBeNull()
    const benchHeading = within(doneBenchCard).getByRole('heading', { level: 3 })
    const benchToggle = within(benchHeading).getByRole('button', { expanded: false })
    expect(benchToggle).toHaveTextContent('✓')
    expect(benchToggle).toHaveTextContent('완료 PR 루틴')
    expect(benchToggle).toHaveTextContent('측정 완료 · 1/1')
    expect(within(doneBenchCard).queryByRole('button', { name: '오늘 해제' })).not.toBeInTheDocument()
    expect(within(doneBenchCard).queryByRole('list')).not.toBeInTheDocument()

    await user.click(benchToggle)
    expect(within(doneBenchCard).getByRole('button', { name: '오늘 해제' })).toBeInTheDocument()
    expect(within(doneBenchCard).getAllByRole('listitem')).toHaveLength(1)
  })

  it('keeps completed items and routines automatically expanded while an Active Timer runs and collapses them again when the timer stops', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const coreGroup: WorkoutMuscleGroup = {
      id: 92,
      tracker_id: 20,
      name: '코어 타이머',
      color: 'teal',
      display_order: 1,
      created_at: '2026-12-19T00:00:00Z',
      updated_at: '2026-12-19T00:00:00Z',
    }
    const plank = makeWorkoutActivityType({
      id: 1031,
      code: 't_plank',
      name: '플랭크',
      supports_timer: true,
      template_fields: { sets: false, reps: false, duration_seconds: true, memo: true },
      display_order: 1,
    })
    const mgPlank = makeWorkoutActivityType({
      id: 1032,
      code: 't_mg_plank',
      name: '사이드 플랭크',
      supports_timer: true,
      muscle_group_id: 92,
      template_fields: { sets: false, reps: false, duration_seconds: true, memo: true },
      display_order: 2,
    })
    const regularRoutine = makeWorkoutRoutine({
      id: 631,
      name: '완료 타이머 루틴',
      items: [
        {
          id: 6311,
          routine_id: 631,
          activity_type_id: 1031,
          goal_type: 'seconds',
          goal_value: 30,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 6312,
          routine_id: 631,
          activity_type_id: null,
          muscle_group_id: 92,
          goal_type: 'seconds',
          goal_value: 30,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
      ],
    })
    const completedAt = new Date(2026, 11, 20, 9, 0, 0).toISOString()
    const completedEnd = new Date(2026, 11, 20, 9, 0, 30).toISOString()
    const timerStart = new Date(2026, 11, 20, 9, 59, 40).toISOString()

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [plank, mgPlank] }],
      muscleGroups: [coreGroup],
      workoutRoutines: [regularRoutine],
      entries: [
        makeWorkoutTestEntry(7301, plank, { duration_seconds: 30 }, completedAt, completedEnd),
        makeWorkoutTestEntry(7302, mgPlank, { duration_seconds: 30 }, completedAt, completedEnd),
        // Running Active Timer on completed muscle group child activity
        makeWorkoutTestEntry(7303, mgPlank, {}, timerStart, null),
      ],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    // Routine stays expanded because a child item has an Active Timer
    const card = await screen.findByTestId('workout-routine-card-631')
    expect(within(card).getByRole('button', { name: '오늘 해제' })).toBeInTheDocument()
    // The completed item WITHOUT timer (플랭크) stays collapsed
    const plankRow = getRoutineItemRow(card, '플랭크')
    expect(within(plankRow).getByRole('button', { expanded: false })).toBeInTheDocument()
    // The completed muscle group item WITH timer (코어 타이머 -> 사이드 플랭크) auto-expands with inline timer controls and no collapse button
    const mgRow = getRoutineItemRow(card, '코어 타이머')
    expect(within(mgRow).queryByRole('button', { name: '코어 타이머 접기' })).not.toBeInTheDocument()
    const childRow = getRoutineItemRow(mgRow, '사이드 플랭크')
    expect(within(childRow).getByRole('button', { name: '00:20' })).toBeInTheDocument()
    const stopBtn = within(childRow).getByRole('button', { name: '종료' })

    // Stopping the inline timer removes the active timer -> both item and routine auto-collapse
    await user.click(stopBtn)
    await waitFor(() => {
      const heading = within(card).getByRole('heading', { level: 3 })
      const collapsedRoutineBtn = within(heading).getByRole('button', { expanded: false })
      expect(collapsedRoutineBtn).toHaveTextContent('목표 달성 · 2/2')
      expect(within(card).queryByRole('button', { name: '오늘 해제' })).not.toBeInTheDocument()
    })

    // Also test direct completed item manually expanded -> start timer -> stop timer -> auto-collapses
    await user.click(within(within(card).getByRole('heading', { level: 3 })).getByRole('button', { expanded: false }))
    const expandedPlankRow = getRoutineItemRow(card, '플랭크')
    await user.click(within(expandedPlankRow).getByRole('button', { expanded: false }))
    await user.click(within(expandedPlankRow).getByRole('button', { name: '▶ 시작' }))
    await waitFor(() => {
      expect(within(expandedPlankRow).getByRole('button', { name: '00:00' })).toBeInTheDocument()
      expect(within(expandedPlankRow).queryByRole('button', { name: '플랭크 접기' })).not.toBeInTheDocument()
    })
    await user.click(within(expandedPlankRow).getByRole('button', { name: '종료' }))
    await waitFor(() => {
      expect(within(expandedPlankRow).getByRole('button', { expanded: false })).toBeInTheDocument()
    })
  })

  it('isolates muscle-group pending localStorage by day, tolerates malformed JSON, cleans up empty keys, and hides mutations for Viewer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    const muscleGroups: WorkoutMuscleGroup[] = [
      {
        id: 1,
        tracker_id: 20,
        name: '하체',
        color: 'emerald',
        display_order: 1,
        created_at: '2026-12-19T00:00:00Z',
        updated_at: '2026-12-19T00:00:00Z',
      },
    ]
    const squat = makeWorkoutActivityType({
      id: 801,
      code: 'squat',
      name: '스쿼트',
      muscle_group_id: 1,
      template_fields: { sets: true, reps: false, memo: true },
    })
    const routines: WorkoutRoutine[] = [
      makeWorkoutRoutine({
        id: 801,
        name: '하체 루틴',
        items: [
          {
            id: 8011,
            routine_id: 801,
            activity_type_id: null,
            muscle_group_id: 1,
            goal_type: 'sets',
            goal_value: 6,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
        ],
      }),
    ]

    // Yesterday's pending entry should not leak into today; malformed today entry should not crash
    localStorage.setItem('familytime:workout-mg-pending:20:2026-12-19', JSON.stringify({ '8011': [801] }))
    localStorage.setItem('familytime:workout-mg-pending:20:2026-12-20', '{invalid-json')

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [squat] }],
      muscleGroups,
      workoutRoutines: routines,
    })

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-801')
    expect(within(card).queryByText('스쿼트')).not.toBeInTheDocument()

    // Add and remove last pending activity -> localStorage key is cleaned up
    await user.click(within(card).getByRole('button', { name: '+ 활동 추가' }))
    await user.click(
      within(within(card).getByRole('region', { name: '하체 활동 선택' })).getByRole('button', {
        name: '스쿼트',
      }),
    )
    expect(localStorage.getItem('familytime:workout-mg-pending:20:2026-12-20')).toBe(
      JSON.stringify({ '8011': [801] }),
    )
    await user.click(within(card).getByRole('button', { name: '스쿼트 제거' }))
    expect(localStorage.getItem('familytime:workout-mg-pending:20:2026-12-20')).toBeNull()

    // Persisted pending activity in Viewer mode hides + 활동 추가 and × removal
    localStorage.setItem(
      'familytime:workout-mg-pending:20:2026-12-20',
      JSON.stringify({ '8011': [801] }),
    )
    unmount()

    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, my_role: 'Viewer', activity_types: [squat] }],
      muscleGroups,
      workoutRoutines: routines,
    })
    render(
      <TrackerShell
        key="mg-viewer"
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )

    const viewerCard = await screen.findByTestId('workout-routine-card-801')
    expect(within(viewerCard).getByText('스쿼트')).toBeInTheDocument()
    expect(within(viewerCard).queryByRole('button', { name: '+ 활동 추가' })).not.toBeInTheDocument()
    expect(within(viewerCard).queryByRole('button', { name: '스쿼트 제거' })).not.toBeInTheDocument()
    expect(within(viewerCard).getByRole('button', { name: '+ 기록' })).toBeDisabled()
  })

  it('prevents synchronous same-tick duplicate quick-log and timer-start calls', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))

    const quickAct = makeWorkoutActivityType({
      id: 811,
      code: 'pushup_dup',
      name: '푸시업 중복방지',
      supports_timer: false,
      template_fields: { sets: false, reps: true, memo: true },
    })
    const timerAct = makeWorkoutActivityType({
      id: 812,
      code: 'plank_dup',
      name: '플랭크 중복방지',
      supports_timer: true,
      template_fields: { sets: false, reps: false, duration_seconds: true, side: false, memo: true },
    })
    const routines: WorkoutRoutine[] = [
      makeWorkoutRoutine({
        id: 811,
        name: '중복 방지 루틴',
        items: [
          {
            id: 8111,
            routine_id: 811,
            activity_type_id: 811,
            goal_type: 'reps',
            goal_value: 100,
            metric_unit: null,
            note: null,
            display_order: 1,
          },
          {
            id: 8112,
            routine_id: 811,
            activity_type_id: 812,
            goal_type: 'seconds',
            goal_value: 120,
            metric_unit: null,
            note: null,
            display_order: 2,
          },
        ],
      }),
    ]

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [quickAct, timerAct] }],
      workoutRoutines: routines,
      entries: [
        makeWorkoutTestEntry(
          8101,
          quickAct,
          { reps: 20 },
          new Date(2026, 11, 19, 9, 0, 0).toISOString(),
        ),
      ],
    })

    const origCreateEntry = transport.createEntry.bind(transport)
    let resolveCreate!: () => void
    let createCalls = 0
    vi.spyOn(transport, 'createEntry').mockImplementation(async (trackerId, payload) => {
      createCalls += 1
      await new Promise<void>((resolve) => {
        resolveCreate = resolve
      })
      return origCreateEntry(trackerId, payload)
    })

    const origStartTimer = transport.startTimer.bind(transport)
    let resolveStart!: () => void
    let startCalls = 0
    vi.spyOn(transport, 'startTimer').mockImplementation(async (trackerId, payload) => {
      startCalls += 1
      await new Promise<void>((resolve) => {
        resolveStart = resolve
      })
      return origStartTimer(trackerId, payload)
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const card = await screen.findByTestId('workout-routine-card-811')
    const quickBtn = within(getRoutineItemRow(card, '푸시업 중복방지')).getByRole('button', {
      name: '⚡ 20회',
    })
    const timerBtn = within(getRoutineItemRow(card, '플랭크 중복방지')).getByRole('button', {
      name: '▶ 시작',
    })

    // Fire two synchronous clicks in the same React batch for each button
    act(() => {
      fireEvent.click(quickBtn)
      fireEvent.click(quickBtn)
      fireEvent.click(timerBtn)
      fireEvent.click(timerBtn)
    })

    await waitFor(() => {
      expect(createCalls).toBe(1)
      expect(startCalls).toBe(1)
    })

    resolveCreate()
    resolveStart()

    await waitFor(() => {
      expect(within(card).getByText('20 / 100회')).toBeInTheDocument()
    })
    expect(createCalls).toBe(1)
    expect(startCalls).toBe(1)
  })

  it('uses borderless bg-subtle routine cards with divide-y items, ghost secondary actions, compact tonal primary actions, and rounded-md badges', async () => {
    const todayKey = new Date().toLocaleDateString('sv-SE')
    const plank = makeWorkoutActivityType({
      id: 901,
      code: 'plank_ui',
      name: '플랭크 UI',
      supports_timer: true,
      template_fields: { sets: false, reps: false, memo: true },
    })
    const pullup = makeWorkoutActivityType({
      id: 902,
      code: 'pullup_ui',
      name: '턱걸이 UI',
      supports_timer: false,
      template_fields: { sets: false, reps: true, memo: true },
    })
    const standby = makeWorkoutRoutine({
      id: 910,
      name: '대기 루틴',
      activated_date: null,
      items: [
        {
          id: 9101,
          routine_id: 910,
          activity_type_id: 902,
          goal_type: 'reps',
          goal_value: 20,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
      ],
    })
    const activeRegular = makeWorkoutRoutine({
      id: 911,
      name: '오늘 루틴',
      activated_date: todayKey,
      items: [
        {
          id: 9111,
          routine_id: 911,
          activity_type_id: 901,
          goal_type: 'minutes',
          goal_value: 5,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
      ],
    })
    const activeBenchmark = makeWorkoutRoutine({
      id: 912,
      name: '측정 루틴',
      routine_type: 'benchmark',
      activated_date: todayKey,
      items: [
        {
          id: 9121,
          routine_id: 912,
          activity_type_id: 902,
          goal_type: 'count',
          goal_value: null,
          metric_unit: '회',
          note: null,
          display_order: 1,
        },
      ],
    })

    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [plank, pullup] }],
      workoutRoutines: [standby, activeRegular, activeBenchmark],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const section = await screen.findByTestId('workout-today-section')
    const heading = within(section).getByRole('heading', { name: '오늘의 운동' })
    expect(heading).not.toHaveClass('uppercase', 'tracking-wider')

    const manageBtn = within(section).getByRole('button', { name: '루틴 관리' })
    expect(manageBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(manageBtn).not.toHaveClass('border', 'bg-[var(--ft-bg-subtle)]')

    const standbyChip = within(section).getByRole('button', { name: '+ 대기 루틴' })
    expect(standbyChip).toHaveClass('ft-touch-target', 'h-[30px]', 'rounded-lg')
    expect(standbyChip).not.toHaveClass('rounded-full', 'border')

    const regularCard = within(section).getByTestId('workout-routine-card-911')
    expect(regularCard).toHaveClass('rounded-xl', 'bg-[var(--ft-bg-subtle)]')
    expect(regularCard).not.toHaveClass('border')

    const deactivateBtn = within(regularCard).getByRole('button', { name: '오늘 해제' })
    expect(deactivateBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(deactivateBtn).not.toHaveClass('border', 'bg-[var(--ft-bg-surface)]')

    const regularList = regularCard.querySelector('ul') as HTMLElement
    expect(regularList).toHaveClass('divide-y', 'divide-[var(--ft-border)]')
    const plankRow = getRoutineItemRow(regularCard, '플랭크 UI')
    expect(plankRow).not.toHaveClass('border', 'bg-[var(--ft-bg-surface)]')

    const startBtn = within(plankRow).getByRole('button', { name: '▶ 시작' })
    const logBtn = within(plankRow).getByRole('button', { name: '+ 기록' })
    expect(startBtn).toHaveClass('ft-touch-target', 'rounded-lg', 'bg-[var(--ft-accent-soft)]')
    expect(startBtn).not.toHaveClass('border')
    expect(logBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(logBtn).not.toHaveClass('border')

    const benchmarkCard = within(section).getByTestId('workout-routine-card-912')
    const benchBadge = within(benchmarkCard).getByText('기록 측정')
    expect(benchBadge).toHaveClass('rounded-md')
    expect(benchBadge).not.toHaveClass('rounded-full', 'border')
    const prBadge = within(benchmarkCard).getByText('PR 없음')
    expect(prBadge).toHaveClass('rounded-md')
    expect(prBadge).not.toHaveClass('rounded-full', 'border')
  })
})
