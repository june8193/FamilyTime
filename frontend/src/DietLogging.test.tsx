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
    id: 303,
    tracker_id: null,
    category: 'diet',
    code: 'water',
    name: '수분',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 3,
    color: 'cyan',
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
    display_order: 4,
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

describe('Diet tracker entries, meal auto-suggestion, water prefill, presets, and elapsed banner', () => {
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

  it('prefills water_last_amount_ml, updates it after saving, and creates snack and alcohol entries with subtype color', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [DIET_TRACKER],
      presets: INITIAL_PRESETS,
      entries: [
        {
          id: 901,
          tracker_id: 30,
          activity_type_id: 303,
          activity_type_code: 'water',
          activity_type_name: '수분',
          started_at: '2026-12-20T09:00:00Z',
          ended_at: '2026-12-20T09:00:00Z',
          memo: null,
          details: { amount_ml: 250 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: 1,
          updated_by_name: '장준',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-20T09:00:00Z',
          updated_at: '2026-12-20T09:00:00Z',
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

    // Water: prefilled with 250, replaced with 500 via preset chip
    await user.click(within(quickBar).getByRole('button', { name: '수분' }))
    const waterDialog = await screen.findByRole('dialog', { name: '수분 기록' })
    expect(within(waterDialog).getByLabelText('섭취량 (ml, 선택)')).toHaveValue(250)
    await user.click(within(waterDialog).getByRole('button', { name: '500' }))
    expect(within(waterDialog).getByLabelText('섭취량 (ml, 선택)')).toHaveValue(500)
    await user.click(within(waterDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // Re-opening water uses updated 500 prefill
    await user.click(within(quickBar).getByRole('button', { name: '수분' }))
    const waterDialog2 = await screen.findByRole('dialog', { name: '수분 기록' })
    expect(within(waterDialog2).getByLabelText('섭취량 (ml, 선택)')).toHaveValue(500)
    await user.click(within(waterDialog2).getByRole('button', { name: '닫기' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // Snack entry
    await user.click(within(quickBar).getByRole('button', { name: '간식' }))
    const snackDialog = await screen.findByRole('dialog', { name: '간식 기록' })
    await user.type(within(snackDialog).getByLabelText('메뉴 (선택)'), '그릭요거트')
    await user.type(within(snackDialog).getByLabelText('칼로리 (kcal, 선택)'), '150')
    await user.click(within(snackDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // Alcohol entry with drink_type subtype color & replace preset
    await user.click(within(quickBar).getByRole('button', { name: '음주' }))
    const alcoholDialog = await screen.findByRole('dialog', { name: '음주 기록' })
    await user.click(within(alcoholDialog).getByRole('radio', { name: '와인' }))
    await user.click(within(alcoholDialog).getByRole('button', { name: '2잔' }))
    await user.click(within(alcoholDialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText('500ml')).toBeInTheDocument()
    expect(within(timeline).getByText('그릭요거트 · 150kcal')).toBeInTheDocument()
    const alcoholEntry = within(timeline).getByRole('button', { name: /음주.*와인 · 2잔/ })
    expect(alcoholEntry).toHaveAttribute('data-activity-color', 'rose')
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

  it('hides babycare elapsed banner and routine guide, renders today diet summary bar, and updates on add/edit/delete', async () => {
    const user = userEvent.setup()
    const mondayAlcoholIso = new Date(2026, 11, 21, 20, 0, 0).toISOString()
    const prevSundayAlcoholIso = new Date(2026, 11, 20, 21, 0, 0).toISOString()
    const todayWaterIso = new Date(2026, 11, 23, 9, 0, 0).toISOString()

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
        {
          id: 1003,
          tracker_id: 30,
          activity_type_id: 303,
          activity_type_code: 'water',
          activity_type_name: '수분',
          started_at: todayWaterIso,
          ended_at: todayWaterIso,
          memo: null,
          details: { amount_ml: 350 },
          created_by: 1,
          created_by_name: '장준',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: todayWaterIso,
          updated_at: todayWaterIso,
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
    const summaryBar = await within(mainColumn).findByTestId('diet-today-summary-bar')

    // Babycare sections must not be rendered on diet home
    expect(within(mainColumn).queryByRole('region', { name: '경과 요약' })).not.toBeInTheDocument()
    expect(within(mainColumn).queryByRole('region', { name: '일과 가이드' })).not.toBeInTheDocument()

    // Initial summary values: 0 meal/snack, 350ml water, 1 alcohol day this week, no calories
    expect(within(summaryBar).getByText('오늘 식사·간식')).toBeInTheDocument()
    expect(within(summaryBar).getByText('0건')).toBeInTheDocument()
    expect(within(summaryBar).getByText('오늘 수분')).toBeInTheDocument()
    expect(within(summaryBar).getByText('350ml')).toBeInTheDocument()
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
})
