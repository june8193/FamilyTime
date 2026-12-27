import { render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import { ActiveTimerBanner } from './ActiveTimerBanner'

function makeTimer(overrides: Partial<EntryItem> & { id: number; activity_type_code: string }): EntryItem {
  return {
    tracker_id: 1,
    activity_type_id: overrides.id,
    activity_type_name: overrides.activity_type_code,
    started_at: '2026-12-18T02:50:00Z',
    ended_at: null,
    memo: null,
    details: {},
    created_by: 1,
    created_by_name: '엄마',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-18T02:50:00Z',
    updated_at: '2026-12-18T02:50:00Z',
    ...overrides,
  }
}

describe('ActiveTimerBanner activity colors', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('applies resolved activity/subtype color tokens to running timers (overdue === false)', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T03:00:00Z'))

    const activityTypes: ActivityTypeItem[] = [
      {
        id: 1,
        tracker_id: 1,
        category: 'babycare',
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 1,
        color: 'indigo',
        subtype_colors: { 밤잠: 'pink' },
        field_schema: null,
      },
      {
        id: 2,
        tracker_id: 1,
        category: 'babycare',
        code: 'breastfeeding',
        name: '모유수유',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 2,
        color: 'orange',
        subtype_colors: { 좌: 'violet' },
        field_schema: null,
      },
      {
        id: 3,
        tracker_id: 1,
        category: 'babycare',
        code: 'custom_tummy',
        name: '터미타임',
        source_type: 'custom',
        supports_timer: true,
        display_order: 3,
        color: 'olive',
        field_schema: null,
      },
    ]

    const timers: EntryItem[] = [
      makeTimer({ id: 10, activity_type_id: 1, activity_type_code: 'sleep', details: { sleep_type: '낮잠' } }),
      makeTimer({ id: 11, activity_type_id: 1, activity_type_code: 'sleep', details: { sleep_type: '밤잠' } }),
      makeTimer({ id: 12, activity_type_id: 2, activity_type_code: 'breastfeeding', details: { side: '좌' } }),
      makeTimer({ id: 13, activity_type_id: 3, activity_type_code: 'custom_tummy' }),
    ]

    render(
      <ActiveTimerBanner
        timers={timers}
        activityTypes={activityTypes}
        myRole="Editor"
        onStopTimer={vi.fn(async () => {})}
        onSelectTimer={vi.fn()}
      />,
    )

    const napBanner = screen.getByTestId('active-timer-10')
    expect(napBanner).toHaveAttribute('data-overdue', 'false')
    expect(napBanner).toHaveAttribute('data-activity-color', 'sky')
    expect(napBanner).toHaveClass(
      'bg-[var(--ft-at-bg)]',
      'text-[var(--ft-at-fg)]',
    )
    expect(napBanner).not.toHaveClass('border', 'shadow-sm')
    expect(within(napBanner).getByRole('button', { name: '종료' })).toHaveClass(
      'bg-[var(--ft-at-fg)]',
      'text-[var(--ft-at-bg)]',
    )

    expect(screen.getByTestId('active-timer-11')).toHaveAttribute('data-activity-color', 'pink')
    expect(screen.getByTestId('active-timer-12')).toHaveAttribute('data-activity-color', 'violet')
    expect(screen.getByTestId('active-timer-13')).toHaveAttribute('data-activity-color', 'olive')
  })

  it('preserves --ft-warn-* warning styles and omits data-activity-color when overdue === true', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T12:00:00Z'))

    const activityTypes: ActivityTypeItem[] = [
      {
        id: 1,
        tracker_id: 1,
        category: 'babycare',
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 1,
        color: 'pink',
        subtype_colors: { 낮잠: 'yellow' },
        field_schema: null,
      },
    ]

    const timers: EntryItem[] = [
      makeTimer({
        id: 20,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        started_at: '2026-12-17T00:00:00Z',
        details: { sleep_type: '낮잠' },
      }),
    ]

    render(
      <ActiveTimerBanner
        timers={timers}
        activityTypes={activityTypes}
        myRole="Editor"
        onStopTimer={vi.fn(async () => {})}
        onSelectTimer={vi.fn()}
      />,
    )

    const overdueBanner = screen.getByTestId('active-timer-20')
    expect(overdueBanner).toHaveAttribute('data-overdue', 'true')
    expect(overdueBanner).not.toHaveAttribute('data-activity-color')
    expect(overdueBanner).toHaveClass(
      'bg-[var(--ft-warn-bg)]',
      'text-[var(--ft-warn-text)]',
    )
    expect(overdueBanner).not.toHaveClass('border', 'shadow-sm')
    expect(within(overdueBanner).getByRole('button', { name: '종료' })).toHaveClass(
      'bg-[var(--ft-accent)]',
      'text-[var(--ft-accent-fg)]',
    )
  })

  it('prevents vertical wrapping on 종료 button and 종료를 잊으셨나요? badge', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T03:00:00Z'))

    render(
      <ActiveTimerBanner
        timers={[
          makeTimer({
            id: 30,
            activity_type_id: 1,
            activity_type_code: 'sleep',
            activity_type_name: '아주긴수면활동이름테스트',
            started_at: '2026-12-17T00:00:00Z',
          }),
        ]}
        activityTypes={[]}
        myRole="Editor"
        onStopTimer={vi.fn(async () => {})}
        onSelectTimer={vi.fn()}
      />,
    )

    const banner = screen.getByTestId('active-timer-30')
    const overdueBadge = within(banner).getByText('종료를 잊으셨나요?')
    expect(overdueBadge).toHaveClass('shrink-0', 'whitespace-nowrap', 'rounded-md')
    expect(overdueBadge).not.toHaveClass('rounded-full', 'border')
    expect(within(banner).getByRole('button', { name: '종료' })).toHaveClass('shrink-0', 'whitespace-nowrap')
  })

  it('disables select and stop buttons and shows subtle syncing state for pendingEntryIds', () => {
    const onStop = vi.fn(async () => {})
    const onSelect = vi.fn()
    render(
      <ActiveTimerBanner
        timers={[makeTimer({ id: -1, activity_type_id: 1, activity_type_code: 'sleep', activity_type_name: '수면' })]}
        activityTypes={[]}
        myRole="Editor"
        pendingEntryIds={new Set([-1])}
        onStopTimer={onStop}
        onSelectTimer={onSelect}
      />,
    )

    const banner = screen.getByTestId('active-timer--1')
    expect(banner).toHaveAttribute('data-pending', 'true')
    const buttons = within(banner).getAllByRole('button')
    expect(buttons).toHaveLength(2)
    for (const btn of buttons) {
      expect(btn).toBeDisabled()
    }
    expect(within(banner).getByText(/동기화 중/)).toBeInTheDocument()
  })

  it('formats elapsed time in Korean units for both under 1 hour and 1 hour or more', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T03:00:00Z'))

    render(
      <ActiveTimerBanner
        timers={[
          makeTimer({
            id: 41,
            activity_type_id: 1,
            activity_type_code: 'sleep',
            activity_type_name: '수면',
            started_at: '2026-12-18T02:59:15Z',
          }),
          makeTimer({
            id: 42,
            activity_type_id: 2,
            activity_type_code: 'breastfeeding',
            activity_type_name: '모유수유',
            started_at: '2026-12-18T02:41:43Z',
          }),
          makeTimer({
            id: 43,
            activity_type_id: 3,
            activity_type_code: 'cardio',
            activity_type_name: '유산소',
            started_at: '2026-12-18T01:54:48Z',
          }),
        ]}
        activityTypes={[]}
        myRole="Editor"
        onStopTimer={vi.fn(async () => {})}
        onSelectTimer={vi.fn()}
      />,
    )

    expect(within(screen.getByTestId('active-timer-41')).getByText('0분 45초')).toBeInTheDocument()
    expect(within(screen.getByTestId('active-timer-42')).getByText('18분 17초')).toBeInTheDocument()
    expect(within(screen.getByTestId('active-timer-43')).getByText('1시간 05분 12초')).toBeInTheDocument()
  })
})
