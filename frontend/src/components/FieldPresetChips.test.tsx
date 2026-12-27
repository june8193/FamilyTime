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
})
