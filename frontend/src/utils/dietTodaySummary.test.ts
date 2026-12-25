import { describe, expect, it } from 'vitest'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import { projectDietTodaySummary } from './dietTodaySummary'

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
    id: 1,
    tracker_id: null,
    category: 'diet',
    code: 'meal',
    name: '식사',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 1,
    field_schema: null,
  },
  {
    id: 2,
    tracker_id: null,
    category: 'diet',
    code: 'snack',
    name: '간식',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 2,
    field_schema: null,
  },
  {
    id: 3,
    tracker_id: null,
    category: 'diet',
    code: 'alcohol',
    name: '음주',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 3,
    field_schema: null,
  },
  {
    id: 4,
    tracker_id: null,
    category: 'diet',
    code: 'sleep',
    name: '수면',
    source_type: 'built-in',
    supports_timer: true,
    is_active: true,
    display_order: 4,
    field_schema: null,
  },
]

function makeEntry(overrides: Partial<EntryItem> & Pick<EntryItem, 'id' | 'activity_type_id' | 'activity_type_code' | 'started_at'>): EntryItem {
  return {
    tracker_id: 30,
    activity_type_name: overrides.activity_type_code === 'sleep' ? '수면' : '식사',
    ended_at: overrides.started_at,
    memo: null,
    details: {},
    created_by: 1,
    created_by_name: '장준',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: overrides.started_at,
    updated_at: overrides.started_at,
    ...overrides,
  }
}

function localIso(year: number, month: number, day: number, hour: number, minute: number): string {
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString()
}

describe('projectDietTodaySummary', () => {
  const nowMs = new Date(2026, 11, 24, 15, 0, 0, 0).getTime()

  it('returns 0 todaySleepMinutes when there are no sleep entries', () => {
    const summary = projectDietTodaySummary({
      entries: [
        makeEntry({
          id: 1,
          activity_type_id: 1,
          activity_type_code: 'meal',
          started_at: localIso(2026, 12, 24, 12, 0),
          details: { calories_kcal: 550 },
        }),
      ],
      activityTypes: ACTIVITY_TYPES,
      nowMs,
    })

    expect(summary).toEqual({
      todayKey: '2026-12-24',
      mealCount: 1,
      snackCount: 0,
      mealSnackCount: 1,
      todaySleepMinutes: 0,
      thisWeekAlcoholDays: 0,
      hasCalories: true,
      caloriesKcal: 550,
    })
  })

  it('splits overnight sleep at local midnight (23:30 yesterday ~ 07:00 today => 420 minutes)', () => {
    const summary = projectDietTodaySummary({
      entries: [
        makeEntry({
          id: 10,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 23, 23, 30),
          ended_at: localIso(2026, 12, 24, 7, 0),
          details: { sleep_type: '밤잠' },
        }),
      ],
      activityTypes: ACTIVITY_TYPES,
      nowMs,
    })

    expect(summary.todaySleepMinutes).toBe(420)
    expect(summary.mealSnackCount).toBe(0)
  })

  it('sums multiple completed sleep segments on today and clamps multi-day sleep to 1440 minutes', () => {
    const summary = projectDietTodaySummary({
      entries: [
        makeEntry({
          id: 11,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 23, 23, 30),
          ended_at: localIso(2026, 12, 24, 7, 0),
          details: { sleep_type: '밤잠' },
        }),
        makeEntry({
          id: 12,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 24, 13, 0),
          ended_at: localIso(2026, 12, 24, 13, 35),
          details: { sleep_type: '낮잠' },
        }),
        makeEntry({
          id: 13,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 24, 23, 0),
          ended_at: localIso(2026, 12, 25, 6, 30),
          details: { sleep_type: '밤잠' },
        }),
      ],
      activityTypes: ACTIVITY_TYPES,
      nowMs,
    })

    // 00:00~07:00 (420) + 13:00~13:35 (35) + 23:00~24:00 (60) = 515
    expect(summary.todaySleepMinutes).toBe(515)

    const clamped = projectDietTodaySummary({
      entries: [
        makeEntry({
          id: 14,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 23, 23, 0),
          ended_at: localIso(2026, 12, 25, 1, 0),
          details: { sleep_type: '밤잠' },
        }),
      ],
      activityTypes: ACTIVITY_TYPES,
      nowMs,
    })
    expect(clamped.todaySleepMinutes).toBe(1440)
  })

  it('excludes active timers, deleted entries, instant entries, and sleep ending before local midnight', () => {
    const summary = projectDietTodaySummary({
      entries: [
        makeEntry({
          id: 21,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 24, 14, 0),
          ended_at: null,
          details: { sleep_type: '낮잠' },
        }),
        makeEntry({
          id: 22,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 24, 9, 0),
          ended_at: localIso(2026, 12, 24, 10, 0),
          deleted_at: localIso(2026, 12, 24, 10, 5),
          details: { sleep_type: '낮잠' },
        }),
        makeEntry({
          id: 23,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 23, 20, 0),
          ended_at: localIso(2026, 12, 24, 0, 0),
          details: { sleep_type: '밤잠' },
        }),
        makeEntry({
          id: 24,
          activity_type_id: 4,
          activity_type_code: 'sleep',
          started_at: localIso(2026, 12, 24, 11, 0),
          ended_at: localIso(2026, 12, 24, 11, 0),
          details: { sleep_type: '낮잠' },
        }),
      ],
      activityTypes: ACTIVITY_TYPES,
      nowMs,
    })

    expect(summary.todaySleepMinutes).toBe(0)
  })
})
