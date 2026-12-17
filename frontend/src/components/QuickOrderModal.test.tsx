import { fireEvent, render, screen, within } from '@testing-library/react'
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
  run: (startViewTransition: ReturnType<typeof vi.fn>) => void,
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

  try {
    run(startViewTransition)
  } finally {
    docWithTransition.startViewTransition = originalStartViewTransition
    window.matchMedia = originalMatchMedia
  }
}

describe('QuickOrderModal', () => {
  it('renders as native <dialog> with aria-labelledby and announces reorder once via role="status"', () => {
    withViewTransitionAndReducedMotion(false, (startViewTransition) => {
      render(<QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={vi.fn()} onClose={vi.fn()} />)

      const dialog = screen.getByRole('dialog', { name: '퀵액션 순서 변경' })
      expect(dialog.tagName).toBe('DIALOG')
      expect(dialog).not.toHaveAttribute('role')
      expect(dialog).not.toHaveAttribute('aria-modal')
      expect(dialog).toHaveAttribute('aria-labelledby')

      const sleepRow = screen.getByTestId('reorder-item-sleep')
      fireEvent.click(within(sleepRow).getByRole('button', { name: '아래로' }))

      expect(startViewTransition).toHaveBeenCalledTimes(1)
      expect(within(dialog).getByRole('status')).toHaveTextContent('수면 항목을 2번째로 이동했습니다.')
    })
  })

  it('skips startViewTransition when prefers-reduced-motion: reduce is active', () => {
    withViewTransitionAndReducedMotion(true, (startViewTransition) => {
      render(<QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={vi.fn()} onClose={vi.fn()} />)

      const dialog = screen.getByRole('dialog', { name: '퀵액션 순서 변경' })
      const formulaRow = screen.getByTestId('reorder-item-formula')
      fireEvent.click(within(formulaRow).getByRole('button', { name: '위로' }))

      expect(startViewTransition).not.toHaveBeenCalled()
      expect(within(dialog).getByRole('status')).toHaveTextContent('분유 항목을 1번째로 이동했습니다.')
    })
  })
})
