import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type {
  ActivityTypeItem,
  EntryItem,
  MemberProfile,
  RoutineRuleItem,
  TrackerDetail,
  TrackerRole,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, display_order: 2, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 3, field_schema: null },
  { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, display_order: 4, field_schema: null },
  { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, display_order: 5, field_schema: null },
]

function renderGuide(options: {
  rules?: RoutineRuleItem[]
  entries?: EntryItem[]
  role?: TrackerRole
  activityTypes?: ActivityTypeItem[]
  category?: TrackerDetail['category']
} = {}) {
  const role = options.role ?? 'Editor'
  const category = options.category ?? 'babycare'
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      category,
      name: category === 'general' ? '일상 기록' : '장현 육아',
      birth_date: category === 'babycare' ? '2026-06-15' : null,
      my_role: role,
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: options.activityTypes ?? ACTIVITY_TYPES,
    },
  ]
  const transport = createInMemoryTrackerTransport({
    trackers,
    entries: options.entries ?? [],
    routineRules: options.rules ?? [],
  })
  const result = render(
    <TrackerShell
      member={MEMBER}
      isAdminRoute={false}
      onLogout={vi.fn(async () => {})}
      transport={transport}
    />,
  )
  return { transport, ...result }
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
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('renders collapsible upcoming summary during calm hours and transitions to active card on 1-minute tick', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T11:59:00'))

    const rules: RoutineRuleItem[] = [makeRule({ min_minutes: 180, max_minutes: 240 })]
    const entries: EntryItem[] = [makeEntry({ started_at: '2026-12-18T09:00:00' })]

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ rules, entries })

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

    const { transport } = renderGuide({ rules, entries })
    const createEntrySpy = vi.spyOn(transport, 'createEntry')

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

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
    const confirmDialog = await screen.findByRole('dialog', { name: /이유식 제한 규칙 확인/i })
    await user.click(within(confirmDialog).getByRole('button', { name: '그래도 기록하기' }))
    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(1)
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

    const { transport } = renderGuide({
      rules,
      entries: [...entries, ...activeTimers],
    })
    const subscribeSpy = vi.spyOn(transport, 'subscribeTrackerEvents')

    const bar = await screen.findByTestId('quick-action-bar')
    expect(subscribeSpy).toBeDefined()

    // Sleep timer is active -> rule 10 is suppressed (no card, no upcoming bar, no badge on 수면 button)
    expect(screen.queryByTestId('routine-guide-card-10')).not.toBeInTheDocument()
    expect(screen.queryByText('낮잠 권장')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /다음 규칙/i })).not.toBeInTheDocument()
    const sleepBtn = within(bar).getByRole('button', { name: /수면/ })
    expect(within(sleepBtn).queryByText('권장')).not.toBeInTheDocument()

    // SSE pushes a new daily_window restricted rule for formula
    await transport.createRoutineRule(100, {
      name: '저녁 분유 제한',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [3],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: null,
      active_window_end: null,
      daily_start: '11:00',
      daily_end: '14:00',
      message: '이유식 직전이에요',
      is_enabled: true,
    })

    await act(async () => {
      transport.emitEvent(100, 'routine_rules_updated')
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

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })

    // 1. Viewer: shortcut hidden
    const { unmount } = renderGuide({ rules, entries, role: 'Viewer' })
    const viewerGuide = await screen.findByTestId('routine-guide-section')
    expect(within(viewerGuide).queryByRole('button', { name: /규칙 설정/ })).not.toBeInTheDocument()
    unmount()

    // 2. Owner: shortcut visible and opens 일과 규칙 sub-tab (not 기본 · 권한)
    stubMemberDirectoryFetch()
    renderGuide({ rules, entries, role: 'Owner' })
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

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ rules, entries, activityTypes: allTypes })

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
    await user.click(within(dialog).getByRole('checkbox', { name: '대상 활동 따로 지정' }))
    const targetGroup = within(dialog).getByRole('group', { name: '대상 활동' })
    await user.click(within(targetGroup).getByRole('checkbox', { name: '간식' }))
    await user.click(within(dialog).getByRole('button', { name: '규칙 저장' }))
    await waitFor(() => {
      expect(within(settingsView).getByText('저녁 간식 제한')).toBeInTheDocument()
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

    const { transport } = renderGuide({ rules, entries })

    const guide = await screen.findByTestId('routine-guide-section')
    expect(within(guide).getByText('낮잠 깨시')).toBeInTheDocument()
    expect(within(guide).queryByText('밤잠 권장')).not.toBeInTheDocument()

    // A newer 낮잠 entry arrives -> 낮잠 깨시 becomes inactive, 밤잠 권장 becomes upcoming (16:00 end + 180m = 19:00)
    await transport.createEntry(100, {
      activity_type_id: 1,
      started_at: '2026-12-18T15:10:00',
      ended_at: '2026-12-18T16:00:00',
      memo: null,
      details: { sleep_type: '낮잠' },
    })

    act(() => {
      transport.emitEvent(100, 'tracker_updated')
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

    renderGuide({ rules, entries })

    const activeCard = await screen.findByTestId('routine-guide-card-1')
    expect(within(activeCard).getByText('10:10 ~ 11:10')).toBeInTheDocument()
    expect(within(activeCard).getByText('기준: 분유 (07:10) · 3시간~4시간 후')).toBeInTheDocument()

    const overdueCard = screen.getByTestId('routine-guide-card-2')
    expect(within(overdueCard).getByText('01:10 ~ 01:40')).toBeInTheDocument()
    expect(within(overdueCard).getByText('기준: 수면 종료 (어제 23:40) · 1시간 30분~2시간 후')).toBeInTheDocument()

    const restrictedCard = screen.getByTestId('routine-guide-card-3')
    expect(within(restrictedCard).getByText('12/16 23:15 ~ 내일 16:55')).toBeInTheDocument()
    expect(within(restrictedCard).getByText('기준: 모유수유 시작 (12/16 22:15) · 1시간~66시간 40분 후')).toBeInTheDocument()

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

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ rules, entries })

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })
    await user.click(toggle)
    const list = within(guide).getByRole('list')

    expect(within(list).getByText('12:00 ~ 13:00 예정')).toBeInTheDocument()
    expect(within(list).getByText('기준: 분유 (09:00) · 3시간~4시간 후 · 1시간 1분 남음')).toBeInTheDocument()
    expect(within(list).getByText('12:15 ~ 12:45 예정')).toBeInTheDocument()
    expect(within(list).getByText('기준: 수면 종료 (10:15) · 2시간~2시간 30분 후 · 1시간 16분 남음')).toBeInTheDocument()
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

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ rules, entries })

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

    renderGuide({ rules, entries })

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

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ rules, entries })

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

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ rules, entries })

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
    expect(within(items[2]!).getByText('기준: 분유 (09:00) · 72시간 이후 · 62시간 30분 남음')).toBeInTheDocument()
  })

  it('evaluates count_interval live progress, triggered/overdue card, quick-action badge, and reset on target entry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T19:00:00'))

    const activityTypesWithBath: ActivityTypeItem[] = [
      ...ACTIVITY_TYPES,
      {
        id: 6,
        tracker_id: null,
        category: 'babycare',
        code: 'bath',
        name: '목욕',
        source_type: 'built-in',
        supports_timer: false,
        display_order: 6,
        field_schema: null,
      },
    ]

    const countRule = makeRule({
      id: 20,
      name: '거품목욕 주기',
      intent: 'recommended',
      rule_type: 'count_interval',
      source_activity_type_ids: [6],
      source_activity_filters: { '6': { bath_type: ['물목욕'] } },
      target_activity_type_ids: [6],
      target_activity_filters: { '6': { bath_type: ['거품목욕'] } },
      target_count: 3,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      message: '거품목욕 할 날이에요',
    })

    const entries: EntryItem[] = [
      makeEntry({
        id: 1,
        activity_type_id: 6,
        activity_type_code: 'bath',
        activity_type_name: '목욕',
        started_at: '2026-12-16T19:00:00',
        details: { bath_type: '물목욕' },
      }),
      makeEntry({
        id: 2,
        activity_type_id: 6,
        activity_type_code: 'bath',
        activity_type_name: '목욕',
        started_at: '2026-12-17T19:00:00',
        details: { bath_type: '물목욕' },
      }),
    ]

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { transport } = renderGuide({
      rules: [countRule],
      entries,
      activityTypes: activityTypesWithBath,
    })

    const guide = await screen.findByTestId('routine-guide-section')
    expect(within(guide).getByText('2/3회 · 1회 남음')).toBeInTheDocument()

    // 1-tap bath quick action logs 물목욕 -> reaches 3/3 (active)
    const quickBar = screen.getByTestId('quick-action-bar')
    const bathBtn = within(quickBar).getByRole('button', { name: /목욕/ })
    await user.click(bathBtn)

    await waitFor(() => {
      const card = screen.getByTestId('routine-guide-card-20')
      expect(within(card).getByText('권장')).toBeInTheDocument()
      expect(within(card).getByText('3/3회')).toBeInTheDocument()
      expect(within(bathBtn).getByText('권장')).toBeInTheDocument()
    })

    // Another 물목욕 -> exceeds target (4/3, overdue)
    await user.click(bathBtn)
    await waitFor(() => {
      const card = screen.getByTestId('routine-guide-card-20')
      expect(within(card).getByText('초과')).toBeInTheDocument()
      expect(within(card).getByText('4/3회 (1회 초과)')).toBeInTheDocument()
      expect(within(bathBtn).getByText('초과')).toBeInTheDocument()
    })

    // Logging 거품목욕 resets count to 0 -> card & badge clear, upcoming shows 0/3회 · 3회 남음
    await act(async () => {
      await transport.createEntry(100, {
        activity_type_id: 6,
        started_at: '2026-12-18T19:10:00',
        ended_at: null,
        memo: null,
        details: { bath_type: '거품목욕' },
      })
      transport.emitEvent(100, 'tracker_updated')
    })

    await waitFor(() => {
      expect(screen.queryByTestId('routine-guide-card-20')).not.toBeInTheDocument()
      expect(within(guide).getByText('0/3회 · 3회 남음')).toBeInTheDocument()
      expect(within(bathBtn).queryByText('초과')).not.toBeInTheDocument()
    })
  })

  it('renders consecutive_days upcoming progress in 다음 규칙, merges paginated-out history, and shows 제한 card & badge at midnight', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T10:00:00'))

    const ointmentType: ActivityTypeItem = {
      id: 10,
      tracker_id: null,
      category: 'babycare',
      code: 'custom_ointment',
      name: '연고',
      source_type: 'custom',
      supports_timer: false,
      display_order: 6,
      field_schema: [
        { key: 'kind', label: '종류', type: 'select', required: false, options: ['스테로이드', '보습제'] },
      ],
    }
    const consecutiveRule = makeRule({
      id: 30,
      name: '스테로이드 연고',
      intent: 'restricted',
      rule_type: 'consecutive_days',
      source_activity_type_ids: [10],
      source_activity_filters: { '10': { kind: ['스테로이드'] } },
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      max_consecutive_days: 3,
      rest_days: 2,
      message: '2일 휴약이 필요해요',
    })

    // 55 recent filler entries push the 2 older 연고 entries outside page 1 (limit 50)
    const fillerEntries = Array.from({ length: 55 }, (_, idx) =>
      makeEntry({
        id: 100 + idx,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: new Date(new Date('2026-12-18T09:50:00').getTime() - idx * 60_000).toISOString(),
      }),
    )
    const olderOintmentEntries = [
      makeEntry({
        id: 1,
        activity_type_id: 10,
        activity_type_code: 'custom_ointment',
        activity_type_name: '연고',
        started_at: '2026-12-16T09:00:00',
        details: { kind: '스테로이드' },
      }),
      makeEntry({
        id: 2,
        activity_type_id: 10,
        activity_type_code: 'custom_ointment',
        activity_type_name: '연고',
        started_at: '2026-12-17T09:00:00',
        details: { kind: '스테로이드' },
      }),
    ]

    const { transport } = renderGuide({
      rules: [consecutiveRule],
      entries: [...olderOintmentEntries, ...fillerEntries],
      activityTypes: [...ACTIVITY_TYPES, ointmentType],
    })

    const guide = await screen.findByTestId('routine-guide-section')
    const quickBar = screen.getByTestId('quick-action-bar')
    const ointmentBtn = within(quickBar).getByRole('button', { name: /연고/ })

    // Day 2 complete, not yet used today -> upcoming in 다음 규칙, no 제한 card or badge
    expect(within(guide).getByText('2/3일차 · 오늘 사용하면 3일차')).toBeInTheDocument()
    expect(screen.queryByTestId('routine-guide-card-30')).not.toBeInTheDocument()
    expect(within(ointmentBtn).queryByText('제한')).not.toBeInTheDocument()

    // Log 3rd consecutive day today -> 3/3일차 · 내일부터 2일 휴약 예정 (still upcoming)
    await act(async () => {
      await transport.createEntry(100, {
        activity_type_id: 10,
        started_at: '2026-12-18T09:55:00',
        ended_at: null,
        memo: null,
        details: { kind: '스테로이드' },
      })
      transport.emitEvent(100, 'tracker_updated')
      vi.advanceTimersByTime(100)
    })

    await waitFor(() => {
      expect(within(guide).getByText('3/3일차 · 내일부터 2일 휴약 예정')).toBeInTheDocument()
      expect(screen.queryByTestId('routine-guide-card-30')).not.toBeInTheDocument()
      expect(within(ointmentBtn).queryByText('제한')).not.toBeInTheDocument()
    })

    // Advance past midnight to 2026-12-19T00:00:00 -> restricted card + quick action 제한 badge
    await act(async () => {
      vi.setSystemTime(new Date('2026-12-19T00:00:00'))
      vi.advanceTimersByTime(60_000)
    })

    await waitFor(() => {
      const card = screen.getByTestId('routine-guide-card-30')
      expect(within(card).getByText('제한')).toBeInTheDocument()
      expect(within(card).getByText('휴약 1/2일차 · 12/21부터 사용 가능')).toBeInTheDocument()
      expect(within(ointmentBtn).getByText('제한')).toBeInTheDocument()
    })
  })

  it('supports one-tap daily_goal activation, live progress & 완료 badge transition, 오늘 해제, and local midnight reset', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    stubMemberDirectoryFetch()

    const strengthType: ActivityTypeItem = {
      id: 301,
      tracker_id: null,
      category: 'workout',
      code: 'strength',
      name: '근력 운동',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 1,
      field_schema: null,
    }
    const dailyGoalRule = makeRule({
      id: 40,
      name: '푸시업 GTG',
      intent: 'recommended',
      rule_type: 'daily_goal',
      source_activity_type_ids: [301],
      source_activity_filters: { '301': { exercise_name: ['Push Up'] } },
      target_activity_type_ids: [],
      target_count: 4,
      target_unit: 'sets',
      activated_date: null,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      message: '15회씩 가볍게',
    })

    const { transport } = renderGuide({
      rules: [dailyGoalRule],
      entries: [],
      activityTypes: [strengthType],
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const guide = await screen.findByTestId('routine-guide-section')
    const quickBar = screen.getByTestId('quick-action-bar')
    const strengthBtn = within(quickBar).getByRole('button', { name: /근력 운동/ })

    // Standby chip is shown, no active card yet
    const chip = within(guide).getByRole('button', { name: '+ 푸시업 GTG' })
    expect(screen.queryByTestId('routine-guide-card-40')).not.toBeInTheDocument()
    expect(within(strengthBtn).queryByText('권장')).not.toBeInTheDocument()

    // One-tap activation
    await user.click(chip)

    await waitFor(() => {
      const card = screen.getByTestId('routine-guide-card-40')
      expect(within(card).getByText('권장')).toBeInTheDocument()
      expect(within(card).getByText('0 / 4세트 · 4세트 남음')).toBeInTheDocument()
      expect(within(strengthBtn).getByText('권장')).toBeInTheDocument()
      expect(within(guide).queryByRole('button', { name: '+ 푸시업 GTG' })).not.toBeInTheDocument()
    })

    // Log 2 sets of Push Up -> 2 / 4세트 · 2세트 남음
    await act(async () => {
      await transport.createEntry(100, {
        activity_type_id: 301,
        started_at: new Date(2026, 11, 20, 10, 30, 0).toISOString(),
        ended_at: null,
        memo: null,
        details: { exercise_name: 'push up', sets: [{ reps: 15 }, { reps: 15 }] },
      })
      transport.emitEvent(100, 'tracker_updated')
      vi.advanceTimersByTime(100)
    })

    await waitFor(() => {
      const card = screen.getByTestId('routine-guide-card-40')
      expect(within(card).getByText('2 / 4세트 · 2세트 남음')).toBeInTheDocument()
      expect(within(card).getByText('권장')).toBeInTheDocument()
    })

    // Log 2 more sets -> 4 / 4세트 완료 + 완료 badge on both card and quick action button
    await act(async () => {
      await transport.createEntry(100, {
        activity_type_id: 301,
        started_at: new Date(2026, 11, 20, 12, 0, 0).toISOString(),
        ended_at: null,
        memo: null,
        details: { exercise_name: 'Push Up', sets: [{ reps: 15 }, { reps: 15 }] },
      })
      transport.emitEvent(100, 'tracker_updated')
      vi.advanceTimersByTime(100)
    })

    await waitFor(() => {
      const card = screen.getByTestId('routine-guide-card-40')
      expect(within(card).getByText('완료')).toBeInTheDocument()
      expect(within(card).getByText('4 / 4세트 완료')).toBeInTheDocument()
      expect(within(strengthBtn).getByText('완료')).toBeInTheDocument()
      expect(within(strengthBtn).queryByText('권장')).not.toBeInTheDocument()
    })

    // Click 오늘 해제 -> returns to standby chip
    await user.click(within(screen.getByTestId('routine-guide-card-40')).getByRole('button', { name: '오늘 해제' }))

    await waitFor(() => {
      expect(screen.queryByTestId('routine-guide-card-40')).not.toBeInTheDocument()
      expect(within(guide).getByRole('button', { name: '+ 푸시업 GTG' })).toBeInTheDocument()
      expect(within(strengthBtn).queryByText('완료')).not.toBeInTheDocument()
    })

    // Re-activate and then advance past local midnight -> auto-resets to standby
    await user.click(within(guide).getByRole('button', { name: '+ 푸시업 GTG' }))
    await waitFor(() => {
      expect(screen.getByTestId('routine-guide-card-40')).toBeInTheDocument()
    })

    await act(async () => {
      vi.setSystemTime(new Date(2026, 11, 21, 0, 1, 0))
      vi.advanceTimersByTime(60_000)
    })

    await waitFor(() => {
      expect(screen.queryByTestId('routine-guide-card-40')).not.toBeInTheDocument()
      expect(within(guide).getByRole('button', { name: '+ 푸시업 GTG' })).toBeInTheDocument()
    })
  })

  it('hides daily_goal activation chips and 오늘 해제 for Viewer while showing active/completed card and badge read-only', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))
    stubMemberDirectoryFetch()

    const strengthType: ActivityTypeItem = {
      id: 301,
      tracker_id: null,
      category: 'workout',
      code: 'strength',
      name: '근력 운동',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 1,
      field_schema: null,
    }
    const activeGoal = makeRule({
      id: 41,
      name: '푸시업 GTG',
      intent: 'recommended',
      rule_type: 'daily_goal',
      source_activity_type_ids: [301],
      target_activity_type_ids: [],
      target_count: 2,
      target_unit: 'entries',
      activated_date: '2026-12-20',
      anchor: null,
      min_minutes: null,
      max_minutes: null,
    })
    const standbyGoal = makeRule({
      id: 42,
      name: '풀업 훈련',
      intent: 'recommended',
      rule_type: 'daily_goal',
      source_activity_type_ids: [301],
      target_activity_type_ids: [],
      target_count: 5,
      target_unit: 'sets',
      activated_date: null,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
    })

    renderGuide({
      role: 'Viewer',
      rules: [activeGoal, standbyGoal],
      entries: [
        makeEntry({
          id: 1,
          activity_type_id: 301,
          activity_type_name: '근력 운동',
          started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
        }),
        makeEntry({
          id: 2,
          activity_type_id: 301,
          activity_type_name: '근력 운동',
          started_at: new Date(2026, 11, 20, 9, 30, 0).toISOString(),
        }),
      ],
      activityTypes: [strengthType],
    })

    const card = await screen.findByTestId('routine-guide-card-41')
    expect(within(card).getByText('완료')).toBeInTheDocument()
    expect(within(card).getByText('2 / 2건 완료')).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: '오늘 해제' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ 풀업 훈련' })).not.toBeInTheDocument()

    const quickBar = screen.getByTestId('quick-action-bar')
    const strengthBtn = within(quickBar).getByRole('button', { name: /근력 운동/ })
    expect(within(strengthBtn).getByText('완료')).toBeInTheDocument()
  })
})

describe('One-time rule dismissal, restore, and waiting-window display', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('allows Editor to dismiss a triggered restricted rule (suppressing card, badge, and confirm modal) and restore it from the collapsed area', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T14:00:00'))

    const restrictedRule = makeRule({
      id: 101,
      name: '오후 간식 제한',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [4],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '13:00',
      daily_end: '16:00',
      message: '이유식은 오후 4시 이후에 주세요',
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { transport } = renderGuide({ role: 'Editor', rules: [restrictedRule], entries: [] })
    const dismissSpy = vi.spyOn(transport, 'dismissRoutineRule')
    const restoreSpy = vi.spyOn(transport, 'restoreRoutineRule')
    const createEntrySpy = vi.spyOn(transport, 'createEntry')

    const card = await screen.findByTestId('routine-guide-card-101')
    expect(within(card).getByText('오후 간식 제한')).toBeInTheDocument()
    const quickBar = screen.getByTestId('quick-action-bar')
    expect(within(within(quickBar).getByRole('button', { name: /이유식/ })).getByText('제한')).toBeInTheDocument()

    // Dismiss the rule once
    await user.click(within(card).getByRole('button', { name: '1회 해제' }))
    await waitFor(() => {
      expect(dismissSpy).toHaveBeenCalledWith(100, 101)
    })

    // Card and quick-action badge are suppressed
    await waitFor(() => {
      expect(screen.queryByTestId('routine-guide-card-101')).not.toBeInTheDocument()
    })
    expect(
      within(within(quickBar).getByRole('button', { name: /이유식/ })).queryByText('제한'),
    ).not.toBeInTheDocument()

    // Clicking 이유식 creates an entry immediately without restricted confirm modal
    await user.click(within(quickBar).getByRole('button', { name: /이유식/ }))
    expect(screen.queryByRole('dialog', { name: /이유식 제한 규칙 확인/i })).not.toBeInTheDocument()
    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(1)
    })

    // Collapsed footer remains visible with dismissed count and restores the rule
    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /해제/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)

    expect(within(guide).getByText('이번 회차 해제됨')).toBeInTheDocument()
    expect(within(guide).getByText('오후 간식 제한')).toBeInTheDocument()

    await user.click(within(guide).getByRole('button', { name: '복원' }))
    await waitFor(() => {
      expect(restoreSpy).toHaveBeenCalledWith(100, 101)
    })

    // Card, badge, and restricted confirm modal are restored
    expect(await screen.findByTestId('routine-guide-card-101')).toBeInTheDocument()
    expect(within(within(quickBar).getByRole('button', { name: /이유식/ })).getByText('제한')).toBeInTheDocument()
    await user.click(within(quickBar).getByRole('button', { name: /이유식/ }))
    expect(await screen.findByRole('dialog', { name: /이유식 제한 규칙 확인/i })).toBeInTheDocument()
  })

  it('hides dismiss and restore buttons from Viewer role', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T14:00:00'))

    const activeRule = makeRule({
      id: 102,
      name: '수유 시간',
      intent: 'recommended',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [3],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '13:00',
      daily_end: '16:00',
    })
    const dismissedRule = makeRule({
      id: 103,
      name: '해제된 낮잠 제한',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [1],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '13:00',
      daily_end: '16:00',
      dismissed_at: new Date('2026-12-20T13:15:00').toISOString(),
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ role: 'Viewer', rules: [activeRule, dismissedRule], entries: [] })

    const card = await screen.findByTestId('routine-guide-card-102')
    expect(within(card).queryByRole('button', { name: '1회 해제' })).not.toBeInTheDocument()

    const guide = screen.getByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /해제/i })
    await user.click(toggle)
    expect(within(guide).getByText('해제된 낮잠 제한')).toBeInTheDocument()
    expect(within(guide).queryByRole('button', { name: '복원' })).not.toBeInTheDocument()
  })

  it('auto-returns elapsed_interval on new source Entry and count_interval on reset Entry', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T14:00:00'))

    const elapsedRule = makeRule({
      id: 201,
      name: '분유 간격',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [3],
      target_activity_type_ids: [],
      anchor: 'start',
      min_minutes: 60,
      max_minutes: 120,
      dismissed_at: new Date('2026-12-20T13:00:00').toISOString(),
    })
    const countRule = makeRule({
      id: 202,
      name: '기저귀 카운트',
      intent: 'recommended',
      rule_type: 'count_interval',
      source_activity_type_ids: [5],
      target_activity_type_ids: [4],
      target_count: 2,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      dismissed_at: new Date('2026-12-20T13:00:00').toISOString(),
    })

    const initialEntries: EntryItem[] = [
      makeEntry({ id: 1, activity_type_id: 3, activity_type_code: 'formula', activity_type_name: '분유', started_at: new Date('2026-12-20T12:00:00').toISOString() }),
      makeEntry({ id: 2, activity_type_id: 5, activity_type_code: 'diaper', activity_type_name: '기저귀', started_at: new Date('2026-12-20T10:00:00').toISOString() }),
      makeEntry({ id: 3, activity_type_id: 5, activity_type_code: 'diaper', activity_type_name: '기저귀', started_at: new Date('2026-12-20T11:00:00').toISOString() }),
    ]

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { transport } = renderGuide({ role: 'Editor', rules: [elapsedRule, countRule], entries: initialEntries })

    // Both start dismissed
    const guide = await screen.findByTestId('routine-guide-section')
    expect(screen.queryByTestId('routine-guide-card-201')).not.toBeInTheDocument()
    expect(screen.queryByTestId('routine-guide-card-202')).not.toBeInTheDocument()
    await user.click(within(guide).getByRole('button', { name: /해제 2/i }))
    expect(within(guide).getByText('분유 간격')).toBeInTheDocument()
    expect(within(guide).getByText('기저귀 카운트')).toBeInTheDocument()

    // Adding a source Entry for count_interval (no reset Entry) keeps it dismissed
    await transport.createEntry(100, {
      activity_type_id: 5,
      started_at: new Date('2026-12-20T13:30:00').toISOString(),
      ended_at: null,
      memo: null,
      details: {},
    })
    await act(async () => {
      transport.emitEvent(100, 'tracker_updated')
    })
    expect(await within(guide).findByText('기저귀 카운트')).toBeInTheDocument()

    // Adding a new source Entry for elapsed_interval auto-returns it (upcoming at 14:30)
    await transport.createEntry(100, {
      activity_type_id: 3,
      started_at: new Date('2026-12-20T13:30:00').toISOString(),
      ended_at: null,
      memo: null,
      details: {},
    })
    await act(async () => {
      transport.emitEvent(100, 'tracker_updated')
    })
    await waitFor(() => {
      expect(within(guide).getByRole('button', { name: /다음 규칙/i })).toBeInTheDocument()
      expect(within(guide).getByRole('button', { name: /해제 1/i })).toBeInTheDocument()
    })

    // Adding a target/reset Entry for count_interval auto-returns it (moves to upcoming)
    await transport.createEntry(100, {
      activity_type_id: 4,
      started_at: new Date('2026-12-20T13:45:00').toISOString(),
      ended_at: null,
      memo: null,
      details: {},
    })
    await act(async () => {
      transport.emitEvent(100, 'tracker_updated')
    })
    await waitFor(() => {
      expect(within(guide).queryByText('이번 회차 해제됨')).not.toBeInTheDocument()
    })
  })

  it('auto-returns overnight daily_window on next window and consecutive_days on next local day', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T22:00:00'))

    const overnightRule = makeRule({
      id: 301,
      name: '야간 간식 금지',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [4],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '21:00',
      daily_end: '06:00',
      dismissed_at: new Date('2026-12-20T21:30:00').toISOString(),
    })
    const consecutiveRule = makeRule({
      id: 302,
      name: '연속 사용 제한',
      intent: 'restricted',
      rule_type: 'consecutive_days',
      source_activity_type_ids: [5],
      target_activity_type_ids: [5],
      max_consecutive_days: 2,
      rest_days: 2,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      dismissed_at: new Date('2026-12-20T10:00:00').toISOString(),
    })
    const entries: EntryItem[] = [
      makeEntry({ id: 11, activity_type_id: 5, activity_type_code: 'diaper', activity_type_name: '기저귀', started_at: new Date('2026-12-18T10:00:00').toISOString() }),
      makeEntry({ id: 12, activity_type_id: 5, activity_type_code: 'diaper', activity_type_name: '기저귀', started_at: new Date('2026-12-19T10:00:00').toISOString() }),
    ]

    renderGuide({ role: 'Editor', rules: [overnightRule, consecutiveRule], entries })

    const guide = await screen.findByTestId('routine-guide-section')
    expect(screen.queryByTestId('routine-guide-card-301')).not.toBeInTheDocument()
    expect(screen.queryByTestId('routine-guide-card-302')).not.toBeInTheDocument()
    expect(within(guide).getByRole('button', { name: /해제 2/i })).toBeInTheDocument()

    // Advance past midnight to 2026-12-21T02:00:00:
    // - overnight daily_window is STILL inside the same [Dec 20 21:00, Dec 21 06:00) window -> stays dismissed
    // - consecutive_days local date changed (still rest day 2/2) -> auto-returns as restricted card
    await act(async () => {
      vi.setSystemTime(new Date('2026-12-21T02:00:00'))
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.queryByTestId('routine-guide-card-301')).not.toBeInTheDocument()
    expect(await screen.findByTestId('routine-guide-card-302')).toBeInTheDocument()

    // Advance to 2026-12-21T06:00:00 -> overnight window ends -> moves to 다음 규칙 (no longer dismissed)
    await act(async () => {
      vi.setSystemTime(new Date('2026-12-21T06:00:00'))
      vi.advanceTimersByTime(60_000)
    })
    await waitFor(() => {
      expect(within(guide).queryByRole('button', { name: /해제 \d+/i })).not.toBeInTheDocument()
      expect(within(guide).getByRole('button', { name: /다음 규칙/i })).toBeInTheDocument()
    })

    // Advance to 2026-12-21T21:00:00 -> next overnight window begins -> auto-returns as restricted card
    await act(async () => {
      vi.setSystemTime(new Date('2026-12-21T21:00:00'))
      vi.advanceTimersByTime(60_000)
    })
    expect(await screen.findByTestId('routine-guide-card-301')).toBeInTheDocument()
  })

  it('keeps 오늘 해제 flow for daily_goal without rendering 1회 해제', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T14:00:00'))

    const dailyGoal = makeRule({
      id: 401,
      name: '오늘 수유 목표',
      intent: 'recommended',
      rule_type: 'daily_goal',
      source_activity_type_ids: [3],
      target_activity_type_ids: [],
      target_count: 3,
      target_unit: 'entries',
      activated_date: '2026-12-20',
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      dismissed_at: new Date('2026-12-20T13:00:00').toISOString(),
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { transport } = renderGuide({ role: 'Editor', rules: [dailyGoal], entries: [] })
    const updateSpy = vi.spyOn(transport, 'updateRoutineRule')
    const dismissSpy = vi.spyOn(transport, 'dismissRoutineRule')

    const card = await screen.findByTestId('routine-guide-card-401')
    expect(within(card).getByRole('button', { name: '오늘 해제' })).toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: '1회 해제' })).not.toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: '오늘 해제' }))
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(100, 401, { activated_date: null })
    })
    expect(dismissSpy).not.toHaveBeenCalled()
  })

  it('displays 다음 규칙, 이번 회차 해제됨, and 활성시간대 외 대기 중 together in the collapsed area', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T05:30:00'))

    const upcomingRule = makeRule({
      id: 501,
      name: '수유 예고',
      intent: 'recommended',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [3],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '06:00',
      daily_end: '07:00',
    })
    const dismissedRule = makeRule({
      id: 502,
      name: '새벽 수유 제한',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [3],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '04:00',
      daily_end: '06:00',
      dismissed_at: new Date('2026-12-20T04:30:00').toISOString(),
    })
    const waitingElapsedRule = makeRule({
      id: 503,
      name: '낮잠 깨시',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [1],
      target_activity_type_ids: [1],
      anchor: 'end_or_start',
      min_minutes: 120,
      max_minutes: 180,
      active_window_start: '07:00',
      active_window_end: '20:00',
    })
    const waitingCountRule = makeRule({
      id: 504,
      name: '기저귀 체크',
      intent: 'recommended',
      rule_type: 'count_interval',
      source_activity_type_ids: [5],
      target_activity_type_ids: [4],
      target_count: 3,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: '09:00',
      active_window_end: '21:00',
    })
    const disabledWaitingRule = makeRule({
      id: 505,
      name: '비활성 대기 규칙',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [1],
      target_activity_type_ids: [1],
      anchor: 'start',
      min_minutes: 60,
      active_window_start: '08:00',
      active_window_end: '20:00',
      is_enabled: false,
    })
    const orphanedWaitingRule = makeRule({
      id: 507,
      name: '고아 대기 규칙',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [999],
      target_activity_type_ids: [999],
      anchor: 'start',
      min_minutes: 60,
      active_window_start: '08:00',
      active_window_end: '20:00',
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({
      role: 'Editor',
      rules: [
        upcomingRule,
        dismissedRule,
        waitingElapsedRule,
        waitingCountRule,
        disabledWaitingRule,
        orphanedWaitingRule,
      ],
      entries: [],
    })

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })
    expect(toggle).toHaveTextContent('해제 1')
    expect(toggle).toHaveTextContent('대기 2')

    await user.click(toggle)
    const panelId = toggle.getAttribute('aria-controls')!
    const panel = document.getElementById(panelId)!
    expect(within(panel).getByText('수유 예고')).toBeInTheDocument()
    expect(within(panel).getByText('이번 회차 해제됨')).toBeInTheDocument()
    expect(within(panel).getByText('새벽 수유 제한')).toBeInTheDocument()
    expect(within(panel).getByText('활성시간대 외 대기 중')).toBeInTheDocument()
    expect(within(panel).getByText('낮잠 깨시')).toBeInTheDocument()
    expect(within(panel).getByText('07:00 활성화 예정')).toBeInTheDocument()
    expect(within(panel).getByText('활성 시간대 07:00 ~ 20:00')).toBeInTheDocument()
    expect(within(panel).getByText('기저귀 체크')).toBeInTheDocument()
    expect(within(panel).getByText('09:00 활성화 예정')).toBeInTheDocument()
    expect(within(panel).queryByText('비활성 대기 규칙')).not.toBeInTheDocument()
    expect(within(panel).queryByText('고아 대기 규칙')).not.toBeInTheDocument()
  })

  it('renders collapsed area when only waiting-window rules exist', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T22:00:00'))

    const waitingRule = makeRule({
      id: 506,
      name: '오전 수유 가이드',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [3],
      target_activity_type_ids: [3],
      anchor: 'start',
      min_minutes: 180,
      active_window_start: '07:00',
      active_window_end: '20:00',
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ role: 'Viewer', rules: [waitingRule], entries: [] })

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /대기 1/i })
    await user.click(toggle)
    expect(within(guide).getByText('활성시간대 외 대기 중')).toBeInTheDocument()
    expect(within(guide).getByText('오전 수유 가이드')).toBeInTheDocument()
    expect(within(guide).getByText('내일 07:00 활성화 예정')).toBeInTheDocument()
  })

  it('does not keep elapsed_interval dismissed past max_minutes or upcoming elapsed/count rules dismissed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T14:00:00'))

    const expiredRestrictedElapsed = makeRule({
      id: 601,
      name: '만료된 제한 간격',
      intent: 'restricted',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [3],
      target_activity_type_ids: [3],
      anchor: 'start',
      min_minutes: 30,
      max_minutes: 60,
      dismissed_at: new Date('2026-12-20T12:45:00').toISOString(),
    })
    const upcomingElapsed = makeRule({
      id: 602,
      name: '아직 예정 간격',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [4],
      target_activity_type_ids: [4],
      anchor: 'start',
      min_minutes: 120,
      dismissed_at: new Date('2026-12-20T13:50:00').toISOString(),
    })
    const upcomingCount = makeRule({
      id: 603,
      name: '아직 예정 카운트',
      intent: 'recommended',
      rule_type: 'count_interval',
      source_activity_type_ids: [5],
      target_activity_type_ids: [4],
      target_count: 3,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      dismissed_at: new Date('2026-12-20T13:50:00').toISOString(),
    })

    const entries: EntryItem[] = [
      // 120m elapsed > max_minutes(60) -> inactive, NOT dismissed
      makeEntry({ id: 1, activity_type_id: 3, activity_type_code: 'formula', activity_type_name: '분유', started_at: new Date('2026-12-20T12:00:00').toISOString() }),
      // 30m elapsed < min_minutes(120) -> upcoming, NOT dismissed
      makeEntry({ id: 2, activity_type_id: 4, activity_type_code: 'baby_food', activity_type_name: '이유식', started_at: new Date('2026-12-20T13:30:00').toISOString() }),
      // 1 < target_count(3) -> upcoming, NOT dismissed
      makeEntry({ id: 3, activity_type_id: 5, activity_type_code: 'diaper', activity_type_name: '기저귀', started_at: new Date('2026-12-20T13:40:00').toISOString() }),
    ]

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({ role: 'Editor', rules: [expiredRestrictedElapsed, upcomingElapsed, upcomingCount], entries })

    const guide = await screen.findByTestId('routine-guide-section')
    const toggle = within(guide).getByRole('button', { name: /다음 규칙/i })
    expect(toggle).not.toHaveTextContent('해제')
    await user.click(toggle)

    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!
    expect(within(panel).queryByText('이번 회차 해제됨')).not.toBeInTheDocument()
    expect(within(panel).queryByText('만료된 제한 간격')).not.toBeInTheDocument()
    expect(within(panel).getByText('아직 예정 간격')).toBeInTheDocument()
    expect(within(panel).getByText('아직 예정 카운트')).toBeInTheDocument()
  })

  it('renders temporary_guide card, supports 1회 해제/복원, waiting window, and hides on expiration tick', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T10:00:00'))

    const tempActive = makeRule({
      id: 701,
      name: '해열제 교차복용 안내',
      intent: 'recommended',
      rule_type: 'temporary_guide',
      source_activity_type_ids: [],
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      expires_at: new Date('2026-12-20T10:01:00').toISOString(),
      message: '체온 38도 이상 시 교차복용',
    })
    const tempWaiting = makeRule({
      id: 702,
      name: '저녁 외출 주의',
      intent: 'restricted',
      rule_type: 'temporary_guide',
      source_activity_type_ids: [],
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: '18:00',
      active_window_end: '21:00',
      expires_at: new Date('2026-12-21T00:00:00').toISOString(),
      message: '카시트 수면 주의',
    })
    const tempDismissedOutsideWindow = makeRule({
      id: 704,
      name: '해제된 오후 임시 안내',
      intent: 'recommended',
      rule_type: 'temporary_guide',
      source_activity_type_ids: [],
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: '18:00',
      active_window_end: '21:00',
      dismissed_at: new Date('2026-12-20T09:00:00').toISOString(),
      expires_at: new Date('2026-12-21T00:00:00').toISOString(),
    })
    const tempExpiresBeforeNextWindow = makeRule({
      id: 705,
      name: '내일 전 만료 대기 규칙',
      intent: 'recommended',
      rule_type: 'temporary_guide',
      source_activity_type_ids: [],
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: '06:00',
      active_window_end: '09:00',
      expires_at: new Date('2026-12-21T00:00:00').toISOString(),
    })
    const expiredExisting = makeRule({
      id: 703,
      name: '만료된 기존 시간대',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [3],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '09:00',
      daily_end: '12:00',
      expires_at: new Date('2026-12-20T10:00:00').toISOString(),
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderGuide({
      role: 'Editor',
      rules: [tempActive, tempWaiting, tempDismissedOutsideWindow, tempExpiresBeforeNextWindow, expiredExisting],
      entries: [],
    })

    const guide = await screen.findByTestId('routine-guide-section')
    const card = within(guide).getByTestId('routine-guide-card-701')
    expect(within(card).getByText('해열제 교차복용 안내')).toBeInTheDocument()
    expect(within(card).getByText('체온 38도 이상 시 교차복용')).toBeInTheDocument()

    // Expired daily_window rule and unreachable waiting rule are hidden
    expect(within(guide).queryByText('만료된 기존 시간대')).not.toBeInTheDocument()
    expect(within(guide).queryByText('내일 전 만료 대기 규칙')).not.toBeInTheDocument()
    const bar = await screen.findByTestId('quick-action-bar')
    expect(within(within(bar).getByRole('button', { name: /분유/ })).queryByText('제한')).not.toBeInTheDocument()

    // Waiting-window temporary_guide appears under 대기 중, while dismissed temporary_guide stays in 해제됨 with 복원
    const toggle = within(guide).getByRole('button', { name: /대기 1/i })
    expect(toggle).toHaveTextContent('해제 1')
    await user.click(toggle)
    expect(within(guide).getByText('활성시간대 외 대기 중')).toBeInTheDocument()
    expect(within(guide).getByText('저녁 외출 주의')).toBeInTheDocument()
    expect(within(guide).getByText('18:00 활성화 예정')).toBeInTheDocument()
    expect(within(guide).getByText('이번 회차 해제됨')).toBeInTheDocument()
    expect(within(guide).getByText('해제된 오후 임시 안내')).toBeInTheDocument()

    // 1회 해제 & 복원 on temporary_guide
    await user.click(within(card).getByRole('button', { name: '1회 해제' }))
    await waitFor(() => {
      expect(within(guide).queryByTestId('routine-guide-card-701')).not.toBeInTheDocument()
    })
    expect(within(guide).getByText('이번 회차 해제됨')).toBeInTheDocument()
    const dismissedRow = within(guide).getByText('해열제 교차복용 안내').closest('li')!
    await user.click(within(dismissedRow).getByRole('button', { name: '복원' }))
    await waitFor(() => {
      expect(within(guide).getByTestId('routine-guide-card-701')).toBeInTheDocument()
    })

    // Advance 1 minute -> tempActive expires and disappears automatically
    await act(async () => {
      vi.advanceTimersByTime(60_000)
    })
    await waitFor(() => {
      expect(within(guide).queryByTestId('routine-guide-card-701')).not.toBeInTheDocument()
    })
  })

  it('supports temporary_guide identically on general category Trackers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T10:00:00'))

    const generalActivityTypes: ActivityTypeItem[] = [
      { id: 11, tracker_id: 100, category: 'general', code: 'med', name: '복약', source_type: 'custom', supports_timer: false, display_order: 1, field_schema: null },
    ]
    const tempGuide = makeRule({
      id: 710,
      name: '임시 스트레칭 안내',
      intent: 'restricted',
      rule_type: 'temporary_guide',
      source_activity_type_ids: [],
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      expires_at: new Date('2026-12-20T18:00:00').toISOString(),
      message: '허리 통증 시 무리한 운동 자제',
    })

    renderGuide({
      category: 'general',
      role: 'Viewer',
      activityTypes: generalActivityTypes,
      rules: [tempGuide],
      entries: [],
    })

    const guide = await screen.findByTestId('routine-guide-section')
    expect(within(guide).getByTestId('routine-guide-card-710')).toHaveTextContent('임시 스트레칭 안내')
    expect(within(guide).getByText('제한')).toBeInTheDocument()
    expect(within(guide).queryByRole('button', { name: '1회 해제' })).not.toBeInTheDocument()
  })

  it('shows + 임시 가이드 button next to 규칙 설정 for Editor even with no rules and creates temporary_guide with preset', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0)) // local 2026-12-20 10:00

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { transport } = renderGuide({ role: 'Editor', rules: [], entries: [] })
    const createSpy = vi.spyOn(transport, 'createRoutineRule')

    const guide = await screen.findByTestId('routine-guide-section')
    const quickAddBtn = within(guide).getByRole('button', { name: '+ 임시 가이드' })
    expect(within(guide).getByRole('button', { name: '규칙 설정' })).toBeInTheDocument()

    await user.click(quickAddBtn)
    const dialog = await screen.findByRole('dialog', { name: '임시 가이드 추가' })

    // Default type is 임시 안내 with expiration presets
    expect(within(dialog).getByRole('radio', { name: '임시 안내' })).toBeChecked()
    expect(within(dialog).getByRole('button', { name: '오늘 자정' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(dialog).getByRole('button', { name: '내일' }))
    expect(within(dialog).getByRole('button', { name: '내일' })).toHaveAttribute('aria-pressed', 'true')

    await user.type(within(dialog).getByLabelText('규칙 이름'), '소아과 진료 체크')
    await user.click(within(dialog).getByRole('radio', { name: '제한' }))
    await user.type(within(dialog).getByLabelText('안내 문구 (선택)'), '진료 1시간 전 금식')
    await user.click(within(dialog).getByRole('button', { name: '임시 가이드 저장' }))

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1)
    })
    const expectedTomorrowMidnight = new Date(2026, 11, 22, 0, 0, 0, 0).toISOString()
    expect(createSpy).toHaveBeenCalledWith(
      100,
      expect.objectContaining({
        name: '소아과 진료 체크',
        intent: 'restricted',
        rule_type: 'temporary_guide',
        source_activity_type_ids: [],
        target_activity_type_ids: [],
        expires_at: expectedTomorrowMidnight,
        message: '진료 1시간 전 금식',
      }),
    )

    await waitFor(() => {
      expect(within(guide).getByText('소아과 진료 체크')).toBeInTheDocument()
      expect(within(guide).getByText('진료 1시간 전 금식')).toBeInTheDocument()
    })
  })

  it('allows creating a temporary existing-type rule with custom expiration from + 임시 가이드 modal and hides button from Viewer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date(2026, 11, 20, 10, 0, 0))

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { transport, unmount } = renderGuide({ role: 'Editor', rules: [], entries: [] })
    const createSpy = vi.spyOn(transport, 'createRoutineRule')

    const guide = await screen.findByTestId('routine-guide-section')
    await user.click(within(guide).getByRole('button', { name: '+ 임시 가이드' }))
    const dialog = await screen.findByRole('dialog', { name: '임시 가이드 추가' })

    // Switch to existing rule type: 하루 고정 시간대
    await user.click(within(dialog).getByRole('radio', { name: '하루 고정 시간대' }))
    await user.type(within(dialog).getByLabelText('규칙 이름'), '임시 야간 수유 제한')
    await user.click(within(dialog).getByRole('radio', { name: '제한' }))

    // Pick past custom expiration first -> rejected with inline alert
    await user.click(within(dialog).getByRole('button', { name: '직접 지정' }))
    const dtInput = within(dialog).getByLabelText('만료 시각')
    await user.clear(dtInput)
    await user.type(dtInput, '2026-12-20T09:00')
    await user.click(within(dialog).getByRole('button', { name: '임시 가이드 저장' }))
    expect(within(dialog).getByRole('alert')).toHaveTextContent('현재 시각 이후')
    expect(createSpy).not.toHaveBeenCalled()

    // Update to valid future custom expiration -> succeeds
    await user.clear(dtInput)
    await user.type(dtInput, '2026-12-23T18:30')

    await user.click(within(dialog).getByRole('button', { name: '임시 가이드 저장' }))

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1)
    })
    const expectedCustomIso = new Date('2026-12-23T18:30').toISOString()
    expect(createSpy).toHaveBeenCalledWith(
      100,
      expect.objectContaining({
        name: '임시 야간 수유 제한',
        rule_type: 'daily_window',
        expires_at: expectedCustomIso,
      }),
    )

    unmount()

    // Viewer must not see + 임시 가이드 or 규칙 설정 even when rules are empty
    renderGuide({ role: 'Viewer', rules: [], entries: [] })
    await screen.findByTestId('quick-action-bar')
    expect(screen.queryByRole('button', { name: '+ 임시 가이드' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '규칙 설정' })).not.toBeInTheDocument()
  })
})
