import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem } from '../types/tracker'
import { getFallbackColorForCode } from '../utils/activityColor'
import { QuickActionBar } from './QuickActionBar'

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

function setScrollMetrics(
  el: HTMLElement,
  metrics: { scrollLeft: number; clientWidth: number; scrollWidth: number },
) {
  Object.defineProperty(el, 'scrollLeft', {
    configurable: true,
    writable: true,
    value: metrics.scrollLeft,
  })
  Object.defineProperty(el, 'clientWidth', {
    configurable: true,
    value: metrics.clientWidth,
  })
  Object.defineProperty(el, 'scrollWidth', {
    configurable: true,
    value: metrics.scrollWidth,
  })
}

describe('QuickActionBar scroll fade fallback', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('keeps .more-start off at scrollLeft = 0 and toggles .more-start/.more-end with 4px deadzone on scroll', () => {
    vi.spyOn(CSS, 'supports').mockReturnValue(false)

    const resizeCallbacks: Array<() => void> = []
    const disconnectSpy = vi.fn()
    class MockResizeObserver {
      constructor(cb: () => void) {
        resizeCallbacks.push(cb)
      }
      observe() {}
      disconnect() {
        disconnectSpy()
      }
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver)

    const { unmount } = render(
      <QuickActionBar
        activityTypes={SAMPLE_TYPES}
        myRole="Editor"
        largeTextMode={false}
        onOpenReorder={vi.fn()}
        onSelectActivityType={vi.fn()}
      />,
    )

    const scroller = screen.getByTestId('quick-action-bar')
    expect(scroller).toHaveClass('ft-quick-scroller', 'overflow-x-auto', 'flex-nowrap')
    expect(scroller.className).toMatch(/\bpx-(0\.5|1)\b/)

    // Simulate mobile overflow: clientWidth=320, scrollWidth=600, scrollLeft=0
    setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 320, scrollWidth: 600 })
    act(() => {
      for (const cb of resizeCallbacks) cb()
    })

    expect(scroller).not.toHaveClass('more-start')
    expect(scroller).toHaveClass('more-end')

    // Within 4px deadzone at start: .more-start remains off
    scroller.scrollLeft = 4
    fireEvent.scroll(scroller)
    expect(scroller).not.toHaveClass('more-start')
    expect(scroller).toHaveClass('more-end')

    // Past 4px deadzone: .more-start turns on
    scroller.scrollLeft = 5
    fireEvent.scroll(scroller)
    expect(scroller).toHaveClass('more-start')
    expect(scroller).toHaveClass('more-end')

    // Within 4px of end (276 + 320 = 596 >= 600 - 4): .more-end turns off
    scroller.scrollLeft = 276
    fireEvent.scroll(scroller)
    expect(scroller).toHaveClass('more-start')
    expect(scroller).not.toHaveClass('more-end')

    // Back to 0: .more-start turns off, .more-end turns back on
    scroller.scrollLeft = 0
    fireEvent.scroll(scroller)
    expect(scroller).not.toHaveClass('more-start')
    expect(scroller).toHaveClass('more-end')

    // Resize so content fits without overflow: both classes off
    setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 600, scrollWidth: 600 })
    act(() => {
      for (const cb of resizeCallbacks) cb()
    })
    expect(scroller).not.toHaveClass('more-start')
    expect(scroller).not.toHaveClass('more-end')

    unmount()
    expect(disconnectSpy).toHaveBeenCalled()
  })

  it('falls back to window resize when ResizeObserver is unavailable', () => {
    vi.spyOn(CSS, 'supports').mockReturnValue(false)
    vi.stubGlobal('ResizeObserver', undefined)

    const { unmount } = render(
      <QuickActionBar
        activityTypes={SAMPLE_TYPES}
        myRole="Editor"
        largeTextMode={false}
        onOpenReorder={vi.fn()}
        onSelectActivityType={vi.fn()}
      />,
    )

    const scroller = screen.getByTestId('quick-action-bar')
    setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 320, scrollWidth: 500 })
    fireEvent(window, new Event('resize'))

    expect(scroller).not.toHaveClass('more-start')
    expect(scroller).toHaveClass('more-end')

    setScrollMetrics(scroller, { scrollLeft: 0, clientWidth: 500, scrollWidth: 500 })
    fireEvent(window, new Event('resize'))

    expect(scroller).not.toHaveClass('more-start')
    expect(scroller).not.toHaveClass('more-end')

    unmount()
  })

  it('skips fallback classes when CSS scroll-driven animation-timeline is supported', () => {
    vi.spyOn(CSS, 'supports').mockReturnValue(true)

    render(
      <QuickActionBar
        activityTypes={SAMPLE_TYPES}
        myRole="Editor"
        largeTextMode={false}
        onOpenReorder={vi.fn()}
        onSelectActivityType={vi.fn()}
      />,
    )

    const scroller = screen.getByTestId('quick-action-bar')
    setScrollMetrics(scroller, { scrollLeft: 50, clientWidth: 320, scrollWidth: 600 })
    fireEvent.scroll(scroller)

    expect(scroller).not.toHaveClass('more-start')
    expect(scroller).not.toHaveClass('more-end')
  })
})

describe('QuickActionBar activity colors', () => {
  it('applies data-activity-color, tinted icon badge, and hover color classes to each button', () => {
    const types: ActivityTypeItem[] = [
      ...SAMPLE_TYPES,
      {
        id: 4,
        tracker_id: 1,
        category: 'babycare',
        code: 'custom_play',
        name: '놀이',
        source_type: 'custom',
        supports_timer: false,
        display_order: 4,
        color: 'rose',
        field_schema: null,
      },
      {
        id: 5,
        tracker_id: 1,
        category: 'babycare',
        code: 'custom_music',
        name: '음악',
        source_type: 'custom',
        supports_timer: false,
        display_order: 5,
        color: null,
        field_schema: null,
      },
    ]

    render(
      <QuickActionBar
        activityTypes={types}
        myRole="Editor"
        largeTextMode={false}
        onOpenReorder={vi.fn()}
        onSelectActivityType={vi.fn()}
      />,
    )

    const sleepBtn = screen.getByRole('button', { name: '수면' })
    expect(sleepBtn).toHaveAttribute('data-activity-color', 'indigo')
    expect(sleepBtn).toHaveClass('hover:border-[var(--ft-at-bar)]', 'hover:bg-[var(--ft-at-bg)]')
    expect(sleepBtn.querySelector('[data-testid="quick-action-icon-badge"]')).toHaveClass(
      'bg-[var(--ft-at-bg)]',
      'text-[var(--ft-at-fg)]',
    )

    expect(screen.getByRole('button', { name: '분유' })).toHaveAttribute('data-activity-color', 'amber')
    expect(screen.getByRole('button', { name: '기저귀' })).toHaveAttribute('data-activity-color', 'teal')
    expect(screen.getByRole('button', { name: '놀이' })).toHaveAttribute('data-activity-color', 'rose')
    expect(screen.getByRole('button', { name: '음악' })).toHaveAttribute(
      'data-activity-color',
      getFallbackColorForCode('custom_music'),
    )
  })

  it('applies customized representative color overrides on built-in activity types', () => {
    const customized: ActivityTypeItem[] = [
      { ...SAMPLE_TYPES[0], color: 'pink' },
      { ...SAMPLE_TYPES[1], color: null },
      { ...SAMPLE_TYPES[2], color: 'yellow', subtype_colors: { 소변: 'brown' } },
    ]

    render(
      <QuickActionBar
        activityTypes={customized}
        myRole="Editor"
        largeTextMode={false}
        onOpenReorder={vi.fn()}
        onSelectActivityType={vi.fn()}
      />,
    )

    const sleepBtn = screen.getByRole('button', { name: '수면' })
    expect(sleepBtn).toHaveAttribute('data-activity-color', 'pink')
    expect(sleepBtn.querySelector('[data-testid="quick-action-icon-badge"]')).toHaveClass(
      'bg-[var(--ft-at-bg)]',
      'text-[var(--ft-at-fg)]',
    )
    expect(screen.getByRole('button', { name: '분유' })).toHaveAttribute('data-activity-color', 'amber')
    expect(screen.getByRole('button', { name: '기저귀' })).toHaveAttribute('data-activity-color', 'yellow')
  })

  it('disables only timer activity types in pendingTimerActivityTypeIds while allowing consecutive clicks on others', () => {
    const onSelect = vi.fn()
    render(
      <QuickActionBar
        activityTypes={SAMPLE_TYPES}
        myRole="Editor"
        largeTextMode={false}
        pendingTimerActivityTypeIds={new Set([1])}
        onOpenReorder={vi.fn()}
        onSelectActivityType={onSelect}
      />,
    )

    const sleepBtn = screen.getByRole('button', { name: '수면' })
    const formulaBtn = screen.getByRole('button', { name: '분유' })
    const diaperBtn = screen.getByRole('button', { name: '기저귀' })

    expect(sleepBtn).toBeDisabled()
    expect(formulaBtn).not.toBeDisabled()
    expect(diaperBtn).not.toBeDisabled()

    fireEvent.click(formulaBtn)
    fireEvent.click(diaperBtn)
    expect(onSelect).toHaveBeenCalledTimes(2)
  })
})
