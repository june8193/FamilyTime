import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrackerRoutineRulesSection } from './components/TrackerRoutineRulesSection'
import { TrackerShell } from './components/TrackerShell'
import { createToastController } from './controllers/toastController'
import { createTrackerLiveStore } from './stores/trackerLiveStore'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import { TransportError } from './transport/trackerTransport'
import type {
  ActivityTypeItem,
  EntryFieldPresetItem,
  MemberProfile,
  RoutineRuleItem,
  TrackerDetail,
} from './types/tracker'
import type { TrackerTransport } from './transport/trackerTransport'

const MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

let activeTransport: TrackerTransport | null = null

function renderTracker() {
  if (!activeTransport) {
    throw new Error('setupMockFetch must be called before renderTracker')
  }
  return render(
    <TrackerShell
      member={MEMBER}
      isAdminRoute={false}
      onLogout={vi.fn(async () => {})}
      transport={activeTransport}
    />,
  )
}

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, is_active: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, is_active: true, display_order: 2, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 3, field_schema: null },
  { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 4, field_schema: null },
  { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 5, field_schema: null },
  { id: 6, tracker_id: null, category: 'babycare', code: 'bath', name: '목욕', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 6, field_schema: null },
  { id: 101, tracker_id: 100, category: 'babycare', code: 'custom_snack', name: '간식', source_type: 'custom', supports_timer: false, is_active: true, display_order: 7, field_schema: [] },
]

function makeRule(overrides: Partial<RoutineRuleItem> = {}): RoutineRuleItem {
  return {
    id: 1,
    tracker_id: 100,
    name: '권장 식사',
    intent: 'recommended',
    rule_type: 'elapsed_interval',
    source_activity_type_ids: [2, 3, 4],
    target_activity_type_ids: [],
    anchor: 'start',
    min_minutes: 180,
    max_minutes: 240,
    active_window_start: '07:00',
    active_window_end: '21:00',
    daily_start: null,
    daily_end: null,
    message: '식사·수유할 시간이에요.',
    is_enabled: true,
    display_order: 0,
    created_by: 2,
    updated_by: 2,
    created_at: '2026-12-18T00:00:00Z',
    updated_at: '2026-12-18T00:00:00Z',
    ...overrides,
  }
}

interface MockOptions {
  initialRules?: RoutineRuleItem[]
  role?: 'Owner' | 'Editor' | 'Viewer'
  activityTypes?: ActivityTypeItem[]
  presets?: EntryFieldPresetItem[]
  onReorder?: (ruleIds: number[]) => Promise<RoutineRuleItem[]>
}

function setupMockFetch({
  initialRules = [],
  role = 'Editor',
  activityTypes = ACTIVITY_TYPES,
  presets = [],
  onReorder,
}: MockOptions = {}) {
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      category: 'babycare',
      name: '장현 육아',
      birth_date: '2026-06-15',
      my_role: role,
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: activityTypes,
    },
  ]
  const transport = createInMemoryTrackerTransport({
    trackers,
    entries: [],
    routineRules: initialRules,
    presets,
  })

  const postBodies: unknown[] = []
  const patchCalls: Array<{ id: number; body: unknown }> = []
  const deleteIds: number[] = []
  const reorderBodies: unknown[] = []

  const origCreate = transport.createRoutineRule.bind(transport)
  vi.spyOn(transport, 'createRoutineRule').mockImplementation(async (trackerId, payload) => {
    postBodies.push(payload)
    return origCreate(trackerId, payload)
  })

  const origUpdate = transport.updateRoutineRule.bind(transport)
  vi.spyOn(transport, 'updateRoutineRule').mockImplementation(async (trackerId, ruleId, payload) => {
    patchCalls.push({ id: ruleId, body: payload })
    return origUpdate(trackerId, ruleId, payload)
  })

  const origDelete = transport.deleteRoutineRule.bind(transport)
  vi.spyOn(transport, 'deleteRoutineRule').mockImplementation(async (trackerId, ruleId) => {
    deleteIds.push(ruleId)
    return origDelete(trackerId, ruleId)
  })

  const origReorder = transport.reorderRoutineRules.bind(transport)
  vi.spyOn(transport, 'reorderRoutineRules').mockImplementation(async (trackerId, ruleIds) => {
    reorderBodies.push({ rule_ids: ruleIds })
    if (onReorder) {
      return onReorder(ruleIds)
    }
    return origReorder(trackerId, ruleIds)
  })

  activeTransport = transport

  return { postBodies, patchCalls, deleteIds, reorderBodies }
}

async function openRoutineRulesTab(user: ReturnType<typeof userEvent.setup>) {
  const sidebar = await screen.findByTestId('desktop-sidebar')
  await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
  const settingsView = await screen.findByTestId('tracker-settings-view')
  const routineRulesTab = within(settingsView).getByRole('tab', { name: '일과 규칙' })
  await user.click(routineRulesTab)
  return settingsView
}

describe('TrackerSettingsView 일과 규칙 tab', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows empty state onboarding guiding to 규칙 추가 button without 1-click presets', async () => {
    setupMockFetch({ initialRules: [], role: 'Editor' })
    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)

    expect(await within(settingsView).findByText(/아직 등록된 일과 규칙이 없습니다/)).toBeInTheDocument()
    expect(within(settingsView).getByText(/상단의 '규칙 추가' 버튼을 눌러 새 규칙을 만들어 보세요/)).toBeInTheDocument()

    const heading = within(settingsView).getByRole('heading', { name: '일과 규칙 관리' })
    const textColumn = heading.parentElement!
    const headerRow = textColumn.parentElement!
    expect(headerRow).toHaveClass('flex-col', 'sm:flex-row')
    expect(headerRow).not.toHaveClass('flex-wrap')
    expect(textColumn).toHaveClass('min-w-0', 'sm:flex-1')
    expect(textColumn).not.toHaveClass('flex-1')
    expect(within(settingsView).queryByText('추천 프리셋 1클릭 추가')).not.toBeInTheDocument()

    for (const presetName of ['권장 식사', '낮잠 깨시', '밤잠 권장', '저녁 간식 제한', '식사 전 간식 제한']) {
      expect(within(settingsView).queryByRole('button', { name: new RegExp(presetName) })).not.toBeInTheDocument()
    }
  })

  it('toggles ON/OFF, reorders via drag handle keyboard, and deletes rules via API', async () => {
    const initialRules: RoutineRuleItem[] = [
      makeRule({ id: 1, name: '권장 식사', display_order: 0, is_enabled: true }),
      makeRule({
        id: 2,
        name: '밤잠 권장',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [1],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: '20:30',
        daily_end: '22:00',
        message: '밤잠 들 시간이에요.',
        display_order: 1,
        is_enabled: true,
      }),
    ]
    const { patchCalls, reorderBodies, deleteIds } = setupMockFetch({ initialRules, role: 'Editor' })
    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)
    const ruleList = await within(settingsView).findByTestId('routine-rules-list')

    // Legacy ↑/↓ buttons are removed
    expect(within(ruleList).queryByRole('button', { name: /위로 이동/ })).not.toBeInTheDocument()
    expect(within(ruleList).queryByRole('button', { name: /아래로 이동/ })).not.toBeInTheDocument()

    // 1. Toggle ON/OFF
    const toggleBtn = within(ruleList).getByRole('switch', { name: '권장 식사 활성화' })
    expect(toggleBtn).toHaveAttribute('aria-checked', 'true')
    await user.click(toggleBtn)

    await waitFor(() => {
      expect(patchCalls).toContainEqual({ id: 1, body: { is_enabled: false } })
    })
    expect(toggleBtn).toHaveAttribute('aria-checked', 'false')

    // 2. Reorder down on first item via drag handle keyboard ArrowDown
    const handle1 = within(ruleList).getByRole('button', { name: /권장 식사.*순서 변경/ })
    handle1.focus()
    await user.keyboard('{ArrowDown}')
    await waitFor(() => {
      expect(reorderBodies).toContainEqual({ rule_ids: [2, 1] })
    })
    const rowsAfterReorder = within(ruleList).getAllByRole('listitem')
    expect(rowsAfterReorder[0]).toHaveTextContent('밤잠 권장')
    expect(rowsAfterReorder[1]).toHaveTextContent('권장 식사')
    expect(within(settingsView).getByRole('status')).toHaveTextContent('권장 식사 항목을 2번째로 이동했습니다.')

    // 3. Delete rule 2
    await user.click(within(ruleList).getByRole('button', { name: '밤잠 권장 삭제' }))
    await waitFor(() => {
      expect(deleteIds).toContain(2)
    })
    expect(within(ruleList).queryByText('밤잠 권장')).not.toBeInTheDocument()
    expect(within(ruleList).getByText('권장 식사')).toBeInTheDocument()
  })

  it('updates rule order optimistically while saving, disables handles while busy, and rolls back on failure', async () => {
    const initialRules: RoutineRuleItem[] = [
      makeRule({ id: 1, name: '권장 식사', display_order: 0 }),
      makeRule({ id: 2, name: '밤잠 권장', display_order: 1 }),
    ]
    let rejectReorder!: (err: Error) => void
    const { reorderBodies } = setupMockFetch({
      initialRules,
      role: 'Editor',
      onReorder: () =>
        new Promise<RoutineRuleItem[]>((_, reject) => {
          rejectReorder = reject
        }),
    })

    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)
    const ruleList = await within(settingsView).findByTestId('routine-rules-list')

    const handle1 = within(ruleList).getByRole('button', { name: /권장 식사.*순서 변경/ })
    handle1.focus()
    await user.keyboard('{ArrowDown}')

    expect(reorderBodies).toEqual([{ rule_ids: [2, 1] }])
    expect(
      within(ruleList)
        .getAllByRole('listitem')
        .map((el) => el.getAttribute('data-testid')),
    ).toEqual(['routine-rule-row-2', 'routine-rule-row-1'])
    expect(within(ruleList).getByRole('button', { name: /권장 식사.*순서 변경/ })).toBeDisabled()
    expect(within(ruleList).getByRole('button', { name: /밤잠 권장.*순서 변경/ })).toBeDisabled()

    rejectReorder(new TransportError('일과 규칙 순서 저장 실패', 500))

    expect(await within(settingsView).findByRole('alert')).toHaveTextContent('일과 규칙 순서 저장 실패')
    expect(
      within(ruleList)
        .getAllByRole('listitem')
        .map((el) => el.getAttribute('data-testid')),
    ).toEqual(['routine-rule-row-1', 'routine-rule-row-2'])
    expect(within(ruleList).getByRole('button', { name: /권장 식사.*순서 변경/ })).toBeEnabled()
  })

  it('reorders via pointer drag on handle, ignores body pointerdown, and keeps inline controls functional', async () => {
    const initialRules: RoutineRuleItem[] = [
      makeRule({ id: 1, name: '권장 식사', display_order: 0, is_enabled: true }),
      makeRule({ id: 2, name: '낮잠 깨시', display_order: 1, is_enabled: true }),
      makeRule({ id: 3, name: '밤잠 권장', display_order: 2, is_enabled: true }),
    ]
    const { reorderBodies, patchCalls } = setupMockFetch({ initialRules, role: 'Editor' })
    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)
    const ruleList = await within(settingsView).findByTestId('routine-rules-list')

    within(ruleList)
      .getAllByRole('listitem')
      .forEach((row, index) => {
        const top = index * 60
        vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
          x: 0,
          y: top,
          top,
          left: 0,
          right: 320,
          bottom: top + 52,
          width: 320,
          height: 52,
          toJSON: () => ({}),
        })
      })

    // Pointerdown on item body does NOT trigger drag
    fireEvent.pointerDown(within(ruleList).getByText('밤잠 권장'), { pointerId: 1, button: 0, clientY: 140 })
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 1, clientY: 10 })
    expect(reorderBodies).toEqual([])

    // Pointer drag on handle of item 3 to top -> order becomes [3, 1, 2]
    const handle3 = within(ruleList).getByRole('button', { name: /밤잠 권장.*순서 변경/ })
    fireEvent.pointerDown(handle3, { pointerId: 2, button: 0, clientY: 140 })
    fireEvent.pointerMove(document, { pointerId: 2, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 2, clientY: 10 })

    await waitFor(() => {
      expect(reorderBodies).toEqual([{ rule_ids: [3, 1, 2] }])
    })
    expect(
      within(ruleList)
        .getAllByRole('listitem')
        .map((el) => el.getAttribute('data-testid')),
    ).toEqual(['routine-rule-row-3', 'routine-rule-row-1', 'routine-rule-row-2'])

    // Inline ON/OFF toggle and 편집 button work normally
    const toggleBtn = within(ruleList).getByRole('switch', { name: '밤잠 권장 활성화' })
    await user.click(toggleBtn)
    await waitFor(() => {
      expect(patchCalls).toContainEqual({ id: 3, body: { is_enabled: false } })
    })

    await user.click(within(ruleList).getByRole('button', { name: '권장 식사 편집' }))
    expect(await screen.findByRole('dialog', { name: '일과 규칙 편집' })).toBeInTheDocument()
  })

  it('creates an elapsed_interval rule with toggles and live preview, and switches dynamically to daily_window', async () => {
    const { postBodies } = setupMockFetch({ initialRules: [], role: 'Editor' })
    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)
    await user.click(await within(settingsView).findByRole('button', { name: '규칙 추가' }))

    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })

    // Live preview updates as fields change
    await user.type(within(dialog).getByLabelText('규칙 이름'), '식사 후 간식 제한')
    await user.click(within(dialog).getByRole('radio', { name: '제한' }))
    await user.type(within(dialog).getByLabelText('안내 문구 (선택)'), '간식은 조금만 기다려요')

    const preview = within(dialog).getByTestId('routine-rule-preview')
    expect(within(preview).getByText('제한')).toBeInTheDocument()
    expect(within(preview).getByText('식사 후 간식 제한')).toBeInTheDocument()
    expect(within(preview).getByText('간식은 조금만 기다려요')).toBeInTheDocument()

    // Select source activity (분유)
    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '분유' }))

    // Toggle 대상 활동 따로 지정 and pick 간식
    await user.click(within(dialog).getByRole('checkbox', { name: '대상 활동 따로 지정' }))
    const targetGroup = within(dialog).getByRole('group', { name: '대상 활동' })
    await user.click(within(targetGroup).getByRole('checkbox', { name: '간식' }))

    // Toggle 특정 시간대만 적용
    await user.click(within(dialog).getByRole('checkbox', { name: '특정 시간대만 적용' }))
    const activeStartInput = within(dialog).getByLabelText('적용 시작')
    const activeEndInput = within(dialog).getByLabelText('적용 종료')
    await user.clear(activeStartInput)
    await user.type(activeStartInput, '08:00')
    await user.clear(activeEndInput)
    await user.type(activeEndInput, '20:00')

    // Switch to daily_window and verify elapsed fields hide, then switch back
    await user.click(within(dialog).getByRole('radio', { name: '하루 고정 시간대' }))
    expect(within(dialog).queryByRole('group', { name: '최소 경과' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('group', { name: '최대 경과 (선택)' })).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('시작 시각')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('종료 시각')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('radio', { name: '경과 시간 기반' }))
    const minGroup = within(dialog).getByRole('group', { name: '최소 경과' })
    const minHoursInput = within(minGroup).getByLabelText('시간')
    const minMinutesInput = within(minGroup).getByLabelText('분')
    expect(minHoursInput).toHaveValue(3)
    expect(minMinutesInput).toHaveValue(0)
    await user.clear(minHoursInput)
    await user.type(minHoursInput, '2')
    await user.clear(minMinutesInput)
    await user.type(minMinutesInput, '15')

    // Verify input values persist across rule_type toggle
    await user.click(within(dialog).getByRole('radio', { name: '하루 고정 시간대' }))
    await user.click(within(dialog).getByRole('radio', { name: '경과 시간 기반' }))
    const minGroupAgain = within(dialog).getByRole('group', { name: '최소 경과' })
    expect(within(minGroupAgain).getByLabelText('시간')).toHaveValue(2)
    expect(within(minGroupAgain).getByLabelText('분')).toHaveValue(15)

    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(postBodies).toHaveLength(1)
    })
    expect(postBodies[0]).toMatchObject({
      name: '식사 후 간식 제한',
      intent: 'restricted',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [3],
      target_activity_type_ids: [101],
      anchor: 'start',
      min_minutes: 135,
      max_minutes: null,
      active_window_start: '08:00',
      active_window_end: '20:00',
      message: '간식은 조금만 기다려요',
    })

    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    expect(within(ruleList).getByText('식사 후 간식 제한')).toBeInTheDocument()
  })

  it('edits an existing rule via modal and submits PATCH', async () => {
    const initialRules: RoutineRuleItem[] = [
      makeRule({
        id: 7,
        name: '저녁 간식 제한',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [101],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: '18:00',
        daily_end: '21:00',
        message: '저녁 전 간식 주의',
      }),
    ]
    const { patchCalls } = setupMockFetch({ initialRules, role: 'Editor' })
    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)
    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    await user.click(within(ruleList).getByRole('button', { name: '저녁 간식 제한 편집' }))

    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
    const nameInput = within(dialog).getByLabelText('규칙 이름')
    expect(nameInput).toHaveValue('저녁 간식 제한')

    await user.clear(nameInput)
    await user.type(nameInput, '야간 간식 제한')
    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(patchCalls).toContainEqual({
        id: 7,
        body: expect.objectContaining({
          name: '야간 간식 제한',
          rule_type: 'daily_window',
          daily_start: '18:00',
          daily_end: '21:00',
        }),
      })
    })
    expect(within(ruleList).getByText('야간 간식 제한')).toBeInTheDocument()
  })

  it('reflects newly added routine rules in main view 일과 가이드 when returning to 기록', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T20:00:00'))
    try {
      setupMockFetch({ initialRules: [], role: 'Editor' })
      const user = userEvent.setup()
      renderTracker()

      const settingsView = await openRoutineRulesTab(user)
      await user.click(await within(settingsView).findByRole('button', { name: '규칙 추가' }))

      const dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })
      await user.type(within(dialog).getByLabelText('규칙 이름'), '저녁 간식 제한')
      await user.click(within(dialog).getByRole('radio', { name: '제한' }))
      await user.click(within(dialog).getByRole('radio', { name: '하루 고정 시간대' }))
      const startInput = within(dialog).getByLabelText('시작 시각')
      const endInput = within(dialog).getByLabelText('종료 시각')
      await user.clear(startInput)
      await user.type(startInput, '18:00')
      await user.clear(endInput)
      await user.type(endInput, '21:00')
      await user.click(within(dialog).getByRole('checkbox', { name: '대상 활동 따로 지정' }))
      const targetGroup = within(dialog).getByRole('group', { name: '대상 활동' })
      await user.click(within(targetGroup).getByRole('checkbox', { name: '간식' }))
      await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

      const ruleList = await within(settingsView).findByTestId('routine-rules-list')
      expect(within(ruleList).getByText('저녁 간식 제한')).toBeInTheDocument()

      const sidebar = screen.getByTestId('desktop-sidebar')
      await user.click(within(sidebar).getByRole('button', { name: '기록' }))

      const guideSection = await screen.findByTestId('routine-guide-section')
      expect(within(guideSection).getByText('저녁 간식 제한')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('displays detail filter summaries and inactive activity badge in rule list', async () => {
    const initialRules: RoutineRuleItem[] = [
      makeRule({
        id: 31,
        name: '낮잠 깨시',
        source_activity_type_ids: [1],
        source_activity_filters: { '1': { sleep_type: ['밤잠'] } },
        min_minutes: 120,
        max_minutes: 180,
      }),
      makeRule({
        id: 32,
        name: '비활성 포함 규칙',
        source_activity_type_ids: [5, 999],
        source_activity_filters: { '5': { diaper_type: ['대변', '혼합'] } },
        min_minutes: 60,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
      }),
      makeRule({
        id: 33,
        name: '거품목욕 주기',
        rule_type: 'count_interval',
        source_activity_type_ids: [6],
        source_activity_filters: { '6': { bath_type: ['물목욕'] } },
        target_activity_type_ids: [6],
        target_activity_filters: { '6': { bath_type: ['거품목욕'] } },
        target_count: 3,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: '09:00',
        active_window_end: '21:00',
      }),
    ]
    setupMockFetch({ initialRules, role: 'Editor' })
    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)

    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    expect(within(ruleList).getByText(/수면\(밤잠\) 후 2시간 ~ 3시간/)).toBeInTheDocument()
    expect(within(ruleList).getByText(/기저귀\(대변·혼합\) 후 1시간 이상/)).toBeInTheDocument()
    expect(within(ruleList).getByText('비활성 활동 포함')).toBeInTheDocument()
    expect(
      within(ruleList).getByText(/목욕\(물목욕\) 3회 누적 → 목욕\(거품목욕\) · 09:00~21:00/),
    ).toBeInTheDocument()
  })

  it('creates 목욕(물목욕) 3회 -> 목욕(거품목욕) rule via modal and tracks 1~4 water baths through bubble bath reset E2E', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T10:00:00'))
    try {
      setupMockFetch({ initialRules: [], role: 'Editor' })
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input)
        const match = /\/api\/trackers\/(\d+)\/entries\/(\d+)$/.exec(url)
        if (match && init?.method === 'PATCH' && typeof init.body === 'string' && activeTransport) {
          const updated = await activeTransport.updateEntry(
            Number(match[1]),
            Number(match[2]),
            JSON.parse(init.body) as Record<string, unknown>,
          )
          return new Response(JSON.stringify(updated), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        }
        return new Response(JSON.stringify({ detail: 'not mocked' }), { status: 404 })
      })
      const user = userEvent.setup()
      renderTracker()

      // 1. Create count_interval rule in 트래커 설정 -> 일과 규칙
      const settingsView = await openRoutineRulesTab(user)
      await user.click(await within(settingsView).findByRole('button', { name: '규칙 추가' }))

      const dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })
      await user.type(within(dialog).getByLabelText('규칙 이름'), '거품목욕 권장')
      await user.click(within(dialog).getByRole('radio', { name: '횟수 누적 기반' }))

      const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
      await user.click(within(sourceGroup).getByRole('checkbox', { name: '목욕' }))
      await user.click(
        within(within(dialog).getByRole('group', { name: '목욕 세부 필터' })).getByRole('button', {
          name: '물목욕',
        }),
      )

      const countInput = within(dialog).getByLabelText(/누적 횟수/)
      await user.clear(countInput)
      await user.type(countInput, '3')

      const targetGroup = within(dialog).getByRole('group', { name: '대상/리셋 활동' })
      await user.click(within(targetGroup).getByRole('checkbox', { name: '목욕' }))
      await user.click(
        within(within(dialog).getByRole('group', { name: '대상 목욕 세부 필터' })).getByRole('button', {
          name: '거품목욕',
        }),
      )

      await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

      const ruleList = await within(settingsView).findByTestId('routine-rules-list')
      expect(within(ruleList).getByText('거품목욕 권장')).toBeInTheDocument()
      expect(within(ruleList).getByText('목욕(물목욕) 3회 누적 → 목욕(거품목욕)')).toBeInTheDocument()

      // 2. Return to 기록 view
      const sidebar = screen.getByTestId('desktop-sidebar')
      await user.click(within(sidebar).getByRole('button', { name: '기록' }))

      const quickBar = await screen.findByTestId('quick-action-bar')
      const bathBtn = within(quickBar).getByRole('button', { name: /목욕/ })

      // 3. Record 1st 물목욕 Entry -> upcoming 1/3회 · 2회 남음
      await user.click(bathBtn)
      const guideSection = await screen.findByTestId('routine-guide-section')
      await waitFor(() => {
        expect(within(guideSection).getByText('1/3회 · 2회 남음')).toBeInTheDocument()
      })

      // 4. Record 2nd 물목욕 Entry -> upcoming 2/3회 · 1회 남음
      vi.advanceTimersByTime(60_000)
      await user.click(bathBtn)
      await waitFor(() => {
        expect(within(guideSection).getByText('2/3회 · 1회 남음')).toBeInTheDocument()
      })

      // 5. Record 3rd 물목욕 Entry -> triggered active card (3/3회)
      vi.advanceTimersByTime(60_000)
      await user.click(bathBtn)
      await waitFor(() => {
        expect(within(guideSection).getByText('거품목욕 권장')).toBeInTheDocument()
        expect(within(guideSection).getByText('3/3회')).toBeInTheDocument()
      })

      // 6. Record 4th 물목욕 Entry -> overdue (초과, 4/3회 (1회 초과))
      vi.advanceTimersByTime(60_000)
      await user.click(bathBtn)
      await waitFor(() => {
        expect(within(guideSection).getByText('초과')).toBeInTheDocument()
        expect(within(guideSection).getByText('4/3회 (1회 초과)')).toBeInTheDocument()
      })

      // 7. Record bath Entry and switch to 거품목욕 -> resets count to 0/3회 · 3회 남음
      vi.advanceTimersByTime(60_000)
      await user.click(bathBtn)
      const timeline = await screen.findByTestId('entries-timeline')
      await waitFor(() => {
        expect(within(timeline).getAllByTestId(/^entry-row-/)).toHaveLength(5)
      })
      const rows = within(timeline).getAllByTestId(/^entry-row-/)
      const latestBathRow = rows.find((row) => row.textContent?.includes('10:04')) ?? rows[0]
      await user.click(latestBathRow)
      const bathModal = await screen.findByRole('dialog', { name: /목욕 상세/ })
      await user.click(within(bathModal).getByRole('radio', { name: '거품목욕' }))
      await user.click(within(bathModal).getByRole('button', { name: '저장' }))
      await waitFor(() => {
        expect(screen.queryByRole('dialog', { name: /목욕 상세/ })).not.toBeInTheDocument()
      })

      await waitFor(() => {
        expect(within(guideSection).queryByText('초과')).not.toBeInTheDocument()
        expect(within(guideSection).getByText('0/3회 · 3회 남음')).toBeInTheDocument()
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('creates a consecutive_days rule via modal and displays its summary in the rule list', async () => {
    const ointmentActivity: ActivityTypeItem = {
      id: 201,
      tracker_id: 100,
      category: 'babycare',
      code: 'custom_ointment',
      name: '연고',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      display_order: 8,
      field_schema: [
        { key: 'kind', label: '종류', type: 'select', required: false, options: ['스테로이드', '보습제'] },
      ],
    }
    const { postBodies } = setupMockFetch({
      initialRules: [],
      role: 'Editor',
      activityTypes: [...ACTIVITY_TYPES, ointmentActivity],
    })
    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)
    await user.click(within(settingsView).getByRole('button', { name: '규칙 추가' }))

    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })
    await user.type(within(dialog).getByLabelText('규칙 이름'), '스테로이드 연고 휴약')
    await user.click(within(dialog).getByRole('radio', { name: '연속 사용일' }))

    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '연고' }))
    const ointmentFilters = within(dialog).getByRole('group', { name: '연고 · 종류 세부 필터' })
    await user.click(within(ointmentFilters).getByRole('button', { name: '스테로이드' }))

    await user.type(within(dialog).getByLabelText('안내 문구 (선택)'), '2일 이상 휴약이 필요해요.')
    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(postBodies).toHaveLength(1)
    })
    expect(postBodies[0]).toEqual(
      expect.objectContaining({
        name: '스테로이드 연고 휴약',
        intent: 'restricted',
        rule_type: 'consecutive_days',
        source_activity_type_ids: [201],
        source_activity_filters: { '201': { kind: ['스테로이드'] } },
        max_consecutive_days: 5,
        rest_days: 2,
        message: '2일 이상 휴약이 필요해요.',
      }),
    )

    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    expect(within(ruleList).getByText('제한')).toBeInTheDocument()
    expect(within(ruleList).getByText('스테로이드 연고 휴약')).toBeInTheDocument()
    expect(within(ruleList).getByText('연고(스테로이드) · 최대 5일 연속 → 2일 휴약')).toBeInTheDocument()
  })

  it('creates, edits, and deletes a daily_goal rule with text filter and preset suggestions via modal', async () => {
    const strengthActivity: ActivityTypeItem = {
      id: 301,
      tracker_id: 100,
      category: 'workout',
      code: 'upper_body',
      name: '근력 운동',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      display_order: 1,
      field_schema: [
        { key: 'exercise_name', label: '종목명', type: 'text', required: false },
      ],
    }
    const presets: EntryFieldPresetItem[] = [
      {
        id: 1,
        tracker_id: 100,
        activity_type_id: 301,
        field_key: 'exercise_name',
        value: '푸시업',
        display_order: 0,
        created_by: 2,
        created_at: '2026-12-20T00:00:00Z',
        updated_at: '2026-12-20T00:00:00Z',
      },
      {
        id: 2,
        tracker_id: 100,
        activity_type_id: 301,
        field_key: 'exercise_name',
        value: '풀업',
        display_order: 1,
        created_by: 2,
        created_at: '2026-12-20T00:00:00Z',
        updated_at: '2026-12-20T00:00:00Z',
      },
    ]
    const { postBodies, patchCalls, deleteIds } = setupMockFetch({
      initialRules: [],
      role: 'Editor',
      activityTypes: [strengthActivity],
      presets,
    })
    const user = userEvent.setup()
    renderTracker()

    const settingsView = await openRoutineRulesTab(user)
    await user.click(within(settingsView).getByRole('button', { name: '규칙 추가' }))

    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })
    await user.type(within(dialog).getByLabelText('규칙 이름'), '푸시업 GTG')
    await user.click(within(dialog).getByRole('radio', { name: '일일 목표' }))
    expect(within(dialog).getByRole('radio', { name: '제한' })).toBeDisabled()

    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '근력 운동' }))

    const textFilterGroup = within(dialog).getByRole('group', { name: '근력 운동 · 종목명 세부 필터' })
    await user.click(within(textFilterGroup).getByRole('button', { name: '푸시업' }))

    const countInput = within(dialog).getByLabelText('목표 수량')
    await user.clear(countInput)
    await user.type(countInput, '6')
    await user.click(within(dialog).getByRole('radio', { name: '세트 수' }))

    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(postBodies).toHaveLength(1)
    })
    expect(postBodies[0]).toEqual(
      expect.objectContaining({
        name: '푸시업 GTG',
        intent: 'recommended',
        rule_type: 'daily_goal',
        source_activity_type_ids: [301],
        source_activity_filters: { '301': { exercise_name: ['푸시업'] } },
        target_count: 6,
        target_unit: 'sets',
        activated_date: null,
      }),
    )

    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    expect(within(ruleList).getByText('푸시업 GTG')).toBeInTheDocument()
    expect(within(ruleList).getByText('근력 운동(푸시업) · 하루 6세트 목표')).toBeInTheDocument()

    // Edit to entries + 2 + text input
    await user.click(within(ruleList).getByRole('button', { name: '푸시업 GTG 편집' }))
    const editDialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
    const editCountInput = within(editDialog).getByLabelText('목표 수량')
    await user.clear(editCountInput)
    await user.type(editCountInput, '2')
    await user.click(within(editDialog).getByRole('radio', { name: '기록 건수' }))
    await user.click(within(editDialog).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(patchCalls).toHaveLength(1)
    })
    expect(patchCalls[0].body).toEqual(
      expect.objectContaining({
        rule_type: 'daily_goal',
        target_count: 2,
        target_unit: 'entries',
      }),
    )
    expect(within(ruleList).getByText('근력 운동(푸시업) · 하루 2건 목표')).toBeInTheDocument()

    // Delete
    await user.click(within(ruleList).getByRole('button', { name: '푸시업 GTG 삭제' }))
    await waitFor(() => {
      expect(deleteIds).toHaveLength(1)
    })
  })

  it('shows 임시/만료됨 badges with local expiration timestamps and dims expired rows', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T10:00:00'))
    try {
      const activeExpiresAt = new Date('2026-12-21T00:30:00').toISOString()
      const expiredExpiresAt = new Date('2026-12-19T23:15:00').toISOString()
      const initialRules: RoutineRuleItem[] = [
        makeRule({ id: 1, name: '영구 권장 식사', expires_at: null, display_order: 0 }),
        makeRule({
          id: 2,
          name: '활성 임시 안내',
          rule_type: 'temporary_guide',
          source_activity_type_ids: [],
          target_activity_type_ids: [],
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          expires_at: activeExpiresAt,
          display_order: 1,
        }),
        makeRule({
          id: 3,
          name: '만료된 임시 간격',
          intent: 'restricted',
          expires_at: expiredExpiresAt,
          is_enabled: true,
          display_order: 2,
        }),
      ]
      setupMockFetch({ initialRules, role: 'Editor' })
      const user = userEvent.setup()
      renderTracker()

      const settingsView = await openRoutineRulesTab(user)
      const ruleList = await within(settingsView).findByTestId('routine-rules-list')

      const permanentRow = within(ruleList).getByTestId('routine-rule-row-1')
      expect(within(permanentRow).queryByText('임시')).not.toBeInTheDocument()
      expect(within(permanentRow).queryByText('만료됨')).not.toBeInTheDocument()
      expect(permanentRow).not.toHaveClass('opacity-65')

      const activeTempRow = within(ruleList).getByTestId('routine-rule-row-2')
      expect(within(activeTempRow).getByText('임시')).toBeInTheDocument()
      expect(within(activeTempRow).queryByText('만료됨')).not.toBeInTheDocument()
      expect(activeTempRow).toHaveTextContent('만료 2026-12-21 00:30')
      expect(activeTempRow).not.toHaveClass('opacity-65')

      const expiredRow = within(ruleList).getByTestId('routine-rule-row-3')
      expect(within(expiredRow).getByText('만료됨')).toBeInTheDocument()
      expect(within(expiredRow).queryByText('임시')).not.toBeInTheDocument()
      expect(expiredRow).toHaveTextContent('만료 2026-12-19 23:15')
      expect(expiredRow).toHaveClass('opacity-65')
    } finally {
      vi.useRealTimers()
    }
  })

  it('shows bulk cleanup button only when expired rules exist, deletes only expired rules, and reports errors', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T10:00:00'))
    try {
      const initialRules: RoutineRuleItem[] = [
        makeRule({ id: 1, name: '영구 규칙', expires_at: null, display_order: 0 }),
        makeRule({
          id: 2,
          name: '활성 임시 규칙',
          rule_type: 'temporary_guide',
          source_activity_type_ids: [],
          target_activity_type_ids: [],
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          expires_at: new Date('2026-12-21T00:00:00').toISOString(),
          display_order: 1,
        }),
        makeRule({
          id: 3,
          name: '만료 임시 규칙 1',
          rule_type: 'temporary_guide',
          source_activity_type_ids: [],
          target_activity_type_ids: [],
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          expires_at: new Date('2026-12-19T23:00:00').toISOString(),
          display_order: 2,
        }),
        makeRule({
          id: 4,
          name: '만료 임시 규칙 2',
          expires_at: new Date('2026-12-20T09:59:00').toISOString(),
          display_order: 3,
        }),
      ]
      setupMockFetch({ initialRules, role: 'Editor' })
      const cleanupSpy = vi.spyOn(activeTransport!, 'deleteExpiredRoutineRules')
      const user = userEvent.setup()
      renderTracker()

      const settingsView = await openRoutineRulesTab(user)
      const ruleList = await within(settingsView).findByTestId('routine-rules-list')

      // Button appears with exact expired count
      const cleanupBtn = within(settingsView).getByRole('button', { name: '만료 정리 (2)' })

      // Failure surfaces via alert and keeps rows intact
      cleanupSpy.mockRejectedValueOnce(new TransportError('만료 규칙 정리 실패', 500))
      await user.click(cleanupBtn)
      expect(await within(settingsView).findByRole('alert')).toHaveTextContent('만료 규칙 정리 실패')
      expect(within(ruleList).getByText('만료 임시 규칙 1')).toBeInTheDocument()
      expect(within(ruleList).getByText('만료 임시 규칙 2')).toBeInTheDocument()

      // Successful cleanup removes only expired rules and hides button
      await user.click(cleanupBtn)
      await waitFor(() => {
        expect(cleanupSpy).toHaveBeenCalledTimes(2)
        expect(within(ruleList).queryByText('만료 임시 규칙 1')).not.toBeInTheDocument()
        expect(within(ruleList).queryByText('만료 임시 규칙 2')).not.toBeInTheDocument()
      })
      expect(within(ruleList).getByText('영구 규칙')).toBeInTheDocument()
      expect(within(ruleList).getByText('활성 임시 규칙')).toBeInTheDocument()
      expect(within(settingsView).queryByRole('button', { name: /만료 정리/ })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('hides bulk cleanup button when there are no expired rules', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T10:00:00'))
    try {
      const initialRules: RoutineRuleItem[] = [
        makeRule({ id: 1, name: '영구 규칙', expires_at: null }),
        makeRule({
          id: 2,
          name: '활성 임시 규칙',
          rule_type: 'temporary_guide',
          source_activity_type_ids: [],
          target_activity_type_ids: [],
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          expires_at: new Date('2026-12-21T00:00:00').toISOString(),
        }),
      ]
      setupMockFetch({ initialRules, role: 'Editor' })
      const user = userEvent.setup()
      renderTracker()

      const settingsView = await openRoutineRulesTab(user)
      await within(settingsView).findByTestId('routine-rules-list')
      expect(within(settingsView).queryByRole('button', { name: /만료 정리/ })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('hides bulk cleanup button for Viewer even when expired rules exist', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T10:00:00'))
    try {
      const initialRules: RoutineRuleItem[] = [
        makeRule({
          id: 1,
          name: '만료 임시 규칙',
          expires_at: new Date('2026-12-19T23:00:00').toISOString(),
        }),
      ]
      const transport = createInMemoryTrackerTransport({
        trackers: [
          {
            id: 100,
            category: 'babycare',
            name: '장현 육아',
            birth_date: '2026-06-15',
            my_role: 'Viewer',
            created_at: '2026-06-15T00:00:00Z',
            updated_at: '2026-06-15T00:00:00Z',
            activity_types: ACTIVITY_TYPES,
          },
        ],
        entries: [],
        routineRules: initialRules,
      })
      const store = createTrackerLiveStore(transport, createToastController())
      await store.selectTracker(100)
      render(
        <TrackerRoutineRulesSection
          store={store}
          activityTypes={ACTIVITY_TYPES}
          onError={vi.fn()}
        />,
      )

      const ruleList = await screen.findByTestId('routine-rules-list')
      expect(within(ruleList).getByText('만료됨')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /만료 정리/ })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('adds, edits, and removes expiration on a non-temporary_guide rule and keeps expiration required on temporary_guide', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T10:00:00'))
    try {
      const initialRules: RoutineRuleItem[] = [
        makeRule({
          id: 10,
          name: '야간 간식 제한',
          intent: 'restricted',
          rule_type: 'daily_window',
          source_activity_type_ids: [],
          target_activity_type_ids: [101],
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          daily_start: '18:00',
          daily_end: '21:00',
          expires_at: null,
          display_order: 0,
        }),
        makeRule({
          id: 11,
          name: '임시 병원 안내',
          intent: 'recommended',
          rule_type: 'temporary_guide',
          source_activity_type_ids: [],
          target_activity_type_ids: [],
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          daily_start: null,
          daily_end: null,
          expires_at: new Date('2026-12-21T12:00:00').toISOString(),
          display_order: 1,
        }),
      ]
      const { patchCalls } = setupMockFetch({ initialRules, role: 'Editor' })
      const user = userEvent.setup()
      renderTracker()

      const settingsView = await openRoutineRulesTab(user)
      const ruleList = await within(settingsView).findByTestId('routine-rules-list')

      // 1. Add expiration to permanent rule
      await user.click(within(ruleList).getByRole('button', { name: '야간 간식 제한 편집' }))
      const addExpDialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
      await user.click(within(addExpDialog).getByRole('checkbox', { name: '임시 규칙으로 만료 시각 설정' }))
      await user.click(within(addExpDialog).getByRole('button', { name: '내일' }))
      await user.click(within(addExpDialog).getByRole('button', { name: '규칙 저장' }))

      const expectedTomorrow = new Date('2026-12-22T00:00:00').toISOString()
      await waitFor(() => {
        expect(patchCalls).toContainEqual({
          id: 10,
          body: expect.objectContaining({ expires_at: expectedTomorrow }),
        })
      })
      const row10AfterAdd = within(ruleList).getByTestId('routine-rule-row-10')
      expect(within(row10AfterAdd).getByText('임시')).toBeInTheDocument()
      expect(row10AfterAdd).toHaveTextContent('만료 2026-12-22 00:00')

      // 2. Remove expiration from active temporary non-temporary_guide rule
      await user.click(within(ruleList).getByRole('button', { name: '야간 간식 제한 편집' }))
      const removeExpDialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
      await user.click(within(removeExpDialog).getByRole('checkbox', { name: '임시 규칙' }))
      await user.click(within(removeExpDialog).getByRole('button', { name: '규칙 저장' }))

      await waitFor(() => {
        expect(patchCalls).toContainEqual({
          id: 10,
          body: expect.objectContaining({ expires_at: null }),
        })
      })
      const row10AfterRemove = within(ruleList).getByTestId('routine-rule-row-10')
      expect(within(row10AfterRemove).queryByText('임시')).not.toBeInTheDocument()

      // 3. temporary_guide keeps expiration required (no uncheck toggle, clearing rejects submit)
      await user.click(within(ruleList).getByRole('button', { name: '임시 병원 안내 편집' }))
      const guideDialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
      expect(within(guideDialog).queryByRole('checkbox', { name: '임시 규칙' })).not.toBeInTheDocument()
      const dtInput = within(guideDialog).getByLabelText('만료 시각')
      fireEvent.change(dtInput, { target: { value: '' } })
      await user.click(within(guideDialog).getByRole('button', { name: '규칙 저장' }))
      expect(await within(guideDialog).findByRole('alert')).toHaveTextContent('만료 시각을 지정해 주세요.')
      expect(patchCalls).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('renews an expired temporary rule in settings and restores it in the logging tab guide', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T10:00:00'))
    try {
      const initialRules: RoutineRuleItem[] = [
        makeRule({
          id: 21,
          name: '만료된 해열제 안내',
          intent: 'recommended',
          rule_type: 'temporary_guide',
          source_activity_type_ids: [],
          target_activity_type_ids: [],
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: null,
          active_window_end: null,
          daily_start: null,
          daily_end: null,
          expires_at: new Date('2026-12-20T09:00:00').toISOString(),
          message: '열 재기 확인',
        }),
      ]
      setupMockFetch({ initialRules, role: 'Editor' })
      const user = userEvent.setup()
      renderTracker()

      // 1. Logging tab hides expired temporary guide initially
      const sidebar = await screen.findByTestId('desktop-sidebar')
      expect(screen.queryByText('만료된 해열제 안내')).not.toBeInTheDocument()

      // 2. Open settings -> 일과 규칙 and verify 만료됨 badge
      await user.click(within(sidebar).getByRole('button', { name: '트래커 설정' }))
      const settingsView = await screen.findByTestId('tracker-settings-view')
      await user.click(within(settingsView).getByRole('tab', { name: '일과 규칙' }))

      const ruleList = await within(settingsView).findByTestId('routine-rules-list')
      const expiredRow = within(ruleList).getByTestId('routine-rule-row-21')
      expect(within(expiredRow).getByText('만료됨')).toBeInTheDocument()

      // 3. Edit and renew expiration to future preset (오늘 자정)
      await user.click(within(expiredRow).getByRole('button', { name: '만료된 해열제 안내 편집' }))
      const dialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
      await user.click(within(dialog).getByRole('button', { name: '오늘 자정' }))
      await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

      await waitFor(() => {
        const renewedRow = within(ruleList).getByTestId('routine-rule-row-21')
        expect(within(renewedRow).getByText('임시')).toBeInTheDocument()
        expect(within(renewedRow).queryByText('만료됨')).not.toBeInTheDocument()
        expect(renewedRow).toHaveTextContent('만료 2026-12-21 00:00')
      })

      // 4. Return to 기록 tab -> rule reappears in 일과 가이드
      await user.click(within(sidebar).getByRole('button', { name: '기록' }))
      const guideSection = await screen.findByTestId('routine-guide-section')
      expect(within(guideSection).getByText('만료된 해열제 안내')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})
