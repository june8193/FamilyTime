import type {
  ActivityTypeItem,
  EntryItem,
  WorkoutBenchmarkUnit,
  WorkoutRoutine,
  WorkoutRoutineGoalType,
  WorkoutRoutineItem,
} from '../types/tracker'
import { getLocalDateKey } from './babycare'
import { toLocalDateKey } from './routineRules'

export interface WorkoutRegularItemProgress {
  item: WorkoutRoutineItem
  activityType: ActivityTypeItem | null
  activityName: string
  goalType: WorkoutRoutineGoalType
  goalValue: number | null
  hasGoal: boolean
  currentValue: number
  todayEntryCount: number
  achieved: boolean
}

export interface WorkoutBenchmarkModalContext {
  unit: WorkoutBenchmarkUnit
  previousPr: number | null
  todayValue: number | null
}

export interface WorkoutBenchmarkItemSummary {
  item: WorkoutRoutineItem
  activityType: ActivityTypeItem | null
  activityName: string
  unit: WorkoutBenchmarkUnit
  bestValue: number | null
  todayValue: number | null
}

export interface ActiveRegularRoutineCard {
  routine: WorkoutRoutine
  items: WorkoutRegularItemProgress[]
  allGoalsAchieved: boolean
}

export interface ActiveBenchmarkRoutineCard {
  routine: WorkoutRoutine
  items: WorkoutBenchmarkItemSummary[]
}

export interface WorkoutTodayProjection {
  todayKey: string
  standbyRoutines: WorkoutRoutine[]
  activeRegularRoutines: ActiveRegularRoutineCard[]
  activeBenchmarkRoutines: ActiveBenchmarkRoutineCard[]
  standaloneActivities: ActivityTypeItem[]
}

export const WORKOUT_GOAL_UNIT_LABEL: Record<WorkoutRoutineGoalType, string> = {
  none: '',
  reps: '회',
  sets: '세트',
  minutes: '분',
  count: '건',
}

function getEntryRepsCount(entry: EntryItem): number {
  let total = 0
  if (typeof entry.details.reps === 'number' && Number.isFinite(entry.details.reps)) {
    total += entry.details.reps
  }
  if (Array.isArray(entry.details.sets)) {
    for (const setItem of entry.details.sets) {
      if (
        typeof setItem === 'object' &&
        setItem !== null &&
        typeof (setItem as Record<string, unknown>).reps === 'number'
      ) {
        const reps = (setItem as Record<string, unknown>).reps as number
        if (Number.isFinite(reps) && reps > 0) {
          total += reps
        }
      }
    }
  }
  return total
}

function getEntrySetsCount(entry: EntryItem): number {
  if (Array.isArray(entry.details.sets) && entry.details.sets.length > 0) {
    return entry.details.sets.length
  }
  return 1
}

function getEntryMinutesCount(entry: EntryItem): number {
  if (entry.ended_at !== null) {
    const startMs = new Date(entry.started_at).getTime()
    const endMs = new Date(entry.ended_at).getTime()
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      return Math.round((endMs - startMs) / 60_000)
    }
  }
  if (
    typeof entry.details.duration_minutes === 'number' &&
    Number.isFinite(entry.details.duration_minutes) &&
    entry.details.duration_minutes >= 0
  ) {
    return Math.round(entry.details.duration_minutes)
  }
  return 0
}

function computeRegularItemCurrentValue(
  goalType: WorkoutRoutineGoalType,
  todayEntries: readonly EntryItem[],
): number {
  switch (goalType) {
    case 'reps':
      return todayEntries.reduce((sum, entry) => sum + getEntryRepsCount(entry), 0)
    case 'sets':
      return todayEntries.reduce((sum, entry) => sum + getEntrySetsCount(entry), 0)
    case 'minutes':
      return todayEntries.reduce((sum, entry) => sum + getEntryMinutesCount(entry), 0)
    case 'count':
    case 'none':
      return todayEntries.length
  }
}

function extractBenchmarkMetric(
  entry: EntryItem,
  activityType: ActivityTypeItem | null,
  unit: WorkoutBenchmarkUnit,
): number | null {
  const isBenchmarkEntry =
    entry.details.is_benchmark === true || activityType?.code === 'benchmark'
  if (!isBenchmarkEntry) return null
  if (entry.details.unit !== unit) return null
  const val = entry.details.metric_value
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return null
  return val
}

function pushToBucket(map: Map<number, EntryItem[]>, activityTypeId: number, entry: EntryItem): void {
  const bucket = map.get(activityTypeId)
  if (bucket) {
    bucket.push(entry)
  } else {
    map.set(activityTypeId, [entry])
  }
}

function resolveActivityName(activityType: ActivityTypeItem | null, activityTypeId: number): string {
  return activityType?.name ?? `활동 #${activityTypeId}`
}

/** Formats the one-tap quick-log button label from the previous Entry's details. */
export function getWorkoutQuickLogLabel(details: Record<string, unknown>): string {
  if (typeof details.reps === 'number' && Number.isFinite(details.reps) && details.reps > 0) {
    return `⚡ ${details.reps}회`
  }
  if (Array.isArray(details.sets) && details.sets.length > 0) {
    return `⚡ ${details.sets.length}세트`
  }
  return '⚡ 직전 기록'
}

/** Projects standby/active workout routines, standalone quick-log activities, progress, and PRs for today. */
export function projectWorkoutToday({
  routines,
  activityTypes,
  entries,
  nowMs,
}: {
  routines: readonly WorkoutRoutine[]
  activityTypes: readonly ActivityTypeItem[]
  entries: readonly EntryItem[]
  nowMs: number
}): WorkoutTodayProjection {
  const todayKey = toLocalDateKey(nowMs)
  const activityById = new Map(activityTypes.map((a) => [a.id, a]))
  const activeEntries = entries.filter((e) => e.deleted_at === null)
  const todayEntriesByActivityId = new Map<number, EntryItem[]>()
  const allEntriesByActivityId = new Map<number, EntryItem[]>()

  for (const entry of activeEntries) {
    pushToBucket(allEntriesByActivityId, entry.activity_type_id, entry)
    if (getLocalDateKey(entry.started_at) === todayKey) {
      pushToBucket(todayEntriesByActivityId, entry.activity_type_id, entry)
    }
  }

  const orderedRoutines = routines.toSorted((a, b) => a.display_order - b.display_order || a.id - b.id)
  const standbyRoutines: WorkoutRoutine[] = []
  const activeRegularRoutines: ActiveRegularRoutineCard[] = []
  const activeBenchmarkRoutines: ActiveBenchmarkRoutineCard[] = []

  for (const routine of orderedRoutines) {
    if (routine.activated_date !== todayKey) {
      standbyRoutines.push(routine)
      continue
    }

    const orderedItems = routine.items.toSorted((a, b) => a.display_order - b.display_order || a.id - b.id)
    if (routine.routine_type === 'benchmark') {
      const items: WorkoutBenchmarkItemSummary[] = orderedItems.map((item) => {
        const activityType = activityById.get(item.activity_type_id) ?? null
        const unit: WorkoutBenchmarkUnit = item.metric_unit ?? '회'
        const activityEntries = allEntriesByActivityId.get(item.activity_type_id) ?? []
        let bestValue: number | null = null
        let todayValue: number | null = null

        for (const entry of activityEntries) {
          const metric = extractBenchmarkMetric(entry, activityType, unit)
          if (metric === null) continue
          if (bestValue === null || metric > bestValue) {
            bestValue = metric
          }
          if (getLocalDateKey(entry.started_at) === todayKey) {
            if (todayValue === null || metric > todayValue) {
              todayValue = metric
            }
          }
        }

        return {
          item,
          activityType,
          activityName: resolveActivityName(activityType, item.activity_type_id),
          unit,
          bestValue,
          todayValue,
        }
      })
      activeBenchmarkRoutines.push({ routine, items })
    } else {
      const items: WorkoutRegularItemProgress[] = orderedItems.map((item) => {
        const activityType = activityById.get(item.activity_type_id) ?? null
        const goalType: WorkoutRoutineGoalType = item.goal_type ?? 'none'
        const goalValue = item.goal_value ?? null
        const hasGoal = goalType !== 'none' && goalValue !== null && goalValue > 0
        const todayEntries = todayEntriesByActivityId.get(item.activity_type_id) ?? []
        const currentValue = computeRegularItemCurrentValue(goalType, todayEntries)
        const achieved = hasGoal && currentValue >= goalValue

        return {
          item,
          activityType,
          activityName: resolveActivityName(activityType, item.activity_type_id),
          goalType,
          goalValue,
          hasGoal,
          currentValue,
          todayEntryCount: todayEntries.length,
          achieved,
        }
      })
      const goalItems = items.filter((i) => i.hasGoal)
      const allGoalsAchieved = goalItems.length > 0 && goalItems.every((i) => i.achieved)
      activeRegularRoutines.push({ routine, items, allGoalsAchieved })
    }
  }

  const standaloneActivities = activityTypes.filter(
    (a) => a.is_active !== false && a.standalone === true,
  )

  return {
    todayKey,
    standbyRoutines,
    activeRegularRoutines,
    activeBenchmarkRoutines,
    standaloneActivities,
  }
}
