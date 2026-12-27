import type { FormEvent } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FieldPresetChips } from './FieldPresetChips'

describe('FieldPresetChips IME guard and accessibility', () => {
  it('labels the new preset input, blocks Enter submission during IME composition, submits on normal Enter, and announces errors with role="alert"', async () => {
    const onAddPreset = vi.fn(async () => ({ ok: true }))
    const onFormSubmit = vi.fn((e: FormEvent) => e.preventDefault())

    render(
      <form onSubmit={onFormSubmit}>
        <FieldPresetChips
          fieldKey="menu"
          mode="append"
          currentValue=""
          presets={[]}
          onApply={vi.fn()}
          onAddPreset={onAddPreset}
          onDeletePreset={vi.fn(async () => {})}
        />
      </form>,
    )

    fireEvent.click(screen.getByRole('button', { name: '+ 추가' }))

    const input = screen.getByLabelText('새 프리셋 입력')
    fireEvent.change(input, { target: { value: '고구마' } })

    // Standard IME composition (isComposing: true) — must also prevent enclosing form submit
    const composingAllowed = fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(composingAllowed).toBe(false)
    expect(onAddPreset).not.toHaveBeenCalled()
    expect(onFormSubmit).not.toHaveBeenCalled()

    // Safari WebKit bug 165004 fallback (keyCode: 229, isComposing: false) — must also prevent enclosing form submit
    const safari229Allowed = fireEvent.keyDown(input, { key: 'Enter', isComposing: false, keyCode: 229 })
    expect(safari229Allowed).toBe(false)
    expect(onAddPreset).not.toHaveBeenCalled()
    expect(onFormSubmit).not.toHaveBeenCalled()

    // Normal Enter submits preset without submitting enclosing form
    const normalAllowed = fireEvent.keyDown(input, { key: 'Enter', isComposing: false, keyCode: 13 })
    expect(normalAllowed).toBe(false)
    await waitFor(() => {
      expect(onAddPreset).toHaveBeenCalledTimes(1)
    })
    expect(onAddPreset).toHaveBeenCalledWith('menu', '고구마')
    expect(onFormSubmit).not.toHaveBeenCalled()

    // Re-open and trigger validation error -> role="alert"
    fireEvent.click(screen.getByRole('button', { name: '+ 추가' }))
    fireEvent.click(screen.getByRole('button', { name: '확인' }))
    expect(screen.getByRole('alert')).toHaveTextContent('값을 입력해 주세요.')
  })

  it('exposes async preset save errors with role="alert"', async () => {
    const onAddPreset = vi.fn(async () => ({ ok: false, error: '중복된 프리셋입니다.' }))

    render(
      <FieldPresetChips
        fieldKey="menu"
        mode="append"
        currentValue=""
        presets={[]}
        onApply={vi.fn()}
        onAddPreset={onAddPreset}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '+ 추가' }))
    const input = screen.getByLabelText('새 프리셋 입력')
    fireEvent.change(input, { target: { value: '사과' } })
    fireEvent.click(screen.getByRole('button', { name: '확인' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('중복된 프리셋입니다.')
  })

  it('renders borderless 30px rounded-lg choice chips with .ft-touch-target and ghost + 추가 / 편집 actions', () => {
    render(
      <FieldPresetChips
        fieldKey="menu"
        mode="append"
        currentValue="사과, 바나나"
        presets={[
          {
            id: 1,
            tracker_id: 1,
            activity_type_id: 1,
            field_key: 'menu',
            value: '사과',
            display_order: 0,
            created_by: 1,
            created_at: '',
            updated_at: '',
          },
          {
            id: 2,
            tracker_id: 1,
            activity_type_id: 1,
            field_key: 'menu',
            value: '고구마',
            display_order: 1,
            created_by: 1,
            created_at: '',
            updated_at: '',
          },
        ]}
        onApply={vi.fn()}
        onAddPreset={vi.fn(async () => ({ ok: true }))}
        onDeletePreset={vi.fn(async () => {})}
      />,
    )

    const activeChip = screen.getByRole('button', { name: '사과' })
    expect(activeChip).toHaveAttribute('aria-pressed', 'true')
    expect(activeChip).toHaveClass('ft-touch-target', 'h-[30px]', 'rounded-lg', 'bg-[var(--ft-accent-soft)]')
    expect(activeChip).not.toHaveClass('rounded-full', 'border')

    const idleChip = screen.getByRole('button', { name: '고구마' })
    expect(idleChip).toHaveAttribute('aria-pressed', 'false')
    expect(idleChip).toHaveClass('ft-touch-target', 'h-[30px]', 'rounded-lg', 'bg-[var(--ft-bg-subtle)]')
    expect(idleChip).not.toHaveClass('rounded-full', 'border')

    const quickSave = screen.getByRole('button', { name: '+ "사과, 바나나" 저장' })
    expect(quickSave).toHaveClass('ft-touch-target', 'h-[30px]', 'rounded-lg', 'max-w-full')
    expect(quickSave).not.toHaveClass('rounded-full', 'border', 'truncate')
    expect(quickSave.firstElementChild).toHaveClass('min-w-0', 'truncate')

    const addBtn = screen.getByRole('button', { name: '+ 추가' })
    expect(addBtn).toHaveClass('ft-touch-target', 'rounded-lg', 'shrink-0', 'whitespace-nowrap')
    expect(addBtn).not.toHaveClass('rounded-full', 'border', 'border-dashed')

    const editBtn = screen.getByRole('button', { name: '편집' })
    expect(editBtn).toHaveClass('ft-touch-target', 'rounded-lg', 'shrink-0', 'whitespace-nowrap')
    expect(editBtn).not.toHaveClass('rounded-full', 'border')

    fireEvent.click(editBtn)
    const editChip = screen.getByText('사과').closest('span')
    expect(editChip?.parentElement).toHaveClass('rounded-lg', 'h-[30px]')
    expect(editChip?.parentElement).not.toHaveClass('rounded-full', 'border')
  })
})
