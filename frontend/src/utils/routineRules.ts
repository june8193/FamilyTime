import type {
  EntryItem,
  QuickActionRuleBadgeStatus,
  RoutineRuleItem,
  RoutineRuleStatus,
  SourceActivityFilters,
} from '../types/tracker'

export interface RoutineEvaluationContext {
  entries: readonly EntryItem[]
  activeTimers: readonly EntryItem[]
  nowMs: number
  activeActivityTypeIds?: ReadonlySet<number>
}

export type EvaluatedRoutineReferenceAnchor = 'start' | 'end' | 'point'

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
}

const BADGE_PRIORITY: Record<QuickActionRuleBadgeStatus, number> = {
  restricted: 3,
  overdue: 2,
  active: 1,
}

function parseHhmmToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm)
  if (!match) return null
  return Number(match[1]) * 60 + Number(match[2])
}

function evaluateDailyWindow(
  startHHMM: string,
  endHHMM: string,
  nowMs: number,
): { inWindow: boolean; nextAtMs: number } | null {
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
  const nextAtMs = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + dayOffset,
    Math.floor(startMin / 60),
    startMin % 60,
    0,
    0,
  ).getTime()
  return { inWindow, nextAtMs }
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
    const rawValue = details[fieldKey]
    if (typeof rawValue !== 'string' || !allowedValues.includes(rawValue)) {
      return false
    }
  }

  return true
}

interface LatestReference {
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
  }
}

/** Evaluates a single routine rule against current entries, active timers, and local wall-clock time. */
export function evaluateRoutineRule(
  rule: RoutineRuleItem,
  context: RoutineEvaluationContext,
): EvaluatedRoutineRule {
  const { sourceIds, targetIds, hasOrphanedExplicitTargets } = resolveRuleActivityIds(
    rule,
    context.activeActivityTypeIds,
  )
  if (!rule.is_enabled) {
    return inactiveResult(rule, targetIds)
  }

  if (targetIds.length > 0) {
    const targetSet = new Set(targetIds)
    const hasRunningTargetTimer = context.activeTimers.some((t) => targetSet.has(t.activity_type_id))
    if (hasRunningTargetTimer) {
      return inactiveResult(rule, targetIds)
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
    if (!isWithinDailyWindow(rule.active_window_start, rule.active_window_end, context.nowMs)) {
      return inactiveResult(rule, targetIds)
    }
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
    status = rule.intent === 'restricted' ? 'restricted' : 'active'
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
  return status === 'restricted' || status === 'overdue' || status === 'active'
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
