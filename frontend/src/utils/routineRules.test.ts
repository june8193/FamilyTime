import { describe, expect, it } from 'vitest'
import type { ActivityTypeItem, EntryItem, RoutineRuleItem } from '../types/tracker'
import {
  buildQuickActionStatusMap,
  compileRoutineRuleDraft,
  createRoutineRuleDraft,
  evaluateRoutineRules,
  findMatchingRestrictedRules,
  hasInactiveActivityReference,
  projectRoutineGuide,
  projectRoutineRuleListItems,
  projectRoutineRulePreview,
  routineRuleDraftReducer,
  supportsRoutineRules,
} from './routineRules'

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

function makeActivityType(overrides: Partial<ActivityTypeItem> = {}): ActivityTypeItem {
  return {
    id: 3,
    tracker_id: null,
    category: 'parenting',
    code: 'formula',
    name: '분유',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 0,
    field_schema: null,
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

  it('marks elapsed_interval recommended rule with explicit targets inactive once target activity is logged after reference', () => {
    const snackRule = makeRule({
      id: 1,
      name: '간식 권장',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [3, 4], // 분유, 이유식
      target_activity_type_ids: [10], // 간식
      anchor: 'end_or_start',
      min_minutes: 120,
      max_minutes: 150,
    })
    const formula = makeEntry({
      id: 1,
      activity_type_id: 3,
      activity_type_code: 'formula',
      activity_type_name: '분유',
      started_at: '2026-12-19T12:00:00',
    })
    const earlierSnack = makeEntry({
      id: 2,
      activity_type_id: 10,
      activity_type_code: 'snack',
      activity_type_name: '간식',
      started_at: '2026-12-19T11:30:00',
    })
    const deletedSnackAfter = makeEntry({
      id: 3,
      activity_type_id: 10,
      activity_type_code: 'snack',
      activity_type_name: '간식',
      started_at: '2026-12-19T13:50:00',
      deleted_at: '2026-12-19T13:55:00',
    })

    // Before min_minutes (13:50, 10m early) without valid post-reference snack -> upcoming
    const beforeSnack = evaluateRoutineRules([snackRule], {
      entries: [formula, earlierSnack, deletedSnackAfter],
      activeTimers: [],
      nowMs: new Date('2026-12-19T13:50:00').getTime(),
    })
    expect(beforeSnack[0]?.status).toBe('upcoming')

    // Logged snack 10m early (13:50) -> immediately inactive (no upcoming, no active, no badge)
    const earlySnack = makeEntry({
      id: 4,
      activity_type_id: 10,
      activity_type_code: 'snack',
      activity_type_name: '간식',
      started_at: '2026-12-19T13:50:00',
    })
    for (const timeStr of ['2026-12-19T13:50:00', '2026-12-19T14:10:00', '2026-12-19T15:00:00']) {
      const afterEarlySnack = evaluateRoutineRules([snackRule], {
        entries: [formula, earlySnack],
        activeTimers: [],
        nowMs: new Date(timeStr).getTime(),
      })
      expect(afterEarlySnack[0]?.status).toBe('inactive')
      expect(buildQuickActionStatusMap(afterEarlySnack)).toEqual({})
    }

    // New source entry starts a new cycle
    const babyFood = makeEntry({
      id: 5,
      activity_type_id: 4,
      activity_type_code: 'baby_food',
      activity_type_name: '이유식',
      started_at: '2026-12-19T16:00:00',
    })
    const newCycle = evaluateRoutineRules([snackRule], {
      entries: [formula, earlySnack, babyFood],
      activeTimers: [],
      nowMs: new Date('2026-12-19T17:30:00').getTime(),
    })
    expect(newCycle[0]?.status).toBe('upcoming')

    // Restricted rule with explicit target stays restricted even after target entry
    const restrictedRule = makeRule({
      ...snackRule,
      id: 2,
      intent: 'restricted',
    })
    const restrictedEval = evaluateRoutineRules([restrictedRule], {
      entries: [formula, earlySnack],
      activeTimers: [],
      nowMs: new Date('2026-12-19T14:10:00').getTime(),
    })
    expect(restrictedEval[0]?.status).toBe('restricted')

    // Same-activity recommended rule (target_activity_type_ids: []) keeps existing behavior
    const sameActivityRule = makeRule({
      id: 3,
      intent: 'recommended',
      source_activity_type_ids: [3],
      target_activity_type_ids: [],
      min_minutes: 120,
      max_minutes: 150,
    })
    const sameEval = evaluateRoutineRules([sameActivityRule], {
      entries: [formula],
      activeTimers: [],
      nowMs: new Date('2026-12-19T14:10:00').getTime(),
    })
    expect(sameEval[0]?.status).toBe('active')
  })

  it('transitions daily_window recommended rule with targets to next upcoming when target entry is logged in window', () => {
    const daySnackRule = makeRule({
      id: 10,
      name: '오후 간식',
      intent: 'recommended',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [10],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '15:00',
      daily_end: '16:30',
    })
    const beforeWindowSnack = makeEntry({
      id: 1,
      activity_type_id: 10,
      activity_type_code: 'snack',
      started_at: '2026-12-19T14:30:00',
    })
    const deletedInWindowSnack = makeEntry({
      id: 2,
      activity_type_id: 10,
      activity_type_code: 'snack',
      started_at: '2026-12-19T15:10:00',
      deleted_at: '2026-12-19T15:15:00',
    })

    // Inside window without valid in-window snack -> active
    const activeEval = evaluateRoutineRules([daySnackRule], {
      entries: [beforeWindowSnack, deletedInWindowSnack],
      activeTimers: [],
      nowMs: new Date('2026-12-19T15:20:00').getTime(),
    })
    expect(activeEval[0]?.status).toBe('active')

    // Valid snack logged inside [15:00, 16:30) -> transitions to upcoming for tomorrow 15:00
    const validInWindowSnack = makeEntry({
      id: 3,
      activity_type_id: 10,
      activity_type_code: 'snack',
      started_at: '2026-12-19T15:15:00',
    })
    const completedEval = evaluateRoutineRules([daySnackRule], {
      entries: [beforeWindowSnack, validInWindowSnack],
      activeTimers: [],
      nowMs: new Date('2026-12-19T15:20:00').getTime(),
    })
    expect(completedEval[0]?.status).toBe('upcoming')
    expect(completedEval[0]?.nextAtMs).toBe(new Date('2026-12-20T15:00:00').getTime())
    expect(buildQuickActionStatusMap(completedEval)).toEqual({})

    // Midnight wraparound window (22:00 ~ 02:00): snack at 23:00 completes evaluation at 00:30 next day
    const nightRule = makeRule({
      ...daySnackRule,
      id: 11,
      daily_start: '22:00',
      daily_end: '02:00',
    })
    const lateSnack = makeEntry({
      id: 4,
      activity_type_id: 10,
      activity_type_code: 'snack',
      started_at: '2026-12-19T23:00:00',
    })
    const afterMidnightEval = evaluateRoutineRules([nightRule], {
      entries: [lateSnack],
      activeTimers: [],
      nowMs: new Date('2026-12-20T00:30:00').getTime(),
    })
    expect(afterMidnightEval[0]?.status).toBe('upcoming')
    expect(afterMidnightEval[0]?.nextAtMs).toBe(new Date('2026-12-20T22:00:00').getTime())

    // Restricted daily_window stays restricted even when target entry exists in window
    const restrictedDayRule = makeRule({
      ...daySnackRule,
      id: 12,
      intent: 'restricted',
    })
    expect(
      evaluateRoutineRules([restrictedDayRule], {
        entries: [validInWindowSnack],
        activeTimers: [],
        nowMs: new Date('2026-12-19T15:20:00').getTime(),
      })[0]?.status,
    ).toBe('restricted')

    // Recommended daily_window with no target_activity_type_ids stays active (even if source_activity_type_ids is non-empty)
    const noTargetDayRule = makeRule({
      ...daySnackRule,
      id: 13,
      source_activity_type_ids: [10],
      target_activity_type_ids: [],
    })
    expect(
      evaluateRoutineRules([noTargetDayRule], {
        entries: [validInWindowSnack],
        activeTimers: [],
        nowMs: new Date('2026-12-19T15:20:00').getTime(),
      })[0]?.status,
    ).toBe('active')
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

  it('evaluates count_interval transitions (inactive -> upcoming -> active -> overdue) and resets on target entry', () => {
    const rule = makeRule({
      id: 50,
      name: '거품목욕 주기',
      intent: 'recommended',
      rule_type: 'count_interval',
      source_activity_type_ids: [6],
      source_activity_filters: { '6': { bath_type: ['물목욕'] } },
      target_activity_type_ids: [6],
      target_activity_filters: { '6': { bath_type: ['거품목욕'] } },
      target_count: 3,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
    })
    const nowMs = new Date('2026-12-18T20:00:00').getTime()

    // 0 matching entries and no reset entry -> inactive
    const noHistory = evaluateRoutineRules([rule], {
      entries: [makeEntry({ id: 1, activity_type_id: 6, details: {}, deleted_at: null })],
      activeTimers: [],
      nowMs,
    })
    expect(noHistory[0]?.status).toBe('inactive')

    // 2 water baths (plus 1 deleted water bath ignored) -> upcoming (2/3)
    const water1 = makeEntry({
      id: 2,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-15T19:00:00',
      details: { bath_type: '물목욕' },
    })
    const water2 = makeEntry({
      id: 3,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-16T19:00:00',
      details: { bath_type: '물목욕' },
    })
    const deletedWater = makeEntry({
      id: 4,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-16T20:00:00',
      details: { bath_type: '물목욕' },
      deleted_at: '2026-12-16T20:05:00',
    })
    const twoEval = evaluateRoutineRules([rule], {
      entries: [water1, water2, deletedWater],
      activeTimers: [],
      nowMs,
    })
    expect(twoEval[0]?.status).toBe('upcoming')
    expect(twoEval[0]?.currentCount).toBe(2)
    expect(twoEval[0]?.targetCount).toBe(3)

    // 3rd water bath -> active
    const water3 = makeEntry({
      id: 5,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-17T19:00:00',
      details: { bath_type: '물목욕' },
    })
    const threeEval = evaluateRoutineRules([rule], {
      entries: [water1, water2, water3],
      activeTimers: [],
      nowMs,
    })
    expect(threeEval[0]?.status).toBe('active')
    expect(threeEval[0]?.currentCount).toBe(3)

    // 4th water bath -> overdue
    const water4 = makeEntry({
      id: 6,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-18T19:00:00',
      details: { bath_type: '물목욕' },
    })
    const fourEval = evaluateRoutineRules([rule], {
      entries: [water1, water2, water3, water4],
      activeTimers: [],
      nowMs,
    })
    expect(fourEval[0]?.status).toBe('overdue')
    expect(fourEval[0]?.currentCount).toBe(4)

    // Target bubble bath logged -> resets to 0, status becomes upcoming (0/3)
    const bubbleReset = makeEntry({
      id: 7,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-18T19:30:00',
      details: { bath_type: '거품목욕' },
    })
    const resetEval = evaluateRoutineRules([rule], {
      entries: [water1, water2, water3, water4, bubbleReset],
      activeTimers: [],
      nowMs,
    })
    expect(resetEval[0]?.status).toBe('upcoming')
    expect(resetEval[0]?.currentCount).toBe(0)
    expect(resetEval[0]?.referenceActivityName).toBe('목욕')
  })

  it('evaluates count_interval restricted intent and equal-timestamp id tie-breaking', () => {
    const rule = makeRule({
      id: 51,
      name: '간식 제한',
      intent: 'restricted',
      rule_type: 'count_interval',
      source_activity_type_ids: [7],
      source_activity_filters: {},
      target_activity_type_ids: [8],
      target_activity_filters: {},
      target_count: 2,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
    })
    const nowMs = new Date('2026-12-18T15:00:00').getTime()

    // Reset entry at 10:00 id=10; source at 10:00 id=9 (before reset) and id=11 (after reset)
    const resetEntry = makeEntry({ id: 10, activity_type_id: 8, started_at: '2026-12-18T10:00:00' })
    const beforeTie = makeEntry({ id: 9, activity_type_id: 7, started_at: '2026-12-18T10:00:00' })
    const afterTie = makeEntry({ id: 11, activity_type_id: 7, started_at: '2026-12-18T10:00:00' })
    const secondSource = makeEntry({ id: 12, activity_type_id: 7, started_at: '2026-12-18T12:00:00' })
    const thirdSource = makeEntry({ id: 13, activity_type_id: 7, started_at: '2026-12-18T13:00:00' })

    const atTarget = evaluateRoutineRules([rule], {
      entries: [resetEntry, beforeTie, afterTie, secondSource],
      activeTimers: [],
      nowMs,
    })
    expect(atTarget[0]?.currentCount).toBe(2)
    expect(atTarget[0]?.status).toBe('restricted')

    const aboveTarget = evaluateRoutineRules([rule], {
      entries: [resetEntry, beforeTie, afterTie, secondSource, thirdSource],
      activeTimers: [],
      nowMs,
    })
    expect(aboveTarget[0]?.currentCount).toBe(3)
    expect(aboveTarget[0]?.status).toBe('restricted')
  })

  it('suppresses count_interval when disabled, outside active_window, timer active, or inactive types, and handles removed filter options safely', () => {
    const baseRule = makeRule({
      id: 52,
      name: '거품목욕 주기',
      intent: 'recommended',
      rule_type: 'count_interval',
      source_activity_type_ids: [6],
      source_activity_filters: { '6': { bath_type: ['삭제된옵션'] } },
      target_activity_type_ids: [8],
      target_activity_filters: {},
      target_count: 1,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: '09:00',
      active_window_end: '21:00',
    })
    const entry = makeEntry({
      id: 20,
      activity_type_id: 6,
      started_at: '2026-12-18T10:00:00',
      details: { bath_type: '물목욕' },
    })
    const insideNow = new Date('2026-12-18T12:00:00').getTime()
    const outsideNow = new Date('2026-12-18T22:00:00').getTime()

    // Deleted custom select option -> safely non-matching (no exception, inactive)
    expect(
      evaluateRoutineRules([baseRule], { entries: [entry], activeTimers: [], nowMs: insideNow })[0]
        ?.status,
    ).toBe('inactive')

    const matchingRule: RoutineRuleItem = {
      ...baseRule,
      source_activity_filters: { '6': { bath_type: ['물목욕'] } },
    }
    expect(
      evaluateRoutineRules([matchingRule], { entries: [entry], activeTimers: [], nowMs: insideNow })[0]
        ?.status,
    ).toBe('active')

    // Outside active_window -> inactive
    expect(
      evaluateRoutineRules([matchingRule], { entries: [entry], activeTimers: [], nowMs: outsideNow })[0]
        ?.status,
    ).toBe('inactive')

    // Target active timer running -> inactive
    expect(
      evaluateRoutineRules([matchingRule], {
        entries: [entry],
        activeTimers: [makeEntry({ id: 99, activity_type_id: 8, ended_at: null })],
        nowMs: insideNow,
      })[0]?.status,
    ).toBe('inactive')

    // Target activity deactivated -> inactive
    expect(
      evaluateRoutineRules([matchingRule], {
        entries: [entry],
        activeTimers: [],
        nowMs: insideNow,
        activeActivityTypeIds: new Set([6]),
      })[0]?.status,
    ).toBe('inactive')

    // Disabled rule -> inactive
    expect(
      evaluateRoutineRules([{ ...matchingRule, is_enabled: false }], {
        entries: [entry],
        activeTimers: [],
        nowMs: insideNow,
      })[0]?.status,
    ).toBe('inactive')
  })

  it('evaluates consecutive_days state machine across usage, max day, rest period, reset, and exceptional usage', () => {
    const rule = makeRule({
      id: 20,
      name: '스테로이드 연고',
      intent: 'restricted',
      rule_type: 'consecutive_days',
      source_activity_type_ids: [10],
      source_activity_filters: { '10': { kind: ['스테로이드'] } },
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      max_consecutive_days: 3,
      rest_days: 2,
      message: '2일 이상 휴약이 필요해요',
    })

    const makeOintmentEntry = (id: number, localIso: string, kind = '스테로이드') =>
      makeEntry({
        id,
        activity_type_id: 10,
        activity_type_code: 'custom_ointment',
        activity_type_name: '연고',
        started_at: localIso,
        details: { kind },
      })

    // 1. No entries -> inactive
    expect(
      evaluateRoutineRules([rule], {
        entries: [],
        activeTimers: [],
        nowMs: new Date('2026-12-10T12:00:00').getTime(),
      })[0]?.status,
    ).toBe('inactive')

    // 2. Multiple entries on same day count as 1 day; future entry ignored
    const day1a = makeOintmentEntry(1, '2026-12-10T08:00:00')
    const day1b = makeOintmentEntry(2, '2026-12-10T20:00:00')
    const futureEntry = makeOintmentEntry(3, '2026-12-10T23:00:00')
    const moisturizer = makeOintmentEntry(4, '2026-12-10T09:00:00', '보습제')
    const evalDay1 = evaluateRoutineRules([rule], {
      entries: [day1a, day1b, futureEntry, moisturizer],
      activeTimers: [],
      nowMs: new Date('2026-12-10T21:00:00').getTime(),
    })[0]
    expect(evalDay1?.status).toBe('upcoming')
    expect(evalDay1?.consecutiveDays?.streak).toBe(1)

    // 3. Unused yesterday (diff === 1) before max -> upcoming; skipped 1 full day (diff >= 2) -> inactive
    expect(
      evaluateRoutineRules([rule], {
        entries: [day1a],
        activeTimers: [],
        nowMs: new Date('2026-12-11T00:00:00').getTime(),
      })[0]?.status,
    ).toBe('upcoming')
    expect(
      evaluateRoutineRules([rule], {
        entries: [day1a],
        activeTimers: [],
        nowMs: new Date('2026-12-12T00:00:00').getTime(),
      })[0]?.status,
    ).toBe('inactive')

    // 4. Consecutive 3 days (max=3) -> max day is upcoming, next day 00:00 is restricted
    const day2 = makeOintmentEntry(5, '2026-12-11T09:00:00')
    const day3 = makeOintmentEntry(6, '2026-12-12T09:00:00')
    const evalMaxDay = evaluateRoutineRules([rule], {
      entries: [day1a, day2, day3],
      activeTimers: [],
      nowMs: new Date('2026-12-12T23:59:00').getTime(),
    })[0]
    expect(evalMaxDay?.status).toBe('upcoming')
    expect(evalMaxDay?.consecutiveDays).toMatchObject({
      streak: 3,
      maxConsecutiveDays: 3,
      restDays: 2,
      usedToday: true,
      restTriggeredToday: true,
    })

    // Rest day 1 (Dec 13 00:00) -> restricted (1/2)
    const evalRest1 = evaluateRoutineRules([rule], {
      entries: [day1a, day2, day3],
      activeTimers: [],
      nowMs: new Date('2026-12-13T00:00:00').getTime(),
    })[0]
    expect(evalRest1?.status).toBe('restricted')
    expect(evalRest1?.consecutiveDays?.currentRestDay).toBe(1)

    // Rest day 2 (Dec 14 23:59) -> restricted (2/2)
    const evalRest2 = evaluateRoutineRules([rule], {
      entries: [day1a, day2, day3],
      activeTimers: [],
      nowMs: new Date('2026-12-14T23:59:00').getTime(),
    })[0]
    expect(evalRest2?.status).toBe('restricted')
    expect(evalRest2?.consecutiveDays?.currentRestDay).toBe(2)

    // After R=2 unused days (Dec 15 00:00) -> inactive
    expect(
      evaluateRoutineRules([rule], {
        entries: [day1a, day2, day3],
        activeTimers: [],
        nowMs: new Date('2026-12-15T00:00:00').getTime(),
      })[0]?.status,
    ).toBe('inactive')

    // 5. Exceptional usage during rest (Dec 13) -> stays restricted on Dec 13, resets rest window to Dec 14..15, clears Dec 16
    const exceptionalDay = makeOintmentEntry(7, '2026-12-13T10:00:00')
    const evalExceptionToday = evaluateRoutineRules([rule], {
      entries: [day1a, day2, day3, exceptionalDay],
      activeTimers: [],
      nowMs: new Date('2026-12-13T11:00:00').getTime(),
    })[0]
    expect(evalExceptionToday?.status).toBe('restricted')
    expect(evalExceptionToday?.consecutiveDays).toMatchObject({
      streak: 4,
      usedToday: true,
      restTriggeredToday: false,
    })

    expect(
      evaluateRoutineRules([rule], {
        entries: [day1a, day2, day3, exceptionalDay],
        activeTimers: [],
        nowMs: new Date('2026-12-15T12:00:00').getTime(),
      })[0]?.status,
    ).toBe('restricted')
    expect(
      evaluateRoutineRules([rule], {
        entries: [day1a, day2, day3, exceptionalDay],
        activeTimers: [],
        nowMs: new Date('2026-12-16T00:00:00').getTime(),
      })[0]?.status,
    ).toBe('inactive')

    // 6. Active timer running or no active target -> inactive
    expect(
      evaluateRoutineRules([rule], {
        entries: [day1a, day2, day3],
        activeTimers: [makeOintmentEntry(99, '2026-12-13T08:00:00')],
        nowMs: new Date('2026-12-13T09:00:00').getTime(),
      })[0]?.status,
    ).toBe('inactive')
    expect(
      evaluateRoutineRules([rule], {
        entries: [day1a, day2, day3],
        activeTimers: [],
        nowMs: new Date('2026-12-13T09:00:00').getTime(),
        activeActivityTypeIds: new Set([3]),
      })[0]?.status,
    ).toBe('inactive')

    // 7. Deleted/changed custom select option -> safely non-matching without throwing
    const deletedOptionRule: RoutineRuleItem = {
      ...rule,
      source_activity_filters: { '10': { deleted_field: ['삭제된옵션'] } },
    }
    expect(
      evaluateRoutineRules([deletedOptionRule], {
        entries: [day1a, day2, day3],
        activeTimers: [],
        nowMs: new Date('2026-12-13T09:00:00').getTime(),
      })[0]?.status,
    ).toBe('inactive')
  })
})

describe('projectRoutineGuide', () => {
  it('projects triggered cards, sorted upcoming rules, formatted subtitles, and quick action status map', () => {
    const nowMs = new Date('2026-12-18T12:00:00').getTime()
    const activityTypes = [
      makeActivityType({ id: 1, code: 'sleep', name: '수면', supports_timer: true }),
      makeActivityType({ id: 3, code: 'formula', name: '분유' }),
      makeActivityType({ id: 4, code: 'baby_food', name: '이유식' }),
      makeActivityType({ id: 99, code: 'old_custom', name: '구활동', is_active: false }),
    ]

    const rules = [
      makeRule({
        id: 1,
        name: '권장 수유',
        intent: 'recommended',
        source_activity_type_ids: [3],
        anchor: 'start',
        min_minutes: 120,
        max_minutes: 240,
        message: '수유할 시간이에요',
      }),
      makeRule({
        id: 2,
        name: '낮잠 예정',
        intent: 'recommended',
        source_activity_type_ids: [1],
        anchor: 'end_or_start',
        min_minutes: 180,
        max_minutes: 240,
        message: '곧 낮잠 시간',
      }),
      makeRule({
        id: 3,
        name: '점심 간식 제한',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [4],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '11:30',
        daily_end: '12:30',
        message: null,
      }),
      makeRule({
        id: 4,
        name: '저녁 간식 제한',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [4],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '18:00',
        daily_end: '20:00',
        message: null,
      }),
      makeRule({
        id: 5,
        name: '비활성 활동 규칙',
        source_activity_type_ids: [99],
        min_minutes: 30,
      }),
    ]

    const entries = [
      makeEntry({
        id: 10,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-12-18T09:00:00',
        ended_at: null,
      }),
      makeEntry({
        id: 11,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-17T22:00:00',
        ended_at: '2026-12-18T10:30:00',
      }),
      makeEntry({
        id: 12,
        activity_type_id: 99,
        activity_type_code: 'old_custom',
        activity_type_name: '구활동',
        started_at: '2026-12-18T08:00:00',
      }),
    ]

    const projection = projectRoutineGuide({
      rules,
      entries,
      activeTimers: [],
      activityTypes,
      nowMs,
    })

    expect(projection.triggeredCards).toEqual([
      {
        ruleId: 1,
        badgeStatus: 'active',
        name: '권장 수유',
        timing: '11:00 ~ 13:00',
        referenceSubtitle: '기준: 분유 (09:00) · 2시간~4시간 후',
        referenceMuted: false,
        message: '수유할 시간이에요',
      },
      {
        ruleId: 3,
        badgeStatus: 'restricted',
        name: '점심 간식 제한',
        timing: '11:30 ~ 12:30',
        referenceSubtitle: null,
        referenceMuted: false,
        message: null,
      },
    ])

    // Upcoming rules sorted by nextAtMs: rule 2 (13:30) before rule 4 (18:00)
    expect(projection.upcomingRules).toEqual([
      {
        rule: rules[1],
        badgeStatus: 'active',
        targetLabel: '13:30 ~ 14:30 예정',
        subtitle: '기준: 수면 종료 (10:30) · 3시간~4시간 후 · 1시간 30분 남음',
      },
      {
        rule: rules[3],
        badgeStatus: 'restricted',
        targetLabel: '18:00 예정',
        subtitle: '매일 18:00 ~ 20:00 · 6시간 남음',
      },
    ])

    expect(projection.quickActionStatusMap).toEqual({
      3: 'active',
      4: 'restricted',
    })
  })

  it('formats elapsed_interval without max_minutes and handles overnight or tomorrow ranges', () => {
    const activityTypes = [
      makeActivityType({ id: 1, code: 'sleep', name: '수면', supports_timer: true }),
      makeActivityType({ id: 2, code: 'breastfeeding', name: '모유수유', supports_timer: true }),
      makeActivityType({ id: 3, code: 'formula', name: '분유', supports_timer: false }),
      makeActivityType({ id: 4, code: 'snack', name: '간식', supports_timer: false }),
    ]
    const nowMs = new Date('2026-12-18T12:00:00').getTime()
    const rules = [
      makeRule({
        id: 1,
        name: '상한 없는 규칙',
        source_activity_type_ids: [3],
        anchor: 'start',
        min_minutes: 180,
        max_minutes: null,
        message: null,
      }),
      makeRule({
        id: 2,
        name: '상한 없는 예정 규칙',
        source_activity_type_ids: [1],
        anchor: 'end_or_start',
        min_minutes: 180,
        max_minutes: null,
      }),
      makeRule({
        id: 3,
        name: '자정 걸침 규칙',
        source_activity_type_ids: [2],
        anchor: 'start',
        min_minutes: 60,
        max_minutes: 120,
      }),
      makeRule({
        id: 4,
        name: '내일 같은 날 구간',
        source_activity_type_ids: [4],
        anchor: 'start',
        min_minutes: 1440,
        max_minutes: 1500,
      }),
    ]
    const entries = [
      makeEntry({
        id: 10,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-12-18T09:00:00',
      }),
      makeEntry({
        id: 11,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T09:30:00',
        ended_at: '2026-12-18T10:30:00',
      }),
      makeEntry({
        id: 12,
        activity_type_id: 2,
        activity_type_code: 'breastfeeding',
        activity_type_name: '모유수유',
        started_at: '2026-12-18T22:30:00',
      }),
      makeEntry({
        id: 13,
        activity_type_id: 4,
        activity_type_code: 'snack',
        activity_type_name: '간식',
        started_at: '2026-12-18T10:00:00',
      }),
    ]

    const projection = projectRoutineGuide({
      rules,
      entries,
      activeTimers: [],
      activityTypes,
      nowMs,
    })

    expect(projection.triggeredCards).toEqual([
      {
        ruleId: 1,
        badgeStatus: 'active',
        name: '상한 없는 규칙',
        timing: '12:00부터',
        referenceSubtitle: '기준: 분유 (09:00) · 3시간 이후',
        referenceMuted: false,
        message: null,
      },
    ])

    expect(projection.upcomingRules).toEqual([
      {
        rule: rules[1],
        badgeStatus: 'active',
        targetLabel: '13:30 예정',
        subtitle: '기준: 수면 종료 (10:30) · 3시간 이후 · 1시간 30분 남음',
      },
      {
        rule: rules[2],
        badgeStatus: 'active',
        targetLabel: '23:30 ~ 내일 00:30 예정',
        subtitle: '기준: 모유수유 (22:30) · 1시간~2시간 후 · 11시간 30분 남음',
      },
      {
        rule: rules[3],
        badgeStatus: 'active',
        targetLabel: '내일 10:00 ~ 11:00 예정',
        subtitle: '기준: 간식 (10:00) · 24시간~25시간 후 · 22시간 남음',
      },
    ])
  })

  it('projects count_interval upcoming progress, triggered/overdue cards, reference subtitle, and quick action badges', () => {
    const activityTypes = [makeActivityType({ id: 6, code: 'bath', name: '목욕' })]
    const rule = makeRule({
      id: 10,
      name: '거품목욕 주기',
      intent: 'recommended',
      rule_type: 'count_interval',
      source_activity_type_ids: [6],
      source_activity_filters: { '6': { bath_type: ['물목욕'] } },
      target_activity_type_ids: [6],
      target_activity_filters: { '6': { bath_type: ['거품목욕'] } },
      target_count: 3,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      message: '오늘은 거품목욕 날이에요',
    })
    const nowMs = new Date('2026-12-18T20:00:00').getTime()
    const resetBubble = makeEntry({
      id: 1,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-15T19:00:00',
      details: { bath_type: '거품목욕' },
    })
    const water1 = makeEntry({
      id: 2,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-16T19:00:00',
      details: { bath_type: '물목욕' },
    })
    const water2 = makeEntry({
      id: 3,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-17T19:00:00',
      details: { bath_type: '물목욕' },
    })
    const water3 = makeEntry({
      id: 4,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-18T19:00:00',
      details: { bath_type: '물목욕' },
    })
    const water4 = makeEntry({
      id: 5,
      activity_type_id: 6,
      activity_type_name: '목욕',
      started_at: '2026-12-18T19:30:00',
      details: { bath_type: '물목욕' },
    })

    const upcomingProj = projectRoutineGuide({
      rules: [rule],
      entries: [resetBubble, water1, water2],
      activeTimers: [],
      activityTypes,
      nowMs,
    })
    expect(upcomingProj.triggeredCards).toEqual([])
    expect(upcomingProj.upcomingRules).toEqual([
      {
        rule,
        badgeStatus: 'active',
        targetLabel: '2/3회 · 1회 남음',
        subtitle: '기준: 목욕 (12/15 19:00)',
      },
    ])
    expect(upcomingProj.quickActionStatusMap).toEqual({})

    const activeProj = projectRoutineGuide({
      rules: [rule],
      entries: [resetBubble, water1, water2, water3],
      activeTimers: [],
      activityTypes,
      nowMs,
    })
    expect(activeProj.triggeredCards).toEqual([
      {
        ruleId: 10,
        badgeStatus: 'active',
        name: '거품목욕 주기',
        timing: '3/3회',
        referenceSubtitle: '기준: 목욕 (12/15 19:00)',
        referenceMuted: false,
        message: '오늘은 거품목욕 날이에요',
      },
    ])
    expect(activeProj.quickActionStatusMap).toEqual({ 6: 'active' })

    const overdueProj = projectRoutineGuide({
      rules: [rule],
      entries: [resetBubble, water1, water2, water3, water4],
      activeTimers: [],
      activityTypes,
      nowMs,
    })
    expect(overdueProj.triggeredCards).toEqual([
      {
        ruleId: 10,
        badgeStatus: 'overdue',
        name: '거품목욕 주기',
        timing: '4/3회 (1회 초과)',
        referenceSubtitle: '기준: 목욕 (12/15 19:00)',
        referenceMuted: false,
        message: '오늘은 거품목욕 날이에요',
      },
    ])
    expect(overdueProj.quickActionStatusMap).toEqual({ 6: 'overdue' })
  })

  it('projects consecutive_days upcoming progress in upcomingRules and restricted state in triggeredCards & quickActionStatusMap', () => {
    const activityTypes = [
      makeActivityType({
        id: 10,
        code: 'custom_ointment',
        name: '연고',
        source_type: 'custom',
        field_schema: [
          { key: 'kind', label: '종류', type: 'select', required: false, options: ['스테로이드', '보습제'] },
        ],
      }),
    ]
    const rule = makeRule({
      id: 21,
      name: '스테로이드 연고',
      intent: 'restricted',
      rule_type: 'consecutive_days',
      source_activity_type_ids: [10],
      source_activity_filters: { '10': { kind: ['스테로이드'] } },
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      max_consecutive_days: 5,
      rest_days: 2,
      message: '최대 5일 연속 사용 후 2일 휴약',
    })
    const entries = [1, 2, 3, 4, 5].map((d) =>
      makeEntry({
        id: d,
        activity_type_id: 10,
        activity_type_code: 'custom_ointment',
        activity_type_name: '연고',
        started_at: `2026-12-${String(10 + d).padStart(2, '0')}T09:00:00`,
        details: { kind: '스테로이드' },
      }),
    )

    // Day 3 (Dec 13): upcoming 3/5일차 · 2일 남음
    const day3Proj = projectRoutineGuide({
      rules: [rule],
      entries: entries.slice(0, 3),
      activeTimers: [],
      activityTypes,
      nowMs: new Date('2026-12-13T12:00:00').getTime(),
    })
    expect(day3Proj.triggeredCards).toEqual([])
    expect(day3Proj.quickActionStatusMap).toEqual({})
    expect(day3Proj.upcomingRules).toHaveLength(1)
    expect(day3Proj.upcomingRules[0]?.targetLabel).toBe('3/5일차 · 2일 남음')

    // Day 5 (Dec 15, max day): upcoming 5/5일차 · 내일부터 2일 휴약 예정
    const day5Proj = projectRoutineGuide({
      rules: [rule],
      entries,
      activeTimers: [],
      activityTypes,
      nowMs: new Date('2026-12-15T12:00:00').getTime(),
    })
    expect(day5Proj.triggeredCards).toEqual([])
    expect(day5Proj.quickActionStatusMap).toEqual({})
    expect(day5Proj.upcomingRules[0]?.targetLabel).toBe('5/5일차 · 내일부터 2일 휴약 예정')

    // Rest day 1 (Dec 16): restricted card + quick action badge
    const rest1Proj = projectRoutineGuide({
      rules: [rule],
      entries,
      activeTimers: [],
      activityTypes,
      nowMs: new Date('2026-12-16T08:00:00').getTime(),
    })
    expect(rest1Proj.upcomingRules).toEqual([])
    expect(rest1Proj.quickActionStatusMap).toEqual({ 10: 'restricted' })
    expect(rest1Proj.triggeredCards).toEqual([
      {
        ruleId: 21,
        badgeStatus: 'restricted',
        name: '스테로이드 연고',
        timing: '휴약 1/2일차 · 12/18부터 사용 가능',
        referenceSubtitle: '기준: 연고 (어제 09:00)',
        referenceMuted: false,
        message: '최대 5일 연속 사용 후 2일 휴약',
      },
    ])

    // Exceptional usage on Dec 16: restricted card with 연속 6일 사용 · 2일 휴약 필요
    const exceptionProj = projectRoutineGuide({
      rules: [rule],
      entries: [
        ...entries,
        makeEntry({
          id: 6,
          activity_type_id: 10,
          activity_type_code: 'custom_ointment',
          activity_type_name: '연고',
          started_at: '2026-12-16T10:00:00',
          details: { kind: '스테로이드' },
        }),
      ],
      activeTimers: [],
      activityTypes,
      nowMs: new Date('2026-12-16T11:00:00').getTime(),
    })
    expect(exceptionProj.triggeredCards[0]?.timing).toBe('연속 6일 사용 · 2일 휴약 필요')
    expect(exceptionProj.triggeredCards[0]?.referenceSubtitle).toContain('12/19부터 사용 가능')
  })
})

describe('projectRoutineRuleListItems & inactive reference detection', () => {
  it('formats elapsed_interval and daily_window summaries and flags inactive Activity Type references', () => {
    const activityTypes = [
      makeActivityType({ id: 1, code: 'sleep', name: '수면', supports_timer: true }),
      makeActivityType({ id: 4, code: 'baby_food', name: '이유식' }),
      makeActivityType({ id: 99, code: 'old_custom', name: '구활동', is_active: false }),
    ]

    const elapsedRule = makeRule({
      id: 1,
      source_activity_type_ids: [1],
      source_activity_filters: { '1': { sleep_type: ['낮잠'] } },
      min_minutes: 180,
      max_minutes: 240,
      active_window_start: '07:00',
      active_window_end: '17:00',
    })

    const dailyRule = makeRule({
      id: 2,
      rule_type: 'daily_window',
      intent: 'restricted',
      source_activity_type_ids: [],
      target_activity_type_ids: [4, 99],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '20:00',
      daily_end: '22:00',
    })

    const inactiveSourceRule = makeRule({
      id: 3,
      source_activity_type_ids: [99],
      min_minutes: 60,
      max_minutes: null,
    })

    const items = projectRoutineRuleListItems([elapsedRule, dailyRule, inactiveSourceRule], activityTypes)

    expect(items).toEqual([
      {
        rule: elapsedRule,
        summary: '수면(낮잠) 후 3시간 ~ 4시간 · 07:00~17:00',
        hasInactiveReference: false,
        isTemporary: false,
        isExpired: false,
        expirationLabel: null,
      },
      {
        rule: dailyRule,
        summary: '매일 20:00 ~ 22:00 · 대상: 이유식',
        hasInactiveReference: true,
        isTemporary: false,
        isExpired: false,
        expirationLabel: null,
      },
      {
        rule: inactiveSourceRule,
        summary: '1시간 이상',
        hasInactiveReference: true,
        isTemporary: false,
        isExpired: false,
        expirationLabel: null,
      },
    ])

    expect(hasInactiveActivityReference(elapsedRule, new Set([1, 4]))).toBe(false)
    expect(hasInactiveActivityReference(dailyRule, new Set([1, 4]))).toBe(true)
  })

  it('formats count_interval summaries with detail filters and optional active_window', () => {
    const activityTypes = [makeActivityType({ id: 6, code: 'bath', name: '목욕' })]
    const baseCountRule = makeRule({
      id: 10,
      rule_type: 'count_interval',
      source_activity_type_ids: [6],
      source_activity_filters: { '6': { bath_type: ['물목욕'] } },
      target_activity_type_ids: [6],
      target_activity_filters: { '6': { bath_type: ['거품목욕'] } },
      target_count: 3,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: null,
      active_window_end: null,
    })
    const windowedCountRule = makeRule({
      ...baseCountRule,
      id: 11,
      active_window_start: '09:00',
      active_window_end: '21:00',
    })

    const items = projectRoutineRuleListItems([baseCountRule, windowedCountRule], activityTypes)
    expect(items).toEqual([
      {
        rule: baseCountRule,
        summary: '목욕(물목욕) 3회 누적 → 목욕(거품목욕)',
        hasInactiveReference: false,
        isTemporary: false,
        isExpired: false,
        expirationLabel: null,
      },
      {
        rule: windowedCountRule,
        summary: '목욕(물목욕) 3회 누적 → 목욕(거품목욕) · 09:00~21:00',
        hasInactiveReference: false,
        isTemporary: false,
        isExpired: false,
        expirationLabel: null,
      },
    ])
  })
})

describe('createRoutineRuleDraft & routineRuleDraftReducer', () => {
  const sleepActivity = makeActivityType({
    id: 1,
    code: 'sleep',
    name: '수면',
    supports_timer: true,
    field_schema: [
      {
        key: 'sleep_type',
        label: '수면 종류',
        type: 'select',
        options: ['낮잠', '밤잠'],
        required: false,
      },
    ],
  })
  const formulaActivity = makeActivityType({ id: 3, code: 'formula', name: '분유' })
  const inactiveActivity = makeActivityType({ id: 99, code: 'old', name: '구활동', is_active: false })
  const activityTypes = [sleepActivity, formulaActivity, inactiveActivity]

  it('initializes new draft with defaults and sanitizes existing rule inactive references and stale filters', () => {
    const newDraft = createRoutineRuleDraft(null, activityTypes)
    expect(newDraft).toMatchObject({
      editingRuleId: null,
      isEnabled: true,
      name: '',
      intent: 'recommended',
      ruleType: 'elapsed_interval',
      sourceIds: [],
      sourceFilters: {},
      useSeparateTargets: false,
      targetIds: [],
      anchor: 'start',
      minHours: '3',
      minMinutes: '0',
      maxHours: '',
      maxMinutes: '',
      useActiveWindow: false,
      activeStart: '07:00',
      activeEnd: '21:00',
      dailyStart: '20:30',
      dailyEnd: '22:00',
      message: '',
      hadInactiveReferences: false,
      hadInvalidFilters: false,
    })

    const existingRule = makeRule({
      id: 42,
      name: '밤잠 유도',
      source_activity_type_ids: [1, 99],
      target_activity_type_ids: [99],
      source_activity_filters: {
        '1': { sleep_type: ['낮잠', '없어진옵션'], removed_field: ['x'] },
        '99': { old_field: ['a'] },
      },
      min_minutes: 185,
      max_minutes: 250,
      active_window_start: '08:00',
      active_window_end: '19:00',
      is_enabled: false,
    })

    const editDraft = createRoutineRuleDraft(existingRule, activityTypes)
    expect(editDraft).toMatchObject({
      editingRuleId: 42,
      isEnabled: false,
      name: '밤잠 유도',
      sourceIds: [1],
      sourceFilters: { '1': { sleep_type: ['낮잠'] } },
      useSeparateTargets: false,
      targetIds: [],
      minHours: '3',
      minMinutes: '5',
      maxHours: '4',
      maxMinutes: '10',
      useActiveWindow: true,
      activeStart: '08:00',
      activeEnd: '19:00',
      hadInactiveReferences: true,
      hadInvalidFilters: true,
    })
  })

  it('toggles source IDs, cleans up removed source filters, and normalizes filter chips', () => {
    let draft = createRoutineRuleDraft(null, activityTypes)
    draft = routineRuleDraftReducer(draft, { type: 'toggle_source_id', activityTypeId: 1 })
    expect(draft.sourceIds).toEqual([1])

    // Selecting '낮잠' sets filter
    draft = routineRuleDraftReducer(draft, {
      type: 'toggle_source_filter',
      activityTypeId: 1,
      fieldKey: 'sleep_type',
      option: '낮잠',
      allOptions: ['낮잠', '밤잠'],
    })
    expect(draft.sourceFilters).toEqual({ '1': { sleep_type: ['낮잠'] } })

    // Selecting '밤잠' as well means all options selected -> clears filter
    draft = routineRuleDraftReducer(draft, {
      type: 'toggle_source_filter',
      activityTypeId: 1,
      fieldKey: 'sleep_type',
      option: '밤잠',
      allOptions: ['낮잠', '밤잠'],
    })
    expect(draft.sourceFilters).toEqual({})

    draft = routineRuleDraftReducer(draft, {
      type: 'toggle_source_filter',
      activityTypeId: 1,
      fieldKey: 'sleep_type',
      option: '낮잠',
      allOptions: ['낮잠', '밤잠'],
    })
    expect(draft.sourceFilters).toEqual({ '1': { sleep_type: ['낮잠'] } })

    // Selecting null ('전체') clears the field filter
    draft = routineRuleDraftReducer(draft, {
      type: 'toggle_source_filter',
      activityTypeId: 1,
      fieldKey: 'sleep_type',
      option: null,
      allOptions: ['낮잠', '밤잠'],
    })
    expect(draft.sourceFilters).toEqual({})

    // Re-select '낮잠', then uncheck sourceId 1 -> removes filter for 1
    draft = routineRuleDraftReducer(draft, {
      type: 'toggle_source_filter',
      activityTypeId: 1,
      fieldKey: 'sleep_type',
      option: '낮잠',
      allOptions: ['낮잠', '밤잠'],
    })
    expect(draft.sourceFilters).toEqual({ '1': { sleep_type: ['낮잠'] } })

    draft = routineRuleDraftReducer(draft, { type: 'toggle_source_id', activityTypeId: 1 })
    expect(draft.sourceIds).toEqual([])
    expect(draft.sourceFilters).toEqual({})
  })
})

describe('compileRoutineRuleDraft & projectRoutineRulePreview', () => {
  const sleepActivity = makeActivityType({ id: 1, code: 'sleep', name: '수면', supports_timer: true })
  const formulaActivity = makeActivityType({ id: 3, code: 'formula', name: '분유', supports_timer: false })
  const inactiveActivity = makeActivityType({ id: 99, code: 'old', name: '구활동', is_active: false })
  const activityTypes = [sleepActivity, formulaActivity, inactiveActivity]

  it('validates name, sourceIds, 0..48h / 0..59m duration bounds, max > min, and HH:MM windows', () => {
    const base = routineRuleDraftReducer(
      routineRuleDraftReducer(createRoutineRuleDraft(null, activityTypes), {
        type: 'set_name',
        name: '테스트 규칙',
      }),
      { type: 'toggle_source_id', activityTypeId: 3 },
    )

    // Empty name
    expect(compileRoutineRuleDraft({ ...base, name: '   ' })).toEqual({
      ok: false,
      error: '규칙 이름을 입력해 주세요.',
    })

    // Missing sourceIds
    expect(compileRoutineRuleDraft({ ...base, sourceIds: [] })).toEqual({
      ok: false,
      error: '기준 활동을 1개 이상 선택해 주세요.',
    })

    // Min duration permutations
    expect(compileRoutineRuleDraft({ ...base, minHours: '', minMinutes: '' })).toEqual({
      ok: false,
      error: '최소 경과 시간을 입력해 주세요.',
    })
    expect(compileRoutineRuleDraft({ ...base, minHours: '49', minMinutes: '0' })).toEqual({
      ok: false,
      error: '최소 경과의 시간은 0~48 사이의 정수여야 합니다.',
    })
    expect(compileRoutineRuleDraft({ ...base, minHours: '1.5', minMinutes: '0' })).toEqual({
      ok: false,
      error: '최소 경과의 시간은 0~48 사이의 정수여야 합니다.',
    })
    expect(compileRoutineRuleDraft({ ...base, minHours: '1', minMinutes: '60' })).toEqual({
      ok: false,
      error: '최소 경과의 분은 0~59 사이의 정수여야 합니다.',
    })
    expect(compileRoutineRuleDraft({ ...base, minHours: '1', minMinutes: '-1' })).toEqual({
      ok: false,
      error: '최소 경과의 분은 0~59 사이의 정수여야 합니다.',
    })
    expect(compileRoutineRuleDraft({ ...base, minHours: '48', minMinutes: '1' })).toEqual({
      ok: false,
      error: '최소 경과 시간은 최대 48시간(2880분) 이하여야 합니다.',
    })
    expect(compileRoutineRuleDraft({ ...base, minHours: '0', minMinutes: '0' })).toEqual({
      ok: false,
      error: '최소 경과 시간은 최소 1분 이상이어야 합니다.',
    })

    // Max duration <= min
    expect(
      compileRoutineRuleDraft({
        ...base,
        minHours: '3',
        minMinutes: '0',
        maxHours: '3',
        maxMinutes: '0',
      }),
    ).toEqual({
      ok: false,
      error: '최대 경과 시간은 최소 경과 시간보다 커야 합니다.',
    })

    // Active window HH:MM validation
    expect(
      compileRoutineRuleDraft({
        ...base,
        useActiveWindow: true,
        activeStart: '24:00',
        activeEnd: '06:00',
      }),
    ).toEqual({
      ok: false,
      error: '적용 시간대의 시작·종료 시각이 올바르지 않습니다.',
    })
    expect(
      compileRoutineRuleDraft({
        ...base,
        useActiveWindow: true,
        activeStart: '07:00',
        activeEnd: '07:00',
      }),
    ).toEqual({
      ok: false,
      error: '적용 시간대의 시작·종료 시각이 올바르지 않습니다.',
    })

    // Daily window HH:MM validation
    expect(
      compileRoutineRuleDraft({
        ...base,
        ruleType: 'daily_window',
        dailyStart: '20:00',
        dailyEnd: '20:00',
      }),
    ).toEqual({
      ok: false,
      error: '시작 시각과 종료 시각을 서로 다르게 입력해 주세요.',
    })
    expect(
      compileRoutineRuleDraft({
        ...base,
        ruleType: 'daily_window',
        dailyStart: '9:00',
        dailyEnd: '21:00',
      }),
    ).toEqual({
      ok: false,
      error: '시작 시각과 종료 시각을 서로 다르게 입력해 주세요.',
    })
  })

  it('compiles mutually exclusive fields cleanly for elapsed_interval and daily_window and strips inactive IDs', () => {
    const elapsedDraft = {
      ...createRoutineRuleDraft(null, activityTypes),
      name: '  수유 권장  ',
      sourceIds: [3, 99],
      sourceFilters: { '99': { old: ['x'] } },
      useSeparateTargets: false,
      targetIds: [1],
      minHours: '2',
      minMinutes: '30',
      maxHours: '4',
      maxMinutes: '0',
      useActiveWindow: false,
      activeStart: '07:00',
      activeEnd: '21:00',
      dailyStart: '20:30',
      dailyEnd: '22:00',
      message: '   ',
    }

    const elapsedCompiled = compileRoutineRuleDraft(elapsedDraft, activityTypes)
    expect(elapsedCompiled).toEqual({
      ok: true,
      payload: {
        name: '수유 권장',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [3],
        source_activity_filters: {},
        target_activity_type_ids: [],
        target_activity_filters: {},
        target_count: null,
        anchor: 'start',
        min_minutes: 150,
        max_minutes: 240,
        active_window_start: null,
        active_window_end: null,
        daily_start: null,
        daily_end: null,
        max_consecutive_days: null,
        rest_days: null,
        target_unit: null,
        activated_date: null,
        expires_at: null,
        message: null,
        is_enabled: true,
      },
    })

    const partialMaxCompiled = compileRoutineRuleDraft(
      { ...elapsedDraft, maxHours: '4', maxMinutes: '' },
      activityTypes,
    )
    expect(partialMaxCompiled.ok && partialMaxCompiled.payload.max_minutes).toBe(240)

    const clearedMaxCompiled = compileRoutineRuleDraft(
      { ...elapsedDraft, maxHours: '', maxMinutes: '' },
      activityTypes,
    )
    expect(clearedMaxCompiled.ok && clearedMaxCompiled.payload.max_minutes).toBeNull()

    const dailyDraft = {
      ...elapsedDraft,
      ruleType: 'daily_window' as const,
      intent: 'restricted' as const,
      useSeparateTargets: true,
      targetIds: [3, 99],
      message: '  야간 수유 제한  ',
    }

    const dailyCompiled = compileRoutineRuleDraft(dailyDraft, activityTypes)
    expect(dailyCompiled).toEqual({
      ok: true,
      payload: {
        name: '수유 권장',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        source_activity_filters: {},
        target_activity_type_ids: [3],
        target_activity_filters: {},
        target_count: null,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: '20:30',
        daily_end: '22:00',
        max_consecutive_days: null,
        rest_days: null,
        target_unit: null,
        activated_date: null,
        expires_at: null,
        message: '야간 수유 제한',
        is_enabled: true,
      },
    })

    // daily_window with target_activity_filters compiles sanitized filters and clears when unchecked
    const filteredDailyDraft = {
      ...dailyDraft,
      targetIds: [1, 99],
      targetFilters: {
        '1': { sleep_type: ['낮잠'] },
        '99': { foo: ['bar'] },
      },
    }
    const filteredDailyCompiled = compileRoutineRuleDraft(filteredDailyDraft, activityTypes)
    expect(filteredDailyCompiled.ok && filteredDailyCompiled.payload.target_activity_filters).toEqual({
      '1': { sleep_type: ['낮잠'] },
    })

    const clearedTargetDraft = routineRuleDraftReducer(filteredDailyDraft, {
      type: 'set_use_separate_targets',
      enabled: false,
    })
    expect(clearedTargetDraft.targetFilters).toEqual({})
    const clearedDailyCompiled = compileRoutineRuleDraft(clearedTargetDraft, activityTypes)
    expect(clearedDailyCompiled.ok && clearedDailyCompiled.payload.target_activity_type_ids).toEqual([])
    expect(clearedDailyCompiled.ok && clearedDailyCompiled.payload.target_activity_filters).toEqual({})
  })

  it('projects real-time preview card model for elapsed_interval and daily_window drafts', () => {
    const emptyDraft = createRoutineRuleDraft(null, activityTypes)
    expect(projectRoutineRulePreview(emptyDraft, activityTypes)).toEqual({
      ruleId: null,
      badgeStatus: 'active',
      name: '규칙 이름 미리보기',
      timing: '13:00부터',
      referenceSubtitle: '기준 활동을 선택하면 기준 시각이 표시됩니다',
      referenceMuted: true,
      message: null,
    })

    const timerSourceDraft = {
      ...emptyDraft,
      name: '낮잠 권장',
      sourceIds: [1],
      anchor: 'end_or_start' as const,
      message: '재울 시간이에요',
    }
    expect(projectRoutineRulePreview(timerSourceDraft, activityTypes)).toEqual({
      ruleId: null,
      badgeStatus: 'active',
      name: '낮잠 권장',
      timing: '13:00부터',
      referenceSubtitle: '기준: 수면 종료 (예시 10:00) · 3시간 이후',
      referenceMuted: false,
      message: '재울 시간이에요',
    })

    const withMaxDraft = {
      ...timerSourceDraft,
      minHours: '2',
      minMinutes: '0',
      maxHours: '3',
      maxMinutes: '0',
    }
    expect(projectRoutineRulePreview(withMaxDraft, activityTypes)).toEqual({
      ruleId: null,
      badgeStatus: 'active',
      name: '낮잠 권장',
      timing: '12:00 ~ 13:00',
      referenceSubtitle: '기준: 수면 종료 (예시 10:00) · 2시간~3시간 후',
      referenceMuted: false,
      message: '재울 시간이에요',
    })

    const pointSourceDraft = {
      ...emptyDraft,
      name: '분유 권장',
      sourceIds: [3],
      anchor: 'end_or_start' as const,
      minHours: '0',
      minMinutes: '0',
    }
    expect(projectRoutineRulePreview(pointSourceDraft, activityTypes)).toEqual({
      ruleId: null,
      badgeStatus: 'active',
      name: '분유 권장',
      timing: '예정 시각',
      referenceSubtitle: '기준: 분유 (예시 10:00)',
      referenceMuted: false,
      message: null,
    })

    const dailyDraft = {
      ...emptyDraft,
      name: '저녁 간식 제한',
      intent: 'restricted' as const,
      ruleType: 'daily_window' as const,
      dailyStart: '19:00',
      dailyEnd: '21:00',
    }
    expect(projectRoutineRulePreview(dailyDraft, activityTypes)).toEqual({
      ruleId: null,
      badgeStatus: 'restricted',
      name: '저녁 간식 제한',
      timing: '19:00 ~ 21:00',
      referenceSubtitle: null,
      referenceMuted: false,
      message: null,
    })
  })

  it('validates and compiles count_interval drafts with target filters, count bounds, and conflict rejection', () => {
    const bathActivity = makeActivityType({ id: 6, code: 'bath', name: '목욕', supports_timer: false })
    const countTypes = [sleepActivity, formulaActivity, bathActivity, inactiveActivity]

    let draft = createRoutineRuleDraft(null, countTypes)
    draft = routineRuleDraftReducer(draft, { type: 'set_name', name: '거품목욕 권장' })
    draft = routineRuleDraftReducer(draft, { type: 'set_rule_type', ruleType: 'count_interval' })

    // Missing source
    expect(compileRoutineRuleDraft(draft, countTypes)).toEqual({
      ok: false,
      error: '기준 활동을 1개 이상 선택해 주세요.',
    })

    // Add source bath, missing target
    draft = routineRuleDraftReducer(draft, { type: 'toggle_source_id', activityTypeId: 6 })
    expect(compileRoutineRuleDraft(draft, countTypes)).toEqual({
      ok: false,
      error: '대상/리셋 활동을 1개 이상 선택해 주세요.',
    })

    // Add target bath -> identical source & target (both 전체) must be rejected
    draft = routineRuleDraftReducer(draft, { type: 'toggle_target_id', activityTypeId: 6 })
    expect(compileRoutineRuleDraft(draft, countTypes)).toEqual({
      ok: false,
      error: '기준 활동과 대상/리셋 활동 조건이 완전히 동일할 수 없습니다.',
    })

    // Invalid targetCount (0, 100, non-integer, empty)
    const diffTarget = routineRuleDraftReducer(
      routineRuleDraftReducer(draft, { type: 'toggle_target_id', activityTypeId: 6 }),
      { type: 'toggle_target_id', activityTypeId: 3 },
    )
    for (const badCount of ['', '0', '100', '1.5', '-2']) {
      expect(
        compileRoutineRuleDraft({ ...diffTarget, targetCount: badCount }, countTypes),
      ).toEqual({
        ok: false,
        error: '누적 횟수는 1~99 사이의 정수로 입력해 주세요.',
      })
    }

    // Valid bath(물목욕) 3회 -> bath(거품목욕) with optional active_window
    draft = routineRuleDraftReducer(draft, {
      type: 'toggle_source_filter',
      activityTypeId: 6,
      fieldKey: 'bath_type',
      option: '물목욕',
      allOptions: ['물목욕', '거품목욕'],
    })
    draft = routineRuleDraftReducer(draft, {
      type: 'toggle_target_filter',
      activityTypeId: 6,
      fieldKey: 'bath_type',
      option: '거품목욕',
      allOptions: ['물목욕', '거품목욕'],
    })
    draft = routineRuleDraftReducer(draft, { type: 'set_target_count', value: '3' })
    draft = routineRuleDraftReducer(draft, { type: 'set_use_active_window', enabled: true })
    draft = routineRuleDraftReducer(draft, { type: 'set_active_start', value: '09:00' })
    draft = routineRuleDraftReducer(draft, { type: 'set_active_end', value: '21:00' })

    expect(compileRoutineRuleDraft(draft, countTypes)).toEqual({
      ok: true,
      payload: {
        name: '거품목욕 권장',
        intent: 'recommended',
        rule_type: 'count_interval',
        source_activity_type_ids: [6],
        source_activity_filters: { '6': { bath_type: ['물목욕'] } },
        target_activity_type_ids: [6],
        target_activity_filters: { '6': { bath_type: ['거품목욕'] } },
        target_count: 3,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: '09:00',
        active_window_end: '21:00',
        daily_start: null,
        daily_end: null,
        max_consecutive_days: null,
        rest_days: null,
        target_unit: null,
        activated_date: null,
        expires_at: null,
        message: null,
        is_enabled: true,
      },
    })

    // Unchecking target activity clears its targetFilters
    const uncheckedTarget = routineRuleDraftReducer(draft, {
      type: 'toggle_target_id',
      activityTypeId: 6,
    })
    expect(uncheckedTarget.targetFilters).toEqual({})
  })

  it('projects real-time preview and restores/sanitizes target_activity_filters and target_count for count_interval', () => {
    const bathActivity = makeActivityType({ id: 6, code: 'bath', name: '목욕', supports_timer: false })
    const customPlay = makeActivityType({
      id: 102,
      code: 'custom_play',
      name: '놀이',
      source_type: 'custom',
      supports_timer: false,
      field_schema: [{ key: 'place', label: '장소', type: 'select', required: false, options: ['실내', '야외'] }],
    })
    const previewTypes = [bathActivity, customPlay]

    const incompleteDraft = routineRuleDraftReducer(createRoutineRuleDraft(null, previewTypes), {
      type: 'set_rule_type',
      ruleType: 'count_interval',
    })
    expect(projectRoutineRulePreview({ ...incompleteDraft, targetCount: '' }, previewTypes)).toEqual({
      ruleId: null,
      badgeStatus: 'active',
      name: '규칙 이름 미리보기',
      timing: '횟수 누적',
      referenceSubtitle: '기준·대상 활동을 선택하면 요약이 표시됩니다',
      referenceMuted: true,
      message: null,
    })

    const completeDraft = {
      ...incompleteDraft,
      name: '거품목욕 권장',
      intent: 'restricted' as const,
      sourceIds: [6],
      sourceFilters: { '6': { bath_type: ['물목욕'] } },
      targetIds: [6],
      targetFilters: { '6': { bath_type: ['거품목욕'] } },
      targetCount: '3',
      message: '거품목욕을 할 차례예요',
    }
    expect(projectRoutineRulePreview(completeDraft, previewTypes)).toEqual({
      ruleId: null,
      badgeStatus: 'restricted',
      name: '거품목욕 권장',
      timing: '3/3회',
      referenceSubtitle: '목욕(물목욕) 3회 누적 → 목욕(거품목욕)',
      referenceMuted: false,
      message: '거품목욕을 할 차례예요',
    })

    const existingCountRule = makeRule({
      id: 77,
      name: '거품목욕 권장',
      rule_type: 'count_interval',
      source_activity_type_ids: [6],
      source_activity_filters: { '6': { bath_type: ['물목욕'] } },
      target_activity_type_ids: [102],
      target_activity_filters: { '102': { place: ['삭제된장소', '야외'] } },
      target_count: 4,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
    })
    const restored = createRoutineRuleDraft(existingCountRule, previewTypes)
    expect(restored.targetCount).toBe('4')
    expect(restored.targetFilters).toEqual({ '102': { place: ['야외'] } })
    expect(restored.hadInvalidFilters).toBe(true)
  })

  it('summarizes, edits, validates, compiles, and previews consecutive_days rules', () => {
    const ointment = makeActivityType({
      id: 201,
      code: 'custom_ointment',
      name: '연고',
      source_type: 'custom',
      supports_timer: false,
      field_schema: [
        { key: 'kind', label: '종류', type: 'select', required: false, options: ['스테로이드', '보습제'] },
      ],
    })
    const skinCheck = makeActivityType({
      id: 202,
      code: 'custom_skin',
      name: '피부확인',
      source_type: 'custom',
      supports_timer: false,
      field_schema: [],
    })
    const types = [ointment, skinCheck]

    const existingRule = makeRule({
      id: 88,
      name: '스테로이드 연고 휴약',
      intent: 'restricted',
      rule_type: 'consecutive_days',
      source_activity_type_ids: [201],
      source_activity_filters: { '201': { kind: ['스테로이드'] } },
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      max_consecutive_days: 5,
      rest_days: 2,
      message: '2일 이상 휴약이 필요해요.',
    })

    const [summaryItem] = projectRoutineRuleListItems([existingRule], types)
    expect(summaryItem?.summary).toBe('연고(스테로이드) · 최대 5일 연속 → 2일 휴약')

    const [withTargetSummary] = projectRoutineRuleListItems(
      [{ ...existingRule, target_activity_type_ids: [202] }],
      types,
    )
    expect(withTargetSummary?.summary).toBe('연고(스테로이드) · 최대 5일 연속 → 2일 휴약 · 대상: 피부확인')

    // New draft switches to consecutive_days -> locks intent to restricted & uses 5 / 2 defaults
    let draft = createRoutineRuleDraft(null, types)
    expect(draft.intent).toBe('recommended')
    draft = routineRuleDraftReducer(draft, { type: 'set_rule_type', ruleType: 'consecutive_days' })
    expect(draft.intent).toBe('restricted')
    expect(draft.maxConsecutiveDays).toBe('5')
    expect(draft.restDays).toBe('2')

    // Attempting to set recommended while ruleType === consecutive_days keeps restricted
    draft = routineRuleDraftReducer(draft, { type: 'set_intent', intent: 'recommended' })
    expect(draft.intent).toBe('restricted')

    // Incomplete preview
    expect(projectRoutineRulePreview(draft, types)).toEqual({
      ruleId: null,
      badgeStatus: 'restricted',
      name: '규칙 이름 미리보기',
      timing: '휴약 1/2일차',
      referenceSubtitle: '기준 활동을 선택하면 요약이 표시됩니다',
      referenceMuted: true,
      message: null,
    })

    // Validation failures
    expect(compileRoutineRuleDraft({ ...draft, name: '연고 휴약', sourceIds: [] }, types)).toEqual({
      ok: false,
      error: '기준 활동을 1개 이상 선택해 주세요.',
    })
    for (const badDays of ['', '0', '91', '2.5', '-1']) {
      expect(
        compileRoutineRuleDraft(
          { ...draft, name: '연고 휴약', sourceIds: [201], maxConsecutiveDays: badDays },
          types,
        ),
      ).toEqual({
        ok: false,
        error: '최대 연속 사용 일수는 1~90 사이의 정수로 입력해 주세요.',
      })
      expect(
        compileRoutineRuleDraft(
          { ...draft, name: '연고 휴약', sourceIds: [201], restDays: badDays },
          types,
        ),
      ).toEqual({
        ok: false,
        error: '필요 휴약 일수는 1~90 사이의 정수로 입력해 주세요.',
      })
    }

    // Complete draft + preview + compile
    draft = routineRuleDraftReducer(draft, { type: 'set_name', name: '스테로이드 연고 휴약' })
    draft = routineRuleDraftReducer(draft, { type: 'toggle_source_id', activityTypeId: 201 })
    draft = routineRuleDraftReducer(draft, {
      type: 'toggle_source_filter',
      activityTypeId: 201,
      fieldKey: 'kind',
      option: '스테로이드',
      allOptions: ['스테로이드', '보습제'],
    })
    draft = routineRuleDraftReducer(draft, { type: 'set_max_consecutive_days', value: '7' })
    draft = routineRuleDraftReducer(draft, { type: 'set_rest_days', value: '3' })
    draft = routineRuleDraftReducer(draft, { type: 'set_use_active_window', enabled: true })
    draft = routineRuleDraftReducer(draft, { type: 'set_message', message: '3일간 쉬어주세요' })

    expect(projectRoutineRulePreview(draft, types)).toEqual({
      ruleId: null,
      badgeStatus: 'restricted',
      name: '스테로이드 연고 휴약',
      timing: '휴약 1/3일차',
      referenceSubtitle: '기준: 연고(스테로이드) · 최대 7일 연속 → 3일 휴약',
      referenceMuted: false,
      message: '3일간 쉬어주세요',
    })

    expect(compileRoutineRuleDraft(draft, types)).toEqual({
      ok: true,
      payload: {
        name: '스테로이드 연고 휴약',
        intent: 'restricted',
        rule_type: 'consecutive_days',
        source_activity_type_ids: [201],
        source_activity_filters: { '201': { kind: ['스테로이드'] } },
        target_activity_type_ids: [],
        target_activity_filters: {},
        target_count: null,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: null,
        daily_end: null,
        max_consecutive_days: 7,
        rest_days: 3,
        target_unit: null,
        activated_date: null,
        expires_at: null,
        message: '3일간 쉬어주세요',
        is_enabled: true,
      },
    })

    // Restoring existing consecutive_days rule into draft
    const restored = createRoutineRuleDraft(existingRule, types)
    expect(restored.ruleType).toBe('consecutive_days')
    expect(restored.intent).toBe('restricted')
    expect(restored.maxConsecutiveDays).toBe('5')
    expect(restored.restDays).toBe('2')
  })
})

describe('findMatchingRestrictedRules', () => {
  it('matches all restricted rule types (elapsed_interval, daily_window, count_interval, consecutive_days) and ignores non-restricted statuses', () => {
    const nowMs = new Date('2026-12-18T14:00:00').getTime()
    const rules: RoutineRuleItem[] = [
      makeRule({
        id: 1,
        name: '간격 제한',
        intent: 'restricted',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [3],
        target_activity_type_ids: [],
        anchor: 'start',
        min_minutes: 30,
        max_minutes: 120,
        message: '최소 2시간 이후에 기록하세요',
      }),
      makeRule({
        id: 2,
        name: '낮잠 제한 시간',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [3],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '13:00',
        daily_end: '15:00',
        message: '지금은 제한 시간대입니다',
      }),
      makeRule({
        id: 3,
        name: '일일 횟수 제한',
        intent: 'restricted',
        rule_type: 'count_interval',
        source_activity_type_ids: [7],
        target_activity_type_ids: [3],
        target_count: 1,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        message: '이미 1회 사용했습니다',
      }),
      makeRule({
        id: 4,
        name: '연고 휴약',
        intent: 'restricted',
        rule_type: 'consecutive_days',
        source_activity_type_ids: [3],
        target_activity_type_ids: [],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        max_consecutive_days: 2,
        rest_days: 2,
        message: '2일간 휴약하세요',
      }),
      makeRule({
        id: 5,
        name: '권장 규칙(무시)',
        intent: 'recommended',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: [3],
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        daily_start: '13:00',
        daily_end: '15:00',
        message: '권장 시간입니다',
      }),
    ]
    const entries: EntryItem[] = [
      makeEntry({ id: 10, activity_type_id: 3, started_at: '2026-12-16T10:00:00' }),
      makeEntry({ id: 11, activity_type_id: 3, started_at: '2026-12-17T10:00:00' }),
      makeEntry({ id: 12, activity_type_id: 3, started_at: '2026-12-18T13:00:00' }),
      makeEntry({ id: 13, activity_type_id: 7, activity_type_name: '간식', started_at: '2026-12-18T13:30:00' }),
    ]

    const evaluated = evaluateRoutineRules(rules, {
      entries,
      activeTimers: [],
      nowMs,
    })

    const matched = findMatchingRestrictedRules(evaluated, 3, null, nowMs)
    expect(matched.map((item) => item.ruleId)).toEqual([1, 2, 3, 4])
    expect(matched[0]).toEqual({
      ruleId: 1,
      name: '간격 제한',
      timing: '13:30 ~ 15:00',
      referenceSubtitle: '기준: 분유 (13:00) · 30분~2시간 후',
      message: '최소 2시간 이후에 기록하세요',
    })
    expect(matched[1]?.timing).toBe('13:00 ~ 15:00')
    expect(matched[2]?.timing).toBe('1/1회')
    expect(matched[3]?.timing).toBe('연속 3일 사용 · 2일 휴약 필요')
    expect(findMatchingRestrictedRules(evaluated, 99, null, nowMs)).toEqual([])
  })

  it('respects implicit source_activity_filters and explicit target_activity_filters on select details', () => {
    const nowMs = new Date('2026-12-18T10:00:00').getTime()
    const implicitRule = makeRule({
      id: 10,
      name: '스테로이드 연고 휴약',
      intent: 'restricted',
      rule_type: 'consecutive_days',
      source_activity_type_ids: [201],
      source_activity_filters: { '201': { kind: ['스테로이드'] } },
      target_activity_type_ids: [],
      target_activity_filters: {},
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      max_consecutive_days: 2,
      rest_days: 2,
      message: '휴약 필요',
    })
    const explicitRule = makeRule({
      id: 11,
      name: '외용 투약 제한',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      source_activity_filters: {},
      target_activity_type_ids: [201],
      target_activity_filters: { '201': { kind: ['항생제'] } },
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '09:00',
      daily_end: '12:00',
      message: '오전 외용 제한',
    })
    const entries: EntryItem[] = [
      makeEntry({
        id: 21,
        activity_type_id: 201,
        activity_type_name: '연고',
        started_at: '2026-12-16T09:00:00',
        details: { kind: '스테로이드' },
      }),
      makeEntry({
        id: 22,
        activity_type_id: 201,
        activity_type_name: '연고',
        started_at: '2026-12-17T09:00:00',
        details: { kind: '스테로이드' },
      }),
    ]
    const evaluated = evaluateRoutineRules([implicitRule, explicitRule], {
      entries,
      activeTimers: [],
      nowMs,
    })

    // Non-matching option (보습제) -> empty
    expect(findMatchingRestrictedRules(evaluated, 201, { kind: '보습제' }, nowMs)).toEqual([])
    // Missing details -> empty
    expect(findMatchingRestrictedRules(evaluated, 201, null, nowMs)).toEqual([])
    // Matching implicit source filter (스테로이드)
    expect(
      findMatchingRestrictedRules(evaluated, 201, { kind: '스테로이드' }, nowMs).map((r) => r.ruleId),
    ).toEqual([10])
    // Matching explicit target filter (항생제)
    expect(
      findMatchingRestrictedRules(evaluated, 201, { kind: '항생제' }, nowMs).map((r) => r.ruleId),
    ).toEqual([11])
  })
})

describe('daily_goal draft, compile, preview, summary, and text filter matching', () => {
  const workoutTypes: ActivityTypeItem[] = [
    {
      id: 301,
      tracker_id: 1,
      category: 'workout',
      code: 'pushup',
      name: '근력 운동',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      display_order: 0,
      color: null,
      copy_previous_entry: false,
      field_schema: [
        { key: 'exercise_name', label: '종목명', type: 'text', required: false },
      ],
    },
    {
      id: 302,
      tracker_id: 1,
      category: 'workout',
      code: 'running',
      name: '유산소',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      display_order: 1,
      color: null,
      copy_previous_entry: false,
      field_schema: null,
    },
  ]

  it('compiles daily_goal with text filter, validates bounds, and projects preview & list summary', () => {
    let draft = createRoutineRuleDraft(null, workoutTypes)
    draft = routineRuleDraftReducer(draft, { type: 'set_rule_type', ruleType: 'daily_goal' })
    expect(draft.intent).toBe('recommended')
    expect(draft.targetUnit).toBe('sets')

    draft = routineRuleDraftReducer(draft, { type: 'set_name', name: '푸시업 GTG' })
    draft = routineRuleDraftReducer(draft, { type: 'toggle_source_id', activityTypeId: 301 })
    draft = routineRuleDraftReducer(draft, {
      type: 'set_source_text_filter',
      activityTypeId: 301,
      fieldKey: 'exercise_name',
      values: ['  푸시업  '],
    })
    draft = routineRuleDraftReducer(draft, { type: 'set_target_count', value: '6' })
    draft = routineRuleDraftReducer(draft, { type: 'set_target_unit', unit: 'sets' })
    draft = routineRuleDraftReducer(draft, { type: 'set_message', message: '15회씩 가볍게' })

    expect(
      compileRoutineRuleDraft({ ...draft, targetCount: '0' }, workoutTypes),
    ).toEqual({
      ok: false,
      error: '목표 수량은 1~99 사이의 정수로 입력해 주세요.',
    })

    expect(projectRoutineRulePreview(draft, workoutTypes)).toEqual({
      ruleId: null,
      badgeStatus: 'active',
      name: '푸시업 GTG',
      timing: '0 / 6세트',
      referenceSubtitle: '기준: 근력 운동(푸시업) · 하루 6세트 목표',
      referenceMuted: false,
      message: '15회씩 가볍게',
    })

    const compiled = compileRoutineRuleDraft(draft, workoutTypes)
    expect(compiled).toEqual({
      ok: true,
      payload: {
        name: '푸시업 GTG',
        intent: 'recommended',
        rule_type: 'daily_goal',
        source_activity_type_ids: [301],
        source_activity_filters: { '301': { exercise_name: ['푸시업'] } },
        target_activity_type_ids: [],
        target_activity_filters: {},
        target_count: 6,
        target_unit: 'sets',
        activated_date: null,
        expires_at: null,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: null,
        daily_end: null,
        max_consecutive_days: null,
        rest_days: null,
        message: '15회씩 가볍게',
        is_enabled: true,
      },
    })

    if (!compiled.ok) throw new Error('expected ok')
    const [summaryItem] = projectRoutineRuleListItems(
      [
        {
          id: 99,
          tracker_id: 1,
          ...compiled.payload,
          display_order: 0,
          created_by: 1,
          updated_by: null,
          created_at: '2026-12-20T00:00:00Z',
          updated_at: '2026-12-20T00:00:00Z',
        },
      ],
      workoutTypes,
    )
    expect(summaryItem.summary).toBe('근력 운동(푸시업) · 하루 6세트 목표')
  })

  it('matches text filters with trimmed case-insensitive equality in elapsed_interval', () => {
    const nowMs = new Date(2026, 11, 20, 14, 0, 0).getTime()
    const rule = makeRule({
      id: 77,
      name: '푸시업 휴식',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [301],
      source_activity_filters: { '301': { exercise_name: ['Push Up'] } },
      min_minutes: 60,
    })
    const entries: EntryItem[] = [
      makeEntry({
        id: 1,
        activity_type_id: 301,
        activity_type_name: '근력 운동',
        started_at: new Date(nowMs - 30 * 60_000).toISOString(),
        ended_at: new Date(nowMs - 30 * 60_000).toISOString(),
        details: { exercise_name: '  push up  ', sets: [{ reps: 15 }] },
      }),
    ]
    const [evaluated] = evaluateRoutineRules([rule], { entries, activeTimers: [], nowMs })
    expect(evaluated.referenceTimeMs).not.toBeNull()
    expect(evaluated.elapsedMinutes).toBe(30)
  })

  it('clears target_unit and activated_date when switching a daily_goal rule to another rule_type', () => {
    const existingDailyGoal = makeRule({
      id: 88,
      name: '푸시업 GTG',
      intent: 'recommended',
      rule_type: 'daily_goal',
      source_activity_type_ids: [301],
      target_count: 6,
      target_unit: 'sets',
      activated_date: '2026-12-20',
      min_minutes: null,
    })
    let draft = createRoutineRuleDraft(existingDailyGoal, workoutTypes)
    draft = routineRuleDraftReducer(draft, { type: 'set_rule_type', ruleType: 'elapsed_interval' })
    const compiled = compileRoutineRuleDraft(draft, workoutTypes)
    expect(compiled.ok).toBe(true)
    if (!compiled.ok) return
    expect(compiled.payload.rule_type).toBe('elapsed_interval')
    expect(compiled.payload.target_unit).toBeNull()
    expect(compiled.payload.activated_date).toBeNull()
  })

  it('evaluates daily_goal only when activated_date matches local today, aggregates sets/entries with text filter, and transitions active -> completed -> standby after midnight', () => {
    const nowMs = new Date(2026, 11, 20, 14, 0, 0).getTime()
    const standbyRule = makeRule({
      id: 90,
      name: '푸시업 GTG',
      intent: 'recommended',
      rule_type: 'daily_goal',
      source_activity_type_ids: [301],
      source_activity_filters: { '301': { exercise_name: ['Push Up'] } },
      target_count: 6,
      target_unit: 'sets',
      activated_date: null,
      min_minutes: null,
    })

    const [standbyEval] = evaluateRoutineRules([standbyRule], {
      entries: [],
      activeTimers: [],
      nowMs,
    })
    expect(standbyEval.status).toBe('inactive')

    const activeRule: RoutineRuleItem = {
      ...standbyRule,
      activated_date: '2026-12-20',
    }
    const entries: EntryItem[] = [
      // Yesterday's entry should be ignored
      makeEntry({
        id: 1,
        activity_type_id: 301,
        activity_type_name: '근력 운동',
        started_at: new Date(2026, 11, 19, 23, 50, 0).toISOString(),
        details: { exercise_name: 'push up', sets: [{ reps: 15 }, { reps: 15 }] },
      }),
      // Non-matching exercise_name should be ignored
      makeEntry({
        id: 2,
        activity_type_id: 301,
        activity_type_name: '근력 운동',
        started_at: new Date(2026, 11, 20, 9, 0, 0).toISOString(),
        details: { exercise_name: 'Pull Up', sets: [{ reps: 8 }] },
      }),
      // Deleted entry should be ignored
      makeEntry({
        id: 3,
        activity_type_id: 301,
        activity_type_name: '근력 운동',
        started_at: new Date(2026, 11, 20, 9, 30, 0).toISOString(),
        deleted_at: new Date(2026, 11, 20, 9, 35, 0).toISOString(),
        details: { exercise_name: 'push up', sets: [{ reps: 15 }] },
      }),
      // Matching entry with 2 sets
      makeEntry({
        id: 4,
        activity_type_id: 301,
        activity_type_name: '근력 운동',
        started_at: new Date(2026, 11, 20, 10, 0, 0).toISOString(),
        details: { exercise_name: '  push up  ', sets: [{ reps: 15 }, { reps: 15 }] },
      }),
      // Matching entry without sets array falls back to 1
      makeEntry({
        id: 5,
        activity_type_id: 301,
        activity_type_name: '근력 운동',
        started_at: new Date(2026, 11, 20, 11, 0, 0).toISOString(),
        details: { exercise_name: 'PUSH UP' },
      }),
    ]

    const activeProjection = projectRoutineGuide({
      rules: [activeRule],
      entries,
      activeTimers: [],
      activityTypes: workoutTypes,
      nowMs,
    })
    expect(activeProjection.evaluatedRules[0].status).toBe('active')
    expect(activeProjection.evaluatedRules[0].currentCount).toBe(3)
    expect(activeProjection.evaluatedRules[0].targetCount).toBe(6)
    expect(activeProjection.triggeredCards[0]).toMatchObject({
      ruleId: 90,
      badgeStatus: 'active',
      timing: '3 / 6세트 · 3세트 남음',
    })
    expect(activeProjection.quickActionStatusMap[301]).toBe('active')
    expect(activeProjection.standbyDailyGoals).toEqual([])

    // Add 3 more sets to reach 6/6 -> completed
    const completedEntries: EntryItem[] = [
      ...entries,
      makeEntry({
        id: 6,
        activity_type_id: 301,
        activity_type_name: '근력 운동',
        started_at: new Date(2026, 11, 20, 13, 0, 0).toISOString(),
        details: { exercise_name: 'Push Up', sets: [{ reps: 15 }, { reps: 15 }, { reps: 15 }] },
      }),
    ]
    const completedProjection = projectRoutineGuide({
      rules: [activeRule],
      entries: completedEntries,
      activeTimers: [],
      activityTypes: workoutTypes,
      nowMs,
    })
    expect(completedProjection.evaluatedRules[0].status).toBe('completed')
    expect(completedProjection.evaluatedRules[0].currentCount).toBe(6)
    expect(completedProjection.triggeredCards[0]).toMatchObject({
      ruleId: 90,
      badgeStatus: 'completed',
      timing: '6 / 6세트 완료',
    })
    expect(completedProjection.quickActionStatusMap[301]).toBe('completed')

    // After local midnight -> automatically returns to inactive / standby
    const nextDayMs = new Date(2026, 11, 21, 0, 1, 0).getTime()
    const nextDayProjection = projectRoutineGuide({
      rules: [activeRule],
      entries: completedEntries,
      activeTimers: [],
      activityTypes: workoutTypes,
      nowMs: nextDayMs,
    })
    expect(nextDayProjection.evaluatedRules[0].status).toBe('inactive')
    expect(nextDayProjection.triggeredCards).toEqual([])
    expect(nextDayProjection.standbyDailyGoals.map((r) => r.id)).toEqual([90])
  })

  it('evaluates daily_goal with entries unit and enforces quick-action badge priority restricted > overdue > active > completed', () => {
    const nowMs = new Date(2026, 11, 20, 14, 0, 0).getTime()
    const entriesGoalRule = makeRule({
      id: 91,
      name: '유산소 2회',
      intent: 'recommended',
      rule_type: 'daily_goal',
      source_activity_type_ids: [301],
      target_count: 2,
      target_unit: 'entries',
      activated_date: '2026-12-20',
      min_minutes: null,
    })
    const twoEntries: EntryItem[] = [
      makeEntry({
        id: 11,
        activity_type_id: 301,
        started_at: new Date(2026, 11, 20, 8, 0, 0).toISOString(),
        details: { sets: [{ reps: 10 }, { reps: 10 }, { reps: 10 }] },
      }),
      makeEntry({
        id: 12,
        activity_type_id: 301,
        started_at: new Date(2026, 11, 20, 12, 0, 0).toISOString(),
        details: { sets: [{ reps: 10 }] },
      }),
    ]
    const completedProjection = projectRoutineGuide({
      rules: [entriesGoalRule],
      entries: twoEntries,
      activeTimers: [],
      activityTypes: workoutTypes,
      nowMs,
    })
    expect(completedProjection.evaluatedRules[0].status).toBe('completed')
    expect(completedProjection.triggeredCards[0].timing).toBe('2 / 2건 완료')
    expect(completedProjection.quickActionStatusMap[301]).toBe('completed')

    // Adding an active rule on the same activity overrides completed -> active
    const activeWindowRule = makeRule({
      id: 92,
      name: '오후 운동',
      intent: 'recommended',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [301],
      daily_start: '13:00',
      daily_end: '15:00',
      min_minutes: null,
    })
    const withActive = projectRoutineGuide({
      rules: [entriesGoalRule, activeWindowRule],
      entries: twoEntries,
      activeTimers: [],
      activityTypes: workoutTypes,
      nowMs,
    })
    expect(withActive.quickActionStatusMap[301]).toBe('active')

    // Adding an overdue rule overrides active -> overdue
    const overdueRule = makeRule({
      id: 93,
      name: '근력 간격',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [301],
      min_minutes: 30,
      max_minutes: 60,
    })
    const withOverdue = projectRoutineGuide({
      rules: [entriesGoalRule, activeWindowRule, overdueRule],
      entries: twoEntries,
      activeTimers: [],
      activityTypes: workoutTypes,
      nowMs,
    })
    expect(withOverdue.quickActionStatusMap[301]).toBe('overdue')

    // Adding a restricted rule overrides overdue -> restricted
    const restrictedRule = makeRule({
      id: 94,
      name: '야간 제한',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [301],
      daily_start: '13:00',
      daily_end: '15:00',
      min_minutes: null,
    })
    const withRestricted = projectRoutineGuide({
      rules: [entriesGoalRule, activeWindowRule, overdueRule, restrictedRule],
      entries: twoEntries,
      activeTimers: [],
      activityTypes: workoutTypes,
      nowMs,
    })
    expect(withRestricted.quickActionStatusMap[301]).toBe('restricted')
  })

  it('matches multi_select drink_type arrays and legacy strings via OR intersection', () => {
    const nowMs = new Date(2026, 11, 20, 14, 0, 0).getTime()
    const rule = makeRule({
      id: 95,
      name: '소주·하이볼 간격',
      intent: 'restricted',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [21],
      source_activity_filters: { '21': { drink_type: ['소주', '하이볼'] } },
      anchor: 'start',
      min_minutes: 30,
      max_minutes: 120,
    })

    // 1. Multi-select array with overlapping value ('소주' in ['소주', '맥주']) -> matches
    const [arrayMatch] = evaluateRoutineRules([rule], {
      entries: [
        makeEntry({
          id: 1,
          activity_type_id: 21,
          activity_type_name: '음주',
          started_at: new Date(nowMs - 60 * 60_000).toISOString(),
          ended_at: new Date(nowMs - 60 * 60_000).toISOString(),
          details: { drink_type: ['소주', '맥주'] },
        }),
      ],
      activeTimers: [],
      nowMs,
    })
    expect(arrayMatch.status).toBe('restricted')

    // 2. Legacy single string overlapping value ('소주') -> matches
    const [legacyMatch] = evaluateRoutineRules([rule], {
      entries: [
        makeEntry({
          id: 2,
          activity_type_id: 21,
          activity_type_name: '음주',
          started_at: new Date(nowMs - 60 * 60_000).toISOString(),
          ended_at: new Date(nowMs - 60 * 60_000).toISOString(),
          details: { drink_type: '소주' },
        }),
      ],
      activeTimers: [],
      nowMs,
    })
    expect(legacyMatch.status).toBe('restricted')

    // 3. Non-overlapping array / empty array / missing -> inactive
    const [noMatch] = evaluateRoutineRules([rule], {
      entries: [
        makeEntry({
          id: 3,
          activity_type_id: 21,
          activity_type_name: '음주',
          started_at: new Date(nowMs - 60 * 60_000).toISOString(),
          ended_at: new Date(nowMs - 60 * 60_000).toISOString(),
          details: { drink_type: ['와인', '맥주'] },
        }),
      ],
      activeTimers: [],
      nowMs,
    })
    expect(noMatch.status).toBe('inactive')

    const [emptyMatch] = evaluateRoutineRules([rule], {
      entries: [
        makeEntry({
          id: 4,
          activity_type_id: 21,
          activity_type_name: '음주',
          started_at: new Date(nowMs - 60 * 60_000).toISOString(),
          ended_at: new Date(nowMs - 60 * 60_000).toISOString(),
          details: { drink_type: [] },
        }),
      ],
      activeTimers: [],
      nowMs,
    })
    expect(emptyMatch.status).toBe('inactive')

    // 4. Restricted confirmation matching also uses OR intersection
    const evaluatedList = evaluateRoutineRules([rule], {
      entries: [
        makeEntry({
          id: 5,
          activity_type_id: 21,
          activity_type_name: '음주',
          started_at: new Date(nowMs - 60 * 60_000).toISOString(),
          ended_at: new Date(nowMs - 60 * 60_000).toISOString(),
          details: { drink_type: ['하이볼'] },
        }),
      ],
      activeTimers: [],
      nowMs,
    })
    expect(
      findMatchingRestrictedRules(evaluatedList, 21, { drink_type: ['맥주', '하이볼'] }, nowMs),
    ).toHaveLength(1)
    expect(
      findMatchingRestrictedRules(evaluatedList, 21, { drink_type: ['맥주'] }, nowMs),
    ).toHaveLength(0)
  })
})

describe('supportsRoutineRules', () => {
  it('enables routine rules for babycare, general, and diet while excluding workout', () => {
    expect(supportsRoutineRules('babycare')).toBe(true)
    expect(supportsRoutineRules('general')).toBe(true)
    expect(supportsRoutineRules('diet')).toBe(true)
    expect(supportsRoutineRules('workout')).toBe(false)
    expect(supportsRoutineRules(null)).toBe(false)
    expect(supportsRoutineRules(undefined)).toBe(false)
  })
})

describe('daily_window target_activity_filters', () => {
  const sleepType = makeActivityType({ id: 305, code: 'sleep', name: '수면', supports_timer: true })
  const mealType = makeActivityType({ id: 301, code: 'meal', name: '식사' })

  it('completes recommended daily_window only when an in-window Entry matches target_activity_filters', () => {
    const nightSleepRule = makeRule({
      id: 41,
      name: '취침 권장',
      intent: 'recommended',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [305],
      target_activity_filters: { '305': { sleep_type: ['밤잠'] } },
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '22:00',
      daily_end: '02:00',
    })
    const napInWindow = makeEntry({
      id: 1,
      activity_type_id: 305,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-23T22:15:00',
      details: { sleep_type: '낮잠' },
    })
    const deletedNightSleep = makeEntry({
      id: 2,
      activity_type_id: 305,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-23T22:30:00',
      deleted_at: '2026-12-23T22:35:00',
      details: { sleep_type: '밤잠' },
    })
    const nightSleepInWindow = makeEntry({
      id: 3,
      activity_type_id: 305,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-23T23:10:00',
      details: { sleep_type: '밤잠' },
    })

    const nowMs = new Date('2026-12-24T00:30:00').getTime()
    expect(
      evaluateRoutineRules([nightSleepRule], {
        entries: [napInWindow, deletedNightSleep],
        activeTimers: [],
        nowMs,
      })[0]?.status,
    ).toBe('active')

    const completed = evaluateRoutineRules([nightSleepRule], {
      entries: [napInWindow, nightSleepInWindow],
      activeTimers: [],
      nowMs,
    })[0]
    expect(completed?.status).toBe('upcoming')
    expect(completed?.nextAtMs).toBe(new Date('2026-12-24T22:00:00').getTime())
  })

  it('suppresses daily_window via Active Timer only when timer details match target_activity_filters', () => {
    const nightSleepRule = makeRule({
      id: 42,
      name: '취침 권장',
      intent: 'recommended',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [305],
      target_activity_filters: { '305': { sleep_type: ['밤잠'] } },
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '22:00',
      daily_end: '23:59',
    })
    const unfilteredRule = makeRule({
      ...nightSleepRule,
      id: 43,
      target_activity_filters: {},
    })
    const napTimer = makeEntry({
      id: 10,
      activity_type_id: 305,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-23T22:05:00',
      ended_at: null,
      details: { sleep_type: '낮잠' },
    })
    const nightTimer = makeEntry({
      ...napTimer,
      id: 11,
      details: { sleep_type: '밤잠' },
    })
    const nowMs = new Date('2026-12-23T22:10:00').getTime()

    // Non-matching nap timer does NOT suppress filtered rule, but DOES suppress unfiltered rule
    const withNapTimer = evaluateRoutineRules([nightSleepRule, unfilteredRule], {
      entries: [],
      activeTimers: [napTimer],
      nowMs,
    })
    expect(withNapTimer[0]?.status).toBe('active')
    expect(withNapTimer[1]?.status).toBe('inactive')

    // Matching night timer suppresses both
    const withNightTimer = evaluateRoutineRules([nightSleepRule, unfilteredRule], {
      entries: [],
      activeTimers: [nightTimer],
      nowMs,
    })
    expect(withNightTimer[0]?.status).toBe('inactive')
    expect(withNightTimer[1]?.status).toBe('inactive')
  })

  it('matches restricted daily_window confirmation only for matching candidate details', () => {
    const napCutoff = makeRule({
      id: 44,
      name: '낮잠 컷오프',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [305],
      target_activity_filters: { '305': { sleep_type: ['낮잠'] } },
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '14:30',
      daily_end: '21:00',
    })
    const nowMs = new Date('2026-12-23T19:00:00').getTime()
    const evaluated = evaluateRoutineRules([napCutoff], {
      entries: [],
      activeTimers: [],
      nowMs,
    })
    expect(findMatchingRestrictedRules(evaluated, 305, { sleep_type: '낮잠' }, nowMs)).toHaveLength(1)
    expect(findMatchingRestrictedRules(evaluated, 305, { sleep_type: '밤잠' }, nowMs)).toHaveLength(0)
  })

  it('formats daily_window summary with target detail filters', () => {
    const napCutoff = makeRule({
      id: 45,
      rule_type: 'daily_window',
      intent: 'restricted',
      source_activity_type_ids: [],
      target_activity_type_ids: [305],
      target_activity_filters: { '305': { sleep_type: ['낮잠'] } },
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      daily_start: '14:30',
      daily_end: '21:00',
    })
    const mealRule = makeRule({
      ...napCutoff,
      id: 46,
      target_activity_type_ids: [301],
      target_activity_filters: { '301': { meal_type: ['아침', '점심'] } },
      daily_start: '07:00',
      daily_end: '14:00',
    })
    const items = projectRoutineRuleListItems([napCutoff, mealRule], [sleepType, mealType])
    expect(items[0]?.summary).toBe('매일 14:30 ~ 21:00 · 대상: 수면(낮잠)')
    expect(items[1]?.summary).toBe('매일 07:00 ~ 14:00 · 대상: 식사(아침·점심)')
  })

  it('compares count_interval filter arrays order-independently without mutating the source arrays', () => {
    const sourceValues = ['점심', '아침']
    const targetValues = ['아침', '점심']
    const draft = {
      ...createRoutineRuleDraft(null, [mealType]),
      name: '중복 조건 규칙',
      ruleType: 'count_interval' as const,
      sourceIds: [301],
      sourceFilters: { '301': { meal_type: sourceValues } },
      targetIds: [301],
      targetFilters: { '301': { meal_type: targetValues } },
      targetCount: '2',
    }

    const result = compileRoutineRuleDraft(draft, [mealType])
    expect(result).toEqual({
      ok: false,
      error: '기준 활동과 대상/리셋 활동 조건이 완전히 동일할 수 없습니다.',
    })
    expect(sourceValues).toEqual(['점심', '아침'])
    expect(targetValues).toEqual(['아침', '점심'])
  })
})

