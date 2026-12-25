import { render, screen, waitFor, within } from '@testing-library/react'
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
  TrackerNoticeItem,
  TrackerRole,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'jun@family.org',
  display_name: '장준',
  is_system_admin: false,
}

const DIET_ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
    id: 301,
    tracker_id: null,
    category: 'diet',
    code: 'meal',
    name: '식사',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 1,
    color: 'amber',
    field_schema: null,
  },
  {
    id: 302,
    tracker_id: null,
    category: 'diet',
    code: 'snack',
    name: '간식',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 2,
    color: 'pink',
    field_schema: null,
  },
  {
    id: 304,
    tracker_id: null,
    category: 'diet',
    code: 'alcohol',
    name: '음주',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 3,
    color: 'violet',
    field_schema: null,
  },
  {
    id: 305,
    tracker_id: null,
    category: 'diet',
    code: 'sleep',
    name: '수면',
    source_type: 'built-in',
    supports_timer: true,
    is_active: true,
    display_order: 4,
    color: 'indigo',
    field_schema: null,
  },
]

function makeDietTracker(myRole: TrackerRole = 'Owner'): TrackerDetail {
  return {
    id: 30,
    category: 'diet',
    name: '내 식단',
    birth_date: null,
    my_role: myRole,
    night_sleep_start: '21:00',
    night_sleep_end: '06:00',
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
    activity_types: DIET_ACTIVITY_TYPES,
  }
}

function makeRule(overrides: Partial<RoutineRuleItem> = {}): RoutineRuleItem {
  return {
    id: 1,
    tracker_id: 30,
    name: '야간 식사 컷오프',
    intent: 'restricted',
    rule_type: 'daily_window',
    source_activity_type_ids: [],
    target_activity_type_ids: [301],
    anchor: 'start',
    min_minutes: null,
    max_minutes: null,
    active_window_start: null,
    active_window_end: null,
    daily_start: '20:00',
    daily_end: '06:00',
    message: '20시 이후에는 식사를 피하세요.',
    is_enabled: true,
    display_order: 0,
    created_by: 1,
    updated_by: 1,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
    ...overrides,
  }
}

function assertDomOrder(elements: HTMLElement[]): void {
  for (let i = 0; i < elements.length - 1; i += 1) {
    const pos = elements[i].compareDocumentPosition(elements[i + 1])
    expect(pos & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }
}

describe('Diet tracker routine rules end-to-end', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    // 2026-12-23 21:00 local time
    vi.setSystemTime(new Date(2026, 11, 23, 21, 0, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('renders diet home sections in the agreed vertical order without elapsed summary banner', async () => {
    const nowIso = new Date(2026, 11, 23, 20, 45, 0).toISOString()
    const notice: TrackerNoticeItem = {
      id: 10,
      tracker_id: 30,
      level: 'normal',
      content: '물 충분히 마시기',
      display_order: 0,
      created_by: 1,
      updated_by: 1,
      created_at: nowIso,
      updated_at: nowIso,
    }
    const activeTimer: EntryItem = {
      id: 500,
      tracker_id: 30,
      activity_type_id: 305,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: nowIso,
      ended_at: null,
      memo: null,
      details: { sleep_type: '밤잠' },
      created_by: 1,
      created_by_name: '장준',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: nowIso,
      updated_at: nowIso,
    }
    const pastEntry: EntryItem = {
      ...activeTimer,
      id: 501,
      activity_type_id: 301,
      activity_type_code: 'meal',
      activity_type_name: '식사',
      ended_at: nowIso,
      details: { meal_type: '저녁' },
    }

    const transport = createInMemoryTrackerTransport({
      trackers: [makeDietTracker('Owner')],
      notices: [notice],
      routineRules: [makeRule()],
      entries: [activeTimer, pastEntry],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const mainColumn = await screen.findByTestId('main-column')
    const noticeRegion = await within(mainColumn).findByTestId('tracker-notice-section')
    const dietSummaryBar = within(mainColumn).getByTestId('diet-today-summary-bar')
    const routineGuide = within(mainColumn).getByTestId('routine-guide-section')
    const activeTimerSection = within(mainColumn).getByTestId('active-timers-section')
    const quickBar = within(mainColumn).getByTestId('quick-action-bar')
    const timeline = within(mainColumn).getByTestId('entries-timeline')

    expect(within(mainColumn).queryByRole('region', { name: '경과 요약' })).not.toBeInTheDocument()
    assertDomOrder([
      noticeRegion,
      dietSummaryBar,
      routineGuide,
      activeTimerSection,
      quickBar,
      timeline,
    ])
  })

  it('supports CRUD, active toggle, reorder, and expired cleanup in diet 일과 규칙 settings while hiding elapsed summary', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    const user = userEvent.setup()
    const expiredIso = new Date(2026, 11, 22, 12, 0, 0).toISOString()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeDietTracker('Owner')],
      routineRules: [
        makeRule({ id: 1, name: '야간 식사 컷오프', display_order: 0 }),
        makeRule({ id: 2, name: '취침 권장', intent: 'recommended', target_activity_type_ids: [305], daily_start: '22:30', daily_end: '23:30', message: '취침 준비', display_order: 1 }),
        makeRule({
          id: 3,
          name: '어제 임시 가이드',
          intent: 'recommended',
          rule_type: 'temporary_guide',
          target_activity_type_ids: [],
          daily_start: null,
          daily_end: null,
          expires_at: expiredIso,
          message: '만료됨',
          display_order: 2,
        }),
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

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')

    // 활동 관리 hides elapsed summary settings and keeps night sleep window
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))
    expect(within(settingsView).queryByText('경과 요약 배너')).not.toBeInTheDocument()
    expect(await within(settingsView).findByText('밤잠 기준 시간대')).toBeInTheDocument()

    // 일과 규칙 tab is accessible with CRUD, toggle, reorder, and expired cleanup
    await user.click(within(settingsView).getByRole('tab', { name: '일과 규칙' }))
    const ruleList = await within(settingsView).findByTestId('routine-rules-list')
    expect(within(ruleList).getByText('야간 식사 컷오프')).toBeInTheDocument()
    expect(within(ruleList).getByText('취침 권장')).toBeInTheDocument()
    expect(within(ruleList).getByText('어제 임시 가이드')).toBeInTheDocument()

    // Toggle OFF
    const toggle = within(ruleList).getByRole('switch', { name: '야간 식사 컷오프 활성화' })
    await user.click(toggle)
    await waitFor(() => {
      expect(toggle).toHaveAttribute('aria-checked', 'false')
    })

    // Reorder (move rule 1 down below rule 2 via SortableList keyboard handle)
    const handle1 = within(ruleList).getByRole('button', { name: /야간 식사 컷오프.*순서 변경/ })
    handle1.focus()
    await user.keyboard('{ArrowDown}')
    await waitFor(async () => {
      const rules = await transport.listRoutineRules(30)
      expect(rules[0].id).toBe(2)
    })

    // Expired cleanup
    await user.click(within(settingsView).getByRole('button', { name: '만료 정리 (1)' }))
    await waitFor(() => {
      expect(within(ruleList).queryByText('어제 임시 가이드')).not.toBeInTheDocument()
    })

    // Create a new rule
    await user.click(within(settingsView).getByRole('button', { name: '규칙 추가' }))
    const modal = await screen.findByRole('dialog', { name: '일과 규칙 추가' })
    await user.type(within(modal).getByLabelText('규칙 이름'), '야간 간식 금지')
    await user.click(within(modal).getByRole('radio', { name: '제한' }))
    await user.click(within(modal).getByRole('radio', { name: '하루 고정 시간대' }))
    await user.click(within(modal).getByRole('checkbox', { name: '대상 활동 따로 지정' }))
    await user.click(within(modal).getByRole('checkbox', { name: '간식' }))
    await user.type(within(modal).getByLabelText('안내 문구 (선택)'), '간식 금지')
    await user.click(within(modal).getByRole('button', { name: '규칙 저장' }))
    await waitFor(() => {
      expect(within(ruleList).getByText('야간 간식 금지')).toBeInTheDocument()
    })

    // Edit the newly created rule
    await user.click(within(ruleList).getByRole('button', { name: '야간 간식 금지 편집' }))
    const editModal = await screen.findByRole('dialog', { name: '일과 규칙 편집' })
    const editNameInput = within(editModal).getByLabelText('규칙 이름')
    await user.clear(editNameInput)
    await user.type(editNameInput, '야간 간식 제한')
    await user.click(within(editModal).getByRole('button', { name: '규칙 저장' }))
    await waitFor(() => {
      expect(within(ruleList).getByText('야간 간식 제한')).toBeInTheDocument()
    })

    // Delete a rule
    await user.click(within(ruleList).getByRole('button', { name: '야간 식사 컷오프 삭제' }))
    await waitFor(() => {
      expect(within(ruleList).queryByText('야간 식사 컷오프')).not.toBeInTheDocument()
    })
  })

  it('supports quick temporary guide, settings shortcut, dismiss/restore, and daily goal toggle for Editor and read-only guide for Viewer', async () => {
    const user = userEvent.setup()
    const sharedRules: RoutineRuleItem[] = [
      makeRule({ id: 1, name: '야간 식사 컷오프', intent: 'restricted' }),
      makeRule({
        id: 2,
        name: '물 2L 마시기',
        intent: 'recommended',
        rule_type: 'daily_goal',
        source_activity_type_ids: [301],
        target_activity_type_ids: [],
        daily_start: null,
        daily_end: null,
        target_count: 3,
        target_unit: 'entries',
        activated_date: null,
        message: '하루 3회 챙겨 먹기',
        display_order: 1,
      }),
    ]
    const editorTransport = createInMemoryTrackerTransport({
      trackers: [makeDietTracker('Editor')],
      routineRules: sharedRules.map((rule) => ({ ...rule })),
    })

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={editorTransport}
      />,
    )

    const guide = await screen.findByTestId('routine-guide-section')

    // 1. Activate and deactivate daily goal
    await user.click(within(guide).getByRole('button', { name: '+ 물 2L 마시기' }))
    await waitFor(() => {
      expect(within(guide).getByRole('button', { name: '오늘 해제' })).toBeInTheDocument()
    })
    await user.click(within(guide).getByRole('button', { name: '오늘 해제' }))
    await waitFor(() => {
      expect(within(guide).getByRole('button', { name: '+ 물 2L 마시기' })).toBeInTheDocument()
    })

    // 2. Dismiss and restore triggered rule
    await user.click(within(guide).getByRole('button', { name: /1회 해제/ }))
    const expandBtn = await within(guide).findByRole('button', { name: /규칙 상태.*해제 1/ })
    await user.click(expandBtn)
    await user.click(await within(guide).findByRole('button', { name: '복원' }))
    await waitFor(() => {
      expect(within(guide).getByRole('button', { name: /1회 해제/ })).toBeInTheDocument()
    })

    // 3. Quick + 임시 가이드 modal
    await user.click(within(guide).getByRole('button', { name: '+ 임시 가이드' }))
    const tempDialog = await screen.findByRole('dialog', { name: '임시 가이드 추가' })
    await user.type(within(tempDialog).getByLabelText('규칙 이름'), '오늘 저녁 금식')
    await user.type(within(tempDialog).getByLabelText('안내 문구 (선택)'), '내일 검진 전 금식하세요')
    await user.click(within(tempDialog).getByRole('button', { name: '임시 가이드 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(within(guide).getByText('오늘 저녁 금식')).toBeInTheDocument()

    // 4. 규칙 설정 shortcut jumps directly to 일과 규칙 sub-tab
    await user.click(within(guide).getByRole('button', { name: '규칙 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    expect(within(settingsView).getByRole('tab', { name: '일과 규칙' })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    unmount()

    // 5. Viewer sees read-only guide with no edit/action controls
    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [makeDietTracker('Viewer')],
      routineRules: sharedRules.map((rule) => ({ ...rule })),
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={viewerTransport}
      />,
    )

    const viewerGuide = await screen.findByTestId('routine-guide-section')
    expect(within(viewerGuide).getByText('야간 식사 컷오프')).toBeInTheDocument()
    expect(within(viewerGuide).queryByRole('button', { name: '+ 임시 가이드' })).not.toBeInTheDocument()
    expect(within(viewerGuide).queryByRole('button', { name: '규칙 설정' })).not.toBeInTheDocument()
    expect(within(viewerGuide).queryByRole('button', { name: /1회 해제/ })).not.toBeInTheDocument()
    expect(within(viewerGuide).queryByRole('button', { name: '+ 물 2L 마시기' })).not.toBeInTheDocument()
  })

  it('shows rule status badges on diet quick actions and confirms before saving restricted entries or starting restricted timers', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeDietTracker('Owner')],
      routineRules: [
        makeRule({
          id: 1,
          name: '야간 식사 컷오프',
          intent: 'restricted',
          target_activity_type_ids: [301],
          daily_start: '20:00',
          daily_end: '06:00',
          message: '20시 이후 식사 제한',
        }),
        makeRule({
          id: 2,
          name: '야간 음주 컷오프',
          intent: 'restricted',
          target_activity_type_ids: [304],
          daily_start: '20:00',
          daily_end: '06:00',
          message: '20시 이후 음주 제한',
        }),
        makeRule({
          id: 3,
          name: '취침 권장 시간',
          intent: 'recommended',
          target_activity_type_ids: [305],
          daily_start: '20:30',
          daily_end: '23:30',
          message: '슬슬 취침 준비하세요',
        }),
        makeRule({
          id: 4,
          name: '야간 간식 금지',
          intent: 'restricted',
          target_activity_type_ids: [302],
          daily_start: '20:00',
          daily_end: '22:00',
          message: '간식 금지 시간',
        }),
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

    const quickBar = await screen.findByTestId('quick-action-bar')
    const mealBtn = within(quickBar).getByRole('button', { name: /식사/ })
    const snackBtn = within(quickBar).getByRole('button', { name: /간식/ })
    const sleepBtn = within(quickBar).getByRole('button', { name: /수면/ })

    expect(within(mealBtn).getByText('제한')).toBeInTheDocument()
    expect(within(snackBtn).getByText('제한')).toBeInTheDocument()
    expect(within(sleepBtn).getByText('권장')).toBeInTheDocument()

    // QuickEntryModal flow: cancel aborts save, confirm saves
    await user.click(mealBtn)
    const mealModal = await screen.findByRole('dialog', { name: '식사 기록' })
    await user.click(within(mealModal).getByRole('button', { name: '기록 저장' }))

    const confirmDialog1 = await screen.findByRole('dialog', { name: '식사 제한 규칙 확인' })
    expect(within(confirmDialog1).getByText('야간 식사 컷오프')).toBeInTheDocument()
    await user.click(within(confirmDialog1).getByRole('button', { name: '취소' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '식사 제한 규칙 확인' })).not.toBeInTheDocument()
    })
    expect((await transport.listEntries(30)).items).toHaveLength(0)

    await user.click(within(mealModal).getByRole('button', { name: '기록 저장' }))
    const confirmDialog2 = await screen.findByRole('dialog', { name: '식사 제한 규칙 확인' })
    await user.click(within(confirmDialog2).getByRole('button', { name: '그래도 기록하기' }))
    await waitFor(async () => {
      expect((await transport.listEntries(30)).items).toHaveLength(1)
    })
  })

  it('confirms before starting a restricted diet Active Timer', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeDietTracker('Owner')],
      routineRules: [
        makeRule({
          id: 1,
          name: '낮잠 금지',
          intent: 'restricted',
          target_activity_type_ids: [305],
          daily_start: '14:30',
          daily_end: '21:30',
          message: '낮잠을 피하세요.',
        }),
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

    const quickBar = await screen.findByTestId('quick-action-bar')
    const sleepBtn = within(quickBar).getByRole('button', { name: /수면/ })
    expect(within(sleepBtn).getByText('제한')).toBeInTheDocument()

    await user.click(sleepBtn)
    const cancelDialog = await screen.findByRole('dialog', { name: '수면 제한 규칙 확인' })
    expect(within(cancelDialog).getByText('낮잠 금지')).toBeInTheDocument()
    await user.click(within(cancelDialog).getByRole('button', { name: '취소' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: '수면 제한 규칙 확인' })).not.toBeInTheDocument()
    })
    expect(await transport.listTimers(30)).toHaveLength(0)

    await user.click(sleepBtn)
    const confirmDialog = await screen.findByRole('dialog', { name: '수면 제한 규칙 확인' })
    await user.click(within(confirmDialog).getByRole('button', { name: '그래도 기록하기' }))
    await waitFor(async () => {
      expect(await transport.listTimers(30)).toHaveLength(1)
    })
  })
})
