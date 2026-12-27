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

function withScopedViewTransitionAndReducedMotion(
  options: {
    scopedSupported?: boolean
    documentSupported?: boolean
    reducedMotion?: boolean
    rejectReady?: boolean
  },
  run: (spies: {
    elementStartViewTransition: ReturnType<typeof vi.fn>
    documentStartViewTransition: ReturnType<typeof vi.fn>
  }) => Promise<void> | void,
) {
  const {
    scopedSupported = true,
    documentSupported = false,
    reducedMotion = false,
    rejectReady = false,
  } = options

  const elementStartViewTransition = vi.fn((cb: () => void) => {
    cb()
    return {
      finished: Promise.resolve(),
      ready: rejectReady ? Promise.reject(new DOMException('Skipped', 'AbortError')) : Promise.resolve(),
    }
  })
  const documentStartViewTransition = vi.fn((cb: () => void) => {
    cb()
    return { finished: Promise.resolve(), ready: Promise.resolve() }
  })

  const proto = Element.prototype as unknown as {
    startViewTransition?: (cb: () => void) => unknown
  }
  const hadOwnElementMethod = Object.hasOwn(proto, 'startViewTransition')
  const originalElementMethod = proto.startViewTransition
  if (scopedSupported) {
    Object.defineProperty(proto, 'startViewTransition', {
      value: elementStartViewTransition,
      configurable: true,
      writable: true,
    })
  } else {
    delete proto.startViewTransition
  }

  const docWithTransition = document as unknown as {
    startViewTransition?: (cb: () => void) => unknown
  }
  const hadOwnDocMethod = Object.hasOwn(docWithTransition, 'startViewTransition')
  const originalDocMethod = docWithTransition.startViewTransition
  if (documentSupported) {
    Object.defineProperty(docWithTransition, 'startViewTransition', {
      value: documentStartViewTransition,
      configurable: true,
      writable: true,
    })
  } else {
    delete docWithTransition.startViewTransition
  }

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
    if (hadOwnElementMethod) {
      Object.defineProperty(proto, 'startViewTransition', {
        value: originalElementMethod,
        configurable: true,
        writable: true,
      })
    } else {
      delete proto.startViewTransition
    }
    if (hadOwnDocMethod) {
      Object.defineProperty(docWithTransition, 'startViewTransition', {
        value: originalDocMethod,
        configurable: true,
        writable: true,
      })
    } else {
      delete docWithTransition.startViewTransition
    }
    window.matchMedia = originalMatchMedia
  }

  const result = run({ elementStartViewTransition, documentStartViewTransition })
  if (result && typeof (result as Promise<void>).finally === 'function') {
    return (result as Promise<void>).finally(cleanup)
  }
  cleanup()
  return result
}

describe('QuickOrderModal', () => {
  it('renders as native <dialog> with close button only and uses element-scoped startViewTransition on keyboard reorder', async () => {
    await withScopedViewTransitionAndReducedMotion(
      { scopedSupported: true, documentSupported: true, reducedMotion: false },
      async ({ elementStartViewTransition, documentStartViewTransition }) => {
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

        const list = within(dialog).getByRole('list')
        const sleepRow = screen.getByTestId('reorder-item-sleep')
        const sleepHandle = within(sleepRow).getByRole('button', { name: /수면.*순서 변경/ })
        sleepHandle.focus()
        await user.keyboard('{ArrowDown}')

        expect(elementStartViewTransition).toHaveBeenCalledTimes(1)
        expect(elementStartViewTransition.mock.instances[0]).toBe(list)
        expect(documentStartViewTransition).not.toHaveBeenCalled()
        expect(within(dialog).getByRole('status')).toHaveTextContent('수면 항목을 2번째로 이동했습니다.')
        expect(onSave).toHaveBeenCalledTimes(1)
        expect(onSave).toHaveBeenLastCalledWith(['formula', 'sleep', 'diaper'])
        expect(onClose).not.toHaveBeenCalled()
      },
    )
  })

  it('updates immediately without falling back to document.startViewTransition when Element.prototype.startViewTransition is unsupported', async () => {
    await withScopedViewTransitionAndReducedMotion(
      { scopedSupported: false, documentSupported: true, reducedMotion: false },
      async ({ elementStartViewTransition, documentStartViewTransition }) => {
        const user = userEvent.setup()
        const onSave = vi.fn()
        render(<QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={onSave} onClose={vi.fn()} />)

        const dialog = screen.getByRole('dialog', { name: '기록 순서 변경' })
        const sleepHandle = within(dialog).getByRole('button', { name: /수면.*순서 변경/ })
        sleepHandle.focus()
        await user.keyboard('{ArrowDown}')

        expect(elementStartViewTransition).not.toHaveBeenCalled()
        expect(documentStartViewTransition).not.toHaveBeenCalled()
        expect(within(dialog).getByRole('status')).toHaveTextContent('수면 항목을 2번째로 이동했습니다.')
        expect(onSave).toHaveBeenCalledWith(['formula', 'sleep', 'diaper'])
      },
    )
  })

  it('swallows ready promise rejections when scoped transitions are skipped by rapid reorders', async () => {
    const unhandledRejections: unknown[] = []
    const onUnhandled = (reason: unknown) => {
      unhandledRejections.push(reason)
    }
    process.on('unhandledRejection', onUnhandled)

    try {
      await withScopedViewTransitionAndReducedMotion(
        { scopedSupported: true, reducedMotion: false, rejectReady: true },
        async ({ elementStartViewTransition }) => {
          const user = userEvent.setup()
          const onSave = vi.fn()
          render(<QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={onSave} onClose={vi.fn()} />)

          const sleepHandle = screen.getByRole('button', { name: /수면.*순서 변경/ })
          sleepHandle.focus()
          await user.keyboard('{ArrowDown}')
          await Promise.resolve()
          await Promise.resolve()

          expect(elementStartViewTransition).toHaveBeenCalledTimes(1)
          expect(onSave).toHaveBeenCalledWith(['formula', 'sleep', 'diaper'])
        },
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(unhandledRejections).toEqual([])
    } finally {
      process.off('unhandledRejection', onUnhandled)
    }
  })

  it('skips startViewTransition when prefers-reduced-motion: reduce is active', async () => {
    await withScopedViewTransitionAndReducedMotion(
      { scopedSupported: true, documentSupported: true, reducedMotion: true },
      async ({ elementStartViewTransition, documentStartViewTransition }) => {
        const user = userEvent.setup()
        const onSave = vi.fn()
        render(<QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={onSave} onClose={vi.fn()} />)

        const dialog = screen.getByRole('dialog', { name: '기록 순서 변경' })
        const formulaRow = screen.getByTestId('reorder-item-formula')
        const formulaHandle = within(formulaRow).getByRole('button', { name: /분유.*순서 변경/ })
        formulaHandle.focus()
        await user.keyboard('{ArrowUp}')

        expect(elementStartViewTransition).not.toHaveBeenCalled()
        expect(documentStartViewTransition).not.toHaveBeenCalled()
        expect(within(dialog).getByRole('status')).toHaveTextContent('분유 항목을 1번째로 이동했습니다.')
        expect(onSave).toHaveBeenCalledWith(['formula', 'sleep', 'diaper'])
      },
    )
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
