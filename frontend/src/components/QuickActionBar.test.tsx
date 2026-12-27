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
        onOpenReorder={vi.fn()}
        onSelectActivityType={vi.fn()}
      />,
    )

    const sleepBtn = screen.getByRole('button', { name: '수면' })
    expect(sleepBtn).toHaveAttribute('data-activity-color', 'indigo')
    expect(sleepBtn).not.toHaveClass('border')
    expect(sleepBtn.querySelector('[data-testid="quick-action-icon-badge"]')).toHaveClass(
      'h-12',
      'w-12',
      'rounded-2xl',
      'bg-[var(--ft-at-bg)]',
      'text-[var(--ft-at-fg)]',
    )

    expect(screen.getByRole('heading', { name: '기록' })).not.toHaveClass(
      'uppercase',
      'tracking-wider',
    )
    const reorderBtn = screen.getByRole('button', { name: '순서 변경' })
    expect(reorderBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(reorderBtn).not.toHaveClass('border')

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

  it('renders borderless top-right 2-character status badges over aligned 48x48 icon tiles with WCAG token contrast', () => {
    const types: ActivityTypeItem[] = [
      ...SAMPLE_TYPES,
      {
        id: 4,
        tracker_id: 1,
        category: 'babycare',
        code: 'bath',
        name: '목욕',
        source_type: 'built-in',
        supports_timer: false,
        display_order: 4,
        field_schema: null,
      },
    ]

    render(
      <QuickActionBar
        activityTypes={types}
        myRole="Editor"
        ruleStatusByActivityTypeId={{
          1: 'active',
          2: 'completed',
          3: 'overdue',
          4: 'restricted',
        }}
        onOpenReorder={vi.fn()}
        onSelectActivityType={vi.fn()}
      />,
    )

    const cases = [
      { name: '수면', label: '권장', expectedClasses: ['bg-[var(--ft-accent)]', 'text-[var(--ft-accent-fg)]'] },
      { name: '분유', label: '완료', expectedClasses: ['bg-[var(--ft-timer-btn)]', 'text-[var(--ft-timer-btn-fg)]'] },
      { name: '기저귀', label: '초과', expectedClasses: ['bg-[var(--ft-warn-text)]', 'text-[var(--ft-accent-fg)]'] },
      { name: '목욕', label: '제한', expectedClasses: ['bg-[var(--ft-danger-text)]', 'text-[var(--ft-danger-fg)]'] },
    ] as const

    for (const { name, label, expectedClasses } of cases) {
      const btn = screen.getByRole('button', { name: new RegExp(name) })
      expect(btn).not.toHaveClass('border', 'ft-touch-target')
      const tile = btn.querySelector('[data-testid="quick-action-icon-badge"]')
      expect(tile).toHaveClass('h-12', 'w-12', 'rounded-2xl')

      const badge = btn.querySelector('[data-testid="quick-action-status-badge"]')
      expect(badge).toHaveTextContent(label)
      expect(badge).toHaveClass('absolute', '-right-1.5', '-top-1.5', 'rounded-md', ...expectedClasses)
      expect(badge).not.toHaveClass('rounded-full', 'border')
      expect(badge?.parentElement).toContainElement(tile as HTMLElement)
    }
  })
})
