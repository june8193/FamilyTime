import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem } from '../types/tracker'
import { QuickOrderModal } from './QuickOrderModal'

const SAMPLE_TYPES: ActivityTypeItem[] = [
  {
    id: 1,
    tracker_id: null,
    category: 'babycare',
    code: 'sleep',
    name: '수면',
    source_type: 'built-in',
    supports_timer: true,
    display_order: 1,
    field_schema: null,
  },
  {
    id: 2,
    tracker_id: null,
    category: 'babycare',
    code: 'formula',
    name: '분유',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 2,
    field_schema: null,
  },
  {
    id: 3,
    tracker_id: null,
    category: 'babycare',
    code: 'diaper',
    name: '기저귀',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 3,
    field_schema: null,
  },
]

function withViewTransitionAndReducedMotion(
  reducedMotion: boolean,
  run: (startViewTransition: ReturnType<typeof vi.fn>) => Promise<void> | void,
) {
  const startViewTransition = vi.fn((cb: () => void) => {
    cb()
    return { finished: Promise.resolve() }
  })
  const docWithTransition = document as unknown as {
    startViewTransition?: (cb: () => void) => unknown
  }
  const originalStartViewTransition = docWithTransition.startViewTransition
  docWithTransition.startViewTransition = startViewTransition

  const originalMatchMedia = window.matchMedia
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reducedMotion && query === '(prefers-reduced-motion: reduce)',
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    onchange: null,
    dispatchEvent: vi.fn(),
  }))

  const cleanup = () => {
    docWithTransition.startViewTransition = originalStartViewTransition
    window.matchMedia = originalMatchMedia
  }

  const result = run(startViewTransition)
  if (result && typeof (result as Promise<void>).finally === 'function') {
    return (result as Promise<void>).finally(cleanup)
  }
  cleanup()
  return result
}

describe('QuickOrderModal', () => {
  it('renders as native <dialog> with close button only and announces + saves immediately on keyboard reorder', async () => {
    await withViewTransitionAndReducedMotion(false, async (startViewTransition) => {
      const user = userEvent.setup()
      const onSave = vi.fn()
      const onClose = vi.fn()
      render(<QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={onSave} onClose={onClose} />)

      const dialog = screen.getByRole('dialog', { name: '기록 순서 변경' })
      expect(dialog.tagName).toBe('DIALOG')
      expect(dialog).not.toHaveAttribute('role')
      expect(dialog).not.toHaveAttribute('aria-modal')
      expect(dialog).toHaveAttribute('aria-labelledby')

      expect(within(dialog).queryByRole('button', { name: /위로/ })).not.toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: /아래로/ })).not.toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: '저장' })).not.toBeInTheDocument()
      expect(within(dialog).queryByRole('button', { name: '취소' })).not.toBeInTheDocument()
      expect(within(dialog).getByRole('button', { name: '닫기' })).toBeInTheDocument()

      const sleepRow = screen.getByTestId('reorder-item-sleep')
      const sleepHandle = within(sleepRow).getByRole('button', { name: /수면.*순서 변경/ })
      sleepHandle.focus()
      await user.keyboard('{ArrowDown}')

      expect(startViewTransition).toHaveBeenCalledTimes(1)
      expect(within(dialog).getByRole('status')).toHaveTextContent('수면 항목을 2번째로 이동했습니다.')
      expect(onSave).toHaveBeenCalledTimes(1)
      expect(onSave).toHaveBeenLastCalledWith(['formula', 'sleep', 'diaper'])
      expect(onClose).not.toHaveBeenCalled()
    })
  })

  it('skips startViewTransition when prefers-reduced-motion: reduce is active', async () => {
    await withViewTransitionAndReducedMotion(true, async (startViewTransition) => {
      const user = userEvent.setup()
      const onSave = vi.fn()
      render(<QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={onSave} onClose={vi.fn()} />)

      const dialog = screen.getByRole('dialog', { name: '기록 순서 변경' })
      const formulaRow = screen.getByTestId('reorder-item-formula')
      const formulaHandle = within(formulaRow).getByRole('button', { name: /분유.*순서 변경/ })
      formulaHandle.focus()
      await user.keyboard('{ArrowUp}')

      expect(startViewTransition).not.toHaveBeenCalled()
      expect(within(dialog).getByRole('status')).toHaveTextContent('분유 항목을 1번째로 이동했습니다.')
      expect(onSave).toHaveBeenCalledWith(['formula', 'sleep', 'diaper'])
    })
  })

  it('saves immediately on pointer drag drop and closes via 닫기 button', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    const onClose = vi.fn()
    render(<QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={onSave} onClose={onClose} />)

    const dialog = screen.getByRole('dialog', { name: '기록 순서 변경' })
    within(dialog)
      .getAllByRole('listitem')
      .forEach((row, index) => {
        const top = index * 48
        vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
          x: 0,
          y: top,
          top,
          left: 0,
          right: 300,
          bottom: top + 40,
          width: 300,
          height: 40,
          toJSON: () => ({}),
        })
      })

    const diaperHandle = within(dialog).getByRole('button', { name: /기저귀.*순서 변경/ })
    fireEvent.pointerDown(diaperHandle, { pointerId: 1, button: 0, clientY: 116 })
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 1, clientY: 10 })

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave).toHaveBeenLastCalledWith(['diaper', 'sleep', 'formula'])

    await user.click(within(dialog).getByRole('button', { name: '닫기' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})
