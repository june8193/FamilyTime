import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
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
    expect(dialog.querySelector('.ft-safe-bottom')).toBeNull()

    const form = dialog.querySelector('form')!
    expect(form).not.toBeNull()
    expect(form.id).toBeTruthy()

    const scrollContainer = form.parentElement!
    expect(scrollContainer).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto')

    const cancelButtons = within(dialog).getAllByRole('button', { name: '취소' })
    const saveButtons = within(dialog).getAllByRole('button', { name: '저장' })
    expect(cancelButtons).toHaveLength(1)
    expect(saveButtons).toHaveLength(1)
    expect(within(dialog).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument()

    const cancelBtn = cancelButtons[0]
    const saveBtn = saveButtons[0]
    expect(cancelBtn).toHaveClass('shrink-0', 'whitespace-nowrap')
    expect(saveBtn).toHaveClass('shrink-0', 'whitespace-nowrap')
    expect(saveBtn).toHaveAttribute('type', 'submit')
    expect(saveBtn).toHaveAttribute('form', form.id)
    expect(scrollContainer).not.toContainElement(cancelBtn)
    expect(scrollContainer).not.toContainElement(saveBtn)
    expect(scrollContainer).not.toContainElement(within(dialog).getByRole('heading', { name: '운동 루틴 수정' }))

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
    const form = dialog.querySelector('form')!
    const scrollContainer = form.parentElement!

    // Client validation error scrolls body back to top and shows alert right above the form
    scrollContainer.scrollTop = 240
    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    const validationAlert = await within(dialog).findByRole('alert')
    expect(validationAlert).toHaveTextContent('루틴 이름을 입력해 주세요.')
    expect(scrollContainer.firstElementChild).toBe(validationAlert)
    expect(scrollContainer.scrollTop).toBe(0)
    expect(onSave).not.toHaveBeenCalled()

    // Server error also scrolls body back to top and keeps modal open
    await user.type(within(dialog).getByLabelText('루틴 이름'), '새 루틴')
    scrollContainer.scrollTop = 320
    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1)
    })
    const serverAlert = await within(dialog).findByRole('alert')
    expect(serverAlert).toHaveTextContent('루틴 저장 서버 오류')
    expect(scrollContainer.firstElementChild).toBe(serverAlert)
    expect(scrollContainer.scrollTop).toBe(0)
    expect(onClose).not.toHaveBeenCalled()
  })
})
