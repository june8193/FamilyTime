import type { RoutineRulePayload } from '../transport/trackerTransport'
import type {
  ActivityDetailFilters,
  ActivityTypeItem,
  EntryItem,
  QuickActionRuleBadgeStatus,
  RoutineRuleAnchor,
  RoutineRuleIntent,
  RoutineRuleItem,
  RoutineRuleStatus,
  RoutineRuleTargetUnit,
  RoutineRuleType,
  SourceActivityFilters,
  TrackerCategory,
} from '../types/tracker'
import {
  getActivitySelectFilterFields,
  getActivityTextFilterFields,
  normalizeMultiSelectValues,
} from './activityCatalog'
import {
  fromLocalDateTimeInputValue,
  toLocalDateTimeInputValue as formatLocalDateTimeInput,
} from './babycare'
import { formatMinutesAsDuration } from './stats'

/** Returns whether a Tracker Category supports routine rules and guide banners. */
export function supportsRoutineRules(
  category: TrackerCategory | null | undefined,
): boolean {
  return category === 'babycare' || category === 'general' || category === 'diet'
}

export interface RoutineEvaluationContext {
  entries: readonly EntryItem[]
  activeTimers: readonly EntryItem[]
  nowMs: number
  activeActivityTypeIds?: ReadonlySet<number>
}

export type EvaluatedRoutineReferenceAnchor = 'start' | 'end' | 'point'

export interface ConsecutiveDaysEvaluation {
  streak: number
  maxConsecutiveDays: number
  restDays: number
  currentRestDay: number | null
  availableDateLabel: string | null
  usedToday: boolean
  restTriggeredToday: boolean
}

export interface EvaluatedRoutineRule {
  rule: RoutineRuleItem
  status: RoutineRuleStatus
  targetActivityTypeIds: number[]
  elapsedMinutes: number | null
  referenceTimeMs: number | null
  nextAtMs: number | null
  maxAtMs: number | null
  referenceActivityName: string | null
  referenceAnchor: EvaluatedRoutineReferenceAnchor | null
  currentCount: number | null
  targetCount: number | null
  consecutiveDays: ConsecutiveDaysEvaluation | null
  isWaitingWindow?: boolean
}

const BADGE_PRIORITY: Record<QuickActionRuleBadgeStatus, number> = {
  restricted: 4,
  overdue: 3,
  active: 2,
  completed: 1,
}

function parseHhmmToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function localTimeMsFromMinutes(base: Date, dayOffset: number, totalMinutes: number): number {
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + dayOffset,
    Math.floor(totalMinutes / 60),
    totalMinutes % 60,
    0,
    0,
  ).getTime()
}

function evaluateDailyWindow(
  startHHMM: string,
  endHHMM: string,
  nowMs: number,
): {
  inWindow: boolean
  nextAtMs: number
  windowStartMs: number | null
  windowEndMs: number | null
} | null {
  const startMin = parseHhmmToMinutes(startHHMM)
  const endMin = parseHhmmToMinutes(endHHMM)
  if (startMin === null || endMin === null || startMin === endMin) {
    return null
  }
  const now = new Date(nowMs)
  const currentMin = now.getHours() * 60 + now.getMinutes()
  const inWindow =
    startMin < endMin
      ? currentMin >= startMin && currentMin < endMin
      : currentMin >= startMin || currentMin < endMin
  const dayOffset = currentMin < startMin ? 0 : 1
  const nextAtMs = localTimeMsFromMinutes(now, dayOffset, startMin)

  let windowStartMs: number | null = null
  let windowEndMs: number | null = null
  if (inWindow) {
    if (startMin < endMin) {
      windowStartMs = localTimeMsFromMinutes(now, 0, startMin)
      windowEndMs = localTimeMsFromMinutes(now, 0, endMin)
    } else if (currentMin >= startMin) {
      windowStartMs = localTimeMsFromMinutes(now, 0, startMin)
      windowEndMs = localTimeMsFromMinutes(now, 1, endMin)
    } else {
      windowStartMs = localTimeMsFromMinutes(now, -1, startMin)
      windowEndMs = localTimeMsFromMinutes(now, 0, endMin)
    }
  }

  return { inWindow, nextAtMs, windowStartMs, windowEndMs }
}

/** Checks whether the local time at `nowMs` falls within `[startHHMM, endHHMM)` (supports midnight wraparound). */
export function isWithinDailyWindow(startHHMM: string, endHHMM: string, nowMs: number): boolean {
  return evaluateDailyWindow(startHHMM, endHHMM, nowMs)?.inWindow ?? false
}

function resolveRuleActivityIds(
  rule: RoutineRuleItem,
  activeIds?: ReadonlySet<number>,
): {
  sourceIds: number[]
  targetIds: number[]
  hasExplicitTargets: boolean
  hasOrphanedExplicitTargets: boolean
} {
  const sourceIds = activeIds
    ? rule.source_activity_type_ids.filter((id) => activeIds.has(id))
    : [...rule.source_activity_type_ids]
  const hasExplicitTargets = rule.target_activity_type_ids.length > 0
  const explicitTargetIds = activeIds
    ? rule.target_activity_type_ids.filter((id) => activeIds.has(id))
    : [...rule.target_activity_type_ids]
  return {
    sourceIds,
    targetIds: hasExplicitTargets ? explicitTargetIds : sourceIds,
    hasExplicitTargets,
    hasOrphanedExplicitTargets: hasExplicitTargets && explicitTargetIds.length === 0,
  }
}

function matchesDetailFilters(
  details: EntryItem['details'] | null | undefined,
  fieldFilters: Record<string, string[]>,
): boolean {
  const entries = Object.entries(fieldFilters)
  if (entries.length === 0) return true
  if (!details || typeof details !== 'object') return false

  for (const [fieldKey, allowedValues] of entries) {
    if (!Array.isArray(allowedValues) || allowedValues.length === 0) return false
    const normalizedValues = normalizeMultiSelectValues(details[fieldKey]).map((val) =>
      val.toLowerCase(),
    )
    if (normalizedValues.length === 0) {
      return false
    }
    const allowedSet = new Set(allowedValues.map((val) => val.trim().toLowerCase()))
    if (!normalizedValues.some((val) => allowedSet.has(val))) {
      return false
    }
  }

  return true
}

interface LatestReference {
  entryId: number
  ms: number
  activityName: string
  anchor: EvaluatedRoutineReferenceAnchor
}

function findLatestReference(
  entries: readonly EntryItem[],
  sourceIds: readonly number[],
  anchor: RoutineRuleItem['anchor'],
  sourceActivityFilters?: SourceActivityFilters,
): LatestReference | null {
  if (sourceIds.length === 0) return null
  const sourceSet = new Set(sourceIds)
  const latestByActivity = new Map<number, { ref: LatestReference; entry: EntryItem }>()

  for (const entry of entries) {
    if (entry.deleted_at !== null || !sourceSet.has(entry.activity_type_id)) continue
    const useEnd = anchor !== 'start' && entry.ended_at !== null
    const refIso = useEnd ? entry.ended_at! : entry.started_at
    const refAnchor: EvaluatedRoutineReferenceAnchor =
      entry.ended_at === null ? 'point' : useEnd ? 'end' : 'start'
    const ms = new Date(refIso).getTime()
    if (Number.isNaN(ms)) continue
    const prev = latestByActivity.get(entry.activity_type_id)
    if (!prev || ms > prev.ref.ms) {
      latestByActivity.set(entry.activity_type_id, {
        ref: {
          entryId: entry.id,
          ms,
          activityName: entry.activity_type_name,
          anchor: refAnchor,
        },
        entry,
      })
    }
  }

  let latest: LatestReference | null = null
  for (const [activityTypeId, candidate] of latestByActivity) {
    const fieldFilters = sourceActivityFilters?.[String(activityTypeId)]
    if (fieldFilters && !matchesDetailFilters(candidate.entry.details, fieldFilters)) {
      continue
    }
    if (latest === null || candidate.ref.ms > latest.ms) {
      latest = candidate.ref
    }
  }

  return latest
}

function inactiveResult(rule: RoutineRuleItem, targetActivityTypeIds: number[]): EvaluatedRoutineRule {
  return {
    rule,
    status: 'inactive',
    targetActivityTypeIds,
    elapsedMinutes: null,
    referenceTimeMs: null,
    nextAtMs: null,
    maxAtMs: null,
    referenceActivityName: null,
    referenceAnchor: null,
    currentCount: null,
    targetCount: null,
    consecutiveDays: null,
  }
}

function matchesActivityWithFilters(
  entry: EntryItem,
  activitySet: ReadonlySet<number>,
  filters?: ActivityDetailFilters,
): boolean {
  if (entry.deleted_at !== null || !activitySet.has(entry.activity_type_id)) return false
  const fieldFilters = filters?.[String(entry.activity_type_id)]
  if (fieldFilters && !matchesDetailFilters(entry.details, fieldFilters)) return false
  return true
}

function isAfterEntry(
  candidateMs: number,
  candidateId: number,
  baseMs: number,
  baseId: number,
): boolean {
  return candidateMs > baseMs || (candidateMs === baseMs && candidateId > baseId)
}

function intentBadgeStatus(intent: RoutineRuleIntent): 'restricted' | 'active' {
  return intent === 'restricted' ? 'restricted' : 'active'
}

function parseIsoMs(iso: string | null | undefined): number | null {
  if (!iso) return null
  const ms = new Date(iso).getTime()
  return Number.isNaN(ms) ? null : ms
}

/** Returns true when a temporary routine rule has reached or passed its expiration timestamp. */
export function isRoutineRuleExpired(rule: RoutineRuleItem, nowMs: number): boolean {
  const expiresAtMs = parseIsoMs(rule.expires_at)
  return expiresAtMs !== null && expiresAtMs <= nowMs
}

function evaluateCountIntervalRule(
  rule: RoutineRuleItem,
  sourceIds: readonly number[],
  targetIds: number[],
  hasOrphanedExplicitTargets: boolean,
  entries: readonly EntryItem[],
  dismissedAtMs: number | null,
): EvaluatedRoutineRule {
  const targetCount = rule.target_count ?? null
  if (
    hasOrphanedExplicitTargets ||
    sourceIds.length === 0 ||
    targetIds.length === 0 ||
    targetCount === null ||
    targetCount < 1
  ) {
    return inactiveResult(rule, targetIds)
  }

  const targetSet = new Set(targetIds)
  let reset: { id: number; ms: number; activityName: string } | null = null
  for (const entry of entries) {
    if (!matchesActivityWithFilters(entry, targetSet, rule.target_activity_filters)) continue
    const ms = new Date(entry.started_at).getTime()
    if (Number.isNaN(ms)) continue
    if (!reset || isAfterEntry(ms, entry.id, reset.ms, reset.id)) {
      reset = { id: entry.id, ms, activityName: entry.activity_type_name }
    }
  }

  const sourceSet = new Set(sourceIds)
  let count = 0
  for (const entry of entries) {
    if (!matchesActivityWithFilters(entry, sourceSet, rule.source_activity_filters)) continue
    const ms = new Date(entry.started_at).getTime()
    if (Number.isNaN(ms)) continue
    if (reset && !isAfterEntry(ms, entry.id, reset.ms, reset.id)) continue
    count += 1
  }

  if (reset === null && count === 0) {
    return inactiveResult(rule, targetIds)
  }

  let status: RoutineRuleStatus
  if (count < targetCount) {
    status = 'upcoming'
  } else if (count === targetCount) {
    status = intentBadgeStatus(rule.intent)
  } else {
    status = rule.intent === 'restricted' ? 'restricted' : 'overdue'
  }

  if (
    isBadgeStatus(status) &&
    dismissedAtMs !== null &&
    (reset === null || reset.ms <= dismissedAtMs)
  ) {
    status = 'dismissed'
  }

  return {
    rule,
    status,
    targetActivityTypeIds: targetIds,
    elapsedMinutes: null,
    referenceTimeMs: reset?.ms ?? null,
    nextAtMs: null,
    maxAtMs: null,
    referenceActivityName: reset?.activityName ?? null,
    referenceAnchor: reset ? 'point' : null,
    currentCount: count,
    targetCount,
    consecutiveDays: null,
  }
}

export function toLocalDateKey(ms: number): string {
  const d = new Date(ms)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function parseDateKeyParts(dateKey: string): [number, number, number] {
  const [y, m, d] = dateKey.split('-').map(Number)
  return [y, m, d]
}

function diffCalendarDays(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = parseDateKeyParts(fromKey)
  const [ty, tm, td] = parseDateKeyParts(toKey)
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000)
}

function formatAddedDateLabel(dateKey: string, addDays: number): string {
  const [y, m, d] = parseDateKeyParts(dateKey)
  const target = new Date(y, m - 1, d + addDays)
  return `${target.getMonth() + 1}/${target.getDate()}`
}

function nextLocalMidnightMs(ms: number): number {
  const d = new Date(ms)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime()
}

function evaluateConsecutiveDaysRule(
  rule: RoutineRuleItem,
  sourceIds: readonly number[],
  targetIds: number[],
  hasOrphanedExplicitTargets: boolean,
  entries: readonly EntryItem[],
  nowMs: number,
  dismissedAtMs: number | null,
): EvaluatedRoutineRule {
  const maxDays = rule.max_consecutive_days ?? null
  const restDays = rule.rest_days ?? null
  if (
    hasOrphanedExplicitTargets ||
    sourceIds.length === 0 ||
    targetIds.length === 0 ||
    maxDays === null ||
    maxDays < 1 ||
    restDays === null ||
    restDays < 1
  ) {
    return inactiveResult(rule, targetIds)
  }

  const sourceSet = new Set(sourceIds)
  const dateSet = new Set<string>()
  let latestEntry: { id: number; ms: number; activityName: string } | null = null

  for (const entry of entries) {
    if (!matchesActivityWithFilters(entry, sourceSet, rule.source_activity_filters)) continue
    const ms = new Date(entry.started_at).getTime()
    if (Number.isNaN(ms) || ms > nowMs) continue
    dateSet.add(toLocalDateKey(ms))
    if (!latestEntry || isAfterEntry(ms, entry.id, latestEntry.ms, latestEntry.id)) {
      latestEntry = { id: entry.id, ms, activityName: entry.activity_type_name }
    }
  }

  if (dateSet.size === 0 || latestEntry === null) {
    return inactiveResult(rule, targetIds)
  }

  const sortedDates = Array.from(dateSet).sort()
  let streak = 0
  let inRest = false
  let restTriggeredOnLastDate = false
  let lastDate = ''

  for (const dateKey of sortedDates) {
    const gap = lastDate === '' ? 0 : diffCalendarDays(lastDate, dateKey) - 1
    if (lastDate === '' || (inRest && gap >= restDays) || (!inRest && gap !== 0)) {
      streak = 1
      inRest = streak >= maxDays
      restTriggeredOnLastDate = inRest
    } else if (inRest) {
      streak += 1
      inRest = true
      restTriggeredOnLastDate = false
    } else {
      streak += 1
      if (streak >= maxDays) {
        inRest = true
        restTriggeredOnLastDate = true
      }
    }
    lastDate = dateKey
  }

  const todayKey = toLocalDateKey(nowMs)
  const daysSinceLastUsage = diffCalendarDays(lastDate, todayKey)
  if (daysSinceLastUsage < 0) {
    return inactiveResult(rule, targetIds)
  }

  let status: RoutineRuleStatus
  let currentRestDay: number | null = null
  let availableDateLabel: string | null = null
  let nextAtMs: number | null = null

  if (daysSinceLastUsage === 0) {
    if (inRest && !restTriggeredOnLastDate) {
      status = 'restricted'
      availableDateLabel = formatAddedDateLabel(todayKey, restDays + 1)
    } else {
      status = 'upcoming'
      nextAtMs = nextLocalMidnightMs(nowMs)
    }
  } else if (inRest) {
    if (daysSinceLastUsage <= restDays) {
      status = 'restricted'
      currentRestDay = daysSinceLastUsage
      availableDateLabel = formatAddedDateLabel(lastDate, restDays + 1)
    } else {
      return inactiveResult(rule, targetIds)
    }
  } else if (daysSinceLastUsage === 1) {
    status = 'upcoming'
    nextAtMs = nextLocalMidnightMs(nowMs)
  } else {
    return inactiveResult(rule, targetIds)
  }

  if (status === 'restricted' && dismissedAtMs !== null && toLocalDateKey(dismissedAtMs) === todayKey) {
    status = 'dismissed'
  }

  return {
    rule,
    status,
    targetActivityTypeIds: targetIds,
    elapsedMinutes: null,
    referenceTimeMs: latestEntry.ms,
    nextAtMs,
    maxAtMs: null,
    referenceActivityName: latestEntry.activityName,
    referenceAnchor: 'point',
    currentCount: null,
    targetCount: null,
    consecutiveDays: {
      streak,
      maxConsecutiveDays: maxDays,
      restDays,
      currentRestDay,
      availableDateLabel,
      usedToday: daysSinceLastUsage === 0,
      restTriggeredToday: daysSinceLastUsage === 0 && inRest && restTriggeredOnLastDate,
    },
  }
}

function hasTargetEntryInWindow(
  entries: readonly EntryItem[],
  targetIds: readonly number[],
  windowStartMs: number,
  windowEndMs: number,
  targetActivityFilters?: ActivityDetailFilters,
): boolean {
  if (targetIds.length === 0) return false
  const targetSet = new Set(targetIds)
  for (const entry of entries) {
    if (!matchesActivityWithFilters(entry, targetSet, targetActivityFilters)) continue
    const ms = new Date(entry.started_at).getTime()
    if (!Number.isNaN(ms) && ms >= windowStartMs && ms < windowEndMs) {
      return true
    }
  }
  return false
}

function hasTargetEntryAfterReference(
  entries: readonly EntryItem[],
  targetIds: readonly number[],
  sourceIds: readonly number[],
  ref: LatestReference,
): boolean {
  if (targetIds.length === 0) return false
  const targetSet = new Set(targetIds)
  const sourceSet = new Set(sourceIds)
  for (const entry of entries) {
    if (entry.deleted_at !== null || entry.id === ref.entryId || !targetSet.has(entry.activity_type_id)) {
      continue
    }
    const ms = new Date(entry.started_at).getTime()
    if (Number.isNaN(ms)) continue
    const matches = sourceSet.has(entry.activity_type_id) ? ms > ref.ms : ms >= ref.ms
    if (matches) {
      return true
    }
  }
  return false
}

/** Evaluates a single routine rule against current entries, active timers, and local wall-clock time. */
export function evaluateRoutineRule(
  rule: RoutineRuleItem,
  context: RoutineEvaluationContext,
): EvaluatedRoutineRule {
  const { sourceIds, targetIds, hasExplicitTargets, hasOrphanedExplicitTargets } = resolveRuleActivityIds(
    rule,
    context.activeActivityTypeIds,
  )
  if (!rule.is_enabled || isRoutineRuleExpired(rule, context.nowMs)) {
    return inactiveResult(rule, targetIds)
  }

  if (targetIds.length > 0) {
    const targetSet = new Set(targetIds)
    const hasRunningTargetTimer = context.activeTimers.some((t) =>
      matchesActivityWithFilters(t, targetSet, rule.target_activity_filters),
    )
    if (hasRunningTargetTimer) {
      return inactiveResult(rule, targetIds)
    }
  }

  const expiresAtMs = parseIsoMs(rule.expires_at)
  const waitingWindowResult = (targetList: number[], nextAtMs: number): EvaluatedRoutineRule =>
    expiresAtMs !== null && nextAtMs >= expiresAtMs
      ? inactiveResult(rule, targetList)
      : {
          ...inactiveResult(rule, targetList),
          nextAtMs,
          isWaitingWindow: true,
        }

  const dismissedAtMs = parseIsoMs(rule.dismissed_at)

  if (rule.rule_type === 'temporary_guide') {
    if (dismissedAtMs !== null) {
      return {
        ...inactiveResult(rule, []),
        status: 'dismissed',
      }
    }
    if (rule.active_window_start && rule.active_window_end) {
      const activeWindow = evaluateDailyWindow(
        rule.active_window_start,
        rule.active_window_end,
        context.nowMs,
      )
      if (activeWindow && !activeWindow.inWindow) {
        return waitingWindowResult([], activeWindow.nextAtMs)
      }
    }
    return {
      ...inactiveResult(rule, []),
      status: intentBadgeStatus(rule.intent),
    }
  }

  if (rule.rule_type === 'daily_window') {
    if (!rule.daily_start || !rule.daily_end || hasOrphanedExplicitTargets) {
      return inactiveResult(rule, targetIds)
    }
    const windowState = evaluateDailyWindow(rule.daily_start, rule.daily_end, context.nowMs)
    if (!windowState) {
      return inactiveResult(rule, targetIds)
    }
    if (windowState.inWindow) {
      if (
        dismissedAtMs !== null &&
        windowState.windowStartMs !== null &&
        windowState.windowEndMs !== null &&
        dismissedAtMs >= windowState.windowStartMs &&
        dismissedAtMs < windowState.windowEndMs
      ) {
        return {
          ...inactiveResult(rule, targetIds),
          status: 'dismissed',
          nextAtMs: windowState.nextAtMs,
        }
      }
      if (
        rule.intent === 'recommended' &&
        hasExplicitTargets &&
        targetIds.length > 0 &&
        windowState.windowStartMs !== null &&
        windowState.windowEndMs !== null &&
        hasTargetEntryInWindow(
          context.entries,
          targetIds,
          windowState.windowStartMs,
          windowState.windowEndMs,
          rule.target_activity_filters,
        )
      ) {
        return {
          ...inactiveResult(rule, targetIds),
          status: 'upcoming',
          nextAtMs: windowState.nextAtMs,
        }
      }
      return {
        ...inactiveResult(rule, targetIds),
        status: rule.intent === 'restricted' ? 'restricted' : 'active',
      }
    }
    return {
      ...inactiveResult(rule, targetIds),
      status: 'upcoming',
      nextAtMs: windowState.nextAtMs,
    }
  }

  if (rule.active_window_start && rule.active_window_end) {
    const activeWindow = evaluateDailyWindow(
      rule.active_window_start,
      rule.active_window_end,
      context.nowMs,
    )
    if (activeWindow && !activeWindow.inWindow) {
      const hasValidWaitingConfig =
        !hasOrphanedExplicitTargets &&
        sourceIds.length > 0 &&
        targetIds.length > 0 &&
        ((rule.rule_type === 'elapsed_interval' && rule.min_minutes !== null) ||
          (rule.rule_type === 'count_interval' && (rule.target_count ?? 0) >= 1))
      if (hasValidWaitingConfig) {
        return waitingWindowResult(targetIds, activeWindow.nextAtMs)
      }
      return inactiveResult(rule, targetIds)
    }
  }

  if (rule.rule_type === 'daily_goal') {
    return evaluateDailyGoalRule(rule, sourceIds, targetIds, hasOrphanedExplicitTargets, context.entries, context.nowMs)
  }

  if (rule.rule_type === 'consecutive_days') {
    return evaluateConsecutiveDaysRule(
      rule,
      sourceIds,
      targetIds,
      hasOrphanedExplicitTargets,
      context.entries,
      context.nowMs,
      dismissedAtMs,
    )
  }

  if (rule.rule_type === 'count_interval') {
    return evaluateCountIntervalRule(
      rule,
      sourceIds,
      targetIds,
      hasOrphanedExplicitTargets,
      context.entries,
      dismissedAtMs,
    )
  }

  if (rule.min_minutes === null) {
    return inactiveResult(rule, targetIds)
  }

  const latestRef = findLatestReference(
    context.entries,
    sourceIds,
    rule.anchor,
    rule.source_activity_filters,
  )
  if (latestRef === null) {
    return inactiveResult(rule, targetIds)
  }

  if (
    rule.intent === 'recommended' &&
    hasExplicitTargets &&
    targetIds.length > 0 &&
    hasTargetEntryAfterReference(context.entries, targetIds, sourceIds, latestRef)
  ) {
    return inactiveResult(rule, targetIds)
  }

  const refMs = latestRef.ms
  const elapsedMinutes = Math.floor((context.nowMs - refMs) / 60_000)
  const nextAtMs = refMs + rule.min_minutes * 60_000
  const maxAtMs = rule.max_minutes !== null ? refMs + rule.max_minutes * 60_000 : null

  let status: RoutineRuleStatus
  if (elapsedMinutes < rule.min_minutes) {
    if (
      rule.active_window_start &&
      rule.active_window_end &&
      !isWithinDailyWindow(rule.active_window_start, rule.active_window_end, nextAtMs)
    ) {
      return inactiveResult(rule, targetIds)
    }
    status = 'upcoming'
  } else if (rule.max_minutes !== null && elapsedMinutes > rule.max_minutes) {
    status = rule.intent === 'recommended' ? 'overdue' : 'inactive'
  } else {
    status = intentBadgeStatus(rule.intent)
  }

  if (isBadgeStatus(status) && dismissedAtMs !== null && refMs <= dismissedAtMs) {
    status = 'dismissed'
  }

  return {
    rule,
    status,
    targetActivityTypeIds: targetIds,
    elapsedMinutes,
    referenceTimeMs: refMs,
    nextAtMs,
    maxAtMs,
    referenceActivityName: latestRef.activityName,
    referenceAnchor: latestRef.anchor,
    currentCount: null,
    targetCount: null,
    consecutiveDays: null,
  }
}

function evaluateDailyGoalRule(
  rule: RoutineRuleItem,
  sourceIds: readonly number[],
  targetIds: number[],
  hasOrphanedExplicitTargets: boolean,
  entries: readonly EntryItem[],
  nowMs: number,
): EvaluatedRoutineRule {
  const targetCount = rule.target_count ?? null
  const targetUnit = rule.target_unit ?? null
  if (
    hasOrphanedExplicitTargets ||
    sourceIds.length === 0 ||
    targetIds.length === 0 ||
    targetCount === null ||
    targetCount < 1 ||
    (targetUnit !== 'sets' && targetUnit !== 'entries')
  ) {
    return inactiveResult(rule, targetIds)
  }

  const todayKey = toLocalDateKey(nowMs)
  if (rule.activated_date !== todayKey) {
    return inactiveResult(rule, targetIds)
  }

  const sourceSet = new Set(sourceIds)
  let currentCount = 0
  for (const entry of entries) {
    if (!matchesActivityWithFilters(entry, sourceSet, rule.source_activity_filters)) continue
    const ms = new Date(entry.started_at).getTime()
    if (Number.isNaN(ms) || toLocalDateKey(ms) !== todayKey) continue
    if (targetUnit === 'sets') {
      const sets = entry.details?.sets
      currentCount += Array.isArray(sets) && sets.length > 0 ? sets.length : 1
    } else {
      currentCount += 1
    }
  }

  return {
    rule,
    status: currentCount >= targetCount ? 'completed' : 'active',
    targetActivityTypeIds: targetIds,
    elapsedMinutes: null,
    referenceTimeMs: null,
    nextAtMs: null,
    maxAtMs: null,
    referenceActivityName: null,
    referenceAnchor: null,
    currentCount,
    targetCount,
    consecutiveDays: null,
  }
}

/** Evaluates all routine rules for a Tracker. */
export function evaluateRoutineRules(
  rules: readonly RoutineRuleItem[],
  context: RoutineEvaluationContext,
): EvaluatedRoutineRule[] {
  if (!Array.isArray(rules)) return []
  return rules.map((rule) => evaluateRoutineRule(rule, context))
}

function isBadgeStatus(status: RoutineRuleStatus): status is QuickActionRuleBadgeStatus {
  return status === 'restricted' || status === 'overdue' || status === 'active' || status === 'completed'
}

/** Builds a lookup map of `activityTypeId -> highest-priority badge status` (`restricted > overdue > active`). */
export function buildQuickActionStatusMap(
  evaluatedRules: readonly EvaluatedRoutineRule[],
): Record<number, QuickActionRuleBadgeStatus> {
  const result: Record<number, QuickActionRuleBadgeStatus> = {}
  for (const item of evaluatedRules) {
    if (!isBadgeStatus(item.status)) continue
    for (const id of item.targetActivityTypeIds) {
      const prev = result[id]
      if (!prev || BADGE_PRIORITY[item.status] > BADGE_PRIORITY[prev]) {
        result[id] = item.status
      }
    }
  }
  return result
}

export interface RoutineGuideCardModel {
  ruleId: number | null
  badgeStatus: QuickActionRuleBadgeStatus
  name: string
  timing: string | null
  referenceSubtitle: string | null
  referenceMuted: boolean
  message: string | null
}

export interface UpcomingRoutineRuleItem {
  rule: RoutineRuleItem
  badgeStatus: 'restricted' | 'active'
  targetLabel: string
  subtitle: string | null
}

export interface DismissedRoutineRuleItem {
  rule: RoutineRuleItem
  badgeStatus: 'restricted' | 'active'
  subtitle: string | null
}

export interface WaitingWindowRoutineRuleItem {
  rule: RoutineRuleItem
  badgeStatus: 'restricted' | 'active'
  targetLabel: string
  subtitle: string
  nextAtMs: number
}

export interface RoutineGuideProjectionInput {
  rules: readonly RoutineRuleItem[]
  entries: readonly EntryItem[]
  activeTimers: readonly EntryItem[]
  activityTypes: readonly ActivityTypeItem[]
  nowMs: number
}

export interface RoutineGuideProjection {
  evaluatedRules: EvaluatedRoutineRule[]
  triggeredCards: RoutineGuideCardModel[]
  upcomingRules: UpcomingRoutineRuleItem[]
  dismissedRules: DismissedRoutineRuleItem[]
  waitingWindowRules: WaitingWindowRoutineRuleItem[]
  standbyDailyGoals: RoutineRuleItem[]
  quickActionStatusMap: Record<number, QuickActionRuleBadgeStatus>
}

function formatLocalHhmm(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function getLocalDayDiff(targetMs: number, baseMs: number): number {
  const target = new Date(targetMs)
  const base = new Date(baseMs)
  const targetDayStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  const baseDayStart = new Date(base.getFullYear(), base.getMonth(), base.getDate()).getTime()
  return Math.round((targetDayStart - baseDayStart) / 86_400_000)
}

function formatRelativeDateTime(targetMs: number, nowMs: number): string {
  const targetDate = new Date(targetMs)
  const diffDays = getLocalDayDiff(targetMs, nowMs)
  const hhmm = formatLocalHhmm(targetMs)
  if (diffDays === 0) return hhmm
  if (diffDays === -1) return `어제 ${hhmm}`
  if (diffDays === 1) return `내일 ${hhmm}`
  return `${targetDate.getMonth() + 1}/${targetDate.getDate()} ${hhmm}`
}

function formatRelativeTimeRange(startMs: number, endMs: number, nowMs: number): string {
  const startText = formatRelativeDateTime(startMs, nowMs)
  const endText =
    getLocalDayDiff(endMs, startMs) === 0
      ? formatLocalHhmm(endMs)
      : formatRelativeDateTime(endMs, nowMs)
  return `${startText} ~ ${endText}`
}

function formatElapsedRuleCondition(
  minMinutes: number | null,
  maxMinutes: number | null,
): string | null {
  if (minMinutes === null) return null
  if (maxMinutes !== null) {
    return `${formatMinutesAsDuration(minMinutes)}~${formatMinutesAsDuration(maxMinutes)} 후`
  }
  return `${formatMinutesAsDuration(minMinutes)} 이후`
}

function formatReferenceSubtitle(item: EvaluatedRoutineRule, nowMs: number): string | null {
  if (item.referenceTimeMs === null || !item.referenceActivityName) return null
  const anchorLabel =
    item.referenceAnchor === 'start' ? ' 시작' : item.referenceAnchor === 'end' ? ' 종료' : ''
  const base = `기준: ${item.referenceActivityName}${anchorLabel} (${formatRelativeDateTime(item.referenceTimeMs, nowMs)})`
  if (item.rule.rule_type === 'consecutive_days' && item.consecutiveDays) {
    if (
      item.status === 'restricted' &&
      item.consecutiveDays.usedToday &&
      item.consecutiveDays.availableDateLabel
    ) {
      return `${base} · ${item.consecutiveDays.availableDateLabel}부터 사용 가능`
    }
    return base
  }
  if (item.rule.rule_type !== 'elapsed_interval') return base
  const condition = formatElapsedRuleCondition(item.rule.min_minutes, item.rule.max_minutes)
  return condition ? `${base} · ${condition}` : base
}

function formatUpcomingReferenceSubtitle(item: EvaluatedRoutineRule, nowMs: number): string | null {
  const baseSubtitle =
    item.rule.rule_type === 'daily_window' && item.rule.daily_start && item.rule.daily_end
      ? `매일 ${item.rule.daily_start} ~ ${item.rule.daily_end}`
      : formatReferenceSubtitle(item, nowMs)
  if (!baseSubtitle || item.nextAtMs === null || item.rule.rule_type === 'consecutive_days') {
    return baseSubtitle
  }
  const remainingMinutes = Math.max(0, Math.ceil((item.nextAtMs - nowMs) / 60_000))
  return `${baseSubtitle} · ${formatMinutesAsDuration(remainingMinutes)} 남음`
}

function formatElapsedTiming(startMs: number, endMs: number | null, nowMs: number): string {
  return endMs !== null
    ? formatRelativeTimeRange(startMs, endMs, nowMs)
    : `${formatRelativeDateTime(startMs, nowMs)}부터`
}

function formatRuleTiming(item: EvaluatedRoutineRule, nowMs: number): string | null {
  if (item.rule.rule_type === 'temporary_guide') {
    return formatExpiresUntilLabel(item.rule.expires_at, nowMs)
  }
  if (item.rule.rule_type === 'consecutive_days' && item.consecutiveDays) {
    const consecutiveDays = item.consecutiveDays
    if (consecutiveDays.currentRestDay !== null && consecutiveDays.availableDateLabel) {
      return `휴약 ${consecutiveDays.currentRestDay}/${consecutiveDays.restDays}일차 · ${consecutiveDays.availableDateLabel}부터 사용 가능`
    }
    return `연속 ${consecutiveDays.streak}일 사용 · ${consecutiveDays.restDays}일 휴약 필요`
  }
  if (item.rule.rule_type === 'daily_window' && item.rule.daily_start && item.rule.daily_end) {
    return `${item.rule.daily_start} ~ ${item.rule.daily_end}`
  }
  if (item.rule.rule_type === 'daily_goal' && item.currentCount !== null && item.targetCount !== null) {
    const unitLabel = formatDailyGoalUnit(item.rule.target_unit)
    if (item.currentCount >= item.targetCount) {
      return `${item.currentCount} / ${item.targetCount}${unitLabel} 완료`
    }
    const remaining = item.targetCount - item.currentCount
    return `${item.currentCount} / ${item.targetCount}${unitLabel} · ${remaining}${unitLabel} 남음`
  }
  if (item.rule.rule_type === 'count_interval' && item.currentCount !== null && item.targetCount !== null) {
    const excess = item.currentCount - item.targetCount
    return excess > 0
      ? `${item.currentCount}/${item.targetCount}회 (${excess}회 초과)`
      : `${item.currentCount}/${item.targetCount}회`
  }
  if (item.nextAtMs !== null) {
    return formatElapsedTiming(item.nextAtMs, item.maxAtMs, nowMs)
  }
  return null
}

function formatUpcomingTarget(item: EvaluatedRoutineRule, nowMs: number): string {
  if (item.rule.rule_type === 'consecutive_days' && item.consecutiveDays) {
    const consecutiveDays = item.consecutiveDays
    if (consecutiveDays.restTriggeredToday) {
      return `${consecutiveDays.maxConsecutiveDays}/${consecutiveDays.maxConsecutiveDays}일차 · 내일부터 ${consecutiveDays.restDays}일 휴약 예정`
    }
    if (consecutiveDays.usedToday) {
      const remaining = Math.max(0, consecutiveDays.maxConsecutiveDays - consecutiveDays.streak)
      return `${consecutiveDays.streak}/${consecutiveDays.maxConsecutiveDays}일차 · ${remaining}일 남음`
    }
    return `${consecutiveDays.streak}/${consecutiveDays.maxConsecutiveDays}일차 · 오늘 사용하면 ${consecutiveDays.streak + 1}일차`
  }
  if (item.rule.rule_type === 'count_interval' && item.currentCount !== null && item.targetCount !== null) {
    const remaining = Math.max(0, item.targetCount - item.currentCount)
    return `${item.currentCount}/${item.targetCount}회 · ${remaining}회 남음`
  }
  if (item.nextAtMs === null) return '예정'
  if (item.rule.rule_type === 'elapsed_interval' && item.maxAtMs !== null) {
    return `${formatRelativeTimeRange(item.nextAtMs, item.maxAtMs, nowMs)} 예정`
  }
  return `${formatRelativeDateTime(item.nextAtMs, nowMs)} 예정`
}

function buildActiveActivityMap(
  activityTypes: readonly ActivityTypeItem[],
): Map<number, ActivityTypeItem> {
  const map = new Map<number, ActivityTypeItem>()
  for (const at of activityTypes) {
    if (at.is_active !== false) {
      map.set(at.id, at)
    }
  }
  return map
}

function buildActiveNameMap(
  activeById: ReadonlyMap<number, ActivityTypeItem>,
): Map<number, string> {
  const map = new Map<number, string>()
  for (const [id, at] of activeById) {
    map.set(id, at.name)
  }
  return map
}

/** Projects triggered guide cards, sorted upcoming rules, standby daily goals, and quick-action badges from current tracker state. */
export function projectRoutineGuide(input: RoutineGuideProjectionInput): RoutineGuideProjection {
  const activeById = buildActiveActivityMap(input.activityTypes)
  const activeActivityTypeIds = new Set(activeById.keys())
  const activeNameById = buildActiveNameMap(activeById)
  const todayKey = toLocalDateKey(input.nowMs)
  const evaluatedRules = evaluateRoutineRules(input.rules, {
    entries: input.entries,
    activeTimers: input.activeTimers,
    nowMs: input.nowMs,
    activeActivityTypeIds,
  })

  const triggeredCards: RoutineGuideCardModel[] = evaluatedRules
    .filter(
      (item): item is EvaluatedRoutineRule & { status: QuickActionRuleBadgeStatus } =>
        isBadgeStatus(item.status),
    )
    .map((item) => {
      let referenceSubtitle = formatReferenceSubtitle(item, input.nowMs)
      if (item.rule.rule_type === 'daily_goal') {
        const sources = formatFilteredActivityList(
          item.rule.source_activity_type_ids,
          activeNameById,
          item.rule.source_activity_filters,
        )
        const goalLabel = formatDailyGoalLabel(item.rule.target_count, item.rule.target_unit)
        referenceSubtitle = sources.length > 0 ? `기준: ${sources.join(', ')} · ${goalLabel}` : goalLabel
      }
      return {
        ruleId: item.rule.id,
        badgeStatus: item.status,
        name: item.rule.name,
        timing: formatRuleTiming(item, input.nowMs),
        referenceSubtitle,
        referenceMuted: false,
        message: item.rule.message,
      }
    })

  const upcomingRules: UpcomingRoutineRuleItem[] = evaluatedRules
    .filter((item) => item.status === 'upcoming')
    .toSorted((a, b) => (a.nextAtMs ?? Number.MAX_SAFE_INTEGER) - (b.nextAtMs ?? Number.MAX_SAFE_INTEGER))
    .map((item) => ({
      rule: item.rule,
      badgeStatus: intentBadgeStatus(item.rule.intent),
      targetLabel: formatUpcomingTarget(item, input.nowMs),
      subtitle: formatUpcomingReferenceSubtitle(item, input.nowMs),
    }))

  const dismissedRules: DismissedRoutineRuleItem[] = evaluatedRules
    .filter((item) => item.status === 'dismissed')
    .map((item) => {
      const subtitle =
        formatReferenceSubtitle(item, input.nowMs) ??
        (item.rule.rule_type === 'temporary_guide'
          ? formatExpiresUntilLabel(item.rule.expires_at, input.nowMs)
          : null)
      return {
        rule: item.rule,
        badgeStatus: intentBadgeStatus(item.rule.intent),
        subtitle,
      }
    })

  const waitingWindowRules: WaitingWindowRoutineRuleItem[] = evaluatedRules
    .filter(
      (item): item is EvaluatedRoutineRule & { nextAtMs: number } =>
        Boolean(item.isWaitingWindow) && item.nextAtMs !== null,
    )
    .toSorted((a, b) => a.nextAtMs - b.nextAtMs)
    .map((item) => ({
      rule: item.rule,
      badgeStatus: intentBadgeStatus(item.rule.intent),
      targetLabel: `${formatRelativeDateTime(item.nextAtMs, input.nowMs)} 활성화 예정`,
      subtitle: `활성 시간대 ${item.rule.active_window_start} ~ ${item.rule.active_window_end}`,
      nextAtMs: item.nextAtMs,
    }))

  const standbyDailyGoals = input.rules.filter((rule) => {
    if (!rule.is_enabled || rule.rule_type !== 'daily_goal') return false
    if (isRoutineRuleExpired(rule, input.nowMs)) return false
    if (rule.activated_date === todayKey) return false
    return resolveRuleActivityIds(rule, activeActivityTypeIds).sourceIds.length > 0
  })

  return {
    evaluatedRules,
    triggeredCards,
    upcomingRules,
    dismissedRules,
    waitingWindowRules,
    standbyDailyGoals,
    quickActionStatusMap: buildQuickActionStatusMap(evaluatedRules),
  }
}

export interface RestrictedRuleWarningItem {
  ruleId: number
  name: string
  timing: string | null
  referenceSubtitle: string | null
  message: string | null
}

/**
 * Finds all currently `restricted` routine rules matching a target Activity Type and its candidate `details`.
 * Uses `target_activity_filters` when explicit targets are configured, or falls back to `source_activity_filters`.
 */
export function findMatchingRestrictedRules(
  evaluatedRules: readonly EvaluatedRoutineRule[],
  activityTypeId: number,
  details: Record<string, unknown> | null | undefined,
  nowMs: number,
): RestrictedRuleWarningItem[] {
  const activityKey = String(activityTypeId)
  const matched: RestrictedRuleWarningItem[] = []

  for (const item of evaluatedRules) {
    if (item.status !== 'restricted') continue
    if (!item.targetActivityTypeIds.includes(activityTypeId)) continue

    const hasExplicitTargets = item.rule.target_activity_type_ids.length > 0
    const fieldFilters = hasExplicitTargets
      ? item.rule.target_activity_filters?.[activityKey]
      : (item.rule.target_activity_filters?.[activityKey] ??
        item.rule.source_activity_filters?.[activityKey])

    if (fieldFilters && !matchesDetailFilters(details, fieldFilters)) {
      continue
    }

    matched.push({
      ruleId: item.rule.id,
      name: item.rule.name,
      timing: formatRuleTiming(item, nowMs),
      referenceSubtitle: formatReferenceSubtitle(item, nowMs),
      message: item.rule.message,
    })
  }

  return matched
}

/** Returns a new `ActivityDetailFilters` with the given Activity Type key removed. */
export function removeActivityFromFilters(
  filters: ActivityDetailFilters,
  activityTypeId: number,
): ActivityDetailFilters {
  const aidKey = String(activityTypeId)
  if (!(aidKey in filters)) return filters
  const next: ActivityDetailFilters = {}
  for (const [key, val] of Object.entries(filters)) {
    if (key !== aidKey) next[key] = val
  }
  return next
}

/** Toggles a detail filter chip (`null` = `전체`) and normalizes empty/all-selected states. */
export function toggleActivityFilterOption(
  filters: ActivityDetailFilters,
  activityTypeId: number,
  fieldKey: string,
  option: string | null,
  allOptions: readonly string[],
): ActivityDetailFilters {
  const aidKey = String(activityTypeId)
  const existingActivityFilters = filters[aidKey] ?? {}

  const clearField = (): ActivityDetailFilters => {
    const nextActivityFilters: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(existingActivityFilters)) {
      if (k !== fieldKey) nextActivityFilters[k] = v
    }
    if (Object.keys(nextActivityFilters).length === 0) {
      return removeActivityFromFilters(filters, activityTypeId)
    }
    return { ...filters, [aidKey]: nextActivityFilters }
  }

  if (option === null) {
    return clearField()
  }

  const currentValues = existingActivityFilters[fieldKey] ?? []
  const nextSet = new Set(currentValues)
  if (nextSet.has(option)) {
    nextSet.delete(option)
  } else {
    nextSet.add(option)
  }

  const orderedNext = allOptions.filter((opt) => nextSet.has(opt))
  if (orderedNext.length === 0 || orderedNext.length === allOptions.length) {
    return clearField()
  }

  return {
    ...filters,
    [aidKey]: {
      ...existingActivityFilters,
      [fieldKey]: orderedNext,
    },
  }
}

function setActivityTextFilterValues(
  filters: ActivityDetailFilters,
  activityTypeId: number,
  fieldKey: string,
  rawValues: readonly string[],
): ActivityDetailFilters {
  const aidKey = String(activityTypeId)
  const existingActivityFilters = filters[aidKey] ?? {}
  const cleaned = Array.from(new Set(rawValues.map((v) => v.trim()).filter(Boolean)))
  if (cleaned.length === 0) {
    const nextActivityFilters: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(existingActivityFilters)) {
      if (k !== fieldKey) nextActivityFilters[k] = v
    }
    if (Object.keys(nextActivityFilters).length === 0) {
      return removeActivityFromFilters(filters, activityTypeId)
    }
    return { ...filters, [aidKey]: nextActivityFilters }
  }
  return {
    ...filters,
    [aidKey]: {
      ...existingActivityFilters,
      [fieldKey]: cleaned,
    },
  }
}

/** Sanitizes persisted detail filters against active Activity Types, select options, and text fields. */
export function sanitizeActivityFilters(
  rawFilters: ActivityDetailFilters | undefined,
  selectedIds: readonly number[],
  activeActivityById: ReadonlyMap<number, ActivityTypeItem>,
): { filters: ActivityDetailFilters; hadInvalidFilters: boolean } {
  if (!rawFilters) {
    return { filters: {}, hadInvalidFilters: false }
  }
  const selectedSet = new Set(selectedIds)
  const cleaned: ActivityDetailFilters = {}
  let hadInvalidFilters = false

  for (const [aidKey, fieldMap] of Object.entries(rawFilters)) {
    const aidNum = Number(aidKey)
    if (!selectedSet.has(aidNum)) continue
    const activityType = activeActivityById.get(aidNum)
    if (!activityType) continue

    const selectFieldsByKey = new Map(
      getActivitySelectFilterFields(activityType).map((f) => [f.key, f]),
    )
    const textFieldsByKey = new Map(
      getActivityTextFilterFields(activityType).map((f) => [f.key, f]),
    )
    const cleanedFields: Record<string, string[]> = {}

    for (const [fieldKey, values] of Object.entries(fieldMap ?? {})) {
      const selectField = selectFieldsByKey.get(fieldKey)
      if (selectField) {
        const allowedSet = new Set(selectField.options)
        if (!Array.isArray(values) || values.some((val) => !allowedSet.has(val))) {
          hadInvalidFilters = true
        }
        const validValues = Array.isArray(values)
          ? selectField.options.filter((opt) => values.includes(opt))
          : []
        if (validValues.length > 0 && validValues.length < selectField.options.length) {
          cleanedFields[fieldKey] = validValues
        }
        continue
      }

      const textField = textFieldsByKey.get(fieldKey)
      if (textField) {
        if (!Array.isArray(values)) {
          hadInvalidFilters = true
          continue
        }
        const validValues: string[] = []
        const seen = new Set<string>()
        for (const val of values) {
          const trimmed = typeof val === 'string' ? val.trim() : ''
          if (!trimmed || (textField.maxLength !== null && trimmed.length > textField.maxLength)) {
            hadInvalidFilters = true
            continue
          }
          if (!seen.has(trimmed)) {
            seen.add(trimmed)
            validValues.push(trimmed)
          }
        }
        if (validValues.length > 0) {
          cleanedFields[fieldKey] = validValues
        }
        continue
      }

      hadInvalidFilters = true
    }

    if (Object.keys(cleanedFields).length > 0) {
      cleaned[aidKey] = cleanedFields
    }
  }

  return { filters: cleaned, hadInvalidFilters }
}

/** Formats an Activity Type name with its detail filter values (e.g., `수면(밤잠)`, `기저귀(대변·혼합)`). */
export function formatSourceActivityLabel(
  activityName: string,
  activityTypeId: number,
  sourceFilters?: SourceActivityFilters,
): string {
  const fieldFilters = sourceFilters?.[String(activityTypeId)]
  if (!fieldFilters) return activityName
  const values = Object.values(fieldFilters).flat().filter(Boolean)
  if (values.length === 0) return activityName
  return `${activityName}(${values.join('·')})`
}

/** Checks whether a rule references any inactive or unknown Activity Type ID. */
export function hasInactiveActivityReference(
  rule: RoutineRuleItem,
  activeActivityIds: ReadonlySet<number>,
): boolean {
  return [...rule.source_activity_type_ids, ...rule.target_activity_type_ids].some(
    (id) => !activeActivityIds.has(id),
  )
}

function formatFilteredActivityList(
  ids: readonly number[],
  activeActivityNameById: ReadonlyMap<number, string>,
  filters?: ActivityDetailFilters,
): string[] {
  return ids
    .map((id) => {
      const name = activeActivityNameById.get(id)
      return name ? formatSourceActivityLabel(name, id, filters) : null
    })
    .filter((label): label is string => Boolean(label))
}

function formatDailyGoalUnit(unit: RoutineRuleTargetUnit | null | undefined): string {
  return unit === 'entries' ? '건' : '세트'
}

function formatDailyGoalLabel(
  count: number | null | undefined,
  unit: RoutineRuleTargetUnit | null | undefined,
): string {
  if (count === null || count === undefined) return '일일 목표'
  return `하루 ${count}${formatDailyGoalUnit(unit)} 목표`
}

function resolveIntentForRuleType(
  ruleType: RoutineRuleType,
  fallbackIntent: RoutineRuleIntent,
): RoutineRuleIntent {
  if (ruleType === 'consecutive_days') return 'restricted'
  if (ruleType === 'daily_goal') return 'recommended'
  return fallbackIntent
}

/** Formats a single-line human-readable summary for a routine rule in settings lists. */
export function formatRoutineRuleSummary(
  rule: RoutineRuleItem,
  activeActivityNameById: ReadonlyMap<number, string>,
): string {
  if (rule.rule_type === 'temporary_guide') {
    const windowText =
      rule.active_window_start && rule.active_window_end
        ? ` · ${rule.active_window_start}~${rule.active_window_end}`
        : ''
    return `임시 안내${windowText}`
  }
  if (rule.rule_type === 'daily_window') {
    const windowText =
      rule.daily_start && rule.daily_end ? `매일 ${rule.daily_start} ~ ${rule.daily_end}` : '하루 고정 시간대'
    const targets = formatFilteredActivityList(
      rule.target_activity_type_ids,
      activeActivityNameById,
      rule.target_activity_filters,
    )
    return targets.length > 0 ? `${windowText} · 대상: ${targets.join(', ')}` : windowText
  }

  const windowText =
    rule.active_window_start && rule.active_window_end
      ? ` · ${rule.active_window_start}~${rule.active_window_end}`
      : ''

  if (rule.rule_type === 'daily_goal') {
    const sources = formatFilteredActivityList(
      rule.source_activity_type_ids,
      activeActivityNameById,
      rule.source_activity_filters,
    )
    const goalText = formatDailyGoalLabel(rule.target_count, rule.target_unit)
    const sourcePrefix = sources.length > 0 ? `${sources.join(', ')} · ` : ''
    return `${sourcePrefix}${goalText}`
  }

  if (rule.rule_type === 'consecutive_days') {
    const sources = formatFilteredActivityList(
      rule.source_activity_type_ids,
      activeActivityNameById,
      rule.source_activity_filters,
    )
    const daysText =
      rule.max_consecutive_days != null && rule.rest_days != null
        ? `최대 ${rule.max_consecutive_days}일 연속 → ${rule.rest_days}일 휴약`
        : '연속 사용일 제한'
    const sourcePrefix = sources.length > 0 ? `${sources.join(', ')} · ` : ''
    const targets = rule.target_activity_type_ids
      .map((id) => activeActivityNameById.get(id))
      .filter((name): name is string => Boolean(name))
    const targetSuffix = targets.length > 0 ? ` · 대상: ${targets.join(', ')}` : ''
    return `${sourcePrefix}${daysText}${targetSuffix}`
  }

  if (rule.rule_type === 'count_interval') {
    const sources = formatFilteredActivityList(
      rule.source_activity_type_ids,
      activeActivityNameById,
      rule.source_activity_filters,
    )
    const targets = formatFilteredActivityList(
      rule.target_activity_type_ids,
      activeActivityNameById,
      rule.target_activity_filters,
    )
    const countText =
      rule.target_count !== null && rule.target_count !== undefined
        ? `${rule.target_count}회 누적`
        : '횟수 누적'
    const sourcePrefix = sources.length > 0 ? `${sources.join(', ')} ` : ''
    const targetSuffix = targets.length > 0 ? ` → ${targets.join(', ')}` : ''
    return `${sourcePrefix}${countText}${targetSuffix}${windowText}`
  }

  const sources = formatFilteredActivityList(
    rule.source_activity_type_ids,
    activeActivityNameById,
    rule.source_activity_filters,
  )
  const minText = rule.min_minutes !== null ? formatMinutesAsDuration(rule.min_minutes) : ''
  const maxText = rule.max_minutes !== null ? ` ~ ${formatMinutesAsDuration(rule.max_minutes)}` : ' 이상'
  const sourceText = sources.length > 0 ? `${sources.join(', ')} 후 ` : ''
  return `${sourceText}${minText}${maxText}${windowText}`
}

export interface RoutineRuleListItemProjection {
  rule: RoutineRuleItem
  summary: string
  hasInactiveReference: boolean
  isTemporary: boolean
  isExpired: boolean
  expirationLabel: string | null
}

/** Projects routine rules into settings list items with summary text, inactive-reference, and expiration flags. */
export function projectRoutineRuleListItems(
  rules: readonly RoutineRuleItem[],
  activityTypes: readonly ActivityTypeItem[],
  nowMs: number = Date.now(),
): RoutineRuleListItemProjection[] {
  const activeById = buildActiveActivityMap(activityTypes)
  const activeNameById = buildActiveNameMap(activeById)
  const activeIds = new Set(activeById.keys())

  return rules.map((rule) => ({
    rule,
    summary: formatRoutineRuleSummary(rule, activeNameById),
    hasInactiveReference: hasInactiveActivityReference(rule, activeIds),
    isTemporary: rule.expires_at != null,
    isExpired: isRoutineRuleExpired(rule, nowMs),
    expirationLabel: formatExpirationDateTime(rule.expires_at),
  }))
}

export type ExpirationPreset = 'today_midnight' | 'tomorrow' | 'three_days' | 'custom'

export const EXPIRATION_PRESET_OPTIONS: readonly {
  value: ExpirationPreset
  label: string
}[] = [
  { value: 'today_midnight', label: '오늘 자정' },
  { value: 'tomorrow', label: '내일' },
  { value: 'three_days', label: '3일' },
  { value: 'custom', label: '직접 지정' },
]

/** Computes a local-midnight UTC ISO expiration timestamp for the selected preset. */
export function computeExpirationPresetIso(
  preset: Exclude<ExpirationPreset, 'custom'>,
  nowMs: number,
): string {
  const now = new Date(nowMs)
  const dayOffset = preset === 'today_midnight' ? 1 : preset === 'tomorrow' ? 2 : 4
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + dayOffset,
    0,
    0,
    0,
    0,
  ).toISOString()
}

/** Converts an optional ISO timestamp to a local `YYYY-MM-DDTHH:MM` datetime-local input string. */
export function toOptionalLocalDateTimeInputValue(iso: string | null | undefined): string {
  const ms = parseIsoMs(iso)
  return ms !== null ? formatLocalDateTimeInput(new Date(ms)) : ''
}

/** Parses a local `YYYY-MM-DDTHH:MM` datetime-local value into a UTC ISO string. */
export function parseLocalDateTimeInputToIso(value: string): string | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return fromLocalDateTimeInputValue(trimmed)
}

/** Formats an expiration ISO timestamp as an unambiguous local `YYYY-MM-DD HH:MM` label. */
export function formatExpirationDateTime(iso: string | null | undefined): string | null {
  const localInput = toOptionalLocalDateTimeInputValue(iso)
  return localInput ? localInput.replace('T', ' ') : null
}

/** Formats an expiration ISO timestamp relative to `nowMs` for compact UI previews. */
export function formatExpirationLabel(iso: string | null | undefined, nowMs: number): string | null {
  const ms = parseIsoMs(iso)
  return ms !== null ? formatRelativeDateTime(ms, nowMs) : null
}

function formatExpiresUntilLabel(iso: string | null | undefined, nowMs: number): string | null {
  const label = formatExpirationLabel(iso, nowMs)
  return label ? `${label}까지` : null
}

export interface RoutineRuleDraft {
  editingRuleId: number | null
  isEnabled: boolean
  name: string
  intent: RoutineRuleIntent
  ruleType: RoutineRuleType
  sourceIds: number[]
  sourceFilters: SourceActivityFilters
  useSeparateTargets: boolean
  targetIds: number[]
  targetFilters: ActivityDetailFilters
  targetCount: string
  targetUnit: RoutineRuleTargetUnit
  activatedDate: string | null
  expiresAt: string | null
  anchor: RoutineRuleAnchor
  minHours: string
  minMinutes: string
  maxHours: string
  maxMinutes: string
  useActiveWindow: boolean
  activeStart: string
  activeEnd: string
  dailyStart: string
  dailyEnd: string
  maxConsecutiveDays: string
  restDays: string
  message: string
  hadInactiveReferences: boolean
  hadInvalidFilters: boolean
}

export type RoutineRuleDraftAction =
  | { type: 'set_name'; name: string }
  | { type: 'set_intent'; intent: RoutineRuleIntent }
  | { type: 'set_rule_type'; ruleType: RoutineRuleType }
  | { type: 'toggle_source_id'; activityTypeId: number }
  | {
      type: 'toggle_source_filter'
      activityTypeId: number
      fieldKey: string
      option: string | null
      allOptions: readonly string[]
    }
  | { type: 'set_use_separate_targets'; enabled: boolean }
  | { type: 'toggle_target_id'; activityTypeId: number }
  | {
      type: 'toggle_target_filter'
      activityTypeId: number
      fieldKey: string
      option: string | null
      allOptions: readonly string[]
    }
  | { type: 'set_target_count'; value: string }
  | { type: 'set_target_unit'; unit: RoutineRuleTargetUnit }
  | {
      type: 'set_source_text_filter'
      activityTypeId: number
      fieldKey: string
      values: string[]
    }
  | {
      type: 'set_target_text_filter'
      activityTypeId: number
      fieldKey: string
      values: string[]
    }
  | { type: 'set_anchor'; anchor: RoutineRuleAnchor }
  | { type: 'set_min_hours'; value: string }
  | { type: 'set_min_minutes'; value: string }
  | { type: 'set_max_hours'; value: string }
  | { type: 'set_max_minutes'; value: string }
  | { type: 'set_use_active_window'; enabled: boolean }
  | { type: 'set_active_start'; value: string }
  | { type: 'set_active_end'; value: string }
  | { type: 'set_daily_start'; value: string }
  | { type: 'set_daily_end'; value: string }
  | { type: 'set_max_consecutive_days'; value: string }
  | { type: 'set_rest_days'; value: string }
  | { type: 'set_expires_at'; value: string | null }
  | { type: 'set_message'; message: string }

function splitMinutes(
  totalMinutes: number | null | undefined,
  fallbackMinutes: number | null,
): { hours: string; minutes: string } {
  const value = totalMinutes ?? fallbackMinutes
  if (value === null || value === undefined) {
    return { hours: '', minutes: '' }
  }
  return {
    hours: String(Math.floor(value / 60)),
    minutes: String(value % 60),
  }
}

function toggleIdInList(list: readonly number[], id: number): number[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
}

export interface CreateRoutineRuleDraftOptions {
  defaultRuleType?: RoutineRuleType
  defaultExpiresAt?: string | null
}

/** Initializes a pure `RoutineRuleDraft` from an existing rule (or `null` for a new rule) and active Activity Types. */
export function createRoutineRuleDraft(
  initialRule: RoutineRuleItem | null,
  activityTypes: readonly ActivityTypeItem[],
  options?: CreateRoutineRuleDraftOptions,
): RoutineRuleDraft {
  const activeTypeById = buildActiveActivityMap(activityTypes)
  const activeIds = new Set(activeTypeById.keys())
  const hadInactiveReferences = initialRule ? hasInactiveActivityReference(initialRule, activeIds) : false
  const initialActiveSourceIds = (initialRule?.source_activity_type_ids ?? []).filter((id) =>
    activeTypeById.has(id),
  )
  const sanitizedInitialFilters = sanitizeActivityFilters(
    initialRule?.source_activity_filters,
    initialActiveSourceIds,
    activeTypeById,
  )
  const initialActiveTargets = (initialRule?.target_activity_type_ids ?? []).filter((id) =>
    activeTypeById.has(id),
  )
  const sanitizedTargetFilters = sanitizeActivityFilters(
    initialRule?.target_activity_filters,
    initialActiveTargets,
    activeTypeById,
  )
  const initialMin = splitMinutes(initialRule?.min_minutes, 180)
  const initialMax = splitMinutes(initialRule?.max_minutes, null)

  const ruleType = initialRule?.rule_type ?? options?.defaultRuleType ?? 'elapsed_interval'
  const intent = resolveIntentForRuleType(ruleType, initialRule?.intent ?? 'recommended')

  return {
    editingRuleId: initialRule?.id ?? null,
    isEnabled: initialRule?.is_enabled ?? true,
    name: initialRule?.name ?? '',
    intent,
    ruleType,
    sourceIds: initialActiveSourceIds,
    sourceFilters: sanitizedInitialFilters.filters,
    useSeparateTargets: initialActiveTargets.length > 0,
    targetIds: initialActiveTargets,
    targetFilters: sanitizedTargetFilters.filters,
    targetCount:
      initialRule?.target_count !== null && initialRule?.target_count !== undefined
        ? String(initialRule.target_count)
        : '3',
    targetUnit: initialRule?.target_unit ?? 'sets',
    activatedDate: initialRule?.activated_date ?? null,
    expiresAt: initialRule?.expires_at ?? options?.defaultExpiresAt ?? null,
    anchor: initialRule?.anchor ?? 'start',
    minHours: initialMin.hours,
    minMinutes: initialMin.minutes,
    maxHours: initialMax.hours,
    maxMinutes: initialMax.minutes,
    useActiveWindow: Boolean(initialRule?.active_window_start && initialRule?.active_window_end),
    activeStart: initialRule?.active_window_start ?? '07:00',
    activeEnd: initialRule?.active_window_end ?? '21:00',
    dailyStart: initialRule?.daily_start ?? '20:30',
    dailyEnd: initialRule?.daily_end ?? '22:00',
    maxConsecutiveDays:
      initialRule?.max_consecutive_days != null ? String(initialRule.max_consecutive_days) : '5',
    restDays: initialRule?.rest_days != null ? String(initialRule.rest_days) : '2',
    message: initialRule?.message ?? '',
    hadInactiveReferences,
    hadInvalidFilters:
      sanitizedInitialFilters.hadInvalidFilters || sanitizedTargetFilters.hadInvalidFilters,
  }
}

/** Pure reducer for updating `RoutineRuleDraft` state. */
export function routineRuleDraftReducer(
  draft: RoutineRuleDraft,
  action: RoutineRuleDraftAction,
): RoutineRuleDraft {
  switch (action.type) {
    case 'set_name':
      return { ...draft, name: action.name }
    case 'set_intent':
      return {
        ...draft,
        intent: resolveIntentForRuleType(draft.ruleType, action.intent),
      }
    case 'set_rule_type':
      return {
        ...draft,
        ruleType: action.ruleType,
        intent: resolveIntentForRuleType(action.ruleType, draft.intent),
      }
    case 'toggle_source_id': {
      const wasSelected = draft.sourceIds.includes(action.activityTypeId)
      return {
        ...draft,
        sourceIds: toggleIdInList(draft.sourceIds, action.activityTypeId),
        sourceFilters: wasSelected
          ? removeActivityFromFilters(draft.sourceFilters, action.activityTypeId)
          : draft.sourceFilters,
      }
    }
    case 'toggle_source_filter':
      return {
        ...draft,
        sourceFilters: toggleActivityFilterOption(
          draft.sourceFilters,
          action.activityTypeId,
          action.fieldKey,
          action.option,
          action.allOptions,
        ),
      }
    case 'set_use_separate_targets':
      return {
        ...draft,
        useSeparateTargets: action.enabled,
        targetFilters: action.enabled ? draft.targetFilters : {},
      }
    case 'toggle_target_id': {
      const wasSelected = draft.targetIds.includes(action.activityTypeId)
      return {
        ...draft,
        targetIds: toggleIdInList(draft.targetIds, action.activityTypeId),
        targetFilters: wasSelected
          ? removeActivityFromFilters(draft.targetFilters, action.activityTypeId)
          : draft.targetFilters,
      }
    }
    case 'toggle_target_filter':
      return {
        ...draft,
        targetFilters: toggleActivityFilterOption(
          draft.targetFilters,
          action.activityTypeId,
          action.fieldKey,
          action.option,
          action.allOptions,
        ),
      }
    case 'set_target_count':
      return { ...draft, targetCount: action.value }
    case 'set_target_unit':
      return { ...draft, targetUnit: action.unit }
    case 'set_source_text_filter':
      return {
        ...draft,
        sourceFilters: setActivityTextFilterValues(
          draft.sourceFilters,
          action.activityTypeId,
          action.fieldKey,
          action.values,
        ),
      }
    case 'set_target_text_filter':
      return {
        ...draft,
        targetFilters: setActivityTextFilterValues(
          draft.targetFilters,
          action.activityTypeId,
          action.fieldKey,
          action.values,
        ),
      }
    case 'set_anchor':
      return { ...draft, anchor: action.anchor }
    case 'set_min_hours':
      return { ...draft, minHours: action.value }
    case 'set_min_minutes':
      return { ...draft, minMinutes: action.value }
    case 'set_max_hours':
      return { ...draft, maxHours: action.value }
    case 'set_max_minutes':
      return { ...draft, maxMinutes: action.value }
    case 'set_use_active_window':
      return { ...draft, useActiveWindow: action.enabled }
    case 'set_active_start':
      return { ...draft, activeStart: action.value }
    case 'set_active_end':
      return { ...draft, activeEnd: action.value }
    case 'set_daily_start':
      return { ...draft, dailyStart: action.value }
    case 'set_daily_end':
      return { ...draft, dailyEnd: action.value }
    case 'set_max_consecutive_days':
      return { ...draft, maxConsecutiveDays: action.value }
    case 'set_rest_days':
      return { ...draft, restDays: action.value }
    case 'set_expires_at':
      return { ...draft, expiresAt: action.value }
    case 'set_message':
      return { ...draft, message: action.message }
  }
}

type ParsedDurationResult =
  | { ok: true; totalMinutes: number | null }
  | { ok: false; error: string }

function parseDurationFields(
  hoursStr: string,
  minutesStr: string,
  label: string,
  required: boolean,
): ParsedDurationResult {
  const hTrim = hoursStr.trim()
  const mTrim = minutesStr.trim()

  if (hTrim === '' && mTrim === '') {
    return required
      ? { ok: false, error: `${label} 시간을 입력해 주세요.` }
      : { ok: true, totalMinutes: null }
  }

  const h = hTrim === '' ? 0 : Number(hTrim)
  const m = mTrim === '' ? 0 : Number(mTrim)

  if (!Number.isInteger(h) || h < 0 || h > 48) {
    return { ok: false, error: `${label}의 시간은 0~48 사이의 정수여야 합니다.` }
  }
  if (!Number.isInteger(m) || m < 0 || m > 59) {
    return { ok: false, error: `${label}의 분은 0~59 사이의 정수여야 합니다.` }
  }

  const total = h * 60 + m
  if (total > 2880) {
    return { ok: false, error: `${label} 시간은 최대 48시간(2880분) 이하여야 합니다.` }
  }
  if (required && total < 1) {
    return { ok: false, error: `${label} 시간은 최소 1분 이상이어야 합니다.` }
  }

  return { ok: true, totalMinutes: total }
}

function isValidHhmmRange(start: string, end: string): boolean {
  const startMin = parseHhmmToMinutes(start)
  const endMin = parseHhmmToMinutes(end)
  return startMin !== null && endMin !== null && startMin !== endMin
}

export const CONSECUTIVE_DAYS_MIN = 1
export const CONSECUTIVE_DAYS_MAX = 90

function parseBoundedInteger(
  value: string,
  min: number,
  max: number,
  errorMessage: string,
): { ok: true; value: number } | { ok: false; error: string } {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) {
    return { ok: false, error: errorMessage }
  }
  const num = Number(trimmed)
  if (!Number.isInteger(num) || num < min || num > max) {
    return { ok: false, error: errorMessage }
  }
  return { ok: true, value: num }
}

function parseTargetCount(value: string): { ok: true; count: number } | { ok: false; error: string } {
  const parsed = parseBoundedInteger(value, 1, 99, '누적 횟수는 1~99 사이의 정수로 입력해 주세요.')
  return parsed.ok ? { ok: true, count: parsed.value } : parsed
}

function areActivityFieldMapsEqual(
  a: Record<string, string[]> | undefined,
  b: Record<string, string[]> | undefined,
): boolean {
  const entriesA = Object.entries(a ?? {}).filter(([, vals]) => vals.length > 0)
  const entriesB = Object.entries(b ?? {}).filter(([, vals]) => vals.length > 0)
  if (entriesA.length !== entriesB.length) return false
  const mapB = new Map(entriesB)
  for (const [key, valsA] of entriesA) {
    const valsB = mapB.get(key)
    if (!valsB || valsA.length !== valsB.length) return false
    const sortedA = [...valsA].sort()
    const sortedB = [...valsB].sort()
    if (sortedA.some((v, idx) => v !== sortedB[idx])) return false
  }
  return true
}

function areActivityConditionsIdentical(
  sourceIds: readonly number[],
  sourceFilters: ActivityDetailFilters,
  targetIds: readonly number[],
  targetFilters: ActivityDetailFilters,
): boolean {
  const sourceSet = new Set(sourceIds)
  const targetSet = new Set(targetIds)
  if (sourceSet.size !== targetSet.size) return false
  for (const id of sourceSet) {
    if (!targetSet.has(id)) return false
    const key = String(id)
    if (!areActivityFieldMapsEqual(sourceFilters[key], targetFilters[key])) {
      return false
    }
  }
  return true
}

export type CompileRoutineRuleDraftResult =
  | { ok: true; payload: RoutineRulePayload }
  | { ok: false; error: string }

export interface CompileRoutineRuleDraftOptions {
  requireExpiration?: boolean
  rejectPastExpirationNowMs?: number
}

function sanitizeFiltersForCompile(
  filters: ActivityDetailFilters,
  selectedIds: readonly number[],
  activeTypeById: ReadonlyMap<number, ActivityTypeItem> | null,
): ActivityDetailFilters {
  if (selectedIds.length === 0) return {}
  if (activeTypeById) {
    return sanitizeActivityFilters(filters, selectedIds, activeTypeById).filters
  }
  const idSet = new Set(selectedIds.map(String))
  return Object.fromEntries(Object.entries(filters).filter(([key]) => idSet.has(key)))
}

/** Validates a `RoutineRuleDraft` and compiles it into a `RoutineRulePayload` with mutually exclusive fields cleared. */
export function compileRoutineRuleDraft(
  draft: RoutineRuleDraft,
  activityTypes?: readonly ActivityTypeItem[],
  options?: CompileRoutineRuleDraftOptions,
): CompileRoutineRuleDraftResult {
  const trimmedName = draft.name.trim()
  if (!trimmedName) {
    return { ok: false, error: '규칙 이름을 입력해 주세요.' }
  }

  const expirationRequired =
    Boolean(options?.requireExpiration) || draft.ruleType === 'temporary_guide'
  let normalizedExpiresAt: string | null = null
  if (draft.expiresAt !== null && draft.expiresAt.trim() !== '') {
    const ms = parseIsoMs(draft.expiresAt)
    if (ms === null) {
      return { ok: false, error: '올바른 만료 시각을 입력해 주세요.' }
    }
    if (options?.rejectPastExpirationNowMs !== undefined && ms <= options.rejectPastExpirationNowMs) {
      return { ok: false, error: '만료 시각은 현재 시각 이후로 지정해 주세요.' }
    }
    normalizedExpiresAt = new Date(ms).toISOString()
  } else if (expirationRequired) {
    return { ok: false, error: '만료 시각을 지정해 주세요.' }
  }

  const activeTypeById = activityTypes ? buildActiveActivityMap(activityTypes) : null
  const filterActive = (ids: readonly number[]) =>
    activeTypeById ? ids.filter((id) => activeTypeById.has(id)) : [...ids]

  const effectiveTargets = draft.useSeparateTargets ? filterActive(draft.targetIds) : []
  const trimmedMessage = draft.message.trim() || null

  if (draft.ruleType === 'temporary_guide') {
    if (draft.useActiveWindow && !isValidHhmmRange(draft.activeStart, draft.activeEnd)) {
      return { ok: false, error: '적용 시간대의 시작·종료 시각이 올바르지 않습니다.' }
    }

    return {
      ok: true,
      payload: {
        name: trimmedName,
        intent: draft.intent,
        rule_type: 'temporary_guide',
        source_activity_type_ids: [],
        source_activity_filters: {},
        target_activity_type_ids: [],
        target_activity_filters: {},
        target_count: null,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: draft.useActiveWindow ? draft.activeStart : null,
        active_window_end: draft.useActiveWindow ? draft.activeEnd : null,
        daily_start: null,
        daily_end: null,
        max_consecutive_days: null,
        rest_days: null,
        target_unit: null,
        activated_date: null,
        expires_at: normalizedExpiresAt,
        message: trimmedMessage,
        is_enabled: draft.isEnabled,
      },
    }
  }

  if (draft.ruleType === 'daily_window') {
    if (!isValidHhmmRange(draft.dailyStart, draft.dailyEnd)) {
      return { ok: false, error: '시작 시각과 종료 시각을 서로 다르게 입력해 주세요.' }
    }

    const sanitizedTargetFilters = sanitizeFiltersForCompile(
      draft.targetFilters,
      effectiveTargets,
      activeTypeById,
    )

    return {
      ok: true,
      payload: {
        name: trimmedName,
        intent: draft.intent,
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        source_activity_filters: {},
        target_activity_type_ids: effectiveTargets,
        target_activity_filters: sanitizedTargetFilters,
        target_count: null,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: draft.dailyStart,
        daily_end: draft.dailyEnd,
        max_consecutive_days: null,
        rest_days: null,
        target_unit: null,
        activated_date: null,
        expires_at: normalizedExpiresAt,
        message: trimmedMessage,
        is_enabled: draft.isEnabled,
      },
    }
  }

  const activeSourceIds = filterActive(draft.sourceIds)
  if (activeSourceIds.length === 0) {
    return { ok: false, error: '기준 활동을 1개 이상 선택해 주세요.' }
  }

  const sanitizedFilters = sanitizeFiltersForCompile(
    draft.sourceFilters,
    activeSourceIds,
    activeTypeById,
  )

  if (draft.ruleType === 'daily_goal') {
    const parsedCount = parseBoundedInteger(
      draft.targetCount,
      1,
      99,
      '목표 수량은 1~99 사이의 정수로 입력해 주세요.',
    )
    if (!parsedCount.ok) {
      return parsedCount
    }

    return {
      ok: true,
      payload: {
        name: trimmedName,
        intent: 'recommended',
        rule_type: 'daily_goal',
        source_activity_type_ids: activeSourceIds,
        source_activity_filters: sanitizedFilters,
        target_activity_type_ids: [],
        target_activity_filters: {},
        target_count: parsedCount.value,
        target_unit: draft.targetUnit,
        activated_date: draft.activatedDate,
        expires_at: normalizedExpiresAt,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: null,
        daily_end: null,
        max_consecutive_days: null,
        rest_days: null,
        message: trimmedMessage,
        is_enabled: draft.isEnabled,
      },
    }
  }

  if (draft.ruleType === 'consecutive_days') {
    const daysRangeError = (label: string) =>
      `${label} ${CONSECUTIVE_DAYS_MIN}~${CONSECUTIVE_DAYS_MAX} 사이의 정수로 입력해 주세요.`
    const parsedMaxDays = parseBoundedInteger(
      draft.maxConsecutiveDays,
      CONSECUTIVE_DAYS_MIN,
      CONSECUTIVE_DAYS_MAX,
      daysRangeError('최대 연속 사용 일수는'),
    )
    if (!parsedMaxDays.ok) {
      return parsedMaxDays
    }
    const parsedRestDays = parseBoundedInteger(
      draft.restDays,
      CONSECUTIVE_DAYS_MIN,
      CONSECUTIVE_DAYS_MAX,
      daysRangeError('필요 휴약 일수는'),
    )
    if (!parsedRestDays.ok) {
      return parsedRestDays
    }

    return {
      ok: true,
      payload: {
        name: trimmedName,
        intent: 'restricted',
        rule_type: 'consecutive_days',
        source_activity_type_ids: activeSourceIds,
        source_activity_filters: sanitizedFilters,
        target_activity_type_ids: effectiveTargets,
        target_activity_filters: {},
        target_count: null,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: null,
        daily_end: null,
        max_consecutive_days: parsedMaxDays.value,
        rest_days: parsedRestDays.value,
        target_unit: null,
        activated_date: null,
        expires_at: normalizedExpiresAt,
        message: trimmedMessage,
        is_enabled: draft.isEnabled,
      },
    }
  }

  if (draft.useActiveWindow && !isValidHhmmRange(draft.activeStart, draft.activeEnd)) {
    return { ok: false, error: '적용 시간대의 시작·종료 시각이 올바르지 않습니다.' }
  }

  if (draft.ruleType === 'count_interval') {
    const activeTargetIds = filterActive(draft.targetIds)
    if (activeTargetIds.length === 0) {
      return { ok: false, error: '대상/리셋 활동을 1개 이상 선택해 주세요.' }
    }

    const parsedCount = parseTargetCount(draft.targetCount)
    if (!parsedCount.ok) {
      return parsedCount
    }

    const sanitizedTargetFilters = sanitizeFiltersForCompile(
      draft.targetFilters,
      activeTargetIds,
      activeTypeById,
    )

    if (
      areActivityConditionsIdentical(
        activeSourceIds,
        sanitizedFilters,
        activeTargetIds,
        sanitizedTargetFilters,
      )
    ) {
      return { ok: false, error: '기준 활동과 대상/리셋 활동 조건이 완전히 동일할 수 없습니다.' }
    }

    return {
      ok: true,
      payload: {
        name: trimmedName,
        intent: draft.intent,
        rule_type: 'count_interval',
        source_activity_type_ids: activeSourceIds,
        source_activity_filters: sanitizedFilters,
        target_activity_type_ids: activeTargetIds,
        target_activity_filters: sanitizedTargetFilters,
        target_count: parsedCount.count,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: draft.useActiveWindow ? draft.activeStart : null,
        active_window_end: draft.useActiveWindow ? draft.activeEnd : null,
        daily_start: null,
        daily_end: null,
        max_consecutive_days: null,
        rest_days: null,
        target_unit: null,
        activated_date: null,
        expires_at: normalizedExpiresAt,
        message: trimmedMessage,
        is_enabled: draft.isEnabled,
      },
    }
  }

  const minResult = parseDurationFields(draft.minHours, draft.minMinutes, '최소 경과', true)
  if (!minResult.ok || minResult.totalMinutes === null) {
    return { ok: false, error: minResult.ok ? '최소 경과 시간을 입력해 주세요.' : minResult.error }
  }
  const minVal = minResult.totalMinutes

  const maxResult = parseDurationFields(draft.maxHours, draft.maxMinutes, '최대 경과', false)
  if (!maxResult.ok) {
    return { ok: false, error: maxResult.error }
  }
  const maxVal = maxResult.totalMinutes
  if (maxVal !== null && maxVal <= minVal) {
    return { ok: false, error: '최대 경과 시간은 최소 경과 시간보다 커야 합니다.' }
  }

  return {
    ok: true,
    payload: {
      name: trimmedName,
      intent: draft.intent,
      rule_type: 'elapsed_interval',
      source_activity_type_ids: activeSourceIds,
      source_activity_filters: sanitizedFilters,
      target_activity_type_ids: effectiveTargets,
      target_activity_filters: {},
      target_count: null,
      anchor: draft.anchor,
      min_minutes: minVal,
      max_minutes: maxVal,
      active_window_start: draft.useActiveWindow ? draft.activeStart : null,
      active_window_end: draft.useActiveWindow ? draft.activeEnd : null,
      daily_start: null,
      daily_end: null,
      max_consecutive_days: null,
      rest_days: null,
      target_unit: null,
      activated_date: null,
      expires_at: normalizedExpiresAt,
      message: trimmedMessage,
      is_enabled: draft.isEnabled,
    },
  }
}

/** Projects a live `RoutineGuideCardModel` preview from a `RoutineRuleDraft` and active Activity Types. */
export function projectRoutineRulePreview(
  draft: RoutineRuleDraft,
  activityTypes: readonly ActivityTypeItem[],
  nowMs: number = Date.now(),
): RoutineGuideCardModel {
  const activeTypeById = buildActiveActivityMap(activityTypes)
  const badgeStatus: QuickActionRuleBadgeStatus =
    draft.intent === 'restricted' ? 'restricted' : 'active'

  if (draft.ruleType === 'temporary_guide') {
    return {
      ruleId: null,
      badgeStatus,
      name: draft.name.trim() || '임시 안내 미리보기',
      timing: formatExpiresUntilLabel(draft.expiresAt, nowMs),
      referenceSubtitle: draft.useActiveWindow
        ? `활성 시간대 ${draft.activeStart} ~ ${draft.activeEnd}`
        : null,
      referenceMuted: false,
      message: draft.message.trim() || null,
    }
  }

  if (draft.ruleType === 'daily_goal') {
    const parsedCount = parseBoundedInteger(draft.targetCount, 1, 99, '')
    const unitLabel = formatDailyGoalUnit(draft.targetUnit)
    const timing = parsedCount.ok ? `0 / ${parsedCount.value}${unitLabel}` : '일일 목표'
    const activeNameById = buildActiveNameMap(activeTypeById)
    const sources = formatFilteredActivityList(draft.sourceIds, activeNameById, draft.sourceFilters)
    const goalLabel = formatDailyGoalLabel(parsedCount.ok ? parsedCount.value : null, draft.targetUnit)

    return {
      ruleId: null,
      badgeStatus: 'active',
      name: draft.name.trim() || '규칙 이름 미리보기',
      timing,
      referenceSubtitle:
        sources.length > 0
          ? `기준: ${sources.join(', ')} · ${goalLabel}`
          : '기준 활동을 선택하면 요약이 표시됩니다',
      referenceMuted: sources.length === 0,
      message: draft.message.trim() || null,
    }
  }

  if (draft.ruleType === 'consecutive_days') {
    const parsedMaxDays = parseBoundedInteger(
      draft.maxConsecutiveDays,
      CONSECUTIVE_DAYS_MIN,
      CONSECUTIVE_DAYS_MAX,
      '',
    )
    const parsedRestDays = parseBoundedInteger(
      draft.restDays,
      CONSECUTIVE_DAYS_MIN,
      CONSECUTIVE_DAYS_MAX,
      '',
    )
    const activeNameById = buildActiveNameMap(activeTypeById)
    const sources = formatFilteredActivityList(draft.sourceIds, activeNameById, draft.sourceFilters)
    const maxLabel = parsedMaxDays.ok ? `${parsedMaxDays.value}일` : 'N일'
    const restLabel = parsedRestDays.ok ? `${parsedRestDays.value}일` : 'R일'

    return {
      ruleId: null,
      badgeStatus: 'restricted',
      name: draft.name.trim() || '규칙 이름 미리보기',
      timing: parsedRestDays.ok ? `휴약 1/${parsedRestDays.value}일차` : '휴약 기간',
      referenceSubtitle:
        sources.length > 0
          ? `기준: ${sources.join(', ')} · 최대 ${maxLabel} 연속 → ${restLabel} 휴약`
          : '기준 활동을 선택하면 요약이 표시됩니다',
      referenceMuted: sources.length === 0,
      message: draft.message.trim() || null,
    }
  }

  if (draft.ruleType === 'count_interval') {
    const parsedCount = parseTargetCount(draft.targetCount)
    const countLabel = parsedCount.ok ? `${parsedCount.count}회 누적` : '횟수 누적'
    const timing = parsedCount.ok ? `${parsedCount.count}/${parsedCount.count}회` : '횟수 누적'
    const activeNameById = buildActiveNameMap(activeTypeById)
    const sources = formatFilteredActivityList(draft.sourceIds, activeNameById, draft.sourceFilters)
    const targets = formatFilteredActivityList(draft.targetIds, activeNameById, draft.targetFilters)
    const hasBoth = sources.length > 0 && targets.length > 0

    return {
      ruleId: null,
      badgeStatus,
      name: draft.name.trim() || '규칙 이름 미리보기',
      timing,
      referenceSubtitle: hasBoth
        ? `${sources.join(', ')} ${countLabel} → ${targets.join(', ')}`
        : '기준·대상 활동을 선택하면 요약이 표시됩니다',
      referenceMuted: !hasBoth,
      message: draft.message.trim() || null,
    }
  }

  const parsedMin = parseDurationFields(draft.minHours, draft.minMinutes, '최소 경과', true)
  const parsedMax = parseDurationFields(draft.maxHours, draft.maxMinutes, '최대 경과', false)
  const validMin = parsedMin.ok ? parsedMin.totalMinutes : null
  const validMax =
    validMin !== null &&
    parsedMax.ok &&
    parsedMax.totalMinutes !== null &&
    parsedMax.totalMinutes > validMin
      ? parsedMax.totalMinutes
      : null
  const exampleBaseMs = new Date(2026, 0, 1, 10, 0, 0, 0).getTime()

  const timing =
    draft.ruleType === 'daily_window'
      ? `${draft.dailyStart || '00:00'} ~ ${draft.dailyEnd || '00:00'}`
      : validMin !== null
        ? formatElapsedTiming(
            exampleBaseMs + validMin * 60_000,
            validMax !== null ? exampleBaseMs + validMax * 60_000 : null,
            exampleBaseMs,
          )
        : '예정 시각'

  const firstSourceActivity =
    draft.ruleType === 'elapsed_interval' && draft.sourceIds.length > 0
      ? activeTypeById.get(draft.sourceIds[0])
      : undefined

  let referenceSubtitle: string | null = null
  if (draft.ruleType === 'elapsed_interval') {
    if (firstSourceActivity) {
      const anchorLabel = firstSourceActivity.supports_timer
        ? draft.anchor === 'start'
          ? ' 시작'
          : ' 종료'
        : ''
      const base = `기준: ${firstSourceActivity.name}${anchorLabel} (예시 10:00)`
      const condition = formatElapsedRuleCondition(validMin, validMax)
      referenceSubtitle = condition ? `${base} · ${condition}` : base
    } else {
      referenceSubtitle = '기준 활동을 선택하면 기준 시각이 표시됩니다'
    }
  }

  return {
    ruleId: null,
    badgeStatus,
    name: draft.name.trim() || '규칙 이름 미리보기',
    timing,
    referenceSubtitle,
    referenceMuted: draft.ruleType === 'elapsed_interval' && !firstSourceActivity,
    message: draft.message.trim() || null,
  }
}
