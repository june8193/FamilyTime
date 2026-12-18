import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import { getFallbackColorForCode } from '../utils/activityColor'
import { EntryTimeline } from './EntryTimeline'

function makeEntry(overrides: Partial<EntryItem> & { id: number; activity_type_code: string }): EntryItem {
  return {
    tracker_id: 1,
    activity_type_id: overrides.id,
    activity_type_name: overrides.activity_type_code,
    started_at: '2026-04-10T09:00:00Z',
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
    created_at: '2026-04-10T09:00:00Z',
    updated_at: '2026-04-10T09:00:00Z',
    ...overrides,
  }
}

describe('EntryTimeline activity colors', () => {
  it('assigns data-activity-color for sleep (night vs nap), built-in types, and custom types', () => {
    const activityTypes: ActivityTypeItem[] = [
      {
        id: 10,
        tracker_id: 1,
        category: 'babycare',
        code: 'custom_walk',
        name: '산책',
        source_type: 'custom',
        supports_timer: false,
        display_order: 10,
        color: 'violet',
        field_schema: null,
      },
      {
        id: 11,
        tracker_id: 1,
        category: 'babycare',
        code: 'custom_reading',
        name: '독서',
        source_type: 'custom',
        supports_timer: false,
        display_order: 11,
        color: null,
        field_schema: null,
      },
    ]

    const entries: EntryItem[] = [
      makeEntry({ id: 1, activity_type_id: 1, activity_type_code: 'sleep', details: { sleep_type: '밤잠' } }),
      makeEntry({ id: 2, activity_type_id: 1, activity_type_code: 'sleep', details: { sleep_type: '낮잠' } }),
      makeEntry({ id: 3, activity_type_id: 2, activity_type_code: 'formula' }),
      makeEntry({ id: 4, activity_type_id: 3, activity_type_code: 'breastfeeding' }),
      makeEntry({ id: 5, activity_type_id: 4, activity_type_code: 'baby_food' }),
      makeEntry({ id: 6, activity_type_id: 5, activity_type_code: 'diaper' }),
      makeEntry({ id: 7, activity_type_id: 6, activity_type_code: 'medication' }),
      makeEntry({ id: 8, activity_type_id: 7, activity_type_code: 'hospital' }),
      makeEntry({ id: 9, activity_type_id: 8, activity_type_code: 'bath' }),
      makeEntry({ id: 10, activity_type_id: 9, activity_type_code: 'memo' }),
      makeEntry({ id: 11, activity_type_id: 10, activity_type_code: 'custom_walk' }),
      makeEntry({ id: 12, activity_type_id: 11, activity_type_code: 'custom_reading' }),
    ]

    render(
      <EntryTimeline
        entries={entries}
        activityTypes={activityTypes}
        largeTextMode={false}
        onSelectEntry={vi.fn()}
      />,
    )

    expect(screen.getByTestId('entry-row-1')).toHaveAttribute('data-activity-color', 'indigo')
    expect(screen.getByTestId('entry-row-2')).toHaveAttribute('data-activity-color', 'sky')
    expect(screen.getByTestId('entry-row-3')).toHaveAttribute('data-activity-color', 'amber')
    expect(screen.getByTestId('entry-row-4')).toHaveAttribute('data-activity-color', 'orange')
    expect(screen.getByTestId('entry-row-5')).toHaveAttribute('data-activity-color', 'emerald')
    expect(screen.getByTestId('entry-row-6')).toHaveAttribute('data-activity-color', 'teal')
    expect(screen.getByTestId('entry-row-7')).toHaveAttribute('data-activity-color', 'rose')
    expect(screen.getByTestId('entry-row-8')).toHaveAttribute('data-activity-color', 'red')
    expect(screen.getByTestId('entry-row-9')).toHaveAttribute('data-activity-color', 'cyan')
    expect(screen.getByTestId('entry-row-10')).toHaveAttribute('data-activity-color', 'slate')
    expect(screen.getByTestId('entry-row-11')).toHaveAttribute('data-activity-color', 'violet')
    expect(screen.getByTestId('entry-row-12')).toHaveAttribute(
      'data-activity-color',
      getFallbackColorForCode('custom_reading'),
    )

    const nightSleepRow = screen.getByTestId('entry-row-1')
    expect(nightSleepRow.querySelector('[data-testid="entry-color-bar"]')).toHaveClass(
      'w-1',
      'self-stretch',
      'rounded-full',
      'bg-[var(--ft-at-bar)]',
    )
    expect(nightSleepRow.querySelector('[data-testid="entry-icon-badge"]')).toHaveClass(
      'bg-[var(--ft-at-bg)]',
      'text-[var(--ft-at-fg)]',
    )
  })
})
