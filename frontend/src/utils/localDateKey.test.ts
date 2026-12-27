import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem, EntryItem, RoutineRuleItem, WorkoutRoutine } from '../types/tracker'
import { projectDietTodaySummary } from './dietTodaySummary'
import { getLocalDateKey } from './localDateKey'
import { projectRoutineGuide } from './routineRules'
import { resolveDefaultSelectedDate } from './stats'
import { projectWorkoutToday } from './workoutToday'

function makeEntry(id: number, activityTypeId: number, activityCode: string, startedAt: string): EntryItem {
  return {
    id,
    tracker_id: 1,
    activity_type_id: activityTypeId,
    activity_type_code: activityCode,
    activity_type_name: activityCode,
    started_at: startedAt,
    ended_at: startedAt,
    memo: null,
    details: {},
    created_by: 1,
    created_by_name: '장준',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: startedAt,
    updated_at: startedAt,
  }
}

describe('getLocalDateKey', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('returns consistent local YYYY-MM-DD keys across midnight boundaries when Temporal is available', () => {
    expect(typeof globalThis.Temporal).not.toBe('undefined')

    const beforeMidnight = new Date(2026, 11, 27, 23, 59, 59)
    const atMidnight = new Date(2026, 11, 28, 0, 0, 0)

    vi.useFakeTimers()
    vi.setSystemTime(beforeMidnight)
    expect(getLocalDateKey()).toBe('2026-12-27')
    expect(getLocalDateKey(beforeMidnight)).toBe('2026-12-27')
    expect(getLocalDateKey(beforeMidnight.getTime())).toBe('2026-12-27')
    expect(getLocalDateKey(beforeMidnight.toISOString())).toBe('2026-12-27')

    vi.setSystemTime(atMidnight)
    expect(getLocalDateKey()).toBe('2026-12-28')
    expect(getLocalDateKey(atMidnight)).toBe('2026-12-28')
    expect(getLocalDateKey(atMidnight.getTime())).toBe('2026-12-28')
    expect(getLocalDateKey(atMidnight.toISOString())).toBe('2026-12-28')
  })

  it('falls back to Date consistently across midnight boundaries when Temporal is unavailable', () => {
    vi.useFakeTimers()
    vi.stubGlobal('Temporal', undefined)
    expect(typeof globalThis.Temporal).toBe('undefined')
    expect(typeof Temporal).toBe('undefined')

    const beforeMidnight = new Date(2026, 11, 27, 23, 59, 59)
    const atMidnight = new Date(2026, 11, 28, 0, 0, 0)

    vi.setSystemTime(beforeMidnight)
    expect(getLocalDateKey()).toBe('2026-12-27')
    expect(getLocalDateKey(beforeMidnight)).toBe('2026-12-27')
    expect(getLocalDateKey(beforeMidnight.getTime())).toBe('2026-12-27')
    expect(getLocalDateKey(beforeMidnight.toISOString())).toBe('2026-12-27')

    vi.setSystemTime(atMidnight)
    expect(getLocalDateKey()).toBe('2026-12-28')
    expect(getLocalDateKey(atMidnight)).toBe('2026-12-28')
    expect(getLocalDateKey(atMidnight.getTime())).toBe('2026-12-28')
    expect(getLocalDateKey(atMidnight.toISOString())).toBe('2026-12-28')
  })

  it.each([
    { label: 'Temporal available', disableTemporal: false },
    { label: 'Temporal unavailable', disableTemporal: true },
  ])('keeps workout, diet, routine, and stats projections aligned at midnight ($label)', ({ disableTemporal }) => {
    vi.useFakeTimers()
    if (disableTemporal) {
      vi.stubGlobal('Temporal', undefined)
      expect(typeof globalThis.Temporal).toBe('undefined')
    }

    const beforeMidnight = new Date(2026, 11, 27, 23, 59, 0)
    const atMidnight = new Date(2026, 11, 28, 0, 0, 0)

    const activityTypes: ActivityTypeItem[] = [
      {
        id: 1,
        tracker_id: 1,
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
        tracker_id: 1,
        category: 'workout',
        code: 'strength',
        name: '푸시업',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        display_order: 2,
        field_schema: null,
      },
    ]

    const entries = [
      makeEntry(1, 1, 'meal', beforeMidnight.toISOString()),
      makeEntry(2, 2, 'strength', beforeMidnight.toISOString()),
      makeEntry(3, 1, 'meal', atMidnight.toISOString()),
      makeEntry(4, 2, 'strength', atMidnight.toISOString()),
    ]

    const routines: WorkoutRoutine[] = [
      {
        id: 10,
        tracker_id: 1,
        name: '상체',
        routine_type: 'regular',
        display_order: 1,
        activated_date: '2026-12-27',
        color: null,
        memo: null,
        items: [{ id: 100, routine_id: 10, activity_type_id: 2, muscle_group_id: null, display_order: 1, goal_type: 'count', goal_value: 1, goal_per_side: false, metric_unit: null, note: null }],
        created_by: 1,
        updated_by: null,
        created_at: beforeMidnight.toISOString(),
        updated_at: beforeMidnight.toISOString(),
      },
    ]

    const rules: RoutineRuleItem[] = [
      {
        id: 20,
        tracker_id: 1,
        name: '식사 목표',
        rule_type: 'daily_goal',
        intent: 'recommended',
        source_activity_type_ids: [1],
        target_activity_type_ids: [1],
        anchor: 'start',
        min_minutes: null,
        max_minutes: null,
        daily_start: null,
        daily_end: null,
        active_window_start: null,
        active_window_end: null,
        target_count: 1,
        target_unit: 'entries',
        max_consecutive_days: null,
        rest_days: null,
        activated_date: '2026-12-27',
        dismissed_at: null,
        expires_at: null,
        message: null,
        is_enabled: true,
        display_order: 1,
        created_by: 1,
        updated_by: null,
        created_at: beforeMidnight.toISOString(),
        updated_at: beforeMidnight.toISOString(),
      },
    ]

    const daily = [{ date: '2026-12-27' }, { date: '2026-12-28' }]

    vi.setSystemTime(beforeMidnight)
    const workoutBefore = projectWorkoutToday({ routines, activityTypes, entries, nowMs: beforeMidnight.getTime() })
    const dietBefore = projectDietTodaySummary({ entries, activityTypes, nowMs: beforeMidnight.getTime() })
    const guideBefore = projectRoutineGuide({ rules, entries, activeTimers: [], activityTypes, nowMs: beforeMidnight.getTime() })
    expect(workoutBefore.todayKey).toBe('2026-12-27')
    expect(workoutBefore.activeRegularRoutines).toHaveLength(1)
    expect(workoutBefore.activeRegularRoutines[0].items[0].todayEntryCount).toBe(1)
    expect(dietBefore.todayKey).toBe('2026-12-27')
    expect(dietBefore.mealCount).toBe(1)
    expect(guideBefore.evaluatedRules[0].status).toBe('completed')
    expect(resolveDefaultSelectedDate(daily, () => false)).toBe('2026-12-27')

    vi.setSystemTime(atMidnight)
    const workoutAt = projectWorkoutToday({ routines, activityTypes, entries, nowMs: atMidnight.getTime() })
    const dietAt = projectDietTodaySummary({ entries, activityTypes, nowMs: atMidnight.getTime() })
    const guideAt = projectRoutineGuide({ rules, entries, activeTimers: [], activityTypes, nowMs: atMidnight.getTime() })
    expect(workoutAt.todayKey).toBe('2026-12-28')
    expect(workoutAt.activeRegularRoutines).toHaveLength(0)
    expect(workoutAt.standbyRoutines).toHaveLength(1)
    expect(dietAt.todayKey).toBe('2026-12-28')
    expect(dietAt.mealCount).toBe(1)
    expect(guideAt.evaluatedRules[0].status).toBe('inactive')
    expect(guideAt.standbyDailyGoals).toHaveLength(1)
    expect(resolveDefaultSelectedDate(daily, () => false)).toBe('2026-12-28')
  })
})
