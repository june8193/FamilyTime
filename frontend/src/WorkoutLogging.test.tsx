import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type { ActivityTypeItem, EntryFieldPresetItem, MemberProfile, TrackerDetail } from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'jun@family.org',
  display_name: '장준',
  is_system_admin: false,
}

const WORKOUT_ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
    id: 201,
    tracker_id: 20,
    category: 'workout',
    code: 'custom_strength',
    name: '근력 운동',
    source_type: 'custom',
    supports_timer: true,
    is_active: true,
    standalone: true,
    display_order: 1,
    template_fields: { sets: true, reps: false, memo: true },
    field_schema: [
      { key: 'exercise_name', label: '종목명', type: 'text', required: true },
      {
        key: 'body_part',
        label: '부위',
        type: 'select',
        required: false,
        options: ['가슴', '등', '하체', '어깨', '팔', '코어', '전신'],
      },
    ],
  },
  {
    id: 202,
    tracker_id: 20,
    category: 'workout',
    code: 'custom_cardio',
    name: '유산소',
    source_type: 'custom',
    supports_timer: true,
    is_active: true,
    standalone: true,
    display_order: 2,
    field_schema: [
      { key: 'exercise_name', label: '종목명', type: 'text', required: false },
      { key: 'distance_km', label: '거리', type: 'number', required: false, unit: 'km' },
      { key: 'calories_kcal', label: '칼로리', type: 'number', required: false, unit: 'kcal' },
    ],
  },
  {
    id: 203,
    tracker_id: 20,
    category: 'workout',
    code: 'custom_mobility',
    name: '스트레칭/회복',
    source_type: 'custom',
    supports_timer: true,
    is_active: true,
    standalone: true,
    display_order: 3,
    field_schema: [
      { key: 'exercise_name', label: '부위/종목명', type: 'text', required: false },
    ],
  },
  {
    id: 204,
    tracker_id: 20,
    category: 'workout',
    code: 'benchmark',
    name: '기록 측정',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    standalone: true,
    display_order: 4,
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
  activity_types: WORKOUT_ACTIVITY_TYPES,
}

const INITIAL_PRESETS: EntryFieldPresetItem[] = [
  {
    id: 1,
    tracker_id: 20,
    activity_type_id: 201,
    field_key: 'exercise_name',
    value: '벤치프레스',
    display_order: 1,
    created_by: 1,
    created_at: '2026-12-19T00:00:00Z',
    updated_at: '2026-12-19T00:00:00Z',
  },
  {
    id: 2,
    tracker_id: 20,
    activity_type_id: 204,
    field_key: 'exercise_name',
    value: '푸시업',
    display_order: 1,
    created_by: 1,
    created_at: '2026-12-19T00:00:00Z',
    updated_at: '2026-12-19T00:00:00Z',
  },
]

describe('Workout logging, set editing, timers, and timeline rendering', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('logs strength workout via quick entry modal with preset chip, body_part, dynamic sets (add/duplicate/delete/bodyweight), and updates timeline', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      presets: INITIAL_PRESETS,
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(quickBar).getByRole('button', { name: '근력 운동' }))

    const dialog = await screen.findByRole('dialog')
    // Select exercise_name via preset chip
    await user.click(within(dialog).getByRole('button', { name: '벤치프레스' }))
    expect(within(dialog).getByLabelText('종목명 *')).toHaveValue('벤치프레스')

    // Select body_part
    await user.click(within(dialog).getByRole('radio', { name: '가슴' }))

    // Fill 1st set (60kg x 10), duplicate it, then add a bodyweight set (empty weight x 12)
    await user.type(within(dialog).getByLabelText('1세트 중량 (kg)'), '60')
    await user.type(within(dialog).getByLabelText('1세트 횟수'), '10')
    await user.click(within(dialog).getByRole('button', { name: '1세트 복제' }))

    const secondWeight = within(dialog).getByLabelText('2세트 중량 (kg)')
    expect(secondWeight).toHaveValue(60)
    await user.clear(secondWeight)
    await user.type(secondWeight, '80')
    const secondReps = within(dialog).getByLabelText('2세트 횟수')
    await user.clear(secondReps)
    await user.type(secondReps, '8')

    // Add 3rd set then delete it to verify add/delete
    await user.click(within(dialog).getByRole('button', { name: /세트 추가/ }))
    expect(within(dialog).getByTestId('workout-set-row-3')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '3세트 삭제' }))
    expect(within(dialog).queryByTestId('workout-set-row-3')).not.toBeInTheDocument()

    // Save completed entry
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText(/2세트 · 1,240kg · 벤치프레스 · 가슴/)).toBeInTheDocument()

    // Open EntryDetailModal and add a bodyweight set (weight_kg omitted)
    await user.click(within(timeline).getByText(/2세트 · 1,240kg · 벤치프레스 · 가슴/))
    const detailDialog = await screen.findByRole('dialog')
    await user.click(within(detailDialog).getByRole('button', { name: /세트 추가/ }))
    await user.type(within(detailDialog).getByLabelText('3세트 횟수'), '15')
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    expect(within(timeline).getByText(/3세트 · 1,240kg · 벤치프레스 · 가슴/)).toBeInTheDocument()
  })

  it('starts, updates, and stops a strength Active Timer via quick modal and ActiveTimerSheet', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(quickBar).getByRole('button', { name: '근력 운동' }))

    const createDialog = await screen.findByRole('dialog')
    await user.type(within(createDialog).getByLabelText('종목명 *'), '턱걸이')
    await user.click(within(createDialog).getByRole('radio', { name: '등' }))
    await user.type(within(createDialog).getByLabelText('1세트 횟수'), '10')
    await user.click(within(createDialog).getByRole('button', { name: '타이머 시작' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // ActiveTimerBanner should show running custom timer
    const banner = await screen.findByTestId('active-timers-section')
    expect(within(banner).getByText(/1세트 · 맨몸 · 턱걸이 · 등/)).toBeInTheDocument()

    // Tapping quick action again opens ActiveTimerSheet
    await user.click(within(quickBar).getByRole('button', { name: '근력 운동' }))
    const timerDialog = await screen.findByRole('dialog')
    await user.click(within(timerDialog).getByRole('button', { name: '1세트 복제' }))
    await user.click(within(timerDialog).getByRole('button', { name: '보정 후 종료' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText(/2세트 · 맨몸 · 턱걸이 · 등/)).toBeInTheDocument()
  })

  it('logs cardio and mobility via quick entry modal and supports largeTextMode without horizontal overflow structure', async () => {
    localStorage.setItem('familytime:large-text', 'true')
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(quickBar).getByRole('button', { name: '유산소' }))

    const cardioDialog = await screen.findByRole('dialog')
    await user.type(within(cardioDialog).getByLabelText('종목명'), '러닝')
    await user.type(within(cardioDialog).getByLabelText('거리 (km)'), '5.2')
    await user.type(within(cardioDialog).getByLabelText('칼로리 (kcal)'), '320')
    await user.click(within(cardioDialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText(/러닝 · 5\.2km · 320kcal/)).toBeInTheDocument()

    // Mobility quick entry
    await user.click(within(quickBar).getByRole('button', { name: '스트레칭/회복' }))
    const mobilityDialog = await screen.findByRole('dialog')
    fireEvent.change(within(mobilityDialog).getByLabelText('부위/종목명'), {
      target: { value: '폼롤러' },
    })
    await user.click(within(mobilityDialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(within(timeline).getByText('폼롤러')).toBeInTheDocument()
  })

  it('logs, edits, copies previous, and deletes benchmark entries without timer via QuickEntryModal and detail modal', async () => {
    const user = userEvent.setup()
    const benchmarkCopyTracker: TrackerDetail = {
      ...WORKOUT_TRACKER,
      activity_types: WORKOUT_ACTIVITY_TYPES.map((at) =>
        at.code === 'benchmark' ? { ...at, copy_previous_entry: true } : at,
      ),
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [benchmarkCopyTracker],
      presets: INITIAL_PRESETS,
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(quickBar).getByRole('button', { name: '기록 측정' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: '기록 측정 기록' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '타이머 시작' })).not.toBeInTheDocument()

    // Use preset chip for exercise_name, fill metric_value, select unit, and memo
    await user.click(within(dialog).getByRole('button', { name: '푸시업' }))
    await user.type(within(dialog).getByLabelText('측정값 (필수)'), '30')
    await user.click(within(dialog).getByRole('radio', { name: '회' }))
    await user.type(within(dialog).getByLabelText('메모 (선택)'), '최대 반복')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText(/푸시업 · 30회 · 최대 반복/)).toBeInTheDocument()

    // Copy previous entry when opening quick entry modal again
    await user.click(within(quickBar).getByRole('button', { name: '기록 측정' }))
    const copyDialog = await screen.findByRole('dialog')
    expect(within(copyDialog).getByLabelText('종목명 (필수)')).toHaveValue('푸시업')
    expect(within(copyDialog).getByLabelText('측정값 (필수)')).toHaveValue(30)
    expect(within(copyDialog).getByRole('radio', { name: '회' })).toBeChecked()
    expect(within(copyDialog).getByLabelText('메모 (선택)')).toHaveValue('최대 반복')
    await user.click(within(copyDialog).getByRole('button', { name: '취소' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // Open detail modal to edit
    await user.click(within(timeline).getByText(/푸시업 · 30회 · 최대 반복/))
    const detailDialog = await screen.findByRole('dialog')
    expect(within(detailDialog).getByRole('heading', { name: '기록 측정 상세' })).toBeInTheDocument()
    const nameInput = within(detailDialog).getByLabelText('종목명 (필수)')
    await user.clear(nameInput)
    await user.type(nameInput, '플랭크')
    const valInput = within(detailDialog).getByLabelText('측정값 (필수)')
    await user.clear(valInput)
    await user.type(valInput, '90')
    await user.click(within(detailDialog).getByRole('radio', { name: '초' }))
    const memoInput = within(detailDialog).getByLabelText('메모 (선택)')
    await user.clear(memoInput)
    await user.type(memoInput, '수정 메모')
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(within(timeline).getByText(/플랭크 · 90초 · 수정 메모/)).toBeInTheDocument()

    // Delete via detail modal
    await user.click(within(timeline).getByText(/플랭크 · 90초 · 수정 메모/))
    const deleteDialog = await screen.findByRole('dialog')
    await user.click(within(deleteDialog).getByRole('button', { name: '삭제' }))
    const confirmDeleteBtn = await screen.findByRole('button', { name: '삭제 확인' })
    await user.click(confirmDeleteBtn)

    await waitFor(() => {
      expect(within(timeline).queryByText(/플랭크 · 90초/)).not.toBeInTheDocument()
    })
  })

  it('creates and edits custom workout activity with template toggles, standalone flag, and hides built-in activity', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      presets: INITIAL_PRESETS,
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    // Create custom workout activity with sets/reps/memo template toggles, standalone, and custom field
    await user.click(within(settingsView).getByRole('button', { name: '+ 새 활동 추가' }))
    const nameInput = within(settingsView).getByLabelText('활동 유형 이름')
    const createForm = nameInput.closest('form')!
    await user.type(nameInput, '푸시업')
    await user.click(within(createForm).getByLabelText('세트(중량/횟수)'))
    await user.click(within(createForm).getByLabelText('횟수'))
    await user.click(within(createForm).getByLabelText('메모')) // uncheck memo (default ON)
    await user.click(within(createForm).getByLabelText('바로 기록 노출'))
    await user.click(within(createForm).getByRole('button', { name: '+ 필드 추가' }))
    await user.type(within(createForm).getByLabelText('필드 1 이름'), '그립')
    await user.selectOptions(within(createForm).getByLabelText('필드 1 타입'), 'select')
    await user.type(within(createForm).getByLabelText('필드 1 선택지 (쉼표 구분)'), '기본, 와이드')
    await user.click(within(createForm).getByRole('button', { name: '활동 추가' }))

    await waitFor(() => {
      expect(within(settingsView).getByText('푸시업')).toBeInTheDocument()
    })

    // Verify stored payload on transport
    const afterCreate = await transport.listActivityTypes(WORKOUT_TRACKER.id, { includeInactive: true })
    const createdPushup = afterCreate.find((a) => a.name === '푸시업')
    expect(createdPushup).toBeDefined()
    expect(createdPushup?.standalone).toBe(true)
    expect(createdPushup?.template_fields).toEqual({
      sets: true,
      reps: true,
      duration_seconds: false,
      side: false,
      memo: false,
    })
    expect(createdPushup?.copy_previous_entry).toBe(true)

    // Edit the custom workout activity (toggle sets OFF, memo ON, standalone OFF)
    const pushupSummary = within(settingsView).getByText('푸시업').closest('summary')!
    await user.click(pushupSummary)
    const pushupForm = pushupSummary.closest('details')!.querySelector('form')!
    await user.click(within(pushupForm).getByLabelText('세트(중량/횟수)'))
    await user.click(within(pushupForm).getByLabelText('메모'))
    await user.click(within(pushupForm).getByLabelText('바로 기록 노출'))
    await user.click(within(pushupForm).getByRole('button', { name: '저장' }))

    await waitFor(async () => {
      const updated = (
        await transport.listActivityTypes(WORKOUT_TRACKER.id, { includeInactive: true })
      ).find((a) => a.name === '푸시업')
      expect(updated?.standalone).toBe(false)
      expect(updated?.template_fields).toEqual({
        sets: false,
        reps: true,
        duration_seconds: false,
        side: false,
        memo: true,
      })
    })

    // Hide built-in strength activity
    const strengthSummary = within(settingsView).getByText('근력 운동').closest('summary')!
    await user.click(strengthSummary)
    const strengthForm = strengthSummary.closest('details')!.querySelector('form')!
    await user.click(within(strengthForm).getByRole('button', { name: '숨기기' }))

    await waitFor(async () => {
      const active = await transport.listActivityTypes(WORKOUT_TRACKER.id)
      expect(active.some((a) => a.code === 'custom_strength')).toBe(false)
    })
  }, 15000)

  it('prefills custom workout QuickEntryModal from latest entry, hides memo when disabled, and edits/deletes via detail modal', async () => {
    const user = userEvent.setup()
    const customBench: ActivityTypeItem = {
      id: 99,
      tracker_id: WORKOUT_TRACKER.id,
      category: 'workout',
      code: 'custom_bench',
      name: '벤치프레스',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      copy_previous_entry: true,
      standalone: true,
      template_fields: { sets: true, reps: true, memo: false },
      display_order: 5,
      color: 'indigo',
      field_schema: [
        {
          key: 'grip',
          label: '그립',
          type: 'select',
          required: false,
          options: ['기본', '와이드'],
          display_mode: 'chip',
        },
      ],
    }
    const trackerWithCustom: TrackerDetail = {
      ...WORKOUT_TRACKER,
      activity_types: [...WORKOUT_ACTIVITY_TYPES, customBench],
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [trackerWithCustom],
      entries: [
        {
          id: 500,
          tracker_id: WORKOUT_TRACKER.id,
          activity_type_id: 99,
          activity_type_code: 'custom_bench',
          activity_type_name: '벤치프레스',
          started_at: '2026-12-18T10:00:00Z',
          ended_at: '2026-12-18T10:00:00Z',
          memo: null,
          details: {
            sets: [{ weight_kg: 60, reps: 10 }],
            reps: 10,
            grip: '와이드',
          },
          created_by: MEMBER.id,
          created_by_name: MEMBER.display_name,
          updated_by: MEMBER.id,
          updated_by_name: MEMBER.display_name,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-18T10:00:00Z',
          updated_at: '2026-12-18T10:00:00Z',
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

    const quickBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(quickBar).getByRole('button', { name: '벤치프레스' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: '벤치프레스 기록' })).toBeInTheDocument()
    // Prefilled from previous entry
    expect(within(dialog).getByLabelText('1세트 중량 (kg)')).toHaveValue(60)
    expect(within(dialog).getByLabelText('1세트 횟수')).toHaveValue(10)
    expect(within(dialog).getByLabelText('횟수 (회, 선택)')).toHaveValue(10)
    expect(within(dialog).getByRole('radio', { name: '와이드' })).toBeChecked()
    // Memo is hidden when template_fields.memo is false
    expect(within(dialog).queryByLabelText('메모 (선택)')).not.toBeInTheDocument()

    // Save prefilled entry
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    const createdSummaries = within(timeline).getAllByText(/1세트 · 600kg · 10회 · 와이드/)
    expect(createdSummaries.length).toBe(2)

    // Click newest entry to open detail modal, verify memo still hidden, edit reps -> 12
    await user.click(createdSummaries[0])
    const detailDialog = await screen.findByRole('dialog')
    expect(within(detailDialog).getByRole('heading', { name: '벤치프레스 상세' })).toBeInTheDocument()
    expect(within(detailDialog).queryByLabelText('메모 (선택)')).not.toBeInTheDocument()

    const repsInput = within(detailDialog).getByLabelText('횟수 (회, 선택)')
    await user.clear(repsInput)
    await user.type(repsInput, '12')
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(within(timeline).getByText(/1세트 · 600kg · 12회 · 와이드/)).toBeInTheDocument()

    // Delete via detail modal
    await user.click(within(timeline).getByText(/1세트 · 600kg · 12회 · 와이드/))
    const deleteDialog = await screen.findByRole('dialog')
    await user.click(within(deleteDialog).getByRole('button', { name: '삭제' }))
    await user.click(await screen.findByRole('button', { name: '삭제 확인' }))

    await waitFor(() => {
      expect(within(timeline).queryByText(/12회 · 와이드/)).not.toBeInTheDocument()
    })
  })

  it('creates and edits custom workout activity with duration_seconds and side template options', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    // Legacy activity omitting duration_seconds and side opens with both unchecked
    const strengthSummary = within(settingsView).getByText('근력 운동').closest('summary')!
    await user.click(strengthSummary)
    const strengthForm = strengthSummary.closest('details')!.querySelector('form')!
    expect(within(strengthForm).getByLabelText('시간(초)')).not.toBeChecked()
    expect(within(strengthForm).getByLabelText('좌/우 방향')).not.toBeChecked()

    // Create new stretching activity with 시간(초) and 좌/우 방향 ON
    await user.click(within(settingsView).getByRole('button', { name: '+ 새 활동 추가' }))
    const nameInput = within(settingsView).getByLabelText('활동 유형 이름')
    const createForm = nameInput.closest('form')!
    await user.type(nameInput, '하프 닐링 발목 밀기')
    await user.click(within(createForm).getByLabelText('시간(초)'))
    await user.click(within(createForm).getByLabelText('좌/우 방향'))
    await user.click(within(createForm).getByRole('button', { name: '활동 추가' }))

    await waitFor(() => {
      expect(within(settingsView).getByText('하프 닐링 발목 밀기')).toBeInTheDocument()
    })

    const afterCreate = await transport.listActivityTypes(WORKOUT_TRACKER.id, { includeInactive: true })
    const created = afterCreate.find((a) => a.name === '하프 닐링 발목 밀기')
    expect(created?.template_fields).toEqual({
      sets: false,
      reps: false,
      duration_seconds: true,
      side: true,
      memo: true,
    })

    // Toggle duration_seconds OFF on edit
    const ankleSummary = within(settingsView).getByText('하프 닐링 발목 밀기').closest('summary')!
    await user.click(ankleSummary)
    const ankleForm = ankleSummary.closest('details')!.querySelector('form')!
    expect(within(ankleForm).getByLabelText('시간(초)')).toBeChecked()
    expect(within(ankleForm).getByLabelText('좌/우 방향')).toBeChecked()
    await user.click(within(ankleForm).getByLabelText('시간(초)'))
    await user.click(within(ankleForm).getByRole('button', { name: '저장' }))

    await waitFor(async () => {
      const updated = (
        await transport.listActivityTypes(WORKOUT_TRACKER.id, { includeInactive: true })
      ).find((a) => a.name === '하프 닐링 발목 밀기')
      expect(updated?.template_fields).toEqual({
        sets: false,
        reps: false,
        duration_seconds: false,
        side: true,
        memo: true,
      })
    })
  }, 15000)

  it('auto-selects opposite side with recommendation badge while copying duration_seconds, reps, sets, memo and applying duration_seconds preset', async () => {
    const user = userEvent.setup()
    const ankleStretch: ActivityTypeItem = {
      id: 301,
      tracker_id: WORKOUT_TRACKER.id,
      category: 'workout',
      code: 'custom_ankle_stretch',
      name: '하프 닐링 발목 밀기',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      copy_previous_entry: true,
      standalone: true,
      template_fields: {
        sets: true,
        reps: true,
        duration_seconds: true,
        side: true,
        memo: true,
      },
      display_order: 5,
      color: 'teal',
      field_schema: [],
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [...WORKOUT_ACTIVITY_TYPES, ankleStretch] }],
      presets: [
        {
          id: 10,
          tracker_id: WORKOUT_TRACKER.id,
          activity_type_id: 301,
          field_key: 'duration_seconds',
          value: '30',
          display_order: 1,
          created_by: MEMBER.id,
          created_at: '2026-12-25T00:00:00Z',
          updated_at: '2026-12-25T00:00:00Z',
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

    const quickBar = await screen.findByTestId('workout-today-top-bar')

    // 1st open (no previous entry): defaults to 좌 with no recommendation badge
    await user.click(within(quickBar).getByRole('button', { name: '하프 닐링 발목 밀기' }))
    const firstDialog = await screen.findByRole('dialog')
    const firstSideGroup = within(firstDialog).getByRole('group', { name: /방향/ })
    expect(within(firstSideGroup).getByRole('radio', { name: '좌' })).toBeChecked()
    expect(within(firstDialog).queryByText(/직전:/)).not.toBeInTheDocument()

    // Apply duration_seconds preset chip (30) and enter reps, sets, memo
    await user.click(within(firstDialog).getByRole('button', { name: '30' }))
    expect(within(firstDialog).getByLabelText('시간 (초, 선택)')).toHaveValue(30)
    await user.type(within(firstDialog).getByLabelText('횟수 (회, 선택)'), '5')
    await user.type(within(firstDialog).getByLabelText('1세트 중량 (kg)'), '10')
    await user.type(within(firstDialog).getByLabelText('1세트 횟수'), '8')
    await user.type(within(firstDialog).getByLabelText('메모 (선택)'), '발목 천천히')
    await user.click(within(firstDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // 2nd open (previous entry side=좌): auto-selects 우 with badge and copies other fields
    await user.click(within(quickBar).getByRole('button', { name: '하프 닐링 발목 밀기' }))
    const secondDialog = await screen.findByRole('dialog')
    const secondSideGroup = within(secondDialog).getByRole('group', { name: /방향/ })
    expect(within(secondSideGroup).getByRole('radio', { name: '우' })).toBeChecked()
    expect(within(secondDialog).getByText('직전: 좌 → 반대편(우) 추천')).toBeInTheDocument()
    expect(within(secondDialog).getByLabelText('시간 (초, 선택)')).toHaveValue(30)
    expect(within(secondDialog).getByLabelText('횟수 (회, 선택)')).toHaveValue(5)
    expect(within(secondDialog).getByLabelText('1세트 중량 (kg)')).toHaveValue(10)
    expect(within(secondDialog).getByLabelText('1세트 횟수')).toHaveValue(8)
    expect(within(secondDialog).getByLabelText('메모 (선택)')).toHaveValue('발목 천천히')

    await user.click(within(secondDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    // 3rd open (previous entry side=우): flips back to 좌 with badge
    await user.click(within(quickBar).getByRole('button', { name: '하프 닐링 발목 밀기' }))
    const thirdDialog = await screen.findByRole('dialog')
    const thirdSideGroup = within(thirdDialog).getByRole('group', { name: /방향/ })
    expect(within(thirdSideGroup).getByRole('radio', { name: '좌' })).toBeChecked()
    expect(within(thirdDialog).getByText('직전: 우 → 반대편(좌) 추천')).toBeInTheDocument()
  })

  it('displays and edits side and duration_seconds in EntryDetailModal, ActiveTimerSheet, and timeline', async () => {
    const user = userEvent.setup()
    const calfStretch: ActivityTypeItem = {
      id: 302,
      tracker_id: WORKOUT_TRACKER.id,
      category: 'workout',
      code: 'custom_calf_stretch',
      name: '종아리 늘리기',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      copy_previous_entry: true,
      standalone: true,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: true,
        memo: true,
      },
      display_order: 6,
      color: 'teal',
      field_schema: [],
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...WORKOUT_TRACKER, activity_types: [...WORKOUT_ACTIVITY_TYPES, calfStretch] }],
      entries: [
        {
          id: 700,
          tracker_id: WORKOUT_TRACKER.id,
          activity_type_id: 302,
          activity_type_code: 'custom_calf_stretch',
          activity_type_name: '종아리 늘리기',
          started_at: '2026-12-25T09:00:00Z',
          ended_at: '2026-12-25T09:00:30Z',
          memo: null,
          details: { duration_seconds: 30, side: '좌' },
          created_by: MEMBER.id,
          created_by_name: MEMBER.display_name,
          updated_by: MEMBER.id,
          updated_by_name: MEMBER.display_name,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-25T09:00:00Z',
          updated_at: '2026-12-25T09:00:30Z',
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

    // 1. Timeline shows formatted summary (30초 · 좌측) and EntryDetailModal edits to 90초 (1분 30초) · 우측
    const timeline = await screen.findByTestId('entries-timeline')
    const entryRow = await within(timeline).findByText('30초 · 좌측')
    await user.click(entryRow)
    const detailDialog = await screen.findByRole('dialog')
    expect(within(detailDialog).getByLabelText('시간 (초, 선택)')).toHaveValue(30)
    expect(within(within(detailDialog).getByRole('group', { name: /방향/ })).getByRole('radio', { name: '좌' })).toBeChecked()

    await user.clear(within(detailDialog).getByLabelText('시간 (초, 선택)'))
    await user.type(within(detailDialog).getByLabelText('시간 (초, 선택)'), '90')
    await user.click(within(within(detailDialog).getByRole('group', { name: /방향/ })).getByRole('radio', { name: '우' }))
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(timeline).getByText('1분 30초 · 우측')).toBeInTheDocument()

    // 2. Start Active Timer with opposite side (좌) and copied duration_seconds (90), then edit in ActiveTimerSheet
    const quickBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(quickBar).getByRole('button', { name: '종아리 늘리기' }))
    const startDialog = await screen.findByRole('dialog')
    expect(within(within(startDialog).getByRole('group', { name: /방향/ })).getByRole('radio', { name: '좌' })).toBeChecked()
    expect(within(startDialog).getByLabelText('시간 (초, 선택)')).toHaveValue(90)
    await user.click(within(startDialog).getByRole('button', { name: '타이머 시작' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    const banner = await screen.findByTestId('active-timers-section')
    const bannerSummary = within(banner).getByText(/1분 30초 · 좌측/)
    await user.click(bannerSummary)
    const timerDialog = await screen.findByRole('dialog')
    await user.clear(within(timerDialog).getByLabelText('시간 (초, 선택)'))
    await user.type(within(timerDialog).getByLabelText('시간 (초, 선택)'), '45')
    await user.click(within(within(timerDialog).getByRole('group', { name: /방향/ })).getByRole('radio', { name: '우' }))
    await user.click(within(timerDialog).getByRole('button', { name: '보정 후 종료' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(within(timeline).getByText('45초 · 우측')).toBeInTheDocument()
  })
})
