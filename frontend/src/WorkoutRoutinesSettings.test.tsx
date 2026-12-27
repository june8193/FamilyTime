import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerSettingsView } from './components/TrackerSettingsView'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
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
    copy_previous_entry: true,
    standalone: false,
    template_fields: { sets: false, reps: true, memo: true },
    display_order: 1,
    color: 'indigo',
    field_schema: [],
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
    copy_previous_entry: true,
    standalone: false,
    template_fields: { sets: true, reps: false, memo: true },
    display_order: 2,
    color: 'orange',
    field_schema: [],
  },
]

const BABYCARE_ACTIVITIES: ActivityTypeItem[] = [
  {
    id: 101,
    tracker_id: 10,
    category: 'babycare',
    code: 'sleep',
    name: '수면',
    source_type: 'built-in',
    supports_timer: true,
    is_active: true,
    display_order: 1,
    field_schema: null,
  },
]

const WORKOUT_MUSCLE_GROUPS: WorkoutMuscleGroup[] = [
  {
    id: 301,
    tracker_id: 20,
    name: '가슴',
    color: 'rose',
    display_order: 0,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 302,
    tracker_id: 20,
    name: '등',
    color: 'sky',
    display_order: 1,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
]

function makeWorkoutTracker(role: 'Owner' | 'Editor' | 'Viewer' = 'Owner'): TrackerDetail {
  return {
    id: 20,
    category: 'workout',
    name: '내 운동',
    birth_date: null,
    my_role: role,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    activity_types: WORKOUT_ACTIVITIES,
  }
}

function makeBabycareTracker(): TrackerDetail {
  return {
    id: 10,
    category: 'babycare',
    name: '장현 육아',
    birth_date: '2026-06-15',
    my_role: 'Owner',
    created_at: '2026-06-15T00:00:00Z',
    updated_at: '2026-06-15T00:00:00Z',
    activity_types: BABYCARE_ACTIVITIES,
  }
}

describe('Workout routines settings and category branching', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.history.replaceState(null, '', '/')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify([]), { status: 200 })),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('hides 일과 규칙 and 경과 요약 in workout settings, and supports regular/benchmark routine CRUD and reorder', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeWorkoutTracker('Owner')],
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByRole('region', { name: '트래커 설정' })

    // 일과 규칙 tab hidden, 운동 루틴 tab visible
    expect(within(settingsView).queryByRole('tab', { name: '일과 규칙' })).not.toBeInTheDocument()
    const routinesTab = within(settingsView).getByRole('tab', { name: '운동 루틴' })

    // 경과 요약 배너 hidden in 활동 관리
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))
    expect(
      within(settingsView).queryByRole('region', { name: '경과 요약 배너' }),
    ).not.toBeInTheDocument()

    // Open 운동 루틴 sub-tab
    await user.click(routinesTab)
    expect(await within(settingsView).findByText(/아직 등록된 운동 루틴이 없습니다/)).toBeInTheDocument()

    // Create regular routine
    await user.click(within(settingsView).getByRole('button', { name: '루틴 추가' }))
    const createDialog = await screen.findByRole('dialog', { name: '운동 루틴 추가' })
    await user.type(within(createDialog).getByLabelText('루틴 이름'), '홈트 GTG')
    await user.selectOptions(within(createDialog).getByLabelText('루틴 유형'), 'regular')
    await user.click(within(createDialog).getByRole('button', { name: '+ 활동 추가' }))
    const createPicker = within(createDialog).getByRole('group', { name: '활동 추가' })
    await user.click(within(createPicker).getByRole('button', { name: /푸시업/ }))
    await user.selectOptions(within(createDialog).getByLabelText('목표 유형 1'), 'reps')
    await user.type(within(createDialog).getByLabelText('목표 값 1'), '100')
    await user.type(within(createDialog).getByLabelText('항목 메모 1'), '정자세')
    await user.click(within(createDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '운동 루틴 추가' })).not.toBeInTheDocument()
    })
    expect(within(settingsView).getByText('홈트 GTG')).toBeInTheDocument()

    // Create benchmark routine
    await user.click(within(settingsView).getByRole('button', { name: '루틴 추가' }))
    const benchDialog = await screen.findByRole('dialog', { name: '운동 루틴 추가' })
    await user.type(within(benchDialog).getByLabelText('루틴 이름'), '체력 측정 (PR)')
    await user.selectOptions(within(benchDialog).getByLabelText('루틴 유형'), 'benchmark')
    await user.click(within(benchDialog).getByRole('button', { name: '+ 활동 추가' }))
    const benchPicker = within(benchDialog).getByRole('group', { name: '활동 추가' })
    await user.click(within(benchPicker).getByRole('button', { name: /벤치프레스/ }))
    await user.selectOptions(within(benchDialog).getByLabelText('측정 단위 1'), 'kg')
    await user.click(within(benchDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '운동 루틴 추가' })).not.toBeInTheDocument()
    })
    expect(within(settingsView).getByText('체력 측정 (PR)')).toBeInTheDocument()

    // Reorder: move first routine down via SortableList keyboard control
    const dragHandle = within(settingsView).getByRole('button', {
      name: '홈트 GTG 순서 변경, 위아래 화살표 키로 이동',
    })
    dragHandle.focus()
    await user.keyboard('{ArrowDown}')
    await waitFor(async () => {
      const stored = await transport.listWorkoutRoutines(20)
      expect(stored.map((r) => r.name)).toEqual(['체력 측정 (PR)', '홈트 GTG'])
    })

    // Edit routine
    await user.click(within(settingsView).getByRole('button', { name: '홈트 GTG 수정' }))
    const editDialog = await screen.findByRole('dialog', { name: '운동 루틴 수정' })
    const nameInput = within(editDialog).getByLabelText('루틴 이름')
    await user.clear(nameInput)
    await user.type(nameInput, '홈트 GTG v2')
    await user.click(within(editDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(within(settingsView).getByText('홈트 GTG v2')).toBeInTheDocument()
    })

    // Delete benchmark routine
    await user.click(within(settingsView).getByRole('button', { name: '체력 측정 (PR) 삭제' }))
    await waitFor(() => {
      expect(within(settingsView).queryByText('체력 측정 (PR)')).not.toBeInTheDocument()
    })
  })

  it('keeps 일과 규칙 for babycare in TrackerShell and renders read-only 운동 루틴 for Viewer', async () => {
    const user = userEvent.setup()
    const seedRoutine: WorkoutRoutine = {
      id: 1,
      tracker_id: 20,
      name: '상체 루틴',
      routine_type: 'regular',
      color: 'indigo',
      memo: null,
      display_order: 0,
      activated_date: null,
      items: [
        {
          id: 10,
          routine_id: 1,
          activity_type_id: 201,
          muscle_group_id: null,
          goal_type: 'reps',
          goal_value: 50,
          metric_unit: null,
          note: null,
          display_order: 0,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [makeWorkoutTracker('Editor'), makeBabycareTracker()],
      workoutRoutines: [seedRoutine],
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const workoutSettings = await screen.findByRole('region', { name: '트래커 설정' })
    await user.click(within(workoutSettings).getByRole('tab', { name: '운동 루틴' }))
    expect(await within(workoutSettings).findByText('상체 루틴')).toBeInTheDocument()

    // Switch to babycare tracker
    await user.click(within(sidebar).getByRole('button', { name: /장현 육아/ }))
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const babySettings = await screen.findByRole('region', { name: '트래커 설정' })
    expect(within(babySettings).getByRole('tab', { name: '일과 규칙' })).toBeInTheDocument()
    expect(within(babySettings).queryByRole('tab', { name: '운동 루틴' })).not.toBeInTheDocument()

    // Viewer read-only check on TrackerSettingsView
    const viewerTracker = makeWorkoutTracker('Viewer')
    render(
      <TrackerSettingsView
        tracker={viewerTracker}
        initialSubTab="workout-routines"
        onUpdated={async () => {}}
      />,
    )
    expect(screen.queryByRole('button', { name: '루틴 추가' })).not.toBeInTheDocument()
  })

  it('supports mixed muscle-group and activity targets in WorkoutRoutineModal, summary formatting, and cleanup on muscle group deletion', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeWorkoutTracker('Owner')],
      muscleGroups: WORKOUT_MUSCLE_GROUPS,
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByRole('region', { name: '트래커 설정' })
    await user.click(within(settingsView).getByRole('tab', { name: '운동 루틴' }))

    // Open modal and add a muscle-group target (defaults to sets) + an individual activity target
    await user.click(within(settingsView).getByRole('button', { name: '루틴 추가' }))
    const dialog = await screen.findByRole('dialog', { name: '운동 루틴 추가' })
    await user.type(within(dialog).getByLabelText('루틴 이름'), '상체 분할')

    await user.click(within(dialog).getByRole('button', { name: '+ 부위 목표 추가' }))
    const mgSelect = within(dialog).getByLabelText('부위 1') as HTMLSelectElement
    expect(mgSelect.value).toBe('301')
    const goalType1 = within(dialog).getByLabelText('목표 유형 1') as HTMLSelectElement
    expect(goalType1.value).toBe('sets')
    await user.type(within(dialog).getByLabelText('목표 값 1'), '12')

    await user.click(within(dialog).getByRole('button', { name: '+ 활동 추가' }))
    const addPicker = within(dialog).getByRole('group', { name: '활동 추가' })
    await user.click(within(addPicker).getByRole('button', { name: /푸시업/ }))
    await user.selectOptions(within(dialog).getByLabelText('목표 유형 2'), 'reps')
    await user.type(within(dialog).getByLabelText('목표 값 2'), '50')

    // Reorder: move item 2 up, then back down
    await user.click(within(dialog).getByRole('button', { name: '항목 2 위로' }))
    expect(within(dialog).getByRole('button', { name: '활동 1 변경' })).toBeInTheDocument()
    expect(within(dialog).getByLabelText('부위 2')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '항목 1 아래로' }))
    expect(within(dialog).getByLabelText('부위 1')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '운동 루틴 추가' })).not.toBeInTheDocument()
    })

    // Summary distinguishes muscle-group target from individual activity target
    const row = within(settingsView).getByText('상체 분할').closest('li')!
    expect(within(row).getByText(/\[부위\] 가슴 12세트 · 푸시업 50회/)).toBeInTheDocument()

    // Deleting 가슴 muscle group removes its routine item from the routine
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))
    await user.click(within(settingsView).getByRole('button', { name: '부위 편집' }))
    const muscleGroupList = within(settingsView).getByRole('list', { name: '운동 부위 목록' })
    const chestRow = within(muscleGroupList).getByText('가슴').closest('li')!
    await user.click(within(chestRow).getByRole('button', { name: '삭제' }))
    await waitFor(() => {
      expect(within(muscleGroupList).queryByText('가슴')).not.toBeInTheDocument()
    })

    await user.click(within(settingsView).getByRole('tab', { name: '운동 루틴' }))
    const updatedRow = (await within(settingsView).findByText('상체 분할')).closest('li')!
    expect(within(updatedRow).getByText('푸시업 50회')).toBeInTheDocument()
    expect(within(updatedRow).queryByText(/가슴 12세트/)).not.toBeInTheDocument()
  })

  it('creates, edits, summarizes, and displays a seconds goal routine on 오늘의 운동', async () => {
    const user = userEvent.setup()
    const ankleStretch: ActivityTypeItem = {
      id: 205,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_stretch',
      name: '하프 닐링 발목 밀기',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      copy_previous_entry: true,
      standalone: false,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: true,
        memo: true,
      },
      display_order: 3,
      color: 'teal',
      field_schema: [],
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...makeWorkoutTracker('Owner'), activity_types: [...WORKOUT_ACTIVITIES, ankleStretch] }],
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByRole('region', { name: '트래커 설정' })
    await user.click(within(settingsView).getByRole('tab', { name: '운동 루틴' }))

    await user.click(within(settingsView).getByRole('button', { name: '루틴 추가' }))
    const dialog = await screen.findByRole('dialog', { name: '운동 루틴 추가' })
    await user.type(within(dialog).getByLabelText('루틴 이름'), '발목 스트레칭')
    await user.click(within(dialog).getByRole('button', { name: '+ 활동 추가' }))
    const addPicker = within(dialog).getByRole('group', { name: '활동 추가' })
    await user.click(within(addPicker).getByRole('button', { name: /하프 닐링 발목 밀기/ }))
    const goalSelect = within(dialog).getByLabelText('목표 유형 1')
    expect(within(goalSelect).getByRole('option', { name: '시간(초)' })).toBeInTheDocument()
    await user.selectOptions(goalSelect, 'seconds')
    await user.type(within(dialog).getByLabelText('목표 값 1'), '60')
    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '운동 루틴 추가' })).not.toBeInTheDocument()
    })
    const row = within(settingsView).getByText('발목 스트레칭').closest('li')!
    expect(within(row).getByText('하프 닐링 발목 밀기 60초')).toBeInTheDocument()

    // Edit goal to 90초
    await user.click(within(row).getByRole('button', { name: '발목 스트레칭 수정' }))
    const editDialog = await screen.findByRole('dialog', { name: '운동 루틴 수정' })
    const valueInput = within(editDialog).getByLabelText('목표 값 1')
    await user.clear(valueInput)
    await user.type(valueInput, '90')
    await user.click(within(editDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '운동 루틴 수정' })).not.toBeInTheDocument()
    })
    const updatedRow = within(settingsView).getByText('발목 스트레칭').closest('li')!
    expect(within(updatedRow).getByText('하프 닐링 발목 밀기 90초')).toBeInTheDocument()

    // Return to 기록 home and activate routine
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    const topBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(topBar).getByRole('button', { name: '+ 발목 스트레칭' }))

    const card = (await screen.findByRole('heading', { name: '발목 스트레칭' })).closest('article')!
    expect(within(card).getByText('0 / 90초')).toBeInTheDocument()
  })

  it('conditionally shows 좌/우 각각 목표 checkbox, auto-resets when leaving eligibility, and persists on save/reopen', async () => {
    const user = userEvent.setup()
    const ankleStretch: ActivityTypeItem = {
      id: 205,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_stretch',
      name: '발목 밀기',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      copy_previous_entry: false,
      standalone: false,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: true,
        memo: true,
      },
      display_order: 3,
      color: 'teal',
      field_schema: [],
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...makeWorkoutTracker('Owner'), activity_types: [...WORKOUT_ACTIVITIES, ankleStretch] }],
      muscleGroups: WORKOUT_MUSCLE_GROUPS,
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByRole('region', { name: '트래커 설정' })
    await user.click(within(settingsView).getByRole('tab', { name: '운동 루틴' }))

    await user.click(within(settingsView).getByRole('button', { name: '루틴 추가' }))
    const dialog = await screen.findByRole('dialog', { name: '운동 루틴 추가' })
    await user.type(within(dialog).getByLabelText('루틴 이름'), '양쪽 발목 루틴')
    await user.click(within(dialog).getByRole('button', { name: '+ 활동 추가' }))
    const addPicker = within(dialog).getByRole('group', { name: '활동 추가' })

    // Add non-side activity (푸시업) -> checkbox hidden
    await user.click(within(addPicker).getByRole('button', { name: /푸시업/ }))
    expect(within(dialog).queryByLabelText('좌/우 각각 목표 1')).not.toBeInTheDocument()

    // Swap to side-enabled activity with goal_type 'none' -> checkbox still hidden
    await user.click(within(dialog).getByRole('button', { name: '활동 1 변경' }))
    const swapPicker1 = within(dialog).getByRole('group', { name: '활동 1 변경' })
    await user.click(within(swapPicker1).getByRole('button', { name: /전체/ }))
    await user.click(within(swapPicker1).getByRole('button', { name: /발목 밀기/ }))
    expect(within(dialog).queryByLabelText('좌/우 각각 목표 1')).not.toBeInTheDocument()

    // Select goal_type 'seconds' -> checkbox + guidance text appear
    await user.selectOptions(within(dialog).getByLabelText('목표 유형 1'), 'seconds')
    const perSideCheckbox = within(dialog).getByLabelText('좌/우 각각 목표 1') as HTMLInputElement
    expect(perSideCheckbox).not.toBeChecked()
    expect(within(dialog).getByText(/좌·우 각각 목표 값을 달성해야/)).toBeInTheDocument()

    // Check -> swap to non-side activity -> hidden -> swap back -> reset to unchecked
    await user.click(perSideCheckbox)
    expect(perSideCheckbox).toBeChecked()
    await user.click(within(dialog).getByRole('button', { name: '활동 1 변경' }))
    const swapToNonSide = within(dialog).getByRole('group', { name: '활동 1 변경' })
    await user.click(within(swapToNonSide).getByRole('button', { name: /전체/ }))
    await user.click(within(swapToNonSide).getByRole('button', { name: /푸시업/ }))
    expect(within(dialog).queryByLabelText('좌/우 각각 목표 1')).not.toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '활동 1 변경' }))
    const swapBackSide = within(dialog).getByRole('group', { name: '활동 1 변경' })
    await user.click(within(swapBackSide).getByRole('button', { name: /전체/ }))
    await user.click(within(swapBackSide).getByRole('button', { name: /발목 밀기/ }))
    expect(within(dialog).getByLabelText('좌/우 각각 목표 1')).not.toBeChecked()

    // Check -> switch goal_type to 'none' -> hidden -> switch back -> reset to unchecked
    await user.click(within(dialog).getByLabelText('좌/우 각각 목표 1'))
    expect(within(dialog).getByLabelText('좌/우 각각 목표 1')).toBeChecked()
    await user.selectOptions(within(dialog).getByLabelText('목표 유형 1'), 'none')
    expect(within(dialog).queryByLabelText('좌/우 각각 목표 1')).not.toBeInTheDocument()
    await user.selectOptions(within(dialog).getByLabelText('목표 유형 1'), 'seconds')
    expect(within(dialog).getByLabelText('좌/우 각각 목표 1')).not.toBeChecked()

    // Check -> switch routine_type to benchmark -> hidden -> switch back -> reset to unchecked
    await user.click(within(dialog).getByLabelText('좌/우 각각 목표 1'))
    await user.selectOptions(within(dialog).getByLabelText('루틴 유형'), 'benchmark')
    expect(within(dialog).queryByLabelText('좌/우 각각 목표 1')).not.toBeInTheDocument()
    await user.selectOptions(within(dialog).getByLabelText('루틴 유형'), 'regular')
    expect(within(dialog).getByLabelText('좌/우 각각 목표 1')).not.toBeChecked()

    // Finally check, set goal to 30, save, verify summary & reopen keeps checked state
    await user.click(within(dialog).getByLabelText('좌/우 각각 목표 1'))
    await user.type(within(dialog).getByLabelText('목표 값 1'), '30')
    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '운동 루틴 추가' })).not.toBeInTheDocument()
    })
    const row = within(settingsView).getByText('양쪽 발목 루틴').closest('li')!
    expect(within(row).getByText('발목 밀기 각 30초')).toBeInTheDocument()

    // Reopen edit dialog -> goal_per_side stays checked
    await user.click(within(row).getByRole('button', { name: '양쪽 발목 루틴 수정' }))
    const editDialog = await screen.findByRole('dialog', { name: '운동 루틴 수정' })
    expect(within(editDialog).getByLabelText('좌/우 각각 목표 1')).toBeChecked()
  })

  it('keeps goal_per_side and positive-goal rules consistent across settings summary, modal, and 오늘의 운동', async () => {
    const user = userEvent.setup()
    const sideDisabledActivity: ActivityTypeItem = {
      id: 206,
      tracker_id: 20,
      category: 'workout',
      code: 'side_disabled',
      name: '단일 방향 스트레칭',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      copy_previous_entry: false,
      standalone: false,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: false,
        memo: true,
      },
      display_order: 3,
      color: 'teal',
      field_schema: [],
    }
    const seededRoutine: WorkoutRoutine = {
      id: 77,
      tracker_id: 20,
      name: '규칙 일치 루틴',
      routine_type: 'regular',
      color: 'teal',
      memo: null,
      display_order: 0,
      activated_date: null,
      items: [
        {
          id: 771,
          routine_id: 77,
          activity_type_id: 206,
          muscle_group_id: null,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 0,
        },
        {
          id: 772,
          routine_id: 77,
          activity_type_id: 201,
          muscle_group_id: null,
          goal_type: 'reps',
          goal_value: 0,
          goal_per_side: false,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
      ],
      created_by: 1,
      updated_by: 1,
      created_at: '2026-12-20T00:00:00Z',
      updated_at: '2026-12-20T00:00:00Z',
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...makeWorkoutTracker('Owner'), activity_types: [...WORKOUT_ACTIVITIES, sideDisabledActivity] }],
      workoutRoutines: [seededRoutine],
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByRole('region', { name: '트래커 설정' })
    await user.click(within(settingsView).getByRole('tab', { name: '운동 루틴' }))

    const row = (await within(settingsView).findByText('규칙 일치 루틴')).closest('li')!
    // side=false drops "각 " and non-positive goal_value=0 is omitted just like 오늘의 운동
    expect(within(row).getByText('단일 방향 스트레칭 30초 · 푸시업')).toBeInTheDocument()

    // Modal hides goal_per_side checkbox for side=false activity
    await user.click(within(row).getByRole('button', { name: '규칙 일치 루틴 수정' }))
    const editDialog = await screen.findByRole('dialog', { name: '운동 루틴 수정' })
    expect(within(editDialog).queryByLabelText('좌/우 각각 목표 1')).not.toBeInTheDocument()
    await user.click(within(editDialog).getByRole('button', { name: '취소' }))

    // 오늘의 운동 matches: total 30초 (no 각) and 푸시업 shown without goal
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    const topBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(topBar).getByRole('button', { name: '+ 규칙 일치 루틴' }))
    const card = (await screen.findByRole('heading', { name: '규칙 일치 루틴' })).closest('article')!
    expect(within(card).getByText('0 / 30초')).toBeInTheDocument()
    expect(within(card).queryByText('각 30초')).not.toBeInTheDocument()
    expect(within(card).getByText('오늘 0건')).toBeInTheDocument()
  })
})
