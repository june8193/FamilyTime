import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ActivityManagementSection } from './components/ActivityManagementSection'
import { TrackerShell } from './components/TrackerShell'
import { createToastController } from './controllers/toastController'
import { createTrackerLiveStore } from './stores/trackerLiveStore'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type {
  ActivityTypeItem,
  EntryItem,
  MemberProfile,
  TrackerDetail,
  TrackerRole,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'member@family.org',
  display_name: '가족',
  is_system_admin: false,
}

function makeNineBuiltInTypes(): ActivityTypeItem[] {
  return [
    { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, is_active: true, copy_previous_entry: false, display_order: 1, color: 'indigo', subtype_colors: {}, field_schema: null },
    { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, is_active: true, copy_previous_entry: false, display_order: 2, color: 'orange', subtype_colors: {}, field_schema: null },
    { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 3, color: 'amber', subtype_colors: {}, field_schema: null },
    { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 4, color: 'emerald', subtype_colors: {}, field_schema: null },
    { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 5, color: 'teal', subtype_colors: {}, field_schema: null },
    { id: 6, tracker_id: null, category: 'babycare', code: 'medication', name: '투약', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 6, color: 'rose', subtype_colors: {}, field_schema: null },
    { id: 7, tracker_id: null, category: 'babycare', code: 'hospital', name: '병원', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 7, color: 'red', subtype_colors: {}, field_schema: null },
    { id: 8, tracker_id: null, category: 'babycare', code: 'bath', name: '목욕', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 8, color: 'cyan', subtype_colors: {}, field_schema: null },
    { id: 9, tracker_id: null, category: 'babycare', code: 'memo', name: '메모', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 9, color: 'slate', subtype_colors: {}, field_schema: null },
  ]
}

const DEFAULT_BUILTIN_COLORS: Record<string, string> = {
  sleep: 'indigo',
  breastfeeding: 'orange',
  formula: 'amber',
  baby_food: 'emerald',
  diaper: 'teal',
  medication: 'rose',
  hospital: 'red',
  bath: 'cyan',
  memo: 'slate',
}

interface ColorPatchRecord {
  activityTypeId: number
  body: {
    color?: string | null
    subtype_colors?: Record<string, string | null> | null
  }
}

function setupMockServer(
  role: TrackerRole = 'Owner',
  extraActivityTypes: ActivityTypeItem[] = [],
  entries: EntryItem[] = [],
) {
  const builtInTypes = makeNineBuiltInTypes()
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      category: 'babycare',
      name: '장현 육아',
      birth_date: '2026-06-15',
      my_role: role,
      created_at: '2026-12-17T00:00:00Z',
      updated_at: '2026-12-17T00:00:00Z',
      activity_types: [...builtInTypes, ...extraActivityTypes],
    },
  ]
  const transport = createInMemoryTrackerTransport({ trackers, entries })
  const colorPatchCalls: ColorPatchRecord[] = []
  let trackerFetchCount = 0

  const origGetTracker = transport.getTracker.bind(transport)
  vi.spyOn(transport, 'getTracker').mockImplementation(async (trackerId) => {
    trackerFetchCount += 1
    return origGetTracker(trackerId)
  })

  const origUpdateColors = transport.updateActivityColors.bind(transport)
  vi.spyOn(transport, 'updateActivityColors').mockImplementation(async (trackerId, activityTypeId, payload) => {
    colorPatchCalls.push({ activityTypeId, body: payload })
    await origUpdateColors(trackerId, activityTypeId, payload)
    if (payload.color === null) {
      const target = (await transport.listActivityTypes(trackerId, { includeInactive: true })).find(
        (t) => t.id === activityTypeId,
      )
      if (target && target.code in DEFAULT_BUILTIN_COLORS) {
        await origUpdateColors(trackerId, activityTypeId, {
          color: DEFAULT_BUILTIN_COLORS[target.code],
        })
      }
    }
  })

  const origUpdateType = transport.updateActivityType.bind(transport)
  vi.spyOn(transport, 'updateActivityType').mockImplementation(async (trackerId, activityTypeId, payload) => {
    const updated = await origUpdateType(trackerId, activityTypeId, payload)
    if (payload.color === null && updated.code in DEFAULT_BUILTIN_COLORS) {
      await origUpdateType(trackerId, activityTypeId, {
        color: DEFAULT_BUILTIN_COLORS[updated.code],
      })
    }
    return updated
  })

  if (role === 'Owner') {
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

  return {
    transport,
    colorPatchCalls,
    getTrackerFetchCount: () => trackerFetchCount,
    renderTracker: () =>
      render(
        <TrackerShell
          member={MEMBER}
          isAdminRoute={false}
          onLogout={vi.fn(async () => {})}
          transport={transport}
        />,
      ),
  }
}

describe('활동 관리 tab — unified Option A accordion & built-in overrides', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('renders unified list of built-in and custom activities with collapsible + 새 활동 추가 and color preset buttons', async () => {
    const customWalk: ActivityTypeItem = {
      id: 201,
      tracker_id: 100,
      category: 'babycare',
      code: 'custom_walk',
      name: '산책',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      copy_previous_entry: false,
      display_order: 10,
      color: 'olive',
      subtype_colors: null,
      field_schema: [],
    }
    const server = setupMockServer('Editor', [customWalk])
    const user = userEvent.setup()
    server.renderTracker()

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    const mgmtSection = within(settingsView).getByRole('region', { name: '활동 유형 관리' })
    expect(within(mgmtSection).getByRole('button', { name: '+ 새 활동 추가' })).toBeInTheDocument()
    expect(within(mgmtSection).getByRole('button', { name: '추천 색상' })).toBeInTheDocument()
    expect(within(mgmtSection).getByRole('button', { name: '색상 초기화' })).toBeInTheDocument()

    // Both built-in and custom appear in the unified list
    expect(within(mgmtSection).getByText('수면').closest('details')).not.toBeNull()
    expect(within(mgmtSection).getByText('기저귀').closest('details')).not.toBeNull()
    expect(within(mgmtSection).getByText('산책').closest('details')).not.toBeNull()

    // Create form is collapsed initially; clicking + 새 활동 추가 expands it
    expect(within(mgmtSection).queryByLabelText('활동 유형 이름')).not.toBeInTheDocument()
    await user.click(within(mgmtSection).getByRole('button', { name: '+ 새 활동 추가' }))
    expect(within(mgmtSection).getByLabelText('활동 유형 이름')).toBeInTheDocument()

    const createNameInput = within(mgmtSection).getByLabelText('활동 유형 이름')
    const createForm = createNameInput.closest('form')!
    await user.type(createNameInput, '터미타임')
    await user.click(within(createForm).getByLabelText('타이머 지원'))
    await user.click(within(createForm).getByLabelText('추가 시 이전 기록 복사'))
    const createColorGroup = within(createForm).getByRole('group', { name: '대표 색상' })
    await user.click(within(createColorGroup).getByRole('radio', { name: '브라운' }))
    await user.click(within(createForm).getByRole('button', { name: '활동 추가' }))

    await waitFor(() => {
      expect(within(mgmtSection).getByText('터미타임').closest('details')).not.toBeNull()
    })

    // Recommended & Reset colors buttons
    await user.click(within(mgmtSection).getByRole('button', { name: '추천 색상' }))
    await waitFor(() => {
      expect(server.colorPatchCalls.length).toBeGreaterThan(0)
    })

    const countBeforeReset = server.colorPatchCalls.length
    await user.click(within(mgmtSection).getByRole('button', { name: '색상 초기화' }))
    await waitFor(() => {
      const resetCalls = server.colorPatchCalls.slice(countBeforeReset)
      expect(resetCalls.some((c) => c.body.color === null && c.body.subtype_colors === null)).toBe(true)
    })
  }, 15000)

  it('edits built-in name, timer, copy_previous_entry, colors, protected core fields, extra fields, and visibility', async () => {
    const server = setupMockServer('Editor')
    const user = userEvent.setup()
    server.renderTracker()

    await screen.findByTestId('quick-action-bar')
    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    const mgmtSection = within(settingsView).getByRole('region', { name: '활동 유형 관리' })
    const sleepDetails = within(mgmtSection).getByText('수면').closest('details')!
    await user.click(sleepDetails.querySelector('summary')!)

    // Protected core field shown without delete button
    expect(within(sleepDetails).getByText('수면 구분')).toBeInTheDocument()
    expect(within(sleepDetails).getByText('기본 필드 · 보호됨')).toBeInTheDocument()

    // Edit name, copy_previous_entry, representative color, and subtype color
    const nameInput = within(sleepDetails).getByLabelText('활동 이름')
    await user.clear(nameInput)
    await user.type(nameInput, '낮잠/밤잠')
    await user.click(within(sleepDetails).getByLabelText('추가 시 이전 기록 복사'))

    const repColorGroup = within(sleepDetails).getByRole('group', { name: '대표 색상' })
    await user.click(within(repColorGroup).getByRole('radio', { name: '바이올렛' }))

    const napGroup = within(sleepDetails).getByRole('group', { name: '낮잠' })
    await user.click(within(napGroup).getByRole('radio', { name: '하늘' }))

    // Add extra custom field to built-in sleep
    await user.click(within(sleepDetails).getByRole('button', { name: '+ 필드 추가' }))
    await user.type(within(sleepDetails).getByLabelText('필드 1 이름'), '수면 장소')
    await user.selectOptions(within(sleepDetails).getByLabelText('필드 1 타입'), 'select')
    await user.type(within(sleepDetails).getByLabelText('필드 1 선택지 (쉼표 구분)'), '아기침대, 안아서')

    await user.click(within(sleepDetails).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(within(mgmtSection).getByText('낮잠/밤잠')).toBeInTheDocument()
    })

    // Verify QuickActionBar reflects renamed & recolored built-in activity
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    const quickBtn = within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /낮잠\/밤잠/ })
    expect(quickBtn).toHaveAttribute('data-activity-color', 'violet')

    // Hide (deactivate) built-in activity -> excluded from QuickActionBar; restore -> appears again
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsAgain = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsAgain).getByRole('tab', { name: '활동 관리' }))
    const diaperDetails = within(settingsAgain).getByText('기저귀').closest('details')!
    await user.click(diaperDetails.querySelector('summary')!)
    await user.click(within(diaperDetails).getByRole('button', { name: '숨기기' }))

    await waitFor(() => {
      expect(within(diaperDetails).getByRole('button', { name: '다시 표시' })).toBeInTheDocument()
    })

    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    expect(within(screen.getByTestId('quick-action-bar')).queryByRole('button', { name: /기저귀/ })).not.toBeInTheDocument()

    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsThird = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsThird).getByRole('tab', { name: '활동 관리' }))
    const diaperDetailsAgain = within(settingsThird).getByText('기저귀').closest('details')!
    await user.click(diaperDetailsAgain.querySelector('summary')!)
    await user.click(within(diaperDetailsAgain).getByRole('button', { name: '다시 표시' }))

    await waitFor(() => {
      expect(within(diaperDetailsAgain).getByRole('button', { name: '숨기기' })).toBeInTheDocument()
    })
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    expect(within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /기저귀/ })).toBeInTheDocument()
  }, 15000)

  it('renders and saves built-in extra custom fields in QuickEntryModal, ActiveTimerSheet, EntryDetailModal, and EntryTimeline', async () => {
    const builtInWithExtra = makeNineBuiltInTypes().map((at) => {
      if (at.code === 'baby_food') {
        return {
          ...at,
          field_schema: [
            {
              key: 'food_reaction',
              label: '섭취 반응',
              type: 'text' as const,
              required: false,
            },
          ],
        }
      }
      if (at.code === 'sleep') {
        return {
          ...at,
          field_schema: [
            {
              key: 'sleep_place',
              label: '수면 장소',
              type: 'select' as const,
              required: false,
              options: ['아기침대', '안아서'],
              display_mode: 'chip' as const,
            },
          ],
        }
      }
      return at
    })

    const workoutTypes: ActivityTypeItem[] = [
      {
        id: 11,
        tracker_id: null,
        category: 'workout',
        code: 'benchmark',
        name: '기록 측정',
        source_type: 'built-in',
        supports_timer: false,
        is_active: true,
        standalone: true,
        copy_previous_entry: false,
        display_order: 4,
        color: 'amber',
        subtype_colors: {},
        field_schema: [
          {
            key: 'avg_hr',
            label: '평균 심박수',
            type: 'number',
            required: false,
            unit: 'bpm',
          },
        ],
      },
    ]

    const trackers: TrackerDetail[] = [
      {
        id: 100,
        category: 'babycare',
        name: '장현 육아',
        birth_date: '2026-06-15',
        my_role: 'Owner',
        created_at: '2026-12-17T00:00:00Z',
        updated_at: '2026-12-17T00:00:00Z',
        activity_types: builtInWithExtra,
      },
      {
        id: 101,
        category: 'workout',
        name: '내 운동',
        birth_date: null,
        my_role: 'Owner',
        created_at: '2026-12-17T00:00:00Z',
        updated_at: '2026-12-17T00:00:00Z',
        activity_types: workoutTypes,
      },
    ]
    const activeSleepTimer: EntryItem = {
      id: 500,
      tracker_id: 100,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-17T09:00:00Z',
      ended_at: null,
      memo: null,
      details: { sleep_type: '낮잠' },
      created_by: 1,
      created_by_name: '가족',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-17T09:00:00Z',
      updated_at: '2026-12-17T09:00:00Z',
    }
    const transport = createInMemoryTrackerTransport({
      trackers,
      entries: [activeSleepTimer],
    })
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/trackers/100/members' || url === '/api/members/directory') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })

    const user = userEvent.setup()
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    // 1. ActiveTimerSheet for running sleep timer shows extra field '수면 장소' and saves progress
    const banner = await screen.findByTestId('active-timers-section')
    await user.click(within(banner).getByRole('button', { name: /수면/ }))
    const timerSheet = await screen.findByRole('dialog', { name: /수면/ })
    await user.click(within(timerSheet).getByRole('radio', { name: '아기침대' }))
    await user.click(within(timerSheet).getByRole('button', { name: '진행 정보 저장' }))

    const timeline = await screen.findByTestId('entries-timeline')
    await waitFor(() => {
      expect(within(timeline).getByText(/낮잠 · 아기침대/)).toBeInTheDocument()
    })

    // 2. Switch to workout tracker: QuickEntryModal for benchmark shows extra field '평균 심박수' and saves it -> EntryDetailModal updates it
    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /내 운동/ }))
    const quickBar = await screen.findByTestId('workout-today-top-bar')
    await user.click(within(quickBar).getByRole('button', { name: /기록 측정/ }))
    const quickDialog = await screen.findByRole('dialog', { name: /기록 측정 기록/ })
    await user.type(within(quickDialog).getByLabelText(/종목명/), '푸시업')
    await user.type(within(quickDialog).getByLabelText(/측정값/), '30')
    await user.click(within(quickDialog).getByRole('radio', { name: '회' }))
    await user.type(within(quickDialog).getByLabelText(/평균 심박수/), '145')
    await user.click(within(quickDialog).getByRole('button', { name: '저장' }))

    const workoutTimeline = await screen.findByTestId('entries-timeline')
    await waitFor(() => {
      expect(within(workoutTimeline).getByText(/푸시업 · 30회 · 145bpm/)).toBeInTheDocument()
    })

    await user.click(within(workoutTimeline).getByText(/푸시업 · 30회 · 145bpm/).closest('button')!)
    const detailDialog = await screen.findByRole('dialog', { name: /기록 측정 상세/ })
    const hrInput = within(detailDialog).getByLabelText(/평균 심박수/)
    expect(hrInput).toHaveValue(145)
    await user.clear(hrInput)
    await user.type(hrInput, '152')
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(within(workoutTimeline).getByText(/푸시업 · 30회 · 152bpm/)).toBeInTheDocument()
    })
  }, 15000)

  it('manages alcohol drink_type options, restores defaults, and hides alcohol subtype color pickers in 활동 관리', async () => {
    const dietTypes: ActivityTypeItem[] = [
      { id: 301, tracker_id: null, category: 'diet', code: 'meal', name: '식사', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 1, color: 'amber', subtype_colors: {}, field_schema: null },
      { id: 302, tracker_id: null, category: 'diet', code: 'snack', name: '간식', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 2, color: 'emerald', subtype_colors: {}, field_schema: null },
      { id: 303, tracker_id: null, category: 'diet', code: 'alcohol', name: '음주', source_type: 'built-in', supports_timer: false, is_active: true, copy_previous_entry: false, display_order: 3, color: 'violet', subtype_colors: {}, field_schema: null },
    ]
    const trackers: TrackerDetail[] = [
      {
        id: 200,
        category: 'diet',
        name: '장준 식단',
        birth_date: null,
        my_role: 'Editor',
        created_at: '2026-12-17T00:00:00Z',
        updated_at: '2026-12-17T00:00:00Z',
        activity_types: dietTypes,
      },
    ]
    const transport = createInMemoryTrackerTransport({ trackers, entries: [] })
    const updateSpy = vi.spyOn(transport, 'updateActivityType')

    const user = userEvent.setup()
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /트래커 설정/ }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    const alcoholSummary = within(settingsView).getByText('음주').closest('summary')!
    await user.click(alcoholSummary)
    const alcoholDetails = alcoholSummary.closest('details')!

    // No subtype color pickers for alcohol; only representative color exists
    expect(within(alcoholDetails).getByRole('group', { name: '대표 색상' })).toBeInTheDocument()
    for (const sub of ['맥주', '소주', '와인', '위스키', '기타']) {
      expect(within(alcoholDetails).queryByRole('group', { name: sub })).not.toBeInTheDocument()
    }

    // Default 5 options shown; 기본 주종 복원 disabled before any override
    const restoreBtn = within(alcoholDetails).getByRole('button', { name: '기본 주종 복원' })
    expect(restoreBtn).toBeDisabled()

    // Add custom option with blank & duplicate validation
    await user.click(within(alcoholDetails).getByRole('button', { name: '+ 주종 추가' }))
    const addInput = within(alcoholDetails).getByPlaceholderText('예: 하이볼, 막걸리')
    await user.click(within(alcoholDetails).getByRole('button', { name: '추가' }))
    expect(within(alcoholDetails).getByText('주종 이름을 입력해 주세요.')).toBeInTheDocument()

    await user.type(addInput, '맥주')
    await user.click(within(alcoholDetails).getByRole('button', { name: '추가' }))
    expect(within(alcoholDetails).getByText('이미 있는 주종입니다.')).toBeInTheDocument()

    await user.clear(addInput)
    await user.type(addInput, '하이볼')
    await user.click(within(alcoholDetails).getByRole('button', { name: '추가' }))

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(200, 303, {
        core_field_options: {
          drink_type: ['맥주', '소주', '와인', '위스키', '기타', '하이볼'],
        },
      })
    })
    expect(within(alcoholDetails).getByText('하이볼')).toBeInTheDocument()
    expect(within(alcoholDetails).getByRole('button', { name: '기본 주종 복원' })).toBeEnabled()

    // Delete default option (맥주)
    await user.click(within(alcoholDetails).getByRole('button', { name: '맥주 삭제' }))
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(200, 303, {
        core_field_options: {
          drink_type: ['소주', '와인', '위스키', '기타', '하이볼'],
        },
      })
    })
    expect(within(alcoholDetails).queryByRole('button', { name: '맥주 삭제' })).not.toBeInTheDocument()

    // Restore defaults (core_field_options: null)
    await user.click(within(alcoholDetails).getByRole('button', { name: '기본 주종 복원' }))
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(200, 303, {
        core_field_options: null,
      })
    })
    for (const defOpt of ['맥주', '소주', '와인', '위스키', '기타']) {
      expect(within(alcoholDetails).getByRole('button', { name: `${defOpt} 삭제` })).toBeInTheDocument()
    }
    expect(within(alcoholDetails).queryByRole('button', { name: '하이볼 삭제' })).not.toBeInTheDocument()
    expect(within(alcoholDetails).getByRole('button', { name: '기본 주종 복원' })).toBeDisabled()
  })

  it('hides drink_type edit and restore controls when Viewer renders ActivityManagementSection', async () => {
    const alcoholWithOverride: ActivityTypeItem = {
      id: 303,
      tracker_id: null,
      category: 'diet',
      code: 'alcohol',
      name: '음주',
      source_type: 'built-in',
      supports_timer: false,
      is_active: true,
      copy_previous_entry: false,
      display_order: 3,
      color: 'violet',
      subtype_colors: {},
      core_field_options: { drink_type: ['하이볼'] },
      field_schema: null,
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          id: 200,
          category: 'diet',
          name: '장준 식단',
          birth_date: null,
          my_role: 'Viewer',
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
          activity_types: [alcoholWithOverride],
        },
      ],
      entries: [],
    })
    const store = createTrackerLiveStore(transport, createToastController())
    await store.selectTracker(200)

    const user = userEvent.setup()
    render(<ActivityManagementSection store={store} onError={vi.fn()} />)

    const alcoholSummary = screen.getByText('음주').closest('summary')!
    await user.click(alcoholSummary)
    const alcoholDetails = alcoholSummary.closest('details')!

    expect(within(alcoholDetails).getByText('하이볼')).toBeInTheDocument()
    expect(within(alcoholDetails).queryByRole('button', { name: '+ 주종 추가' })).not.toBeInTheDocument()
    expect(within(alcoholDetails).queryByRole('button', { name: '하이볼 삭제' })).not.toBeInTheDocument()
    expect(within(alcoholDetails).queryByRole('button', { name: '기본 주종 복원' })).not.toBeInTheDocument()
  })

  it('labels the core field option input, guards Enter during IME composition, submits on normal Enter, and announces errors with role="alert"', async () => {
    const alcohol: ActivityTypeItem = {
      id: 303,
      tracker_id: null,
      category: 'diet',
      code: 'alcohol',
      name: '음주',
      source_type: 'built-in',
      supports_timer: false,
      is_active: true,
      copy_previous_entry: false,
      display_order: 3,
      color: 'violet',
      subtype_colors: {},
      field_schema: null,
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          id: 200,
          category: 'diet',
          name: '장준 식단',
          birth_date: null,
          my_role: 'Editor',
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
          activity_types: [alcohol],
        },
      ],
      entries: [],
    })
    const updateSpy = vi.spyOn(transport, 'updateActivityType')
    const store = createTrackerLiveStore(transport, createToastController())
    await store.selectTracker(200)

    const user = userEvent.setup()
    render(<ActivityManagementSection store={store} onError={vi.fn()} />)

    const alcoholSummary = screen.getByText('음주').closest('summary')!
    await user.click(alcoholSummary)
    const alcoholDetails = alcoholSummary.closest('details')!

    await user.click(within(alcoholDetails).getByRole('button', { name: '+ 주종 추가' }))
    const addInput = within(alcoholDetails).getByLabelText('새 주종 이름')
    fireEvent.change(addInput, { target: { value: '막걸리' } })

    // Standard IME composition (isComposing: true) — must also prevent enclosing form submit
    const composingAllowed = fireEvent.keyDown(addInput, { key: 'Enter', isComposing: true })
    expect(composingAllowed).toBe(false)
    expect(updateSpy).not.toHaveBeenCalled()

    // Safari WebKit bug 165004 fallback (keyCode: 229, isComposing: false) — must also prevent enclosing form submit
    const safari229Allowed = fireEvent.keyDown(addInput, { key: 'Enter', isComposing: false, keyCode: 229 })
    expect(safari229Allowed).toBe(false)
    expect(updateSpy).not.toHaveBeenCalled()

    // Normal Enter submits option without submitting enclosing form
    const normalAllowed = fireEvent.keyDown(addInput, { key: 'Enter', isComposing: false, keyCode: 13 })
    expect(normalAllowed).toBe(false)
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(200, 303, {
        core_field_options: {
          drink_type: ['맥주', '소주', '와인', '위스키', '기타', '막걸리'],
        },
      })
    })

    // Validation error is exposed via role="alert"
    await user.click(within(alcoholDetails).getByRole('button', { name: '+ 주종 추가' }))
    await user.click(within(alcoholDetails).getByRole('button', { name: '추가' }))
    expect(within(alcoholDetails).getByRole('alert')).toHaveTextContent('주종 이름을 입력해 주세요.')
  })

  it('applies Tone-OR-Border density rules to ActivityManagementSection cards, badges, and buttons', async () => {
    const alcohol: ActivityTypeItem = {
      id: 303,
      tracker_id: null,
      category: 'diet',
      code: 'alcohol',
      name: '음주',
      source_type: 'built-in',
      supports_timer: false,
      is_active: true,
      copy_previous_entry: false,
      display_order: 3,
      color: 'violet',
      subtype_colors: {},
      field_schema: null,
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          id: 200,
          category: 'diet',
          name: '장준 식단',
          birth_date: null,
          my_role: 'Editor',
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
          activity_types: [alcohol],
        },
      ],
      entries: [],
    })
    const store = createTrackerLiveStore(transport, createToastController())
    await store.selectTracker(200)

    const user = userEvent.setup()
    render(<ActivityManagementSection store={store} onError={vi.fn()} />)

    const recommendedBtn = screen.getByRole('button', { name: '추천 색상' })
    const resetBtn = screen.getByRole('button', { name: '색상 초기화' })
    for (const btn of [recommendedBtn, resetBtn]) {
      expect(btn).toHaveClass('rounded-lg', 'ft-touch-target')
      expect(btn).not.toHaveClass('border')
    }

    const alcoholSummary = screen.getByText('음주').closest('summary')!
    const alcoholDetails = alcoholSummary.closest('details')!
    expect(alcoholDetails).toHaveClass('border', 'bg-[var(--ft-bg-surface)]')
    expect(alcoholDetails).not.toHaveClass('bg-[var(--ft-bg-subtle)]')

    const builtInBadge = within(alcoholSummary).getByText('기본')
    expect(builtInBadge).toHaveClass('rounded-md')
    expect(builtInBadge).not.toHaveClass('rounded-full', 'border')

    await user.click(alcoholSummary)

    const addOptionBtn = within(alcoholDetails).getByRole('button', { name: '+ 주종 추가' })
    const restoreBtn = within(alcoholDetails).getByRole('button', { name: '기본 주종 복원' })
    const addFieldBtn = within(alcoholDetails).getByRole('button', { name: '+ 필드 추가' })
    for (const btn of [addOptionBtn, restoreBtn, addFieldBtn]) {
      expect(btn).toHaveClass('rounded-lg', 'ft-touch-target')
      expect(btn).not.toHaveClass('border', 'border-dashed')
    }

    const beerChip = within(alcoholDetails).getByText('맥주').parentElement!
    expect(beerChip).toHaveClass('rounded-lg', 'bg-[var(--ft-bg-muted)]')
    expect(beerChip).not.toHaveClass('rounded-full', 'border')

    const hideBtn = within(alcoholDetails).getByRole('button', { name: '숨기기' })
    expect(hideBtn).toHaveClass('rounded-xl', 'bg-[var(--ft-bg-subtle)]')
    expect(hideBtn).not.toHaveClass('border')
  })
})
