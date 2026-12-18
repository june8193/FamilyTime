import { describe, expect, it } from 'vitest'
import type { EntryItem, RoutineRuleItem } from '../types/tracker'
import { buildQuickActionStatusMap, evaluateRoutineRules } from './routineRules'

function makeRule(overrides: Partial<RoutineRuleItem> = {}): RoutineRuleItem {
  return {
    id: 1,
    tracker_id: 100,
    name: '권장 식사',
    intent: 'recommended',
    rule_type: 'elapsed_interval',
    source_activity_type_ids: [3],
    target_activity_type_ids: [],
    anchor: 'start',
    min_minutes: 180,
    max_minutes: 240,
    active_window_start: null,
    active_window_end: null,
    daily_start: null,
    daily_end: null,
    message: '수유 시간이에요',
    is_enabled: true,
    display_order: 0,
    created_by: 1,
    updated_by: 1,
    created_at: '2026-12-18T00:00:00Z',
    updated_at: '2026-12-18T00:00:00Z',
    ...overrides,
  }
}

function makeEntry(overrides: Partial<EntryItem> = {}): EntryItem {
  return {
    id: 1,
    tracker_id: 100,
    activity_type_id: 3,
    activity_type_code: 'formula',
    activity_type_name: '분유',
    started_at: '2026-12-18T09:00:00',
    ended_at: null,
    memo: null,
    details: {},
    created_by: 1,
    created_by_name: '엄마',
    updated_by: 1,
    updated_by_name: '엄마',
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-18T09:00:00',
    updated_at: '2026-12-18T09:00:00',
    ...overrides,
  }
}

describe('routineRules evaluation engine', () => {
  it('evaluates elapsed_interval recommended transitions (upcoming -> active -> overdue)', () => {
    const rule = makeRule({ min_minutes: 180, max_minutes: 240 })
    const entry = makeEntry({ started_at: '2026-12-18T09:00:00' })

    const at1159 = evaluateRoutineRules([rule], {
      entries: [entry],
      activeTimers: [],
      nowMs: new Date('2026-12-18T11:59:00').getTime(),
    })
    expect(at1159[0]?.status).toBe('upcoming')

    const at1200 = evaluateRoutineRules([rule], {
      entries: [entry],
      activeTimers: [],
      nowMs: new Date('2026-12-18T12:00:00').getTime(),
    })
    expect(at1200[0]?.status).toBe('active')

    const at1301 = evaluateRoutineRules([rule], {
      entries: [entry],
      activeTimers: [],
      nowMs: new Date('2026-12-18T13:01:00').getTime(),
    })
    expect(at1301[0]?.status).toBe('overdue')
  })

  it('uses end_or_start anchor when ended_at is present and falls back to started_at', () => {
    const rule = makeRule({
      source_activity_type_ids: [1],
      anchor: 'end_or_start',
      min_minutes: 60,
      max_minutes: 120,
    })
    const completedSleep = makeEntry({
      id: 10,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      started_at: '2026-12-18T09:00:00',
      ended_at: '2026-12-18T10:30:00',
    })

    const at1120 = evaluateRoutineRules([rule], {
      entries: [completedSleep],
      activeTimers: [],
      nowMs: new Date('2026-12-18T11:20:00').getTime(),
    })
    expect(at1120[0]?.status).toBe('upcoming')
    expect(at1120[0]?.elapsedMinutes).toBe(50)

    const at1135 = evaluateRoutineRules([rule], {
      entries: [completedSleep],
      activeTimers: [],
      nowMs: new Date('2026-12-18T11:35:00').getTime(),
    })
    expect(at1135[0]?.status).toBe('active')
    expect(at1135[0]?.elapsedMinutes).toBe(65)
  })

  it('evaluates elapsed_interval restricted transitions and active_window with midnight wraparound', () => {
    const restrictedRule = makeRule({
      intent: 'restricted',
      source_activity_type_ids: [3],
      target_activity_type_ids: [4],
      min_minutes: 30,
      max_minutes: 90,
      active_window_start: '21:00',
      active_window_end: '06:00',
    })
    const entry = makeEntry({ started_at: '2026-12-18T22:00:00' })

    // 22:20 -> elapsed 20m < 30m -> upcoming for restricted with nextAtMs = 22:30
    const at2220 = evaluateRoutineRules([restrictedRule], {
      entries: [entry],
      activeTimers: [],
      nowMs: new Date('2026-12-18T22:20:00').getTime(),
    })
    expect(at2220[0]?.status).toBe('upcoming')
    expect(at2220[0]?.nextAtMs).toBe(new Date('2026-12-18T22:30:00').getTime())
    expect(buildQuickActionStatusMap(at2220)).toEqual({})

    // 22:45 -> elapsed 45m, inside 21:00..06:00 -> restricted
    expect(
      evaluateRoutineRules([restrictedRule], {
        entries: [entry],
        activeTimers: [],
        nowMs: new Date('2026-12-18T22:45:00').getTime(),
      })[0]?.status,
    ).toBe('restricted')

    // 23:35 -> elapsed 95m > 90m -> inactive for restricted
    expect(
      evaluateRoutineRules([restrictedRule], {
        entries: [entry],
        activeTimers: [],
        nowMs: new Date('2026-12-18T23:35:00').getTime(),
      })[0]?.status,
    ).toBe('inactive')

    // Outside active_window (07:00) even if elapsed were in range -> inactive
    const daytimeEntry = makeEntry({ started_at: '2026-12-19T06:15:00' })
    expect(
      evaluateRoutineRules([restrictedRule], {
        entries: [daytimeEntry],
        activeTimers: [],
        nowMs: new Date('2026-12-19T07:00:00').getTime(),
      })[0]?.status,
    ).toBe('inactive')
  })

  it('evaluates daily_window rules including midnight wraparound', () => {
    const nightRule = makeRule({
      rule_type: 'daily_window',
      intent: 'restricted',
      source_activity_type_ids: [],
      target_activity_type_ids: [4],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '20:00',
      daily_end: '05:00',
    })

    expect(
      evaluateRoutineRules([nightRule], {
        entries: [],
        activeTimers: [],
        nowMs: new Date('2026-12-18T23:30:00').getTime(),
      })[0]?.status,
    ).toBe('restricted')

    expect(
      evaluateRoutineRules([nightRule], {
        entries: [],
        activeTimers: [],
        nowMs: new Date('2026-12-19T04:59:00').getTime(),
      })[0]?.status,
    ).toBe('restricted')

    const at0500 = evaluateRoutineRules([nightRule], {
      entries: [],
      activeTimers: [],
      nowMs: new Date('2026-12-19T05:00:00').getTime(),
    })[0]
    expect(at0500?.status).toBe('upcoming')
    expect(at0500?.nextAtMs).toBe(new Date('2026-12-19T20:00:00').getTime())
  })

  it('evaluates daily_window outside window as upcoming with today/tomorrow nextAtMs and invalid/equal as inactive', () => {
    const recommendedDayRule = makeRule({
      id: 1,
      rule_type: 'daily_window',
      intent: 'recommended',
      source_activity_type_ids: [],
      target_activity_type_ids: [4],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '12:00',
      daily_end: '15:00',
    })
    const restrictedEveningRule = makeRule({
      id: 2,
      rule_type: 'daily_window',
      intent: 'restricted',
      source_activity_type_ids: [],
      target_activity_type_ids: [3],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '19:00',
      daily_end: '21:00',
    })

    // Before daily_start (10:30) -> upcoming with today's daily_start
    const beforeStart = evaluateRoutineRules([recommendedDayRule], {
      entries: [],
      activeTimers: [],
      nowMs: new Date('2026-12-18T10:30:00').getTime(),
    })[0]
    expect(beforeStart?.status).toBe('upcoming')
    expect(beforeStart?.nextAtMs).toBe(new Date('2026-12-18T12:00:00').getTime())

    // At/after daily_end (15:00 and 21:30) -> upcoming with tomorrow's daily_start
    const atEnd = evaluateRoutineRules([recommendedDayRule, restrictedEveningRule], {
      entries: [],
      activeTimers: [],
      nowMs: new Date('2026-12-18T21:30:00').getTime(),
    })
    expect(atEnd[0]?.status).toBe('upcoming')
    expect(atEnd[0]?.nextAtMs).toBe(new Date('2026-12-19T12:00:00').getTime())
    expect(atEnd[1]?.status).toBe('upcoming')
    expect(atEnd[1]?.nextAtMs).toBe(new Date('2026-12-19T19:00:00').getTime())

    // Invalid HH:MM, equal start/end, disabled, orphaned target, running target timer -> inactive
    const invalidRule = makeRule({ ...recommendedDayRule, id: 3, daily_start: '25:00', daily_end: '15:00' })
    const equalRule = makeRule({ ...recommendedDayRule, id: 4, daily_start: '12:00', daily_end: '12:00' })
    const disabledRule = makeRule({ ...recommendedDayRule, id: 5, is_enabled: false })
    const orphanedRule = makeRule({ ...recommendedDayRule, id: 6, target_activity_type_ids: [999] })
    const runningTimer = makeEntry({
      id: 70,
      activity_type_id: 4,
      activity_type_code: 'baby_food',
      started_at: '2026-12-18T10:20:00',
      ended_at: null,
    })

    const edgeEvaluated = evaluateRoutineRules(
      [invalidRule, equalRule, disabledRule, orphanedRule, recommendedDayRule],
      {
        entries: [],
        activeTimers: [runningTimer],
        activeActivityTypeIds: new Set([3, 4]),
        nowMs: new Date('2026-12-18T10:30:00').getTime(),
      },
    )
    for (const item of edgeEvaluated) {
      expect(item.status).toBe('inactive')
      expect(item.nextAtMs).toBeNull()
    }
  })

  it('suppresses rules when disabled or when an Active Timer is running for target activity', () => {
    const sleepRule = makeRule({
      id: 1,
      source_activity_type_ids: [1],
      min_minutes: 60,
      max_minutes: 120,
    })
    const disabledRule = makeRule({ id: 2, is_enabled: false })
    const entry = makeEntry({
      activity_type_id: 1,
      activity_type_code: 'sleep',
      started_at: '2026-12-18T09:00:00',
    })
    const runningTimer = makeEntry({
      id: 99,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      started_at: '2026-12-18T10:30:00',
      ended_at: null,
    })

    const evaluated = evaluateRoutineRules([sleepRule, disabledRule], {
      entries: [entry],
      activeTimers: [runningTimer],
      nowMs: new Date('2026-12-18T10:40:00').getTime(),
    })

    expect(evaluated[0]?.status).toBe('inactive')
    expect(evaluated[1]?.status).toBe('inactive')
  })

  it('resolves quick action badge priority as restricted > overdue > active and ignores upcoming/inactive', () => {
    const entry = makeEntry({ started_at: '2026-12-18T09:00:00' })
    const activeRule = makeRule({ id: 1, target_activity_type_ids: [4], min_minutes: 60, max_minutes: null })
    const overdueRule = makeRule({ id: 2, target_activity_type_ids: [4], min_minutes: 30, max_minutes: 90 })
    const restrictedRule = makeRule({
      id: 3,
      intent: 'restricted',
      target_activity_type_ids: [4],
      min_minutes: 60,
      max_minutes: 180,
    })
    const upcomingRule = makeRule({ id: 4, target_activity_type_ids: [5], min_minutes: 300, max_minutes: null })

    const evaluated = evaluateRoutineRules([activeRule, overdueRule, restrictedRule, upcomingRule], {
      entries: [entry],
      activeTimers: [],
      nowMs: new Date('2026-12-18T11:00:00').getTime(),
    })

    expect(buildQuickActionStatusMap(evaluated)).toEqual({ 4: 'restricted' })

    const withoutRestricted = evaluated.filter((e) => e.rule.id !== 3)
    expect(buildQuickActionStatusMap(withoutRestricted)).toEqual({ 4: 'overdue' })

    const onlyActive = evaluated.filter((e) => e.rule.id === 1)
    expect(buildQuickActionStatusMap(onlyActive)).toEqual({ 4: 'active' })
  })

  it('safely ignores inactive or unknown Activity Type IDs when activeActivityTypeIds is provided', () => {
    const nowMs = new Date('2026-12-18T12:00:00').getTime()
    const inactiveEntry = makeEntry({
      id: 1,
      activity_type_id: 999,
      activity_type_code: 'custom_old',
      started_at: '2026-12-18T08:00:00',
    })
    const activeEntry = makeEntry({
      id: 2,
      activity_type_id: 3,
      activity_type_code: 'formula',
      started_at: '2026-12-18T08:00:00',
    })

    const allInactiveSourceRule = makeRule({
      id: 10,
      source_activity_type_ids: [999],
      target_activity_type_ids: [],
      min_minutes: 180,
    })
    const mixedSourceInactiveTargetRule = makeRule({
      id: 11,
      source_activity_type_ids: [3, 999],
      target_activity_type_ids: [999],
      min_minutes: 180,
    })
    const dailyInactiveTargetRule = makeRule({
      id: 12,
      rule_type: 'daily_window',
      intent: 'restricted',
      source_activity_type_ids: [],
      target_activity_type_ids: [999],
      anchor: null,
      min_minutes: null,
      daily_start: '11:00',
      daily_end: '14:00',
    })

    const evaluated = evaluateRoutineRules(
      [allInactiveSourceRule, mixedSourceInactiveTargetRule, dailyInactiveTargetRule],
      {
        entries: [inactiveEntry, activeEntry],
        activeTimers: [],
        nowMs,
        activeActivityTypeIds: new Set([1, 2, 3]),
      },
    )

    expect(evaluated[0]?.status).toBe('inactive')
    expect(evaluated[1]?.status).toBe('active')
    expect(evaluated[1]?.targetActivityTypeIds).toEqual([])
    expect(evaluated[2]?.status).toBe('inactive')
    expect(buildQuickActionStatusMap(evaluated)).toEqual({})
  })

  it('matches source_activity_filters against each activity latest entry and becomes inactive when latest sleep type changes', () => {
    const napBasedNightRule = makeRule({
      id: 20,
      name: '밤잠 권장',
      source_activity_type_ids: [1],
      source_activity_filters: { '1': { sleep_type: ['낮잠'] } },
      anchor: 'end_or_start',
      min_minutes: 180,
      max_minutes: 240,
    })

    const napEntry = makeEntry({
      id: 1,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-18T13:00:00',
      ended_at: '2026-12-18T14:30:00',
      details: { sleep_type: '낮잠' },
    })

    const activeAfterNap = evaluateRoutineRules([napBasedNightRule], {
      entries: [napEntry],
      activeTimers: [],
      nowMs: new Date('2026-12-18T18:00:00').getTime(),
    })
    expect(activeAfterNap[0]?.status).toBe('active')
    expect(activeAfterNap[0]?.elapsedMinutes).toBe(210)

    const nightSleepEntry = makeEntry({
      id: 2,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-18T20:00:00',
      ended_at: '2026-12-19T07:00:00',
      details: { sleep_type: '밤잠' },
    })

    const inactiveAfterNightSleep = evaluateRoutineRules([napBasedNightRule], {
      entries: [napEntry, nightSleepEntry],
      activeTimers: [],
      nowMs: new Date('2026-12-19T10:30:00').getTime(),
    })
    expect(inactiveAfterNightSleep[0]?.status).toBe('inactive')
    expect(inactiveAfterNightSleep[0]?.referenceTimeMs).toBeNull()
  })

  it('supports single-field OR, multi-field AND, stale/missing detail values, mixed sources, and Active Timer suppression', () => {
    const nowMs = new Date('2026-12-18T12:00:00').getTime()

    // Single-field OR (diaper_type in ['대변', '혼합']) + multi-field AND (mood in ['좋음'])
    const multiFilterRule = makeRule({
      id: 21,
      source_activity_type_ids: [5, 101],
      source_activity_filters: {
        '5': { diaper_type: ['대변', '혼합'] },
        '101': { mood: ['좋음'], location: ['실외'] },
      },
      min_minutes: 60,
      max_minutes: 180,
    })

    const matchingDiaper = makeEntry({
      id: 10,
      activity_type_id: 5,
      activity_type_code: 'diaper',
      started_at: '2026-12-18T10:30:00',
      details: { diaper_type: '혼합' },
    })
    const partialCustom = makeEntry({
      id: 11,
      activity_type_id: 101,
      activity_type_code: 'custom_play',
      started_at: '2026-12-18T11:30:00',
      details: { mood: '좋음', location: '실내' }, // fails AND on location
    })

    // 101 is excluded (location mismatch), 5 matches OR ('혼합') -> adopts 10:30 (90m elapsed -> active)
    const mixedEvaluated = evaluateRoutineRules([multiFilterRule], {
      entries: [matchingDiaper, partialCustom],
      activeTimers: [],
      nowMs,
    })
    expect(mixedEvaluated[0]?.status).toBe('active')
    expect(mixedEvaluated[0]?.elapsedMinutes).toBe(90)

    // Stale/missing detail values evaluate safely as non-matching (inactive)
    const staleFilterRule = makeRule({
      id: 22,
      source_activity_type_ids: [101],
      source_activity_filters: { '101': { removed_option: ['없어진값'] } },
      min_minutes: 30,
    })
    const missingDetailsEntry = makeEntry({
      id: 12,
      activity_type_id: 101,
      started_at: '2026-12-18T11:00:00',
      details: { mood: 123 as unknown as string },
    })
    const staleEvaluated = evaluateRoutineRules([staleFilterRule], {
      entries: [missingDetailsEntry],
      activeTimers: [],
      nowMs,
    })
    expect(staleEvaluated[0]?.status).toBe('inactive')

    // Active Timer on sleep suppresses detail-filtered sleep rule
    const filteredSleepRule = makeRule({
      id: 23,
      source_activity_type_ids: [1],
      source_activity_filters: { '1': { sleep_type: ['밤잠'] } },
      anchor: 'end_or_start',
      min_minutes: 120,
      max_minutes: 180,
    })
    const completedNightSleep = makeEntry({
      id: 13,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      started_at: '2026-12-18T00:00:00',
      ended_at: '2026-12-18T07:00:00',
      details: { sleep_type: '밤잠' },
    })
    const runningSleepTimer = makeEntry({
      id: 14,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      started_at: '2026-12-18T11:50:00',
      ended_at: null,
      details: { sleep_type: '낮잠' },
    })
    const suppressedByTimer = evaluateRoutineRules([filteredSleepRule], {
      entries: [completedNightSleep],
      activeTimers: [runningSleepTimer],
      nowMs,
    })
    expect(suppressedByTimer[0]?.status).toBe('inactive')
  })

  it('includes referenceActivityName and referenceAnchor for elapsed_interval rules and null for daily_window/inactive', () => {
    const nowMs = new Date('2026-12-18T12:00:00').getTime()

    const pointEntry = makeEntry({
      id: 1,
      activity_type_id: 3,
      activity_type_code: 'formula',
      activity_type_name: '분유',
      started_at: '2026-12-18T08:30:00',
      ended_at: null,
    })
    const latestSolidEntry = makeEntry({
      id: 2,
      activity_type_id: 4,
      activity_type_code: 'baby_food',
      activity_type_name: '이유식',
      started_at: '2026-12-18T09:00:00',
      ended_at: null,
    })
    const sleepEntry = makeEntry({
      id: 3,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-18T07:30:00',
      ended_at: '2026-12-18T09:45:00',
    })

    const multiSourcePointRule = makeRule({
      id: 1,
      source_activity_type_ids: [3, 4],
      anchor: 'start',
      min_minutes: 120,
      max_minutes: 240,
    })
    const intervalEndRule = makeRule({
      id: 2,
      source_activity_type_ids: [1],
      anchor: 'end_or_start',
      min_minutes: 90,
      max_minutes: 150,
    })
    const intervalStartRule = makeRule({
      id: 3,
      source_activity_type_ids: [1],
      anchor: 'start',
      min_minutes: 90,
      max_minutes: 300,
    })
    const dailyWindowRule = makeRule({
      id: 4,
      rule_type: 'daily_window',
      intent: 'restricted',
      source_activity_type_ids: [],
      target_activity_type_ids: [4],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '11:00',
      daily_end: '14:00',
    })
    const inactiveNoEntryRule = makeRule({
      id: 5,
      source_activity_type_ids: [5],
      anchor: 'start',
      min_minutes: 60,
    })

    const evaluated = evaluateRoutineRules(
      [multiSourcePointRule, intervalEndRule, intervalStartRule, dailyWindowRule, inactiveNoEntryRule],
      {
        entries: [pointEntry, latestSolidEntry, sleepEntry],
        activeTimers: [],
        nowMs,
      },
    )

    expect(evaluated[0]?.referenceActivityName).toBe('이유식')
    expect(evaluated[0]?.referenceAnchor).toBe('point')

    expect(evaluated[1]?.referenceActivityName).toBe('수면')
    expect(evaluated[1]?.referenceAnchor).toBe('end')

    expect(evaluated[2]?.referenceActivityName).toBe('수면')
    expect(evaluated[2]?.referenceAnchor).toBe('start')

    expect(evaluated[3]?.status).toBe('restricted')
    expect(evaluated[3]?.referenceActivityName).toBeNull()
    expect(evaluated[3]?.referenceAnchor).toBeNull()

    expect(evaluated[4]?.status).toBe('inactive')
    expect(evaluated[4]?.referenceActivityName).toBeNull()
    expect(evaluated[4]?.referenceAnchor).toBeNull()
  })

  it('returns inactive when elapsed_interval recommended nextAtMs falls outside active_window [start, end)', () => {
    const napRule = makeRule({
      name: '낮잠 권장',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [1],
      anchor: 'end_or_start',
      min_minutes: 185,
      max_minutes: 240,
      active_window_start: '07:00',
      active_window_end: '17:00',
    })
    const noWindowRule = makeRule({
      id: 2,
      name: '상시 권장',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [1],
      anchor: 'end_or_start',
      min_minutes: 185,
      max_minutes: 240,
      active_window_start: null,
      active_window_end: null,
    })

    // Wake up at 14:10 -> nextAtMs = 17:15 (after 17:00)
    const wakeAt1410 = makeEntry({
      id: 20,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      started_at: '2026-12-18T13:00:00',
      ended_at: '2026-12-18T14:10:00',
    })
    const afterEnd = evaluateRoutineRules([napRule, noWindowRule], {
      entries: [wakeAt1410],
      activeTimers: [],
      nowMs: new Date('2026-12-18T14:30:00').getTime(),
    })
    expect(afterEnd[0]?.status).toBe('inactive')
    expect(afterEnd[0]?.referenceTimeMs).toBeNull()
    expect(afterEnd[0]?.nextAtMs).toBeNull()
    expect(afterEnd[0]?.maxAtMs).toBeNull()
    expect(afterEnd[0]?.elapsedMinutes).toBeNull()
    expect(afterEnd[1]?.status).toBe('upcoming')

    // Wake up at 13:55 -> nextAtMs = 17:00 (exactly at active_window_end -> inactive)
    const wakeAt1355 = makeEntry({
      id: 21,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      started_at: '2026-12-18T13:00:00',
      ended_at: '2026-12-18T13:55:00',
    })
    const atExactEnd = evaluateRoutineRules([napRule], {
      entries: [wakeAt1355],
      activeTimers: [],
      nowMs: new Date('2026-12-18T14:30:00').getTime(),
    })
    expect(atExactEnd[0]?.status).toBe('inactive')

    // Wake up at 13:54 -> nextAtMs = 16:59 (1 minute before active_window_end -> upcoming)
    const wakeAt1354 = makeEntry({
      id: 22,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      started_at: '2026-12-18T13:00:00',
      ended_at: '2026-12-18T13:54:00',
    })
    const beforeEnd = evaluateRoutineRules([napRule], {
      entries: [wakeAt1354],
      activeTimers: [],
      nowMs: new Date('2026-12-18T14:30:00').getTime(),
    })
    expect(beforeEnd[0]?.status).toBe('upcoming')
  })

  it('validates nextAtMs against midnight-wraparound active_window', () => {
    const nightRule = makeRule({
      name: '야간 권장',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [3],
      anchor: 'start',
      min_minutes: 120,
      max_minutes: 180,
      active_window_start: '21:00',
      active_window_end: '06:00',
    })

    // 03:59 + 120m = 05:59 (inside 21:00~06:00 -> upcoming)
    const entryInside = makeEntry({
      id: 30,
      started_at: '2026-12-19T03:59:00',
    })
    const insideEval = evaluateRoutineRules([nightRule], {
      entries: [entryInside],
      activeTimers: [],
      nowMs: new Date('2026-12-19T04:30:00').getTime(),
    })
    expect(insideEval[0]?.status).toBe('upcoming')

    // 04:00 + 120m = 06:00 (outside [21:00, 06:00) -> inactive)
    const entryAtEnd = makeEntry({
      id: 31,
      started_at: '2026-12-19T04:00:00',
    })
    const outsideEval = evaluateRoutineRules([nightRule], {
      entries: [entryAtEnd],
      activeTimers: [],
      nowMs: new Date('2026-12-19T04:30:00').getTime(),
    })
    expect(outsideEval[0]?.status).toBe('inactive')
  })
})
