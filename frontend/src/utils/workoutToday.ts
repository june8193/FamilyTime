import type {
  ActivityTypeItem,
  EntryItem,
  EntrySide,
  LatestEntryTemplate,
  WorkoutBenchmarkUnit,
  WorkoutMuscleGroup,
  WorkoutRoutine,
  WorkoutRoutineGoalType,
  WorkoutRoutineItem,
  WorkoutRoutineType,
} from '../types/tracker'
import type { EntryCreatePayload } from '../transport/trackerTransport'
import { isActivityColorKey, type ActivityColorKey } from './activityColor'
import { formatDurationSeconds, getOppositeSide, getPositiveNumber } from './activityCatalog'
import { formatElapsedSince, formatTimerClock } from './babycare'
import { getLocalDateKey } from './localDateKey'

export interface WorkoutElapsedBadgeState {
  label: string
  isRunning: boolean
}

export interface WorkoutSideBadgeState {
  label: string
  leftValue: number
  rightValue: number
  bothDone: boolean
  perSideGoal?: {
    leftLabel: string
    rightLabel: string
    leftAchieved: boolean
    rightAchieved: boolean
  }
}

export interface WorkoutRegularActivityItemProgress {
  targetKind: 'activity'
  item: WorkoutRoutineItem
  activityType: ActivityTypeItem | null
  activityName: string
  goalType: WorkoutRoutineGoalType
  goalValue: number | null
  goalPerSide: boolean
  hasGoal: boolean
  currentValue: number
  progressRatio: number
  todayEntryCount: number
  achieved: boolean
  runningTimer: EntryItem | null
  elapsedBadge: WorkoutElapsedBadgeState | null
  sideBadge: WorkoutSideBadgeState | null
}

export interface WorkoutMuscleGroupActivityProgress {
  activityType: ActivityTypeItem
  currentValue: number
  todayEntryCount: number
  runningTimer: EntryItem | null
  elapsedBadge: WorkoutElapsedBadgeState | null
  sideBadge: WorkoutSideBadgeState | null
}

export interface WorkoutRegularMuscleGroupItemProgress {
  targetKind: 'muscle_group'
  item: WorkoutRoutineItem
  muscleGroupId: number
  muscleGroup: WorkoutMuscleGroup | null
  muscleGroupName: string
  muscleGroupColor: ActivityColorKey
  goalType: WorkoutRoutineGoalType
  goalValue: number | null
  hasGoal: boolean
  currentValue: number
  todayEntryCount: number
  achieved: boolean
  elapsedBadge: WorkoutElapsedBadgeState | null
  recordedActivities: WorkoutMuscleGroupActivityProgress[]
  availableActivities: ActivityTypeItem[]
}

export type WorkoutRegularItemProgress =
  | WorkoutRegularActivityItemProgress
  | WorkoutRegularMuscleGroupItemProgress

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
  todayEntryCount: number
  elapsedBadge: WorkoutElapsedBadgeState | null
}

export interface RoutineCompletionMeta {
  completedItemCount: number
  totalItemCount: number
  allItemsCompleted: boolean
}

export interface ActiveRegularRoutineCard extends RoutineCompletionMeta {
  routine: WorkoutRoutine
  items: WorkoutRegularItemProgress[]
  allGoalsAchieved: boolean
  hasActiveTimer: boolean
  lastSetElapsedBadge: WorkoutElapsedBadgeState | null
}

export interface ActiveBenchmarkRoutineCard extends RoutineCompletionMeta {
  routine: WorkoutRoutine
  items: WorkoutBenchmarkItemSummary[]
  hasActiveTimer: boolean
  lastSetElapsedBadge: WorkoutElapsedBadgeState | null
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
  seconds: '초',
  minutes: '분',
  count: '건',
}

/** Shared eligibility rule for `goal_per_side`: regular routine, direct activity target,
 *  non-`'none'` goal type, and an Activity Type with side tracking enabled. */
export function canUseGoalPerSide({
  routineType,
  targetKind,
  goalType,
  supportsSide,
}: {
  routineType: WorkoutRoutineType
  targetKind: 'activity' | 'muscle_group'
  goalType: WorkoutRoutineGoalType
  supportsSide: boolean
}): boolean {
  return (
    routineType === 'regular' &&
    targetKind === 'activity' &&
    goalType !== 'none' &&
    supportsSide
  )
}

/** Returns true when a regular Workout Routine item has a non-`'none'` goal type and a positive value. */
export function hasPositiveWorkoutGoal(
  goalType: WorkoutRoutineGoalType | null | undefined,
  goalValue: number | null | undefined,
): goalValue is number {
  return Boolean(
    goalType &&
      goalType !== 'none' &&
      goalValue !== null &&
      goalValue !== undefined &&
      goalValue > 0,
  )
}

/** Formats a regular Workout Routine item's target label (`각 {goal}{unit}` or `{goal}{unit}`). */
export function formatGoalTargetLabel(
  goalType: WorkoutRoutineGoalType,
  goalValue: number | null,
  goalPerSide = false,
): string {
  const unit = WORKOUT_GOAL_UNIT_LABEL[goalType]
  return goalPerSide ? `각 ${goalValue}${unit}` : `${goalValue}${unit}`
}

/** Formats a regular Workout Routine item's goal progress label (`각 {goal}{unit}` or `{current} / {goal}{unit}`). */
export function formatGoalProgressLabel(
  goalType: WorkoutRoutineGoalType,
  goalValue: number | null,
  currentValue: number,
  goalPerSide = false,
): string {
  if (goalPerSide) {
    return formatGoalTargetLabel(goalType, goalValue, true)
  }
  return `${currentValue} / ${formatGoalTargetLabel(goalType, goalValue, false)}`
}

export interface RegularActivityActionState {
  quickLogLabel: string | null
  showTimerControls: boolean
  hasSideField: boolean
  recommendedSide: EntrySide | null
  hasMultipleActions: boolean
}

/** Derives quick-log label, timer control visibility, recommended side, and layout density
 *  for a regular Workout Routine activity row or Muscle Group child activity row. */
export function resolveRegularActivityActionState({
  activityType,
  canEdit,
  latestByActivity,
  sideBadge,
  runningTimer,
  hasExtraActions = false,
}: {
  activityType: ActivityTypeItem | null
  canEdit: boolean
  latestByActivity?: Record<string, LatestEntryTemplate>
  sideBadge: WorkoutSideBadgeState | null
  runningTimer: EntryItem | null
  hasExtraActions?: boolean
}): RegularActivityActionState {
  const latestEntry = activityType ? latestByActivity?.[String(activityType.id)] : undefined
  const latestTemplate =
    canEdit && activityType && !activityType.supports_timer ? latestEntry : undefined
  const quickLogLabel =
    latestTemplate && activityType
      ? getWorkoutQuickLogLabel(latestTemplate.details, Boolean(activityType.template_fields?.side))
      : null
  const showTimerControls = canEdit && Boolean(activityType?.supports_timer)
  const hasSideField = Boolean(activityType?.template_fields?.side)
  const recommendedSide = hasSideField
    ? computeRecommendedSide(sideBadge, latestEntry?.details.side)
    : null
  const hasMultipleActions =
    Boolean(runningTimer) ||
    Boolean(quickLogLabel && activityType) ||
    (showTimerControls && Boolean(activityType)) ||
    hasExtraActions

  return {
    quickLogLabel,
    showTimerControls,
    hasSideField,
    recommendedSide,
    hasMultipleActions,
  }
}

/** Builds a one-tap quick-log Entry payload from the previous Entry template,
 *  flipping `side` to the opposite side when side tracking is enabled. */
export function buildQuickLogWorkoutEntryPayload(
  activityType: ActivityTypeItem,
  latestEntry: LatestEntryTemplate,
  startedAtIso = new Date().toISOString(),
): EntryCreatePayload {
  const details = structuredClone(latestEntry.details)
  if (activityType.template_fields?.side) {
    details.side = getOppositeSide(latestEntry.details.side)
  }
  return {
    activity_type_id: activityType.id,
    started_at: startedAtIso,
    ended_at: null,
    memo: null,
    details,
  }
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

function getEntrySeconds(entry: EntryItem): number {
  const durationSeconds = getPositiveNumber(entry.details.duration_seconds)
  if (durationSeconds !== null) {
    return durationSeconds
  }
  if (entry.ended_at !== null) {
    const startMs = new Date(entry.started_at).getTime()
    const endMs = new Date(entry.ended_at).getTime()
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
      return (endMs - startMs) / 1000
    }
  }
  if (
    typeof entry.details.duration_minutes === 'number' &&
    Number.isFinite(entry.details.duration_minutes) &&
    entry.details.duration_minutes >= 0
  ) {
    return entry.details.duration_minutes * 60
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
    case 'seconds':
      return Math.round(todayEntries.reduce((sum, entry) => sum + getEntrySeconds(entry), 0))
    case 'minutes':
      return Math.round(todayEntries.reduce((sum, entry) => sum + getEntrySeconds(entry), 0) / 60)
    case 'count':
    case 'none':
      return todayEntries.length
  }
}

function isBenchmarkEntry(
  entry: EntryItem,
  activityType: ActivityTypeItem | null,
): boolean {
  return entry.details.is_benchmark === true || activityType?.code === 'benchmark'
}

function extractBenchmarkMetric(
  entry: EntryItem,
  activityType: ActivityTypeItem | null,
  unit: WorkoutBenchmarkUnit,
): number | null {
  if (!isBenchmarkEntry(entry, activityType)) return null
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

interface ActivityElapsedInfo {
  elapsedBadge: WorkoutElapsedBadgeState | null
  latestIso: string | null
  latestMs: number | null
}

function resolveActivityElapsedInfo(
  todayEntries: readonly EntryItem[],
  isTimerRunning: boolean,
  nowMs: number,
): ActivityElapsedInfo {
  if (isTimerRunning) {
    return {
      elapsedBadge: { label: '진행 중', isRunning: true },
      latestIso: null,
      latestMs: null,
    }
  }
  let latestMs = -1
  let latestIso: string | null = null
  for (const entry of todayEntries) {
    const iso = entry.ended_at ?? entry.started_at
    const ms = new Date(iso).getTime()
    if (!Number.isNaN(ms) && ms > latestMs) {
      latestMs = ms
      latestIso = iso
    }
  }
  if (latestIso === null) {
    return {
      elapsedBadge: null,
      latestIso: null,
      latestMs: null,
    }
  }
  return {
    elapsedBadge: { label: formatElapsedSince(latestIso, nowMs), isRunning: false },
    latestIso,
    latestMs,
  }
}

function resolveRoutineLastSetBadge(
  elapsedInfos: readonly ActivityElapsedInfo[],
  nowMs: number,
): WorkoutElapsedBadgeState | null {
  if (elapsedInfos.some((info) => info.elapsedBadge?.isRunning)) {
    return { label: '마지막 세트 진행 중', isRunning: true }
  }
  let latestMs = -1
  let latestIso: string | null = null
  for (const info of elapsedInfos) {
    if (info.latestIso !== null && info.latestMs !== null && info.latestMs > latestMs) {
      latestMs = info.latestMs
      latestIso = info.latestIso
    }
  }
  if (latestIso === null) {
    return null
  }
  return {
    label: `마지막 세트 ${formatElapsedSince(latestIso, nowMs)}`,
    isRunning: false,
  }
}

function computeSideValue(
  goalType: WorkoutRoutineGoalType,
  entries: readonly EntryItem[],
  side: EntrySide,
): number {
  return computeRegularItemCurrentValue(
    goalType,
    entries.filter((e) => e.details.side === side),
  )
}

/** Formats the unit-aware left/right status badge for side-enabled workout activities. */
export function computeWorkoutSideBadge(
  goalType: WorkoutRoutineGoalType,
  activityType: ActivityTypeItem | null,
  todayEntries: readonly EntryItem[],
  perSideGoalValue?: number | null,
): WorkoutSideBadgeState | null {
  if (!activityType?.template_fields?.side) return null
  const leftValue = computeSideValue(goalType, todayEntries, '좌')
  const rightValue = computeSideValue(goalType, todayEntries, '우')
  if (perSideGoalValue != null && perSideGoalValue > 0 && goalType !== 'none') {
    const unit = WORKOUT_GOAL_UNIT_LABEL[goalType]
    const leftAchieved = leftValue >= perSideGoalValue
    const rightAchieved = rightValue >= perSideGoalValue
    const leftLabel = `좌 ${leftValue}/${perSideGoalValue}${unit}`
    const rightLabel = `우 ${rightValue}/${perSideGoalValue}${unit}`
    return {
      label: `${leftLabel} · ${rightLabel}`,
      leftValue,
      rightValue,
      bothDone: leftAchieved && rightAchieved,
      perSideGoal: {
        leftLabel,
        rightLabel,
        leftAchieved,
        rightAchieved,
      },
    }
  }
  const unit = goalType === 'none' || goalType === 'count' ? '' : WORKOUT_GOAL_UNIT_LABEL[goalType]
  return {
    label: `좌 ${leftValue}${unit} · 우 ${rightValue}${unit}`,
    leftValue,
    rightValue,
    bothDone: leftValue > 0 && rightValue > 0,
  }
}

/** Determines which side button (`'좌'` / `'우'`) to emphasize, or `null` for neutral styling.
 *  1) If `goal_per_side` is active and only one side is incomplete, emphasize the incomplete side.
 *  2) Otherwise if the latest Entry has a valid `side`, emphasize the opposite side.
 *  3) Otherwise return `null` so both buttons share neutral styling. */
export function computeRecommendedSide(
  sideBadge: WorkoutSideBadgeState | null,
  latestSide: unknown,
): EntrySide | null {
  if (sideBadge?.perSideGoal) {
    const { leftAchieved, rightAchieved } = sideBadge.perSideGoal
    if (leftAchieved !== rightAchieved) {
      return leftAchieved ? '우' : '좌'
    }
  }
  if (latestSide === '좌' || latestSide === '우') {
    return getOppositeSide(latestSide)
  }
  return null
}

/** Formats the one-tap quick-log button label from the previous Entry's details.
 *  When `hasSideField` is true, prefixes the opposite side and also formats `duration_seconds`. */
export function getWorkoutQuickLogLabel(
  details: Record<string, unknown>,
  hasSideField = false,
): string {
  const reps = getPositiveNumber(details.reps)
  const durationSeconds = hasSideField ? getPositiveNumber(details.duration_seconds) : null
  const setCount = Array.isArray(details.sets) && details.sets.length > 0 ? details.sets.length : null
  const detailLabel =
    reps !== null
      ? `${reps}회`
      : durationSeconds !== null
        ? formatDurationSeconds(durationSeconds)
        : setCount !== null
          ? `${setCount}세트`
          : null

  if (hasSideField) {
    const nextSide = getOppositeSide(details.side)
    return detailLabel ? `⚡ ${nextSide} · ${detailLabel}` : `⚡ ${nextSide}`
  }
  return detailLabel ? `⚡ ${detailLabel}` : '⚡ 직전 기록'
}

export function formatInlineTimerLabel(timer: EntryItem, nowMs: number): string {
  const clock = formatTimerClock(timer.started_at, nowMs)
  const side = timer.details.side
  if (side === '좌' || side === '우') {
    return `${side} ${clock}`
  }
  return clock
}

/** Shared completion rule for benchmark (PR) items: completed when measured today. */
export function isBenchmarkItemCompleted(
  item: Pick<WorkoutBenchmarkItemSummary, 'todayValue'>,
): boolean {
  return item.todayValue !== null
}

/** Shared Active Timer predicate for any workout routine item (direct, muscle group, or benchmark). */
export function hasWorkoutItemActiveTimer(
  item: WorkoutRegularItemProgress | WorkoutBenchmarkItemSummary,
): boolean {
  if ('targetKind' in item) {
    return item.targetKind === 'muscle_group'
      ? item.recordedActivities.some((rec) => rec.runningTimer !== null)
      : item.runningTimer !== null
  }
  return Boolean(item.elapsedBadge?.isRunning)
}

function computeRoutineCompletionMeta<T>(
  items: readonly T[],
  isCompleted: (item: T) => boolean,
): RoutineCompletionMeta {
  const totalItemCount = items.length
  const completedItemCount = items.reduce((count, item) => count + (isCompleted(item) ? 1 : 0), 0)
  return {
    completedItemCount,
    totalItemCount,
    allItemsCompleted: totalItemCount > 0 && completedItemCount === totalItemCount,
  }
}

/** Remove items referencing a deleted muscle group and re-index display_order. */
export function removeMuscleGroupFromRoutineItems(
  items: readonly WorkoutRoutineItem[],
  muscleGroupId: number,
): WorkoutRoutineItem[] {
  return items
    .filter((item) => item.muscle_group_id !== muscleGroupId)
    .map((item, order) => ({ ...item, display_order: order }))
}

/** Projects standby/active workout routines, standalone quick-log activities, progress, and PRs for today. */
export function projectWorkoutToday({
  routines,
  activityTypes,
  muscleGroups = [],
  entries,
  activeTimers = [],
  nowMs,
}: {
  routines: readonly WorkoutRoutine[]
  activityTypes: readonly ActivityTypeItem[]
  muscleGroups?: readonly WorkoutMuscleGroup[]
  entries: readonly EntryItem[]
  activeTimers?: readonly EntryItem[]
  nowMs: number
}): WorkoutTodayProjection {
  const todayKey = getLocalDateKey(nowMs)
  const activityById = new Map(activityTypes.map((a) => [a.id, a]))
  const muscleGroupById = new Map(muscleGroups.map((g) => [g.id, g]))
  const activitiesByMuscleGroupId = new Map<number, ActivityTypeItem[]>()
  for (const at of activityTypes) {
    if (at.muscle_group_id !== null && at.muscle_group_id !== undefined) {
      const list = activitiesByMuscleGroupId.get(at.muscle_group_id)
      if (list) {
        list.push(at)
      } else {
        activitiesByMuscleGroupId.set(at.muscle_group_id, [at])
      }
    }
  }
  const activeEntries = entries.filter((e) => e.deleted_at === null)
  const runningTimerByActivityId = new Map<number, EntryItem>()
  for (const timer of activeTimers) {
    if (timer.deleted_at === null && !runningTimerByActivityId.has(timer.activity_type_id)) {
      runningTimerByActivityId.set(timer.activity_type_id, timer)
    }
  }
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
      const elapsedInfos: ActivityElapsedInfo[] = []
      const items: WorkoutBenchmarkItemSummary[] = orderedItems
        .filter((item): item is typeof item & { activity_type_id: number } => item.activity_type_id !== null)
        .map((item) => {
          const activityType = activityById.get(item.activity_type_id) ?? null
        const unit: WorkoutBenchmarkUnit = item.metric_unit ?? '회'
        const activityEntries = allEntriesByActivityId.get(item.activity_type_id) ?? []
        const todayEntries = todayEntriesByActivityId.get(item.activity_type_id) ?? []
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

        const elapsedInfo = resolveActivityElapsedInfo(
          todayEntries,
          runningTimerByActivityId.has(item.activity_type_id),
          nowMs,
        )
        elapsedInfos.push(elapsedInfo)

        return {
          item,
          activityType,
          activityName: resolveActivityName(activityType, item.activity_type_id),
          unit,
          bestValue,
          todayValue,
          todayEntryCount: todayEntries.length,
          elapsedBadge: elapsedInfo.elapsedBadge,
        }
      })
      const completionMeta = computeRoutineCompletionMeta(items, isBenchmarkItemCompleted)
      const hasActiveTimer = elapsedInfos.some((info) => Boolean(info.elapsedBadge?.isRunning))
      const lastSetElapsedBadge = resolveRoutineLastSetBadge(elapsedInfos, nowMs)
      activeBenchmarkRoutines.push({
        routine,
        items,
        ...completionMeta,
        hasActiveTimer,
        lastSetElapsedBadge,
      })
    } else {
      const elapsedInfos: ActivityElapsedInfo[] = []
      const items: WorkoutRegularItemProgress[] = []
      for (const item of orderedItems) {
        const goalType: WorkoutRoutineGoalType = item.goal_type ?? 'none'
        const goalValue = item.goal_value ?? null
        const hasGoal = hasPositiveWorkoutGoal(goalType, goalValue)

        if (item.activity_type_id !== null) {
          const activityType = activityById.get(item.activity_type_id) ?? null
          const todayEntries = todayEntriesByActivityId.get(item.activity_type_id) ?? []
          const currentValue = computeRegularItemCurrentValue(goalType, todayEntries)
          const sideEnabled = Boolean(activityType?.template_fields?.side)
          const effectiveGoalPerSide =
            Boolean(item.goal_per_side) &&
            canUseGoalPerSide({
              routineType: routine.routine_type,
              targetKind: 'activity',
              goalType,
              supportsSide: sideEnabled,
            }) &&
            hasGoal
          const sideBadge = computeWorkoutSideBadge(
            goalType,
            activityType,
            todayEntries,
            effectiveGoalPerSide ? goalValue : null,
          )
          let achieved = hasGoal && currentValue >= goalValue
          let progressRatio = hasGoal ? Math.min(1, currentValue / goalValue) : 0
          if (effectiveGoalPerSide && sideBadge?.perSideGoal) {
            const { leftValue, rightValue } = sideBadge
            achieved = sideBadge.perSideGoal.leftAchieved && sideBadge.perSideGoal.rightAchieved
            progressRatio =
              (Math.min(leftValue, goalValue) + Math.min(rightValue, goalValue)) / (goalValue * 2)
          }
          const runningTimer = runningTimerByActivityId.get(item.activity_type_id) ?? null
          const elapsedInfo = resolveActivityElapsedInfo(
            todayEntries,
            runningTimer !== null,
            nowMs,
          )
          elapsedInfos.push(elapsedInfo)

          items.push({
            targetKind: 'activity',
            item,
            activityType,
            activityName: resolveActivityName(activityType, item.activity_type_id),
            goalType,
            goalValue,
            goalPerSide: effectiveGoalPerSide,
            hasGoal,
            currentValue,
            progressRatio,
            todayEntryCount: todayEntries.length,
            achieved,
            runningTimer,
            elapsedBadge: elapsedInfo.elapsedBadge,
            sideBadge,
          })
        } else if (item.muscle_group_id !== null && item.muscle_group_id !== undefined) {
          const muscleGroupId = item.muscle_group_id
          const muscleGroup = muscleGroupById.get(muscleGroupId) ?? null
          const muscleGroupColor: ActivityColorKey =
            muscleGroup && isActivityColorKey(muscleGroup.color) ? muscleGroup.color : 'slate'
          const groupActivities = activitiesByMuscleGroupId.get(muscleGroupId) ?? []
          const combinedTodayEntries: EntryItem[] = []
          const recordedActivities: WorkoutMuscleGroupActivityProgress[] = []
          let isAnyTimerRunning = false

          for (const at of groupActivities) {
            const rawTodayEntries = todayEntriesByActivityId.get(at.id) ?? []
            const nonBenchmarkTodayEntries = rawTodayEntries.filter(
              (entry) => !isBenchmarkEntry(entry, at),
            )
            const runningTimer = runningTimerByActivityId.get(at.id) ?? null
            const isTimerRunning = runningTimer !== null
            if (isTimerRunning) {
              isAnyTimerRunning = true
            }
            if (nonBenchmarkTodayEntries.length > 0) {
              combinedTodayEntries.push(...nonBenchmarkTodayEntries)
            }
            if (nonBenchmarkTodayEntries.length > 0 || isTimerRunning) {
              const activityElapsed = resolveActivityElapsedInfo(
                nonBenchmarkTodayEntries,
                isTimerRunning,
                nowMs,
              )
              recordedActivities.push({
                activityType: at,
                currentValue: computeRegularItemCurrentValue(goalType, nonBenchmarkTodayEntries),
                todayEntryCount: nonBenchmarkTodayEntries.length,
                runningTimer,
                elapsedBadge: activityElapsed.elapsedBadge,
                sideBadge: computeWorkoutSideBadge(goalType, at, nonBenchmarkTodayEntries),
              })
            }
          }

          const currentValue = computeRegularItemCurrentValue(goalType, combinedTodayEntries)
          const achieved = hasGoal && currentValue >= goalValue
          const elapsedInfo = resolveActivityElapsedInfo(
            combinedTodayEntries,
            isAnyTimerRunning,
            nowMs,
          )
          elapsedInfos.push(elapsedInfo)

          items.push({
            targetKind: 'muscle_group',
            item,
            muscleGroupId,
            muscleGroup,
            muscleGroupName: muscleGroup?.name ?? `부위 #${muscleGroupId}`,
            muscleGroupColor,
            goalType,
            goalValue,
            hasGoal,
            currentValue,
            todayEntryCount: combinedTodayEntries.length,
            achieved,
            elapsedBadge: elapsedInfo.elapsedBadge,
            recordedActivities,
            availableActivities: groupActivities.filter((at) => at.is_active !== false),
          })
        }
      }
      const goalItems = items.filter((i) => i.hasGoal)
      const allGoalsAchieved = goalItems.length > 0 && goalItems.every((i) => i.achieved)
      const completionMeta = computeRoutineCompletionMeta(items, (i) => i.achieved)
      const hasActiveTimer = elapsedInfos.some((info) => Boolean(info.elapsedBadge?.isRunning))
      const lastSetElapsedBadge = resolveRoutineLastSetBadge(elapsedInfos, nowMs)
      activeRegularRoutines.push({
        routine,
        items,
        allGoalsAchieved,
        ...completionMeta,
        hasActiveTimer,
        lastSetElapsedBadge,
      })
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
