import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { EntryItem, RoutineRuleItem } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ACTIVITY_TYPES = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, display_order: 2, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 3, field_schema: null },
  { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, display_order: 4, field_schema: null },
  { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, display_order: 5, field_schema: null },
]

class MockEventSource {
  static instances: MockEventSource[] = []
  url: string
  listeners = new Map<string, Set<(ev: MessageEvent) => void>>()
  closed = false

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(type: string, cb: (ev: MessageEvent) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(cb)
  }

  removeEventListener(type: string, cb: (ev: MessageEvent) => void) {
    this.listeners.get(type)?.delete(cb)
  }

  emit(type: string, data: unknown) {
    const ev = new MessageEvent(type, { data: JSON.stringify(data) })
    for (const cb of this.listeners.get(type) ?? []) {
      cb(ev)
    }
  }

  close() {
    this.closed = true
  }
}

function handleBaseRoutes(url: string, method: string): Response | null {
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
        trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Editor' }],
      },
    ])
  }
  if (url === '/api/trackers/100') {
    return jsonResponse({
      id: 100,
      subject_id: 10,
      category: 'babycare',
      name: '장현 육아',
      my_role: 'Editor',
      subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: ACTIVITY_TYPES,
    })
  }
  if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
    return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
  }
  return null
}

function makeRule(overrides: Partial<RoutineRuleItem> = {}): RoutineRuleItem {
  return {
    id: 1,
    tracker_id: 100,
    name: '권장 식사',
    intent: 'recommended',
    rule_type: 'elapsed_interval',
    source_activity_type_ids: [3],
    target_activity_type_ids: [],
    anchor: 'start',
    min_minutes: 180,
    max_minutes: 240,
    active_window_start: null,
    active_window_end: null,
    daily_start: null,
    daily_end: null,
    message: '수유할 시간이에요',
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
    id: 1,
    tracker_id: 100,
    activity_type_id: 3,
    activity_type_code: 'formula',
    activity_type_name: '분유',
    started_at: '2026-12-18T09:00:00',
    ended_at: null,
    memo: null,
    details: {},
    created_by: 2,
    created_by_name: '엄마',
    updated_by: 2,
    updated_by_name: '엄마',
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-18T09:00:00',
    updated_at: '2026-12-18T09:00:00',
    ...overrides,
  }
}

describe('Routine Guide Option A UI and live evaluation', () => {
  beforeEach(() => {
    localStorage.clear()
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('renders collapsible upcoming summary during calm hours and transitions to active card on 1-minute tick', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T11:59:00'))

    const rules: RoutineRuleItem[] = [makeRule({ min_minutes: 180, max_minutes: 240 })]
    const entries: EntryItem[] = [makeEntry({ started_at: '2026-12-18T09:00:00' })]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(guide).getByText(/권장 식사/)).toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(guide).getByText(/수유할 시간이에요/)).toBeInTheDocument()

    // Advance 1 minute -> 12:00 (180m elapsed) -> transitions from upcoming summary to active card
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })

    await waitFor(() => {
      expect(within(guide).getByText('권장')).toBeInTheDocument()
    })
    expect(within(guide).queryByRole('button', { name: /다음 규칙/i })).not.toBeInTheDocument()
  })

  it('displays restricted > overdue > active badges on quick-action buttons without blocking entry creation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T13:00:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '권장 식사',
        intent: 'recommended',
        source_activity_type_ids: [3],
        target_activity_type_ids: [],
        min_minutes: 180,
        max_minutes: 300,
      }),
      makeRule({
        id: 2,
        name: '낮잠 깨시 초과',
        intent: 'recommended',
        source_activity_type_ids: [1],
        target_activity_type_ids: [1],
        anchor: 'end_or_start',
        min_minutes: 90,
        max_minutes: 120,
      }),
      makeRule({
        id: 3,
        name: '이유식 제한',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [4],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '12:00',
        daily_end: '15:00',
      }),
      makeRule({
        id: 4,
        name: '이유식 권장(겹침)',
        intent: 'recommended',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [4],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '12:00',
        daily_end: '15:00',
      }),
    ]
    const entries: EntryItem[] = [
      makeEntry({ id: 1, activity_type_id: 3, activity_type_code: 'formula', started_at: '2026-12-18T09:30:00' }),
      makeEntry({
        id: 2,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T09:00:00',
        ended_at: '2026-12-18T10:30:00',
      }),
    ]

    let postedBabyFood = false
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      if (url === '/api/trackers/100/entries' && method === 'POST') {
        postedBabyFood = true
        return jsonResponse(
          makeEntry({
            id: 99,
            activity_type_id: 4,
            activity_type_code: 'baby_food',
            activity_type_name: '이유식',
            started_at: '2026-12-18T13:00:00',
          }),
          201,
        )
      }
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const bar = await screen.findByTestId('quick-action-bar')
    const formulaBtn = within(bar).getByRole('button', { name: /분유/ })
    const sleepBtn = within(bar).getByRole('button', { name: /수면/ })
    const babyFoodBtn = within(bar).getByRole('button', { name: /이유식/ })

    await waitFor(() => {
      expect(within(formulaBtn).getByText('권장')).toBeInTheDocument()
      expect(within(sleepBtn).getByText('초과')).toBeInTheDocument()
      expect(within(babyFoodBtn).getByText('제한')).toBeInTheDocument()
    })
    expect(within(babyFoodBtn).queryByText('권장')).not.toBeInTheDocument()
    expect(babyFoodBtn).toBeEnabled()

    await user.click(babyFoodBtn)
    await waitFor(() => {
      expect(postedBabyFood).toBe(true)
    })
  })

  it('suppresses rule highlight during Active Timer and updates immediately on SSE routine_rules_updated', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T12:00:00'))

    let rules: RoutineRuleItem[] = [
      makeRule({
        id: 10,
        name: '낮잠 권장',
        intent: 'recommended',
        source_activity_type_ids: [1],
        target_activity_type_ids: [1],
        anchor: 'end_or_start',
        min_minutes: 60,
        max_minutes: 120,
      }),
    ]
    const entries: EntryItem[] = [
      makeEntry({
        id: 1,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T09:00:00',
        ended_at: '2026-12-18T10:30:00',
      }),
    ]
    const activeTimers: EntryItem[] = [
      makeEntry({
        id: 50,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T11:50:00',
        ended_at: null,
      }),
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse(activeTimers)
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    render(<App />)

    const bar = await screen.findByTestId('quick-action-bar')
    await waitFor(() => {
      expect(MockEventSource.instances.length).toBeGreaterThan(0)
    })

    // Sleep timer is active -> rule 10 is suppressed (no guide section, no badge on 수면 button)
    expect(screen.queryByTestId('routine-guide-section')).not.toBeInTheDocument()
    const sleepBtn = within(bar).getByRole('button', { name: /수면/ })
    expect(within(sleepBtn).queryByText('권장')).not.toBeInTheDocument()

    // SSE pushes a new daily_window restricted rule for formula
    rules = [
      ...rules,
      makeRule({
        id: 11,
        name: '저녁 분유 제한',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [3],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '11:00',
        daily_end: '14:00',
        message: '이유식 직전이에요',
      }),
    ]

    await act(async () => {
      MockEventSource.instances[0]!.emit('routine_rules_updated', { tracker_id: 100, reason: 'created', rule_id: 11 })
    })

    const guide = await screen.findByTestId('routine-guide-section')
    expect(within(guide).getByText('저녁 분유 제한')).toBeInTheDocument()
    expect(within(guide).getByText('제한')).toBeInTheDocument()
    const formulaBtn = within(bar).getByRole('button', { name: /분유/ })
    expect(within(formulaBtn).getByText('제한')).toBeInTheDocument()
  })

  it('shows rule settings shortcut for Owner/Editor, hides for Viewer, and opens 일과 규칙 sub-tab directly', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T12:00:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '권장 식사',
        intent: 'recommended',
        source_activity_type_ids: [3],
        min_minutes: 180,
        max_minutes: 240,
      }),
    ]
    const entries: EntryItem[] = [makeEntry({ started_at: '2026-12-18T08:30:00' })]

    let currentRole: 'Owner' | 'Editor' | 'Viewer' = 'Viewer'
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
            trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: currentRole }],
          },
        ])
      }
      if (url === '/api/trackers/100') {
        return jsonResponse({
          id: 100,
          subject_id: 10,
          category: 'babycare',
          name: '장현 육아',
          my_role: currentRole,
          subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: ACTIVITY_TYPES,
        })
      }
      if (url === '/api/trackers/100/members') return jsonResponse([])
      if (url === '/api/members/directory') return jsonResponse([])
      if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
      }
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    // 1. Viewer: shortcut hidden
    const { unmount } = render(<App />)
    const viewerGuide = await screen.findByTestId('routine-guide-section')
    expect(within(viewerGuide).queryByRole('button', { name: /규칙 설정/ })).not.toBeInTheDocument()
    unmount()

    // 2. Owner: shortcut visible and opens 일과 규칙 sub-tab (not 기본 · 권한)
    currentRole = 'Owner'
    render(<App />)
    const ownerGuide = await screen.findByTestId('routine-guide-section')
    const shortcutBtn = within(ownerGuide).getByRole('button', { name: /규칙 설정/ })
    await user.click(shortcutBtn)

    const settingsView = await screen.findByTestId('tracker-settings-view')
    const routineTab = within(settingsView).getByRole('tab', { name: '일과 규칙' })
    expect(routineTab).toHaveAttribute('aria-selected', 'true')
    expect(within(settingsView).getByText('일과 규칙 관리')).toBeInTheDocument()
  })

  it('announces updates via aria-live="polite" and reflects rule added via modal from shortcut back in main guide', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T19:00:00'))

    const snackType = {
      id: 101,
      tracker_id: 100,
      category: 'babycare',
      code: 'custom_snack',
      name: '간식',
      source_type: 'custom' as const,
      supports_timer: false,
      is_active: true,
      display_order: 6,
      field_schema: [],
    }
    const allTypes = [...ACTIVITY_TYPES, snackType]

    let rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '권장 식사',
        intent: 'recommended',
        source_activity_type_ids: [3],
        min_minutes: 180,
        max_minutes: 240,
      }),
    ]
    const entries: EntryItem[] = [makeEntry({ started_at: '2026-12-18T15:30:00' })]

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
            trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Editor' }],
          },
        ])
      }
      if (url === '/api/trackers/100') {
        return jsonResponse({
          id: 100,
          subject_id: 10,
          category: 'babycare',
          name: '장현 육아',
          my_role: 'Editor',
          subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: allTypes,
        })
      }
      if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
      }
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      if (url === '/api/trackers/100/routine-rules' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as Partial<RoutineRuleItem>
        const created = makeRule({
          ...body,
          id: 2,
          display_order: rules.length,
        })
        rules = [...rules, created]
        return jsonResponse(created, 201)
      }
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const guide = await screen.findByTestId('routine-guide-section')
    expect(guide).toHaveAttribute('aria-live', 'polite')

    // Jump from main guide shortcut -> 일과 규칙 sub-tab
    await user.click(within(guide).getByRole('button', { name: /규칙 설정/ }))
    const settingsView = await screen.findByTestId('tracker-settings-view')

    // Add rule via 규칙 추가 modal (저녁 간식 제한: 18:00~21:00)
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
    await user.click(within(dialog).getByRole('checkbox', { name: '강조할 버튼 따로 지정' }))
    const targetGroup = within(dialog).getByRole('group', { name: '강조할 버튼 활동' })
    await user.click(within(targetGroup).getByRole('checkbox', { name: '간식' }))
    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))
    await waitFor(() => {
      expect(within(settingsView).getByTestId('routine-rule-row-2')).toBeInTheDocument()
    })

    // Return to 기록 tab and verify immediate evaluation & highlight
    await user.click(screen.getAllByRole('button', { name: /^기록$/ })[0]!)
    const updatedGuide = await screen.findByTestId('routine-guide-section')
    expect(within(updatedGuide).getByText('저녁 간식 제한')).toBeInTheDocument()
    const bar = await screen.findByTestId('quick-action-bar')
    const snackBtn = within(bar).getByRole('button', { name: /간식/ })
    expect(within(snackBtn).getByText('제한')).toBeInTheDocument()
  })

  it('switches active sleep guide between 낮잠 깨시 and 밤잠 권장 via SSE entries with sleep_type details', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T17:30:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '낮잠 깨시',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [1],
        source_activity_filters: { '1': { sleep_type: ['밤잠'] } },
        target_activity_type_ids: [],
        anchor: 'end_or_start',
        min_minutes: 120,
        max_minutes: 180,
        active_window_start: '07:00',
        active_window_end: '19:00',
        message: '깨시가 지났어요. 낮잠을 준비해 보세요.',
      }),
      makeRule({
        id: 2,
        name: '밤잠 권장',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [1],
        source_activity_filters: { '1': { sleep_type: ['낮잠'] } },
        target_activity_type_ids: [],
        anchor: 'end_or_start',
        min_minutes: 180,
        max_minutes: 240,
        active_window_start: '16:00',
        active_window_end: '22:00',
        message: '밤잠 들 시간이에요.',
      }),
    ]

    let entries: EntryItem[] = [
      makeEntry({
        id: 10,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T00:00:00',
        ended_at: '2026-12-18T15:00:00',
        details: { sleep_type: '밤잠' },
      }),
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    render(<App />)

    const guide = await screen.findByTestId('routine-guide-section')
    expect(within(guide).getByText('낮잠 깨시')).toBeInTheDocument()
    expect(within(guide).queryByText('밤잠 권장')).not.toBeInTheDocument()

    await waitFor(() => {
      expect(MockEventSource.instances.length).toBeGreaterThan(0)
    })

    // A newer 낮잠 entry arrives -> 낮잠 깨시 becomes inactive, 밤잠 권장 becomes upcoming (16:00 end + 180m = 19:00)
    const napEntry = makeEntry({
      id: 11,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-18T15:10:00',
      ended_at: '2026-12-18T16:00:00',
      details: { sleep_type: '낮잠' },
    })
    entries = [...entries, napEntry]

    const sse = MockEventSource.instances[0]
    act(() => {
      sse?.emit('tracker_updated', { tracker_id: 100 })
    })

    await waitFor(() => {
      expect(within(guide).queryByText('낮잠 깨시')).not.toBeInTheDocument()
    })
    expect(within(guide).getByText(/밤잠 권장/)).toBeInTheDocument()
  })

  it('renders Option A reference subtitles on active, overdue, and restricted cards with local date formatting and omits it for daily_window', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T10:30:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '수유텀 도달',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [3],
        anchor: 'start',
        min_minutes: 180,
        max_minutes: 240,
      }),
      makeRule({
        id: 2,
        name: '낮잠 깨시 초과',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [1],
        anchor: 'end_or_start',
        min_minutes: 90,
        max_minutes: 120,
      }),
      makeRule({
        id: 3,
        name: '장시간 간격 제한',
        intent: 'restricted',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [2],
        anchor: 'start',
        min_minutes: 60,
        max_minutes: 4000,
      }),
      makeRule({
        id: 4,
        name: '오전 간식 제한',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [4],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '09:00',
        daily_end: '11:00',
      }),
    ]

    const entries: EntryItem[] = [
      makeEntry({
        id: 10,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-12-18T07:10:00',
        ended_at: null,
      }),
      makeEntry({
        id: 11,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-17T22:00:00',
        ended_at: '2026-12-17T23:40:00',
      }),
      makeEntry({
        id: 12,
        activity_type_id: 2,
        activity_type_code: 'breastfeeding',
        activity_type_name: '모유수유',
        started_at: '2026-12-16T22:15:00',
        ended_at: '2026-12-16T22:35:00',
      }),
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    render(<App />)

    const activeCard = await screen.findByTestId('routine-guide-card-1')
    expect(within(activeCard).getByText('3시간 20분 경과')).toBeInTheDocument()
    expect(within(activeCard).getByText('기준: 분유 (07:10)')).toBeInTheDocument()

    const overdueCard = screen.getByTestId('routine-guide-card-2')
    expect(within(overdueCard).getByText('10시간 50분 경과')).toBeInTheDocument()
    expect(within(overdueCard).getByText('기준: 수면 종료 (어제 23:40)')).toBeInTheDocument()

    const restrictedCard = screen.getByTestId('routine-guide-card-3')
    expect(within(restrictedCard).getByText('36시간 15분 경과')).toBeInTheDocument()
    expect(within(restrictedCard).getByText('기준: 모유수유 시작 (12/16 22:15)')).toBeInTheDocument()

    const dailyCard = screen.getByTestId('routine-guide-card-4')
    expect(within(dailyCard).getByText('09:00 ~ 11:00')).toBeInTheDocument()
    expect(within(dailyCard).queryByText(/기준:/)).not.toBeInTheDocument()
  })

  it('renders reference subtitle and remaining duration in expanded 다음 규칙 list items', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T10:59:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '권장 식사',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [3],
        anchor: 'start',
        min_minutes: 180,
        max_minutes: 240,
      }),
      makeRule({
        id: 2,
        name: '낮잠 권장',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [1],
        anchor: 'end_or_start',
        min_minutes: 120,
        max_minutes: 150,
        message: '낮잠 잘 시간이에요',
      }),
    ]

    const entries: EntryItem[] = [
      makeEntry({
        id: 10,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-12-18T09:00:00',
        ended_at: null,
      }),
      makeEntry({
        id: 11,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T09:00:00',
        ended_at: '2026-12-18T10:15:00',
      }),
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })
    await user.click(toggle)

    expect(within(guide).getByText('기준: 분유 (09:00) · 1시간 1분 남음')).toBeInTheDocument()
    expect(within(guide).getByText('기준: 수면 종료 (10:15) · 1시간 16분 남음')).toBeInTheDocument()
  })

  it('excludes upcoming rules whose nextAtMs falls outside active_window from 다음 규칙 while showing in-window rules', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T14:30:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '낮잠 권장',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [1],
        anchor: 'end_or_start',
        min_minutes: 185,
        max_minutes: 240,
        active_window_start: '07:00',
        active_window_end: '17:00',
        message: '낮잠 잘 시간이에요',
      }),
      makeRule({
        id: 2,
        name: '권장 식사',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [3],
        anchor: 'start',
        min_minutes: 180,
        max_minutes: 240,
        active_window_start: '07:00',
        active_window_end: '22:00',
        message: '수유할 시간이에요',
      }),
    ]

    const entries: EntryItem[] = [
      makeEntry({
        id: 10,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T13:00:00',
        ended_at: '2026-12-18T14:10:00',
      }),
      makeEntry({
        id: 11,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-12-18T12:00:00',
        ended_at: null,
      }),
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })
    expect(within(guide).getByText(/권장 식사/)).toBeInTheDocument()
    expect(within(guide).queryByText(/낮잠 권장/)).not.toBeInTheDocument()

    await user.click(toggle)
    expect(within(guide).getByText(/수유할 시간이에요/)).toBeInTheDocument()
    expect(within(guide).queryByText(/낮잠 잘 시간이에요/)).not.toBeInTheDocument()
  })

  it('renders 다음 규칙 bar below active cards when upcoming rules exist and omits quick-action badge for upcoming', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T12:10:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '권장 식사',
        intent: 'recommended',
        source_activity_type_ids: [3],
        target_activity_type_ids: [3],
        min_minutes: 180,
        max_minutes: 240,
      }),
      makeRule({
        id: 2,
        name: '식후 간식 제한',
        intent: 'restricted',
        source_activity_type_ids: [3],
        target_activity_type_ids: [4],
        min_minutes: 210,
        max_minutes: 270,
        message: '이유식은 30분 뒤에 주세요',
      }),
    ]
    const entries: EntryItem[] = [makeEntry({ started_at: '2026-12-18T09:00:00' })]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    render(<App />)

    const guide = await screen.findByTestId('routine-guide-section')
    const activeCard = within(guide).getByTestId('routine-guide-card-1')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })

    expect(activeCard).toBeInTheDocument()
    expect(toggle).toBeInTheDocument()
    expect(activeCard.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(guide).getByText(/식후 간식 제한/)).toBeInTheDocument()

    // Quick action button for target 4 (이유식) should NOT have a restricted/overdue/active badge while upcoming
    const babyFoodBtn = screen.getByRole('button', { name: /이유식/ })
    expect(within(babyFoodBtn).queryByText('제한')).not.toBeInTheDocument()
    expect(within(babyFoodBtn).queryByText('권장')).not.toBeInTheDocument()
    expect(within(babyFoodBtn).queryByText('초과')).not.toBeInTheDocument()
  })

  it('renders 권장/제한 intent badges in both collapsed 다음 규칙 bar and expanded list items', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T10:00:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '식후 간식 제한',
        intent: 'restricted',
        source_activity_type_ids: [3],
        target_activity_type_ids: [4],
        min_minutes: 90,
        max_minutes: 150,
        message: '10시 30분부터 간식 제한',
      }),
      makeRule({
        id: 2,
        name: '다음 수유',
        intent: 'recommended',
        source_activity_type_ids: [3],
        target_activity_type_ids: [3],
        min_minutes: 180,
        max_minutes: 240,
        message: '수유할 시간이에요',
      }),
    ]
    const entries: EntryItem[] = [makeEntry({ started_at: '2026-12-18T09:00:00' })]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })
    expect(within(toggle).getByText('제한')).toBeInTheDocument()
    expect(within(toggle).getByText('식후 간식 제한')).toBeInTheDocument()

    await user.click(toggle)
    const list = within(guide).getByRole('list')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(within(items[0]!).getByText('제한')).toBeInTheDocument()
    expect(within(items[0]!).getByText('식후 간식 제한')).toBeInTheDocument()
    expect(within(items[1]!).getByText('권장')).toBeInTheDocument()
    expect(within(items[1]!).getByText('다음 수유')).toBeInTheDocument()
  })

  it('formats tomorrow and multi-day nextAtMs and renders daily_window subtitle in 다음 규칙', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T18:30:00'))

    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '밤잠 권장',
        intent: 'recommended',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [1],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '20:00',
        daily_end: '05:00',
        message: '밤잠 재울 시간이에요',
      }),
      makeRule({
        id: 2,
        name: '오전 간식 제한',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [4],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '10:00',
        daily_end: '11:30',
        message: '점심 전 간식 제한',
      }),
      makeRule({
        id: 3,
        name: '비타민D 권장',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [3],
        target_activity_type_ids: [3],
        anchor: 'start',
        min_minutes: 4320,
        max_minutes: null,
        message: null,
      }),
    ]
    const entries: EntryItem[] = [
      makeEntry({
        id: 1,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-12-18T09:00:00',
      }),
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleBaseRoutes(url, method)
      if (base) return base
      if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
      if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
      if (url === '/api/trackers/100/routine-rules' && method === 'GET') return jsonResponse(rules)
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })
    expect(within(toggle).getByText('권장')).toBeInTheDocument()
    expect(within(toggle).getByText('밤잠 권장')).toBeInTheDocument()
    expect(within(toggle).getByText('20:00 예정')).toBeInTheDocument()

    await user.click(toggle)
    const list = within(guide).getByRole('list')
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)

    // 1. Today daily_window
    expect(within(items[0]!).getByText('20:00 예정')).toBeInTheDocument()
    expect(within(items[0]!).getByText('매일 20:00 ~ 05:00 · 1시간 30분 남음')).toBeInTheDocument()

    // 2. Tomorrow daily_window
    expect(within(items[1]!).getByText('내일 10:00 예정')).toBeInTheDocument()
    expect(within(items[1]!).getByText('매일 10:00 ~ 11:30 · 15시간 30분 남음')).toBeInTheDocument()

    // 3. Multi-day (3 days later: 12/21) elapsed_interval
    expect(within(items[2]!).getByText('12/21 09:00 예정')).toBeInTheDocument()
    expect(within(items[2]!).getByText(/기준: 분유 \(09:00\) · /)).toBeInTheDocument()
  })
})
