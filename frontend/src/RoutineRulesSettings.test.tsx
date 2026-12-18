import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { ActivityTypeItem, RoutineRuleItem } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, is_active: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, is_active: true, display_order: 2, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 3, field_schema: null },
  { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 4, field_schema: null },
  { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 5, field_schema: null },
  { id: 101, tracker_id: 100, category: 'babycare', code: 'custom_snack', name: '간식', source_type: 'custom', supports_timer: false, is_active: true, display_order: 6, field_schema: [] },
]

const CUSTOM_PLAY_ACTIVITY: ActivityTypeItem = {
  id: 102,
  tracker_id: 100,
  category: 'babycare',
  code: 'custom_play',
  name: '놀이',
  source_type: 'custom',
  supports_timer: false,
  is_active: true,
  display_order: 7,
  field_schema: [
    { key: 'place', label: '장소', type: 'select', required: false, options: ['실내', '야외'] },
  ],
}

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
  role?: 'Owner' | 'Editor'
  activityTypes?: ActivityTypeItem[]
  entries?: unknown[]
  onReorder?: (body: { rule_ids: number[] }) => Promise<Response>
}

function setupMockFetch({
  initialRules = [],
  role = 'Editor',
  activityTypes = ACTIVITY_TYPES,
  entries = [],
  onReorder,
}: MockOptions = {}) {
  let rules = [...initialRules]
  let nextId = rules.reduce((max, r) => Math.max(max, r.id), 0) + 1
  const postBodies: unknown[] = []
  const patchCalls: Array<{ id: number; body: unknown }> = []
  const deleteIds: number[] = []
  const reorderBodies: unknown[] = []

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()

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
          trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: role }],
        },
      ])
    }
    if (url === '/api/trackers/100') {
      return jsonResponse({
        id: 100,
        subject_id: 10,
        category: 'babycare',
        name: '장현 육아',
        my_role: role,
        subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
        created_at: '2026-06-15T00:00:00Z',
        updated_at: '2026-06-15T00:00:00Z',
        activity_types: activityTypes,
      })
    }
    if (url === '/api/trackers/100/members') return jsonResponse([])
    if (url === '/api/members/directory') return jsonResponse([])
    if (url.startsWith('/api/trackers/100/activity-types')) return jsonResponse(activityTypes)
    if (url.startsWith('/api/trackers/100/presets')) return jsonResponse([])
    if (url === '/api/trackers/100/entries') return jsonResponse(entries)
    if (url === '/api/trackers/100/timers') return jsonResponse([])
    if (url === '/api/trackers/100/entries/prefill') {
      return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
    }

    if (url === '/api/trackers/100/routine-rules' && method === 'GET') {
      return jsonResponse(rules)
    }

    if (url === '/api/trackers/100/routine-rules' && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as Partial<RoutineRuleItem>
      postBodies.push(body)
      const created = makeRule({
        ...body,
        id: nextId++,
        display_order: rules.length,
      })
      rules = [...rules, created]
      return jsonResponse(created, 201)
    }

    if (url === '/api/trackers/100/routine-rules/reorder' && method === 'PUT') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { rule_ids: number[] }
      reorderBodies.push(body)
      if (onReorder) {
        return onReorder(body)
      }
      const byId = new Map(rules.map((r) => [r.id, r]))
      rules = body.rule_ids
        .map((id, idx) => {
          const item = byId.get(id)
          return item ? { ...item, display_order: idx } : null
        })
        .filter((item): item is RoutineRuleItem => item !== null)
      return jsonResponse(rules)
    }

    const patchMatch = url.match(/^\/api\/trackers\/100\/routine-rules\/(\d+)$/)
    if (patchMatch && method === 'PATCH') {
      const id = Number(patchMatch[1])
      const body = JSON.parse(String(init?.body ?? '{}')) as Partial<RoutineRuleItem>
      patchCalls.push({ id, body })
      rules = rules.map((r) => (r.id === id ? { ...r, ...body } : r))
      const updated = rules.find((r) => r.id === id)
      return updated ? jsonResponse(updated) : jsonResponse({ detail: 'Not found' }, 404)
    }

    if (patchMatch && method === 'DELETE') {
      const id = Number(patchMatch[1])
      deleteIds.push(id)
      rules = rules.filter((r) => r.id !== id)
      return new Response(null, { status: 204 })
    }

    return jsonResponse({}, 404)
  })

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

  it('shows empty state onboarding and adds 1-click recommended presets', async () => {
    const { postBodies } = setupMockFetch({ initialRules: [], role: 'Editor' })
    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)

    expect(await within(settingsView).findByText(/아직 등록된 일과 규칙이 없습니다/)).toBeInTheDocument()

    for (const presetName of ['권장 식사', '낮잠 깨시', '밤잠 권장', '저녁 간식 제한', '식사 전 간식 제한']) {
      expect(within(settingsView).getByRole('button', { name: new RegExp(presetName) })).toBeInTheDocument()
    }

    await user.click(within(settingsView).getByRole('button', { name: /권장 식사/ }))

    await waitFor(() => {
      expect(postBodies).toHaveLength(1)
    })

    expect(postBodies[0]).toMatchObject({
      name: '권장 식사',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [2, 3, 4],
      anchor: 'start',
      min_minutes: 180,
      max_minutes: 240,
      active_window_start: '07:00',
      active_window_end: '21:00',
    })

    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    expect(within(ruleList).getByText('권장 식사')).toBeInTheDocument()
    expect(within(settingsView).queryByText(/아직 등록된 일과 규칙이 없습니다/)).not.toBeInTheDocument()
  })

  it('creates 낮잠 깨시 and 밤잠 권장 presets with sleep_type detail filters', async () => {
    const { postBodies } = setupMockFetch({ initialRules: [], role: 'Editor' })
    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)

    await user.click(await within(settingsView).findByRole('button', { name: /낮잠 깨시/ }))
    await waitFor(() => {
      expect(postBodies).toHaveLength(1)
    })
    expect(postBodies[0]).toMatchObject({
      name: '낮잠 깨시',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [1],
      source_activity_filters: { '1': { sleep_type: ['밤잠'] } },
      anchor: 'end_or_start',
      min_minutes: 120,
      max_minutes: 180,
      active_window_start: '07:00',
      active_window_end: '19:00',
    })

    await user.click(within(settingsView).getByRole('button', { name: /밤잠 권장/ }))
    await waitFor(() => {
      expect(postBodies).toHaveLength(2)
    })
    expect(postBodies[1]).toMatchObject({
      name: '밤잠 권장',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [1],
      source_activity_filters: { '1': { sleep_type: ['낮잠'] } },
      anchor: 'end_or_start',
      min_minutes: 180,
      max_minutes: 240,
      active_window_start: '16:00',
      active_window_end: '22:00',
    })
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
    render(<App />)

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
    let resolveReorder!: (res: Response) => void
    const { reorderBodies } = setupMockFetch({
      initialRules,
      role: 'Editor',
      onReorder: () =>
        new Promise<Response>((resolve) => {
          resolveReorder = resolve
        }),
    })

    const user = userEvent.setup()
    render(<App />)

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

    resolveReorder(jsonResponse({ detail: '일과 규칙 순서 저장 실패' }, 500))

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
    render(<App />)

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
    render(<App />)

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

    // Toggle 강조할 버튼 따로 지정 and pick 간식
    await user.click(within(dialog).getByRole('checkbox', { name: '강조할 버튼 따로 지정' }))
    const targetGroup = within(dialog).getByRole('group', { name: '강조할 버튼 활동' })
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
    render(<App />)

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
      render(<App />)

      const settingsView = await openRoutineRulesTab(user)
      await user.click(await within(settingsView).findByRole('button', { name: /저녁 간식 제한/ }))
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

  it('prunes inactive or unknown activity IDs when editing a rule with 비활성 활동 포함', async () => {
    const initialRules: RoutineRuleItem[] = [
      makeRule({
        id: 11,
        name: '비활성 포함 규칙',
        source_activity_type_ids: [3, 999],
        target_activity_type_ids: [101, 999],
      }),
    ]
    const { patchCalls } = setupMockFetch({ initialRules, role: 'Editor' })
    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)
    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    expect(within(ruleList).getByText('비활성 활동 포함')).toBeInTheDocument()

    await user.click(within(ruleList).getByRole('button', { name: '비활성 포함 규칙 편집' }))
    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
    expect(within(dialog).getByText(/비활성화된 활동 유형은 선택에서 제외되었습니다/)).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

      await waitFor(() => {
        expect(patchCalls).toContainEqual({
          id: 11,
          body: expect.objectContaining({
            source_activity_type_ids: [3],
            target_activity_type_ids: [101],
          }),
        })
      })
  })

  it('shows 2-step detail filter chips for built-in and custom select activities and normalizes 전체/all-selected/unchecked', async () => {
    const { postBodies } = setupMockFetch({
      initialRules: [],
      role: 'Editor',
      activityTypes: [...ACTIVITY_TYPES, CUSTOM_PLAY_ACTIVITY],
    })

    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)
    await user.click(await within(settingsView).findByRole('button', { name: '규칙 추가' }))
    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })

    await user.type(within(dialog).getByLabelText('규칙 이름'), '밤잠 후 첫 낮잠')

    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '수면' }))
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '기저귀' }))
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '놀이' }))

    // Sub-filter groups appear for checked activities with select fields
    const sleepFilterGroup = within(dialog).getByRole('group', { name: '수면 세부 필터' })
    expect(within(sleepFilterGroup).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(sleepFilterGroup).getByRole('button', { name: '밤잠' }))
    expect(within(sleepFilterGroup).getByRole('button', { name: '밤잠' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(sleepFilterGroup).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'false')

    // Selecting all options in 놀이 normalizes back to 전체 (empty filter)
    const playFilterGroup = within(dialog).getByRole('group', { name: '놀이 · 장소 세부 필터' })
    await user.click(within(playFilterGroup).getByRole('button', { name: '실내' }))
    await user.click(within(playFilterGroup).getByRole('button', { name: '야외' }))
    expect(within(playFilterGroup).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true')

    // Select 대변 in 기저귀, then uncheck 기저귀 -> filter is cleaned up
    const diaperFilterGroup = within(dialog).getByRole('group', { name: '기저귀 세부 필터' })
    await user.click(within(diaperFilterGroup).getByRole('button', { name: '대변' }))
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '기저귀' }))
    expect(within(dialog).queryByRole('group', { name: '기저귀 세부 필터' })).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(postBodies).toHaveLength(1)
    })
    expect(postBodies[0]).toMatchObject({
      name: '밤잠 후 첫 낮잠',
      source_activity_type_ids: [1, 102],
      source_activity_filters: {
        '1': { sleep_type: ['밤잠'] },
      },
    })
  })

  it('restores source_activity_filters in edit modal and prunes invalidated options with a notice', async () => {
    const initialRules: RoutineRuleItem[] = [
      makeRule({
        id: 21,
        name: '세부 필터 편집 규칙',
        source_activity_type_ids: [1, 102],
        source_activity_filters: {
          '1': { sleep_type: ['밤잠'] },
          '102': { place: ['삭제된옵션', '실내'], removed_field: ['x'] },
        },
      }),
    ]
    const { patchCalls } = setupMockFetch({
      initialRules,
      role: 'Editor',
      activityTypes: [...ACTIVITY_TYPES, CUSTOM_PLAY_ACTIVITY],
    })

    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)
    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    await user.click(within(ruleList).getByRole('button', { name: '세부 필터 편집 규칙 편집' }))

    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
    expect(within(dialog).getByText(/변경되거나 삭제된 세부 옵션 필터는 선택에서 제외되었습니다/)).toBeInTheDocument()

    const sleepFilterGroup = within(dialog).getByRole('group', { name: '수면 세부 필터' })
    expect(within(sleepFilterGroup).getByRole('button', { name: '밤잠' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(sleepFilterGroup).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'false')

    const playFilterGroup = within(dialog).getByRole('group', { name: '놀이 · 장소 세부 필터' })
    expect(within(playFilterGroup).getByRole('button', { name: '실내' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(patchCalls).toContainEqual({
        id: 21,
        body: expect.objectContaining({
          source_activity_filters: {
            '1': { sleep_type: ['밤잠'] },
            '102': { place: ['실내'] },
          },
        }),
      })
    })
  })

  it('displays detail filters in rule list summaries and exposes updated sleep preset descriptions', async () => {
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
        name: '기저귀 확인',
        source_activity_type_ids: [5],
        source_activity_filters: { '5': { diaper_type: ['대변', '혼합'] } },
        min_minutes: 60,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
      }),
    ]
    setupMockFetch({ initialRules, role: 'Editor' })
    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)

    expect(within(settingsView).getByText('수면(밤잠) 종료 후 2~3시간 (07:00~19:00)')).toBeInTheDocument()
    expect(within(settingsView).getByText('수면(낮잠) 종료 후 3~4시간 (16:00~22:00)')).toBeInTheDocument()

    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    expect(within(ruleList).getByText(/수면\(밤잠\) 후 2시간 ~ 3시간/)).toBeInTheDocument()
    expect(within(ruleList).getByText(/기저귀\(대변·혼합\) 후 1시간 이상/)).toBeInTheDocument()
  })

  it('creates and edits sleep and custom select detail-filter rules in modal and reflects them in 일과 가이드', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T10:30:00'))
    try {
      const entries = [
        {
          id: 501,
          tracker_id: 100,
          activity_type_id: 1,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: '2026-12-18T00:00:00',
          ended_at: '2026-12-18T08:00:00',
          memo: null,
          details: { sleep_type: '밤잠' },
          created_by: 2,
          created_by_name: '엄마',
          updated_by: 2,
          updated_by_name: '엄마',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-18T00:00:00',
          updated_at: '2026-12-18T08:00:00',
        },
        {
          id: 502,
          tracker_id: 100,
          activity_type_id: 102,
          activity_type_code: 'custom_play',
          activity_type_name: '놀이',
          started_at: '2026-12-18T09:00:00',
          ended_at: null,
          memo: null,
          details: { place: '야외' },
          created_by: 2,
          created_by_name: '엄마',
          updated_by: 2,
          updated_by_name: '엄마',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-18T09:00:00',
          updated_at: '2026-12-18T09:00:00',
        },
      ]
      setupMockFetch({
        initialRules: [],
        role: 'Editor',
        activityTypes: [...ACTIVITY_TYPES, CUSTOM_PLAY_ACTIVITY],
        entries,
      })

      const user = userEvent.setup()
      render(<App />)

      const settingsView = await openRoutineRulesTab(user)

      // 1. Create 수면(밤잠) rule
      await user.click(await within(settingsView).findByRole('button', { name: '규칙 추가' }))
      let dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })
      await user.type(within(dialog).getByLabelText('규칙 이름'), '밤잠 후 첫 낮잠')
      await user.click(within(within(dialog).getByRole('group', { name: '기준 활동' })).getByRole('checkbox', { name: '수면' }))
      await user.click(within(within(dialog).getByRole('group', { name: '수면 세부 필터' })).getByRole('button', { name: '밤잠' }))
      await user.selectOptions(within(dialog).getByLabelText('기준 시각'), 'end_or_start')
      const minGroup1 = within(dialog).getByRole('group', { name: '최소 경과' })
      await user.clear(within(minGroup1).getByLabelText('시간'))
      await user.type(within(minGroup1).getByLabelText('시간'), '2')
      await user.clear(within(minGroup1).getByLabelText('분'))
      await user.type(within(minGroup1).getByLabelText('분'), '0')
      await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

      // 2. Create custom 놀이(실내) rule, then edit to 놀이(야외)
      await user.click(await within(settingsView).findByRole('button', { name: '규칙 추가' }))
      dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })
      await user.type(within(dialog).getByLabelText('규칙 이름'), '야외 놀이 후 휴식')
      await user.click(within(within(dialog).getByRole('group', { name: '기준 활동' })).getByRole('checkbox', { name: '놀이' }))
      await user.click(within(within(dialog).getByRole('group', { name: '놀이 · 장소 세부 필터' })).getByRole('button', { name: '실내' }))
      const minGroup2 = within(dialog).getByRole('group', { name: '최소 경과' })
      await user.clear(within(minGroup2).getByLabelText('시간'))
      await user.type(within(minGroup2).getByLabelText('시간'), '1')
      await user.clear(within(minGroup2).getByLabelText('분'))
      await user.type(within(minGroup2).getByLabelText('분'), '0')
      await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

      const ruleList = await within(settingsView).findByTestId('routine-rules-list')
      await user.click(within(ruleList).getByRole('button', { name: '야외 놀이 후 휴식 편집' }))
      dialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
      const editPlayGroup = within(dialog).getByRole('group', { name: '놀이 · 장소 세부 필터' })
      await user.click(within(editPlayGroup).getByRole('button', { name: '전체' }))
      await user.click(within(editPlayGroup).getByRole('button', { name: '야외' }))
      await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

      // 3. Switch back to 기록 and verify 일과 가이드 shows both active rules
      const sidebar = screen.getByTestId('desktop-sidebar')
      await user.click(within(sidebar).getByRole('button', { name: '기록' }))

      const guideSection = await screen.findByTestId('routine-guide-section')
      expect(within(guideSection).getByText('밤잠 후 첫 낮잠')).toBeInTheDocument()
      expect(within(guideSection).getByText('야외 놀이 후 휴식')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('prefills (hours, minutes) when editing elapsed_interval rule and handles partial or cleared max_minutes', async () => {
    const initialRules: RoutineRuleItem[] = [
      makeRule({
        id: 21,
        name: '낮잠 깨시',
        source_activity_type_ids: [1],
        anchor: 'end_or_start',
        min_minutes: 185,
        max_minutes: 240,
      }),
    ]
    const { patchCalls } = setupMockFetch({ initialRules, role: 'Editor' })
    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)
    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    await user.click(within(ruleList).getByRole('button', { name: '낮잠 깨시 편집' }))

    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
    const minGroup = within(dialog).getByRole('group', { name: '최소 경과' })
    const maxGroup = within(dialog).getByRole('group', { name: '최대 경과 (선택)' })

    expect(within(minGroup).getByLabelText('시간')).toHaveValue(3)
    expect(within(minGroup).getByLabelText('분')).toHaveValue(5)
    expect(within(maxGroup).getByLabelText('시간')).toHaveValue(4)
    expect(within(maxGroup).getByLabelText('분')).toHaveValue(0)

    // Partial input: clear max minutes only, leaving max hours = 4 -> 240
    await user.clear(within(maxGroup).getByLabelText('분'))
    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(patchCalls).toContainEqual({
        id: 21,
        body: expect.objectContaining({
          min_minutes: 185,
          max_minutes: 240,
        }),
      })
    })

    // Re-open and clear both max fields -> max_minutes: null
    await user.click(within(ruleList).getByRole('button', { name: '낮잠 깨시 편집' }))
    const dialog2 = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
    const maxGroup2 = within(dialog2).getByRole('group', { name: '최대 경과 (선택)' })
    await user.clear(within(maxGroup2).getByLabelText('시간'))
    await user.clear(within(maxGroup2).getByLabelText('분'))
    await user.click(within(dialog2).getByRole('button', { name: '규칙 저장' }))

    await waitFor(() => {
      expect(patchCalls).toContainEqual({
        id: 21,
        body: expect.objectContaining({
          min_minutes: 185,
          max_minutes: null,
        }),
      })
    })
  })

  it('blocks submission and shows Korean error messages for invalid duration inputs', async () => {
    const { postBodies } = setupMockFetch({ initialRules: [], role: 'Editor' })
    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)
    await user.click(await within(settingsView).findByRole('button', { name: '규칙 추가' }))
    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })

    await user.type(within(dialog).getByLabelText('규칙 이름'), '유효성 테스트')
    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '분유' }))

    const minGroup = within(dialog).getByRole('group', { name: '최소 경과' })
    const maxGroup = within(dialog).getByRole('group', { name: '최대 경과 (선택)' })
    const minHoursInput = within(minGroup).getByLabelText('시간')
    const minMinutesInput = within(minGroup).getByLabelText('분')
    const maxHoursInput = within(maxGroup).getByLabelText('시간')
    const maxMinutesInput = within(maxGroup).getByLabelText('분')
    const saveBtn = within(dialog).getByRole('button', { name: '규칙 저장' })

    // 1. 분 >= 60
    await user.clear(minMinutesInput)
    await user.type(minMinutesInput, '60')
    await user.click(saveBtn)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/분은 0~59 사이의 정수/)
    expect(postBodies).toHaveLength(0)

    // 2. 음수 / 비정수
    await user.clear(minMinutesInput)
    await user.type(minMinutesInput, '-1')
    await user.click(saveBtn)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/분은 0~59 사이의 정수/)

    await user.clear(minMinutesInput)
    await user.type(minMinutesInput, '1.5')
    await user.click(saveBtn)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/분은 0~59 사이의 정수/)

    // 3. 최소 경과 합계 0분 / 2881분 (범위 이탈)
    await user.clear(minHoursInput)
    await user.type(minHoursInput, '0')
    await user.clear(minMinutesInput)
    await user.type(minMinutesInput, '0')
    await user.click(saveBtn)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/최소 1분 이상/)

    await user.clear(minHoursInput)
    await user.type(minHoursInput, '48')
    await user.clear(minMinutesInput)
    await user.type(minMinutesInput, '1')
    await user.click(saveBtn)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/48시간\(2880분\) 이하/)

    // 4. 최대 경과 <= 최소 경과
    await user.clear(minHoursInput)
    await user.type(minHoursInput, '3')
    await user.clear(minMinutesInput)
    await user.type(minMinutesInput, '0')
    await user.clear(maxHoursInput)
    await user.type(maxHoursInput, '3')
    await user.clear(maxMinutesInput)
    await user.type(maxMinutesInput, '0')
    await user.click(saveBtn)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/최대 경과 시간은 최소 경과 시간보다 커야/)
    expect(postBodies).toHaveLength(0)
  })

  it('renders Option A reference subtitle in live preview for elapsed_interval and hides it for daily_window', async () => {
    setupMockFetch({ initialRules: [], role: 'Editor' })
    const user = userEvent.setup()
    render(<App />)

    const settingsView = await openRoutineRulesTab(user)
    await user.click(await within(settingsView).findByRole('button', { name: '규칙 추가' }))
    const dialog = await screen.findByRole('dialog', { name: '일과 규칙 추가' })
    const preview = within(dialog).getByTestId('routine-rule-preview')

    // No source activity selected -> prompt
    expect(within(preview).getByText('기준 활동을 선택하면 기준 시각이 표시됩니다')).toBeInTheDocument()

    // Select interval activity (수면, supports_timer: true) with start anchor
    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '수면' }))
    expect(within(preview).getByText('기준: 수면 시작 (예시 10:00)')).toBeInTheDocument()

    // Change anchor to end_or_start
    await user.selectOptions(within(dialog).getByLabelText('기준 시각'), 'end_or_start')
    expect(within(preview).getByText('기준: 수면 종료 (예시 10:00)')).toBeInTheDocument()

    // Switch source activity to point-in-time (분유, supports_timer: false) -> omit 시작/종료
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '수면' }))
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '분유' }))
    expect(within(preview).getByText('기준: 분유 (예시 10:00)')).toBeInTheDocument()

    // Switch to daily_window -> hide reference subtitle
    await user.click(within(dialog).getByRole('radio', { name: '하루 고정 시간대' }))
    expect(within(preview).queryByText(/기준:/)).not.toBeInTheDocument()
    expect(within(preview).queryByText(/기준 활동을 선택하면/)).not.toBeInTheDocument()
  })
})
