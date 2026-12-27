import type { FormEvent } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MultiSelectChipField } from './MultiSelectChipField'

describe('MultiSelectChipField IME guard and accessibility', () => {
  it('blocks Enter submission during IME composition, submits on normal Enter, and exposes errors with role="alert"', async () => {
    const onUpdateOptions = vi.fn(async () => null)
    const onFormSubmit = vi.fn((e: FormEvent) => e.preventDefault())

    render(
      <form onSubmit={onFormSubmit}>
        <MultiSelectChipField
          legend="주종"
          options={['맥주']}
          selectedValues={[]}
          disabled={false}
          itemLabel="주종"
          onChangeSelected={vi.fn()}
          onUpdateOptions={onUpdateOptions}
        />
      </form>,
    )

    fireEvent.click(screen.getByRole('button', { name: '+ 주종 추가' }))

    const input = screen.getByLabelText('새 주종 이름')
    fireEvent.change(input, { target: { value: '하이볼' } })

    // Standard IME composition (isComposing: true) — must also prevent enclosing form submit
    const composingAllowed = fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(composingAllowed).toBe(false)
    expect(onUpdateOptions).not.toHaveBeenCalled()
    expect(onFormSubmit).not.toHaveBeenCalled()

    // Safari WebKit bug 165004 fallback (keyCode: 229, isComposing: false) — must also prevent enclosing form submit
    const safari229Allowed = fireEvent.keyDown(input, { key: 'Enter', isComposing: false, keyCode: 229 })
    expect(safari229Allowed).toBe(false)
    expect(onUpdateOptions).not.toHaveBeenCalled()
    expect(onFormSubmit).not.toHaveBeenCalled()

    // Normal Enter submits option without submitting enclosing form
    const normalAllowed = fireEvent.keyDown(input, { key: 'Enter', isComposing: false, keyCode: 13 })
    expect(normalAllowed).toBe(false)
    await waitFor(() => {
      expect(onUpdateOptions).toHaveBeenCalledTimes(1)
    })
    expect(onUpdateOptions).toHaveBeenCalledWith(['맥주', '하이볼'])
    expect(onFormSubmit).not.toHaveBeenCalled()

    // Re-open and trigger duplicate error -> role="alert"
    fireEvent.click(screen.getByRole('button', { name: '+ 주종 추가' }))
    const dupInput = screen.getByLabelText('새 주종 이름')
    fireEvent.change(dupInput, { target: { value: '맥주' } })
    fireEvent.click(screen.getByRole('button', { name: '추가' }))
    expect(screen.getByRole('alert')).toHaveTextContent('이미 있는 주종입니다.')
  })

  it('exposes async option update errors with role="alert"', async () => {
    const onUpdateOptions = vi.fn(async () => '옵션 저장에 실패했습니다.')

    render(
      <MultiSelectChipField
        legend="주종"
        options={['맥주']}
        selectedValues={[]}
        disabled={false}
        itemLabel="주종"
        onChangeSelected={vi.fn()}
        onUpdateOptions={onUpdateOptions}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '+ 주종 추가' }))
    fireEvent.change(screen.getByLabelText('새 주종 이름'), { target: { value: '사케' } })
    fireEvent.click(screen.getByRole('button', { name: '추가' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('옵션 저장에 실패했습니다.')
  })

  it('renders borderless 30px rounded-lg choice chips with .ft-touch-target and ghost manage actions while preserving teal tone', () => {
    render(
      <MultiSelectChipField
        legend="주종"
        options={['맥주', '와인']}
        selectedValues={['맥주']}
        disabled={false}
        tone="teal"
        itemLabel="주종"
        onChangeSelected={vi.fn()}
        onUpdateOptions={vi.fn(async () => null)}
      />,
    )

    const selectedInput = screen.getByLabelText('맥주')
    expect(selectedInput).toHaveClass('sr-only')
    expect(selectedInput).not.toHaveClass('visually-hidden')

    const selectedLabel = selectedInput.closest('label')
    const idleLabel = screen.getByLabelText('와인').closest('label')
    expect(selectedLabel).toHaveClass('ft-touch-target', 'h-[30px]', 'rounded-lg', 'bg-[var(--ft-timer-bg)]', 'text-[var(--ft-timer-text)]')
    expect(selectedLabel).not.toHaveClass('ft-radio-chip', 'border', 'rounded-full')
    expect(idleLabel).toHaveClass('ft-touch-target', 'h-[30px]', 'rounded-lg', 'bg-[var(--ft-bg-subtle)]')
    expect(idleLabel).not.toHaveClass('ft-radio-chip', 'border', 'rounded-full')

    const addBtn = screen.getByRole('button', { name: '+ 주종 추가' })
    expect(addBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(addBtn).not.toHaveClass('rounded-full', 'border', 'border-dashed')

    const editBtn = screen.getByRole('button', { name: '편집' })
    expect(editBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(editBtn).not.toHaveClass('rounded-full', 'border')

    fireEvent.click(editBtn)
    const editChip = screen.getByText('맥주').parentElement
    expect(editChip).toHaveClass('h-[30px]', 'rounded-lg')
    expect(editChip).not.toHaveClass('rounded-full', 'border')
  })
})
