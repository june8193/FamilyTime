import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  assertStickyFormModal,
  expectTopAlertWithResetScroll,
} from '../test/assertStickyFormModal'
import type { ActivityTypeItem, WorkoutMuscleGroup, WorkoutRoutine } from '../types/tracker'
import { WorkoutRoutineModal } from './WorkoutRoutineModal'

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
    id: 201,
    tracker_id: 20,
    category: 'workout',
    code: 'pushup',
    name: '푸시업',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    muscle_group_id: 301,
    display_order: 1,
    color: 'rose',
    field_schema: [],
  },
  {
    id: 202,
    tracker_id: 20,
    category: 'workout',
    code: 'bench',
    name: '벤치프레스',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    muscle_group_id: 301,
    display_order: 2,
    color: 'orange',
    field_schema: [],
  },
  {
    id: 203,
    tracker_id: 20,
    category: 'workout',
    code: 'pullup',
    name: '풀업',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    muscle_group_id: 302,
    display_order: 3,
    color: 'sky',
    field_schema: [],
  },
  {
    id: 204,
    tracker_id: 20,
    category: 'workout',
    code: 'jump_rope',
    name: '줄넘기',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    muscle_group_id: null,
    display_order: 4,
    color: 'teal',
    field_schema: [],
  },
]

const MUSCLE_GROUPS: WorkoutMuscleGroup[] = [
  {
    id: 301,
    tracker_id: 20,
    name: '가슴',
    color: 'rose',
    display_order: 0,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
  {
    id: 302,
    tracker_id: 20,
    name: '등',
    color: 'sky',
    display_order: 1,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
  },
]

function makeRoutine(overrides: Partial<WorkoutRoutine> = {}): WorkoutRoutine {
  return {
    id: 1,
    tracker_id: 20,
    name: '홈트 GTG',
    routine_type: 'regular',
    color: 'indigo',
    memo: null,
    display_order: 0,
    activated_date: null,
    items: [],
    created_by: 1,
    updated_by: 1,
    created_at: '2026-12-20T00:00:00Z',
    updated_at: '2026-12-20T00:00:00Z',
    ...overrides,
  }
}

describe('WorkoutRoutineModal sticky header', () => {
  it('renders pinned [취소 | 제목 | 저장] header outside scroll body without duplicate footer buttons or ft-safe-bottom', async () => {
    const onClose = vi.fn()
    const onSave = vi.fn(async () => null)
    const user = userEvent.setup()

    render(
      <WorkoutRoutineModal
        open
        initialRoutine={makeRoutine()}
        activityTypes={ACTIVITY_TYPES}
        muscleGroups={MUSCLE_GROUPS}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '운동 루틴 수정' })
    const { cancelBtn } = assertStickyFormModal(dialog, '운동 루틴 수정')

    await user.click(cancelBtn)
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('submits through external form submit button and places validation/server alert at top while scrolling body to 0', async () => {
    const onClose = vi.fn()
    const onSave = vi.fn(async () => '루틴 저장 서버 오류')
    const user = userEvent.setup()

    render(
      <WorkoutRoutineModal
        open
        initialRoutine={null}
        activityTypes={ACTIVITY_TYPES}
        muscleGroups={MUSCLE_GROUPS}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '운동 루틴 추가' })
    const { scrollContainer, saveBtn } = assertStickyFormModal(dialog, '운동 루틴 추가')

    // Client validation error scrolls body back to top and shows alert right above the form
    scrollContainer.scrollTop = 240
    await user.click(saveBtn)
    await expectTopAlertWithResetScroll(dialog, scrollContainer, '루틴 이름을 입력해 주세요.')
    expect(onSave).not.toHaveBeenCalled()

    // Server error also scrolls body back to top and keeps modal open
    await user.type(within(dialog).getByLabelText('루틴 이름'), '새 루틴')
    scrollContainer.scrollTop = 320
    await user.click(saveBtn)

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1)
    })
    await expectTopAlertWithResetScroll(dialog, scrollContainer, '루틴 저장 서버 오류')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('uses borderless empty state, Tonal add actions, borderless item rows, and Ghost row controls', async () => {
    const user = userEvent.setup()
    render(
      <WorkoutRoutineModal
        open
        initialRoutine={null}
        activityTypes={ACTIVITY_TYPES}
        muscleGroups={MUSCLE_GROUPS}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '운동 루틴 추가' })

    const emptyNotice = within(dialog).getByText(/루틴 목표를 배치하세요/)
    expect(emptyNotice).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(emptyNotice).not.toHaveClass('border', 'border-dashed')

    const addGroupBtn = within(dialog).getByRole('button', { name: '+ 부위 목표 추가' })
    const addActivityBtn = within(dialog).getByRole('button', { name: '+ 활동 추가' })
    for (const btn of [addGroupBtn, addActivityBtn]) {
      expect(btn).toHaveClass('rounded-xl', 'bg-[var(--ft-bg-subtle)]')
      expect(btn).not.toHaveClass('border')
    }

    await user.click(addActivityBtn)
    const addPicker = within(dialog).getByRole('group', { name: '활동 추가' })
    await user.click(within(addPicker).getByRole('button', { name: /푸시업/ }))
    const upBtn = within(dialog).getByRole('button', { name: '항목 1 위로' })
    const downBtn = within(dialog).getByRole('button', { name: '항목 1 아래로' })
    const removeBtn = within(dialog).getByRole('button', { name: '항목 1 제거' })
    const itemRow = upBtn.closest('li')!
    expect(itemRow).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(itemRow).not.toHaveClass('border')

    for (const ctrl of [upBtn, downBtn, removeBtn]) {
      expect(ctrl).toHaveClass('rounded-lg', 'ft-touch-target')
      expect(ctrl).not.toHaveClass('border')
    }
  })

  it('toggles inline add picker without creating empty row, filters by muscle group and search, supports consecutive adds with ✓ mark', async () => {
    const user = userEvent.setup()
    render(
      <WorkoutRoutineModal
        open
        initialRoutine={null}
        activityTypes={ACTIVITY_TYPES}
        muscleGroups={MUSCLE_GROUPS}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '운동 루틴 추가' })
    const addActivityBtn = within(dialog).getByRole('button', { name: '+ 활동 추가' })
    expect(addActivityBtn).toHaveAttribute('aria-expanded', 'false')

    // Opening add picker does not create an empty row
    await user.click(addActivityBtn)
    expect(addActivityBtn).toHaveAttribute('aria-expanded', 'true')
    expect(within(dialog).getByText('배치 항목 (0)')).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '항목 1 제거' })).not.toBeInTheDocument()

    const picker = within(dialog).getByRole('group', { name: '활동 추가' })
    const filterGroup = within(picker).getByRole('group', { name: '운동 부위 필터' })
    expect(within(filterGroup).getByRole('button', { name: /전체\s*4/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(filterGroup).getByRole('button', { name: /가슴\s*2/ })).toBeInTheDocument()
    expect(within(filterGroup).getByRole('button', { name: /등\s*1/ })).toBeInTheDocument()
    expect(within(filterGroup).getByRole('button', { name: /미지정\s*1/ })).toBeInTheDocument()

    // Filter by muscle group and name search (AND)
    await user.click(within(filterGroup).getByRole('button', { name: /가슴\s*2/ }))
    expect(within(picker).getByRole('button', { name: /푸시업/ })).toBeInTheDocument()
    expect(within(picker).getByRole('button', { name: /벤치프레스/ })).toBeInTheDocument()
    expect(within(picker).queryByRole('button', { name: /풀업/ })).not.toBeInTheDocument()

    const searchInput = within(picker).getByLabelText('활동 이름 검색')
    await user.type(searchInput, '풀업')
    expect(within(picker).getByText('조건에 맞는 활동이 없습니다.')).toBeInTheDocument()
    await user.click(within(picker).getByRole('button', { name: '필터 초기화' }))
    expect(within(picker).getByRole('button', { name: /풀업/ })).toBeInTheDocument()

    // Consecutive adds keep picker open and mark already-included activities with ✓
    const pushupBtn = within(picker).getByRole('button', { name: /푸시업/ })
    expect(pushupBtn).not.toHaveTextContent('✓')
    await user.click(pushupBtn)
    expect(within(dialog).getByText('배치 항목 (1)')).toBeInTheDocument()
    expect(addActivityBtn).toHaveAttribute('aria-expanded', 'true')
    expect(within(picker).getByRole('button', { name: /푸시업/ })).toHaveTextContent('✓')

    await user.click(within(picker).getByRole('button', { name: /풀업/ }))
    expect(within(dialog).getByText('배치 항목 (2)')).toBeInTheDocument()
    expect(within(picker).getByRole('button', { name: /풀업/ })).toHaveTextContent('✓')

    // Adding the same activity again produces an independent row key
    await user.click(within(picker).getByRole('button', { name: /푸시업/ }))
    expect(within(dialog).getByText('배치 항목 (3)')).toBeInTheDocument()

    // Closing via toggle button hides picker
    await user.click(addActivityBtn)
    expect(addActivityBtn).toHaveAttribute('aria-expanded', 'false')
    expect(within(dialog).queryByRole('group', { name: '활동 추가' })).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '활동 1 변경' }))
    expect(within(dialog).getByRole('button', { name: '활동 1 변경' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(within(dialog).getByRole('button', { name: '활동 3 변경' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('renders activity rows as name/group badges with 변경 button, opens mutually exclusive swap picker pre-filtered to current group, and resets goal_per_side when ineligible', async () => {
    const user = userEvent.setup()
    const ankleStretch: ActivityTypeItem = {
      id: 205,
      tracker_id: 20,
      category: 'workout',
      code: 'ankle_stretch',
      name: '발목 밀기',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      muscle_group_id: 302,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: true,
        memo: true,
      },
      display_order: 5,
      color: 'teal',
      field_schema: [],
    }
    const activities = [...ACTIVITY_TYPES, ankleStretch]

    const routine = makeRoutine({
      items: [
        {
          id: 1,
          routine_id: 1,
          activity_type_id: 205,
          muscle_group_id: null,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
          metric_unit: null,
          note: null,
          display_order: 0,
        },
        {
          id: 2,
          routine_id: 1,
          activity_type_id: 204,
          muscle_group_id: null,
          goal_type: 'none',
          goal_value: null,
          goal_per_side: false,
          metric_unit: null,
          note: null,
          display_order: 1,
        },
        {
          id: 3,
          routine_id: 1,
          activity_type_id: null,
          muscle_group_id: 301,
          goal_type: 'sets',
          goal_value: 10,
          goal_per_side: false,
          metric_unit: null,
          note: null,
          display_order: 2,
        },
      ],
    })

    render(
      <WorkoutRoutineModal
        open
        initialRoutine={routine}
        activityTypes={activities}
        muscleGroups={MUSCLE_GROUPS}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '운동 루틴 수정' })
    expect(within(dialog).queryByLabelText('활동 1')).not.toBeInTheDocument()
    expect(within(dialog).queryByLabelText('대상 유형 1')).not.toBeInTheDocument()

    const changeBtn1 = within(dialog).getByRole('button', { name: '활동 1 변경' })
    const row1 = changeBtn1.closest('li')!
    expect(within(row1).getByText('개별 활동')).toBeInTheDocument()
    expect(within(row1).getByText('발목 밀기')).toBeInTheDocument()
    expect(within(row1).getByText('등')).toBeInTheDocument()
    expect(within(row1).getByLabelText('좌/우 각각 목표 1')).toBeChecked()

    const changeBtn2 = within(dialog).getByRole('button', { name: '활동 2 변경' })
    const row2 = changeBtn2.closest('li')!
    expect(within(row2).getByText('줄넘기')).toBeInTheDocument()

    // 부위 목표 row keeps its muscle-group select and shows badge
    const mgSelect3 = within(dialog).getByLabelText('부위 3') as HTMLSelectElement
    expect(mgSelect3.value).toBe('301')
    expect(within(mgSelect3.closest('li')!).getByText('부위 목표')).toBeInTheDocument()

    // Mutual exclusivity: add picker -> row 1 swap picker (pre-filtered to 등)
    const addActivityBtn = within(dialog).getByRole('button', { name: '+ 활동 추가' })
    await user.click(addActivityBtn)
    expect(addActivityBtn).toHaveAttribute('aria-expanded', 'true')

    await user.click(changeBtn1)
    expect(addActivityBtn).toHaveAttribute('aria-expanded', 'false')
    expect(within(dialog).queryByRole('group', { name: '활동 추가' })).not.toBeInTheDocument()
    expect(changeBtn1).toHaveAttribute('aria-expanded', 'true')

    const swapPicker1 = within(row1).getByRole('group', { name: '활동 1 변경' })
    expect(
      within(swapPicker1).getByRole('button', { name: /등\s*2/ }),
    ).toHaveAttribute('aria-pressed', 'true')

    // Mutual exclusivity: row 1 swap picker -> row 2 swap picker (unassigned pre-selected)
    await user.click(changeBtn2)
    expect(changeBtn1).toHaveAttribute('aria-expanded', 'false')
    expect(changeBtn2).toHaveAttribute('aria-expanded', 'true')
    const swapPicker2 = within(row2).getByRole('group', { name: '활동 2 변경' })
    expect(
      within(swapPicker2).getByRole('button', { name: /미지정\s*1/ }),
    ).toHaveAttribute('aria-pressed', 'true')

    // Opening add picker closes row 2 swap picker
    await user.click(addActivityBtn)
    expect(changeBtn2).toHaveAttribute('aria-expanded', 'false')
    expect(addActivityBtn).toHaveAttribute('aria-expanded', 'true')

    // Swap row 1 to non-side activity (푸시업) -> auto-closes & resets goal_per_side
    await user.click(changeBtn1)
    const reopenPicker1 = within(row1).getByRole('group', { name: '활동 1 변경' })
    await user.click(within(reopenPicker1).getByRole('button', { name: /전체\s*5/ }))
    await user.click(within(reopenPicker1).getByRole('button', { name: /푸시업/ }))
    expect(changeBtn1).toHaveAttribute('aria-expanded', 'false')
    expect(within(row1).getByText('푸시업')).toBeInTheDocument()
    expect(within(row1).getByText('가슴')).toBeInTheDocument()
    expect(within(row1).queryByLabelText('좌/우 각각 목표 1')).not.toBeInTheDocument()

    // Swapping back to 발목 밀기 keeps goal_per_side reset to false
    await user.click(changeBtn1)
    const swapBackPicker = within(row1).getByRole('group', { name: '활동 1 변경' })
    await user.click(within(swapBackPicker).getByRole('button', { name: /전체\s*5/ }))
    await user.click(within(swapBackPicker).getByRole('button', { name: /발목 밀기/ }))
    expect(within(row1).getByLabelText('좌/우 각각 목표 1')).not.toBeChecked()
  })

  it('supports inline add picker and row swap picker in benchmark routine mode', async () => {
    const user = userEvent.setup()
    render(
      <WorkoutRoutineModal
        open
        initialRoutine={makeRoutine({ routine_type: 'benchmark' })}
        activityTypes={ACTIVITY_TYPES}
        muscleGroups={MUSCLE_GROUPS}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '운동 루틴 수정' })
    const addActivityBtn = within(dialog).getByRole('button', { name: '+ 활동 추가' })
    await user.click(addActivityBtn)
    const addPicker = within(dialog).getByRole('group', { name: '활동 추가' })
    await user.click(within(addPicker).getByRole('button', { name: /벤치프레스/ }))

    const changeBtn1 = within(dialog).getByRole('button', { name: '활동 1 변경' })
    const row1 = changeBtn1.closest('li')!
    expect(within(row1).getByText('벤치프레스')).toBeInTheDocument()
    expect(within(row1).getByText('가슴')).toBeInTheDocument()
    expect(within(row1).queryByText('개별 활동')).not.toBeInTheDocument()

    await user.selectOptions(within(row1).getByLabelText('측정 단위 1'), 'kg')
    await user.click(changeBtn1)
    const swapPicker = within(row1).getByRole('group', { name: '활동 1 변경' })
    await user.click(within(swapPicker).getByRole('button', { name: /전체\s*4/ }))
    await user.click(within(swapPicker).getByRole('button', { name: /풀업/ }))
    expect(within(row1).getByText('풀업')).toBeInTheDocument()
    expect((within(row1).getByLabelText('측정 단위 1') as HTMLSelectElement).value).toBe('kg')
  })
})
