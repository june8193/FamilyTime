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
    subtype_colors: { 아침: 'yellow', 점심: 'amber', 저녁: 'orange', 야식: 'indigo' },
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
    subtype_colors: { 맥주: 'amber', 소주: 'emerald', 와인: 'rose', 위스키: 'brown', 기타: 'violet' },
    field_schema: null,
  },
]

const DIET_TRACKER: TrackerDetail = {
  id: 30,
  category: 'diet',
  name: '내 식단',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-20T00:00:00Z',
  updated_at: '2026-12-20T00:00:00Z',
  activity_types: DIET_ACTIVITY_TYPES,
}

const INITIAL_PRESETS: EntryFieldPresetItem[] = [
  {
    id: 1,
    tracker_id: 30,
    activity_type_id: 301,
    field_key: 'menu',
    value: '샐러드',
    display_order: 1,
    created_by: 1,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  },
  {
    id: 2,
    tracker_id: 30,
    activity_type_id: 301,
    field_key: 'menu',
    value: '닭가슴살',
    display_order: 2,
    created_by: 1,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  },
  {
    id: 3,
    tracker_id: 30,
    activity_type_id: 301,
    field_key: 'calories_kcal',
    value: '450',
    display_order: 1,
    created_by: 1,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  },
  {
    id: 4,
    tracker_id: 30,
    activity_type_id: 303,
    field_key: 'amount_ml',
    value: '500',
    display_order: 1,
    created_by: 1,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  },
  {
    id: 5,
    tracker_id: 30,
    activity_type_id: 304,
    field_key: 'amount',
    value: '2잔',
    display_order: 1,
    created_by: 1,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
  },
]

describe('Diet tracker entries, meal auto-suggestion, presets, and elapsed banner', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('auto-suggests meal_type by started_at, preserves manual override, applies append/replace presets, and edits via detail modal', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [DIET_TRACKER],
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

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: '식사' }))

    const dialog = await screen.findByRole('dialog')
    const startedAtInput = within(dialog).getByLabelText('시작 시각')

    // Changing startedAt syncs meal_type automatically before manual edit
    fireEvent.change(startedAtInput, { target: { value: '2026-12-20T08:00' } })
    expect(within(dialog).getByRole('radio', { name: '아침' })).toBeChecked()

    fireEvent.change(startedAtInput, { target: { value: '2026-12-20T12:30' } })
    expect(within(dialog).getByRole('radio', { name: '점심' })).toBeChecked()

    // Manual selection locks meal_type against subsequent startedAt changes
    await user.click(within(dialog).getByRole('radio', { name: '저녁' }))
    expect(within(dialog).getByRole('radio', { name: '저녁' })).toBeChecked()

    fireEvent.change(startedAtInput, { target: { value: '2026-12-20T22:00' } })
    expect(within(dialog).getByRole('radio', { name: '저녁' })).toBeChecked()

    // Menu uses append mode, calories_kcal uses replace mode
    await user.click(within(dialog).getByRole('button', { name: '샐러드' }))
    await user.click(within(dialog).getByRole('button', { name: '닭가슴살' }))
    expect(within(dialog).getByLabelText('메뉴 (선택)')).toHaveValue('샐러드, 닭가슴살')

    await user.click(within(dialog).getByRole('button', { name: '450' }))
    expect(within(dialog).getByLabelText('칼로리 (kcal, 선택)')).toHaveValue(450)

    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText('저녁 · 샐러드, 닭가슴살 · 450kcal')).toBeInTheDocument()

    // Verify subtype color token on timeline card for 저녁 (orange)
    const entryButton = within(timeline).getByRole('button', {
      name: /식사.*저녁 · 샐러드, 닭가슴살 · 450kcal/,
    })
    expect(entryButton).toHaveAttribute('data-activity-color', 'orange')

    // Open EntryDetailModal and update calories
    await user.click(entryButton)
    const detailDialog = await screen.findByRole('dialog', { name: '식사 상세' })
    const detailCalories = within(detailDialog).getByLabelText('칼로리 (kcal, 선택)')
    await user.clear(detailCalories)
    await user.type(detailCalories, '520')
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(within(timeline).getByText('저녁 · 샐러드, 닭가슴살 · 520kcal')).toBeInTheDocument()
  })

  it('creates snack and alcohol entries using representative color only', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [DIET_TRACKER],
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

    const quickBar = await screen.findByTestId('quick-action-bar')
    expect(within(quickBar).queryByRole('button', { name: '수분' })).not.toBeInTheDocument()

    // Snack entry
    await user.click(within(quickBar).getByRole('button', { name: '간식' }))
    const snackDialog = await screen.findByRole('dialog', { name: '간식 기록' })
    await user.type(within(snackDialog).getByLabelText('메뉴 (선택)'), '그릭요거트')
    await user.type(within(snackDialog).getByLabelText('칼로리 (kcal, 선택)'), '150')
    await user.click(within(snackDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // Alcohol entry ignores subtype_colors and uses representative color & replace preset
    await user.click(within(quickBar).getByRole('button', { name: '음주' }))
    const alcoholDialog = await screen.findByRole('dialog', { name: '음주 기록' })
    await user.click(within(alcoholDialog).getByRole('checkbox', { name: '와인' }))
    await user.click(within(alcoholDialog).getByRole('button', { name: '2잔' }))
    await user.click(within(alcoholDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText('그릭요거트 · 150kcal')).toBeInTheDocument()
    const alcoholEntry = within(timeline).getByRole('button', { name: /음주.*와인 · 2잔/ })
    expect(alcoholEntry).toHaveAttribute('data-activity-color', 'violet')
  })
})

describe('Diet home summary bar and babycare cleanup', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    // Wednesday 2026-12-23 12:00 local time (Monday is 2026-12-21, prev Sunday is 2026-12-20)
    vi.setSystemTime(new Date(2026, 11, 23, 12, 0, 0))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('hides elapsed summary banner, renders routine guide below today diet summary bar, and updates on add/edit/delete', async () => {
    const user = userEvent.setup()
    const mondayAlcoholIso = new Date(2026, 11, 21, 20, 0, 0).toISOString()
    const prevSundayAlcoholIso = new Date(2026, 11, 20, 21, 0, 0).toISOString()

    const transport = createInMemoryTrackerTransport({
      trackers: [DIET_TRACKER],
      presets: INITIAL_PRESETS,
      routineRules: [
        {
          id: 77,
          tracker_id: 30,
          name: '식사 간격 가이드',
          intent: 'recommended',
          rule_type: 'elapsed_interval',
          source_activity_type_ids: [301],
          target_activity_type_ids: [],
          anchor: 'start',
          min_minutes: 180,
          max_minutes: 240,
          active_window_start: null,
          active_window_end: null,
          daily_start: null,
          daily_end: null,
          message: '식사할 시간이에요',
          is_enabled: true,
          display_order: 1,
          created_by: 1,
          updated_by: 1,
          created_at: mondayAlcoholIso,
          updated_at: mondayAlcoholIso,
        },
      ],
      entries: [
        {
          id: 1001,
          tracker_id: 30,
          activity_type_id: 304,
          activity_type_code: 'alcohol',
          activity_type_name: '음주',
          started_at: prevSundayAlcoholIso,
          ended_at: prevSundayAlcoholIso,
          memo: null,
          details: { drink_type: '맥주', amount: '1캔' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: prevSundayAlcoholIso,
          updated_at: prevSundayAlcoholIso,
        },
        {
          id: 1002,
          tracker_id: 30,
          activity_type_id: 304,
          activity_type_code: 'alcohol',
          activity_type_name: '음주',
          started_at: mondayAlcoholIso,
          ended_at: mondayAlcoholIso,
          memo: null,
          details: { drink_type: '와인', amount: '1잔' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: mondayAlcoholIso,
          updated_at: mondayAlcoholIso,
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

    const mainColumn = await screen.findByTestId('main-column')
    const summaryBar = await within(mainColumn).findByRole('region', { name: '오늘 식단/수면 요약' })
    expect(summaryBar).toBe(within(mainColumn).getByTestId('diet-today-summary-bar'))
    expect(within(summaryBar).getByRole('heading', { name: '오늘 식단/수면 요약' })).toBeInTheDocument()

    // Elapsed summary banner stays hidden, while routine guide renders below diet summary bar
    expect(within(mainColumn).queryByRole('region', { name: '경과 요약' })).not.toBeInTheDocument()
    const routineGuide = within(mainColumn).getByRole('region', { name: '일과 가이드' })
    expect(
      summaryBar.compareDocumentPosition(routineGuide) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    // Initial summary values: 0 meal/snack, 0분 sleep, 1 alcohol day this week, no calories, no water tile
    expect(within(summaryBar).getByText('오늘 식사·간식')).toBeInTheDocument()
    const dietTile = within(summaryBar).getByText('오늘 식사·간식').closest('div.rounded-xl')
    expect(dietTile).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(dietTile).not.toHaveClass('border')
    expect(within(summaryBar).getByText('0건')).toBeInTheDocument()
    expect(within(summaryBar).getByText('오늘 수면')).toBeInTheDocument()
    expect(within(summaryBar).getByText('0분')).toBeInTheDocument()
    expect(within(summaryBar).queryByText('오늘 수분')).not.toBeInTheDocument()
    expect(within(summaryBar).getByText('이번 주 음주')).toBeInTheDocument()
    expect(within(summaryBar).getByText('1일')).toBeInTheDocument()
    expect(within(summaryBar).queryByText(/기록된 칼로리/)).not.toBeInTheDocument()

    // 1. Add a meal entry with calories -> immediately updates count & calories
    const quickBar = screen.getByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: '식사' }))
    const mealDialog = await screen.findByRole('dialog', { name: '식사 기록' })
    await user.type(within(mealDialog).getByLabelText('메뉴 (선택)'), '닭가슴살 샐러드')
    await user.type(within(mealDialog).getByLabelText('칼로리 (kcal, 선택)'), '450')
    await user.click(within(mealDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    expect(within(summaryBar).getByText('1건')).toBeInTheDocument()
    expect(within(summaryBar).getByText(/450kcal/)).toBeInTheDocument()

    // 2. Edit the meal entry calories -> immediately updates calories
    const timeline = screen.getByTestId('entries-timeline')
    await user.click(within(timeline).getByRole('button', { name: /식사.*닭가슴살 샐러드/ }))
    const detailDialog = await screen.findByRole('dialog', { name: '식사 상세' })
    const detailCalories = within(detailDialog).getByLabelText('칼로리 (kcal, 선택)')
    await user.clear(detailCalories)
    await user.type(detailCalories, '600')
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    expect(within(summaryBar).getByText(/600kcal/)).toBeInTheDocument()

    // 3. Delete the meal entry -> immediately reverts count & hides calories
    await user.click(within(timeline).getByRole('button', { name: /식사.*닭가슴살 샐러드/ }))
    const deleteDialog = await screen.findByRole('dialog', { name: '식사 상세' })
    await user.click(within(deleteDialog).getByRole('button', { name: '삭제' }))
    await user.click(within(deleteDialog).getByRole('button', { name: '삭제 확인' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    expect(within(summaryBar).getByText('0건')).toBeInTheDocument()
    expect(within(summaryBar).queryByText(/기록된 칼로리/)).not.toBeInTheDocument()
  })

  it('supports multi-select drink types, inline add/delete, deleted-option preservation, copy_previous_entry, and Viewer read-only', async () => {
    const user = userEvent.setup()
    const alcoholWithCopy = DIET_TRACKER.activity_types.map((at) =>
      at.code === 'alcohol' ? { ...at, copy_previous_entry: true } : at,
    )
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...DIET_TRACKER, activity_types: alcoholWithCopy }],
      entries: [
        {
          id: 501,
          tracker_id: 30,
          activity_type_id: 304,
          activity_type_code: 'alcohol',
          activity_type_name: '음주',
          started_at: '2026-12-23T09:00:00+09:00',
          ended_at: '2026-12-23T09:00:00+09:00',
          memo: null,
          details: { drink_type: '사케', amount: '1병' },
          created_by: 1,
          created_by_name: '준',
          updated_by: 1,
          updated_by_name: '준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-23T09:00:00+09:00',
          updated_at: '2026-12-23T09:00:00+09:00',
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

    const quickBar = await screen.findByTestId('quick-action-bar')

    // 1. Open alcohol QuickEntryModal -> inline add '하이볼' (auto-selected), prevent duplicate, delete '기타', select '소주'
    await user.click(within(quickBar).getByRole('button', { name: '음주' }))
    const alcoholDialog = await screen.findByRole('dialog', { name: '음주 기록' })

    await user.click(within(alcoholDialog).getByRole('button', { name: '+ 주종 추가' }))
    const addInput = within(alcoholDialog).getByLabelText('새 주종 이름')
    await user.type(addInput, '맥주')
    await user.click(within(alcoholDialog).getByRole('button', { name: '추가' }))
    expect(within(alcoholDialog).getByText('이미 있는 주종입니다.')).toBeInTheDocument()

    await user.clear(addInput)
    await user.type(addInput, '하이볼')
    await user.click(within(alcoholDialog).getByRole('button', { name: '추가' }))

    await waitFor(() => {
      expect(within(alcoholDialog).getByRole('checkbox', { name: '하이볼' })).toBeChecked()
    })

    // Delete '기타' in edit mode
    await user.click(within(alcoholDialog).getByRole('button', { name: '편집' }))
    await user.click(within(alcoholDialog).getByRole('button', { name: '기타 삭제' }))
    await waitFor(() => {
      expect(within(alcoholDialog).queryByText('기타')).not.toBeInTheDocument()
    })
    await user.click(within(alcoholDialog).getByRole('button', { name: '완료' }))

    // Toggle '소주' in addition to '하이볼' (and clear copied legacy '사케' / '1병' from entry 501)
    await user.click(within(alcoholDialog).getByRole('checkbox', { name: '사케' }))
    await user.click(within(alcoholDialog).getByRole('checkbox', { name: '소주' }))
    const amountInput = within(alcoholDialog).getByLabelText('음주량 (선택)')
    await user.clear(amountInput)
    await user.type(amountInput, '하이볼 2잔, 소주 1병')
    await user.click(within(alcoholDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText('하이볼, 소주 · 하이볼 2잔, 소주 1병')).toBeInTheDocument()

    // 2. Re-open QuickEntryModal -> copy_previous_entry prefills ['하이볼', '소주'] and '기타' stays deleted
    await user.click(within(quickBar).getByRole('button', { name: '음주' }))
    const copiedDialog = await screen.findByRole('dialog', { name: '음주 기록' })
    expect(within(copiedDialog).getByRole('checkbox', { name: '하이볼' })).toBeChecked()
    expect(within(copiedDialog).getByRole('checkbox', { name: '소주' })).toBeChecked()
    expect(within(copiedDialog).queryByRole('checkbox', { name: '기타' })).not.toBeInTheDocument()
    await user.click(within(copiedDialog).getByRole('button', { name: '닫기' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // 3. Open past legacy entry with deleted drink_type '사케' -> preserved as checked chip and can be toggled off
    await user.click(within(timeline).getByRole('button', { name: /음주.*사케 · 1병/ }))
    const detailDialog = await screen.findByRole('dialog', { name: '음주 상세' })
    const sakeCheckbox = within(detailDialog).getByRole('checkbox', { name: '사케' })
    expect(sakeCheckbox).toBeChecked()
    await user.click(sakeCheckbox)
    expect(sakeCheckbox).not.toBeChecked()
    await user.click(within(detailDialog).getByRole('checkbox', { name: '맥주' }))
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(within(timeline).getByText('맥주 · 1병')).toBeInTheDocument()
  })

  it('hides inline drink_type add/edit controls for Viewer', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [{ ...DIET_TRACKER, my_role: 'Viewer' }],
      entries: [
        {
          id: 601,
          tracker_id: 30,
          activity_type_id: 304,
          activity_type_code: 'alcohol',
          activity_type_name: '음주',
          started_at: '2026-12-23T10:00:00+09:00',
          ended_at: '2026-12-23T10:00:00+09:00',
          memo: null,
          details: { drink_type: ['소주', '맥주'], amount: '2잔' },
          created_by: 1,
          created_by_name: '준',
          updated_by: 1,
          updated_by_name: '준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-23T10:00:00+09:00',
          updated_at: '2026-12-23T10:00:00+09:00',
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

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByRole('button', { name: /음주.*소주, 맥주 · 2잔/ }))
    const detailDialog = await screen.findByRole('dialog', { name: '음주 상세' })
    expect(within(detailDialog).getByRole('checkbox', { name: '소주' })).toBeDisabled()
    expect(within(detailDialog).queryByRole('button', { name: '+ 주종 추가' })).not.toBeInTheDocument()
    expect(within(detailDialog).queryByRole('button', { name: '편집' })).not.toBeInTheDocument()
  })

  it('logs sleep in a diet tracker via Active Timer and direct entry using the 21:00~06:00 default window', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 19, 30, 0))
    const user = userEvent.setup()
    const dietWithSleep: TrackerDetail = {
      ...DIET_TRACKER,
      night_sleep_start: '21:00',
      night_sleep_end: '06:00',
      activity_types: [
        ...DIET_ACTIVITY_TYPES,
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
          subtype_colors: { 밤잠: 'indigo', 낮잠: 'sky' },
          field_schema: null,
        },
      ],
    }

    const transport = createInMemoryTrackerTransport({ trackers: [dietWithSleep] })
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    // 1. At 19:30 (outside diet 21:00~06:00 night window) -> Active Timer auto-suggests 낮잠
    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: /수면/ }))

    await waitFor(async () => {
      const timers = await transport.listTimers(30)
      expect(timers).toHaveLength(1)
      expect(timers[0].details).toEqual({ sleep_type: '낮잠' })
    })

    // Open ActiveTimerSheet to confirm diet legend (21:00~06:00), then stop via banner
    const bannerSection = await screen.findByTestId('active-timers-section')
    await user.click(within(bannerSection).getByRole('button', { name: /수면/ }))
    const timerDialog = await screen.findByRole('dialog', { name: /수면/ })
    expect(within(timerDialog).getByText(/21:00~06:00 밤잠 자동 제안/)).toBeInTheDocument()
    await user.click(within(timerDialog).getByRole('button', { name: '닫기' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    await user.click(within(bannerSection).getByRole('button', { name: '종료' }))
    await waitFor(async () => {
      expect(await transport.listTimers(30)).toHaveLength(0)
    })

    const timeline = await screen.findByTestId('entries-timeline')
    expect(within(timeline).getByText('낮잠')).toBeInTheDocument()

    // 2. Direct time input via EntryDetailModal: changing startedAt to 21:30 auto-syncs to 밤잠
    await user.click(within(timeline).getByRole('button', { name: /수면.*낮잠/ }))
    const detailDialog = await screen.findByRole('dialog', { name: /수면 상세/ })
    expect(within(detailDialog).getByText(/21:00~06:00 밤잠 자동 제안/)).toBeInTheDocument()
    const startedInput = within(detailDialog).getByLabelText('시작 시각')
    const endedInput = within(detailDialog).getByLabelText('종료 시각 (선택)')
    fireEvent.change(startedInput, { target: { value: '2026-12-20T21:30' } })
    fireEvent.change(endedInput, { target: { value: '2026-12-20T23:00' } })
    expect(within(detailDialog).getByRole('radio', { name: '밤잠' })).toBeChecked()
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    expect(within(timeline).getByText('밤잠')).toBeInTheDocument()
  })

  it('shows midnight-split completed sleep duration on DietTodaySummaryBar and excludes active sleep timers', async () => {
    const overnightStart = new Date(2026, 11, 22, 23, 30, 0).toISOString()
    const overnightEnd = new Date(2026, 11, 23, 7, 0, 0).toISOString()
    const activeStart = new Date(2026, 11, 23, 11, 30, 0).toISOString()
    const dietWithSleep: TrackerDetail = {
      ...DIET_TRACKER,
      night_sleep_start: '21:00',
      night_sleep_end: '06:00',
      activity_types: [
        ...DIET_ACTIVITY_TYPES,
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
          subtype_colors: { 밤잠: 'indigo', 낮잠: 'sky' },
          field_schema: null,
        },
      ],
    }

    const transport = createInMemoryTrackerTransport({
      trackers: [dietWithSleep],
      entries: [
        {
          id: 2001,
          tracker_id: 30,
          activity_type_id: 305,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: overnightStart,
          ended_at: overnightEnd,
          memo: null,
          details: { sleep_type: '밤잠' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: overnightStart,
          updated_at: overnightEnd,
        },
        {
          id: 2002,
          tracker_id: 30,
          activity_type_id: 305,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: activeStart,
          ended_at: null,
          memo: null,
          details: { sleep_type: '낮잠' },
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: activeStart,
          updated_at: activeStart,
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

    const summaryBar = await screen.findByRole('region', { name: '오늘 식단/수면 요약' })
    expect(within(summaryBar).getByText('오늘 수면')).toBeInTheDocument()
    expect(within(summaryBar).getByText('7시간')).toBeInTheDocument()
  })
})
