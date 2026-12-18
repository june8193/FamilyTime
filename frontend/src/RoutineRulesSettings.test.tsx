import { render, screen, waitFor, within } from '@testing-library/react'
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
}

function setupMockFetch({ initialRules = [], role = 'Editor' }: MockOptions = {}) {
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
        activity_types: ACTIVITY_TYPES,
      })
    }
    if (url === '/api/trackers/100/members') return jsonResponse([])
    if (url === '/api/members/directory') return jsonResponse([])
    if (url.startsWith('/api/trackers/100/activity-types')) return jsonResponse(ACTIVITY_TYPES)
    if (url.startsWith('/api/trackers/100/presets')) return jsonResponse([])
    if (url === '/api/trackers/100/entries') return jsonResponse([])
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

  it('toggles ON/OFF, reorders with up/down buttons, and deletes rules via API', async () => {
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

    // 1. Toggle ON/OFF
    const toggleBtn = within(ruleList).getByRole('switch', { name: '권장 식사 활성화' })
    expect(toggleBtn).toHaveAttribute('aria-checked', 'true')
    await user.click(toggleBtn)

    await waitFor(() => {
      expect(patchCalls).toContainEqual({ id: 1, body: { is_enabled: false } })
    })
    expect(toggleBtn).toHaveAttribute('aria-checked', 'false')

    // 2. Reorder down on first item
    await user.click(within(ruleList).getByRole('button', { name: '권장 식사 아래로 이동' }))
    await waitFor(() => {
      expect(reorderBodies).toContainEqual({ rule_ids: [2, 1] })
    })
    const rowsAfterReorder = within(ruleList).getAllByRole('listitem')
    expect(rowsAfterReorder[0]).toHaveTextContent('밤잠 권장')
    expect(rowsAfterReorder[1]).toHaveTextContent('권장 식사')

    // 3. Delete rule 2
    await user.click(within(ruleList).getByRole('button', { name: '밤잠 권장 삭제' }))
    await waitFor(() => {
      expect(deleteIds).toContain(2)
    })
    expect(within(ruleList).queryByText('밤잠 권장')).not.toBeInTheDocument()
    expect(within(ruleList).getByText('권장 식사')).toBeInTheDocument()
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
    expect(within(dialog).queryByLabelText('최소 경과 (분)')).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('시작 시각')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('종료 시각')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('radio', { name: '경과 시간 기반' }))
    const minInput = within(dialog).getByLabelText('최소 경과 (분)')
    await user.clear(minInput)
    await user.type(minInput, '120')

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
      min_minutes: 120,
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
})
