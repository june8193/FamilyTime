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
    display_order: 1,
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
})
