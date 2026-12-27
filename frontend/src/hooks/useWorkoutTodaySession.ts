import { useRef, useState } from 'react'
import type { EntryCreatePayload } from '../transport/trackerTransport'
import type {
  ActivityTypeItem,
  EntryItem,
  EntrySide,
  LatestEntryTemplate,
  WorkoutRoutine,
} from '../types/tracker'
import {
  buildQuickLogWorkoutEntryPayload,
  isBenchmarkItemCompleted,
  resolveRegularActivityActionState,
  type RegularActivityActionState,
  type RoutineCompletionMeta,
  type WorkoutBenchmarkItemSummary,
  type WorkoutRegularItemProgress,
  type WorkoutSideBadgeState,
  type WorkoutTodayProjection,
} from '../utils/workoutToday'

export interface WorkoutRoutineDisclosure {
  isCollapsed: boolean
  summaryLabel: string
  canToggle: boolean
  onToggle: () => void
}

export type ItemCompletionSnapshot =
  | {
      kind: 'regular'
      currentValue: number
      todayEntryCount: number
      leftValue: number | null
      rightValue: number | null
    }
  | {
      kind: 'benchmark'
      todayValue: number | null
      bestValue: number | null
      todayEntryCount: number
    }

type RoutineDisclosureCard = RoutineCompletionMeta & {
  routine: WorkoutRoutine
  hasActiveTimer: boolean
}

export interface WorkoutTodaySessionActions {
  activateRoutine: (routineId: number, todayKey: string) => Promise<unknown> | void
  deactivateRoutine: (routineId: number) => Promise<unknown> | void
  createQuickEntry: (payload: EntryCreatePayload) => Promise<string | null>
  startDirectTimer: (
    activityType: ActivityTypeItem,
    detailsOverride?: Record<string, unknown>,
  ) => Promise<unknown> | void
  confirmRestrictedAction?: (
    activityType: ActivityTypeItem,
    details: Record<string, unknown>,
  ) => Promise<boolean>
  buildTimerCandidateDetails?: (
    activityType: ActivityTypeItem,
    detailsOverride?: Record<string, unknown>,
  ) => Record<string, unknown>
  onFocusActiveTimer?: (activityTypeId: number) => void
  onNotify?: (message: string, tone: 'status' | 'alert') => void
}

export interface UseWorkoutTodaySessionOptions {
  trackerId: number
  projection: WorkoutTodayProjection
  canEdit: boolean
  latestByActivity?: Record<string, LatestEntryTemplate>
  activeTimers?: readonly EntryItem[]
  pendingTimerActivityTypeIds?: ReadonlySet<number>
  pendingEntryIds?: ReadonlySet<number>
  actions: WorkoutTodaySessionActions
}

export interface WorkoutActivityResolvedActions extends RegularActivityActionState {
  isPendingTimer: boolean
  isPendingTimerEntry: boolean
  isPendingQuickLog: boolean
  isActionPending: boolean
}

export interface WorkoutTodaySession {
  isRoutinePending: (routineId: number) => boolean
  getActivityActionState: (
    activityType: ActivityTypeItem | null,
    options: {
      sideBadge: WorkoutSideBadgeState | null
      runningTimer: EntryItem | null
      hasExtraActions?: boolean
    },
  ) => WorkoutActivityResolvedActions
  muscleGroupPending: {
    getPendingActivityIds: (itemId: number) => readonly number[]
    isPickerOpen: (itemId: number) => boolean
    togglePicker: (itemId: number) => void
    addActivity: (itemId: number, activityTypeId: number) => void
    removeActivity: (itemId: number, activityTypeId: number) => void
  }
  disclosure: {
    buildRoutineDisclosure: (
      card: RoutineDisclosureCard,
      summaryPrefix: string,
    ) => WorkoutRoutineDisclosure
    isItemExpanded: (
      itemId: number,
      completionSnapshot: ItemCompletionSnapshot,
      hasActiveTimer: boolean,
    ) => boolean
    expandItem: (itemId: number, snapshot: ItemCompletionSnapshot) => void
    collapseItem: (itemId: number) => void
  }
  activateRoutine: (routineId: number) => Promise<void>
  deactivateRoutine: (routineId: number) => Promise<void>
  quickLogActivity: (activityType: ActivityTypeItem) => Promise<void>
  startDirectTimer: (activityType: ActivityTypeItem, side?: EntrySide) => Promise<void>
}

function getMuscleGroupPendingStorageKey(trackerId: number, todayKey: string): string {
  return `familytime:workout-mg-pending:${trackerId}:${todayKey}`
}

function readMuscleGroupPendingMap(storageKey: string): Record<string, number[]> {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const result: Record<string, number[]> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (Array.isArray(value)) {
        const ids = value.filter(
          (id): id is number => typeof id === 'number' && Number.isInteger(id),
        )
        if (ids.length > 0) {
          result[key] = ids
        }
      }
    }
    return result
  } catch {
    return {}
  }
}

function writeMuscleGroupPendingMap(storageKey: string, map: Record<string, number[]>): void {
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(storageKey)
    } else {
      localStorage.setItem(storageKey, JSON.stringify(map))
    }
  } catch {
    // ignore storage errors
  }
}

export function getRegularItemCompletionSnapshot(
  itemProgress: WorkoutRegularItemProgress,
): ItemCompletionSnapshot {
  if (itemProgress.targetKind === 'muscle_group') {
    return {
      kind: 'regular',
      currentValue: itemProgress.currentValue,
      todayEntryCount: itemProgress.todayEntryCount,
      leftValue: null,
      rightValue: null,
    }
  }
  return {
    kind: 'regular',
    currentValue: itemProgress.currentValue,
    todayEntryCount: itemProgress.todayEntryCount,
    leftValue: itemProgress.sideBadge?.leftValue ?? null,
    rightValue: itemProgress.sideBadge?.rightValue ?? null,
  }
}

export function getBenchmarkItemCompletionSnapshot(
  benchItem: WorkoutBenchmarkItemSummary,
): ItemCompletionSnapshot {
  return {
    kind: 'benchmark',
    todayValue: benchItem.todayValue,
    bestValue: benchItem.bestValue,
    todayEntryCount: benchItem.todayEntryCount,
  }
}

function isSameCompletionSnapshot(
  a: ItemCompletionSnapshot | undefined,
  b: ItemCompletionSnapshot | undefined,
): boolean {
  if (!a || !b || a.kind !== b.kind) return false
  if (a.kind === 'regular' && b.kind === 'regular') {
    return (
      a.currentValue === b.currentValue &&
      a.todayEntryCount === b.todayEntryCount &&
      a.leftValue === b.leftValue &&
      a.rightValue === b.rightValue
    )
  }
  if (a.kind === 'benchmark' && b.kind === 'benchmark') {
    return (
      a.todayValue === b.todayValue &&
      a.bestValue === b.bestValue &&
      a.todayEntryCount === b.todayEntryCount
    )
  }
  return false
}

function withoutKey<T>(prev: Record<number, T>, id: number): Record<number, T> {
  if (!(id in prev)) return prev
  const next = { ...prev }
  delete next[id]
  return next
}

function pruneRecord<T>(
  prev: Record<number, T>,
  shouldKeep: (id: number, value: T) => boolean,
): Record<number, T> | null {
  let changed = false
  const next: Record<number, T> = {}
  for (const [key, value] of Object.entries(prev)) {
    const id = Number(key)
    if (shouldKeep(id, value)) {
      next[id] = value
    } else {
      changed = true
    }
  }
  return changed ? next : null
}

function collectCompletionState(
  projection: WorkoutTodayProjection,
): {
  completedRoutineIds: Set<number>
  completedItemSnapshots: Map<number, ItemCompletionSnapshot>
} {
  const completedRoutineIds = new Set<number>()
  const completedItemSnapshots = new Map<number, ItemCompletionSnapshot>()

  const registerCard = <T,>(
    card: RoutineDisclosureCard & { items: readonly T[] },
    getSnapshotIfCompleted: (
      item: T,
    ) => { itemId: number; snapshot: ItemCompletionSnapshot } | null,
  ) => {
    if (card.allItemsCompleted) {
      completedRoutineIds.add(card.routine.id)
    }
    for (const item of card.items) {
      const completed = getSnapshotIfCompleted(item)
      if (completed) {
        completedItemSnapshots.set(completed.itemId, completed.snapshot)
      }
    }
  }

  for (const card of projection.activeRegularRoutines) {
    registerCard(card, (itemProgress) =>
      itemProgress.achieved
        ? {
            itemId: itemProgress.item.id,
            snapshot: getRegularItemCompletionSnapshot(itemProgress),
          }
        : null,
    )
  }
  for (const card of projection.activeBenchmarkRoutines) {
    registerCard(card, (benchItem) =>
      isBenchmarkItemCompleted(benchItem)
        ? {
            itemId: benchItem.item.id,
            snapshot: getBenchmarkItemCompletionSnapshot(benchItem),
          }
        : null,
    )
  }

  return { completedRoutineIds, completedItemSnapshots }
}

/** Tracks in-flight numeric IDs with both a synchronous ref guard (blocking same-tick
 *  double taps before React re-renders) and reactive state (for `disabled` / `aria-busy`). */
function useInFlightIds() {
  const inFlightRef = useRef<Set<number>>(new Set())
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set())

  const runExclusive = async (id: number, action: () => Promise<unknown> | void) => {
    if (inFlightRef.current.has(id)) return
    inFlightRef.current.add(id)
    setPendingIds(new Set(inFlightRef.current))
    try {
      await action()
    } finally {
      inFlightRef.current.delete(id)
      setPendingIds(new Set(inFlightRef.current))
    }
  }

  return { pendingIds, runExclusive }
}

/** Deep session module owning today's Workout Routine execution state and orchestration:
 *  - Muscle Group pending activities persisted in `localStorage` per `(trackerId, todayKey)`
 *  - Synchronous duplicate-request guard for routine activation, quick Entry, and Active Timer start
 *  - Completion disclosure snapshot state with automatic stale-override pruning
 *  - Viewer read-only guard, opposite-side quick-log Entry creation, and direct Active Timer start */
export function useWorkoutTodaySession({
  trackerId,
  projection,
  canEdit,
  latestByActivity,
  activeTimers,
  pendingTimerActivityTypeIds,
  pendingEntryIds,
  actions,
}: UseWorkoutTodaySessionOptions): WorkoutTodaySession {
  const { pendingIds: pendingRoutineIds, runExclusive: runRoutineExclusive } = useInFlightIds()
  const { pendingIds: pendingQuickLogIds, runExclusive: runQuickLogExclusive } = useInFlightIds()
  const { pendingIds: pendingLocalTimerIds, runExclusive: runTimerStartExclusive } =
    useInFlightIds()

  const pendingStorageKey = getMuscleGroupPendingStorageKey(trackerId, projection.todayKey)
  const [pendingState, setPendingState] = useState<{
    key: string
    map: Record<string, number[]>
  }>(() => ({
    key: pendingStorageKey,
    map: readMuscleGroupPendingMap(pendingStorageKey),
  }))
  const pendingMap =
    pendingState.key === pendingStorageKey
      ? pendingState.map
      : readMuscleGroupPendingMap(pendingStorageKey)

  const [pickerState, setPickerState] = useState<{ key: string; itemId: number | null }>({
    key: pendingStorageKey,
    itemId: null,
  })
  const openPickerItemId = pickerState.key === pendingStorageKey ? pickerState.itemId : null

  const [expandedItems, setExpandedItems] = useState<Record<number, ItemCompletionSnapshot>>({})
  const [expandedRoutines, setExpandedRoutines] = useState<Record<number, boolean>>({})

  const { completedRoutineIds, completedItemSnapshots } = collectCompletionState(projection)

  const prunedExpandedRoutines = pruneRecord(
    expandedRoutines,
    (id, isExpanded) => isExpanded && completedRoutineIds.has(id),
  )
  if (prunedExpandedRoutines !== null) {
    setExpandedRoutines(prunedExpandedRoutines)
  }
  const activeExpandedRoutines = prunedExpandedRoutines ?? expandedRoutines

  const prunedExpandedItems = pruneRecord(expandedItems, (id, savedSnapshot) =>
    isSameCompletionSnapshot(completedItemSnapshots.get(id), savedSnapshot),
  )
  if (prunedExpandedItems !== null) {
    setExpandedItems(prunedExpandedItems)
  }
  const activeExpandedItems = prunedExpandedItems ?? expandedItems

  const updatePendingForItem = (itemId: number, updater: (prevIds: number[]) => number[]) => {
    const key = String(itemId)
    const nextIds = updater(pendingMap[key] ?? [])
    const nextMap = { ...pendingMap }
    if (nextIds.length === 0) {
      delete nextMap[key]
    } else {
      nextMap[key] = nextIds
    }
    writeMuscleGroupPendingMap(pendingStorageKey, nextMap)
    setPendingState({ key: pendingStorageKey, map: nextMap })
  }

  const toggleRoutineExpand = (routineId: number) => {
    setExpandedRoutines((prev) =>
      prev[routineId] ? withoutKey(prev, routineId) : { ...prev, [routineId]: true },
    )
  }

  const getActivityActionState = (
    activityType: ActivityTypeItem | null,
    options: {
      sideBadge: WorkoutSideBadgeState | null
      runningTimer: EntryItem | null
      hasExtraActions?: boolean
    },
  ): WorkoutActivityResolvedActions => {
    const baseState = resolveRegularActivityActionState({
      activityType,
      canEdit,
      latestByActivity,
      sideBadge: options.sideBadge,
      runningTimer: options.runningTimer,
      hasExtraActions: options.hasExtraActions,
    })
    const isPendingTimer = activityType
      ? (pendingTimerActivityTypeIds?.has(activityType.id) ?? false) ||
        pendingLocalTimerIds.has(activityType.id)
      : false
    const isPendingTimerEntry = options.runningTimer
      ? (pendingEntryIds?.has(options.runningTimer.id) ?? false)
      : false
    const isPendingQuickLog = activityType ? pendingQuickLogIds.has(activityType.id) : false
    return {
      ...baseState,
      isPendingTimer,
      isPendingTimerEntry,
      isPendingQuickLog,
      isActionPending: isPendingTimer || isPendingTimerEntry || isPendingQuickLog,
    }
  }

  const confirmIfRestricted = async (
    activityType: ActivityTypeItem,
    details: Record<string, unknown>,
  ): Promise<boolean> => {
    if (!actions.confirmRestrictedAction) return true
    return actions.confirmRestrictedAction(activityType, details)
  }

  const hasRunningTimerForActivity = (activityTypeId: number): boolean => {
    if (activeTimers) {
      return activeTimers.some((timer) => timer.activity_type_id === activityTypeId)
    }
    return projection.activeRegularRoutines.some((card) =>
      card.items.some((item) =>
        item.targetKind === 'muscle_group'
          ? item.recordedActivities.some(
              (rec) => rec.activityType.id === activityTypeId && rec.runningTimer !== null,
            )
          : item.activityType?.id === activityTypeId && item.runningTimer !== null,
      ),
    )
  }

  return {
    isRoutinePending: (routineId) => pendingRoutineIds.has(routineId),
    getActivityActionState,
    muscleGroupPending: {
      getPendingActivityIds: (itemId) => pendingMap[String(itemId)] ?? [],
      isPickerOpen: (itemId) => openPickerItemId === itemId,
      togglePicker: (itemId) => {
        if (!canEdit) return
        setPickerState((prev) => ({
          key: pendingStorageKey,
          itemId: prev.key === pendingStorageKey && prev.itemId === itemId ? null : itemId,
        }))
      },
      addActivity: (itemId, activityTypeId) => {
        if (!canEdit) return
        updatePendingForItem(itemId, (prev) =>
          prev.includes(activityTypeId) ? prev : [...prev, activityTypeId],
        )
        setPickerState({ key: pendingStorageKey, itemId: null })
      },
      removeActivity: (itemId, activityTypeId) => {
        if (!canEdit) return
        updatePendingForItem(itemId, (prev) => prev.filter((id) => id !== activityTypeId))
      },
    },
    disclosure: {
      buildRoutineDisclosure: (card, summaryPrefix) => {
        const canToggle = card.allItemsCompleted && !card.hasActiveTimer
        return {
          isCollapsed: canToggle && !activeExpandedRoutines[card.routine.id],
          summaryLabel: `${summaryPrefix} · ${card.completedItemCount}/${card.totalItemCount}`,
          canToggle,
          onToggle: () => toggleRoutineExpand(card.routine.id),
        }
      },
      isItemExpanded: (itemId, completionSnapshot, hasActiveTimer) =>
        hasActiveTimer || isSameCompletionSnapshot(activeExpandedItems[itemId], completionSnapshot),
      expandItem: (itemId, snapshot) => {
        setExpandedItems((prev) => ({ ...prev, [itemId]: snapshot }))
      },
      collapseItem: (itemId) => {
        setExpandedItems((prev) => withoutKey(prev, itemId))
      },
    },
    activateRoutine: (routineId) => {
      if (!canEdit) return Promise.resolve()
      return runRoutineExclusive(routineId, () =>
        actions.activateRoutine(routineId, projection.todayKey),
      )
    },
    deactivateRoutine: (routineId) => {
      if (!canEdit) return Promise.resolve()
      return runRoutineExclusive(routineId, () => actions.deactivateRoutine(routineId))
    },
    quickLogActivity: (activityType) => {
      if (!canEdit) return Promise.resolve()
      const latestEntry = latestByActivity?.[String(activityType.id)]
      if (!latestEntry) return Promise.resolve()
      return runQuickLogExclusive(activityType.id, async () => {
        const payload = buildQuickLogWorkoutEntryPayload(activityType, latestEntry)
        const confirmed = await confirmIfRestricted(activityType, payload.details)
        if (!confirmed) return
        const errorMessage = await actions.createQuickEntry(payload)
        if (errorMessage === null) {
          actions.onNotify?.(`${activityType.name} 기록이 저장되었습니다.`, 'status')
        } else {
          actions.onNotify?.(errorMessage, 'alert')
        }
      })
    },
    startDirectTimer: (activityType, side) => {
      if (!canEdit || !activityType.supports_timer) return Promise.resolve()
      if (hasRunningTimerForActivity(activityType.id)) {
        actions.onFocusActiveTimer?.(activityType.id)
        return Promise.resolve()
      }
      return runTimerStartExclusive(activityType.id, async () => {
        const detailsOverride = side ? { side } : undefined
        const candidateDetails = actions.buildTimerCandidateDetails
          ? actions.buildTimerCandidateDetails(activityType, detailsOverride)
          : (detailsOverride ?? {})
        const confirmed = await confirmIfRestricted(activityType, candidateDetails)
        if (!confirmed) return
        await actions.startDirectTimer(activityType, detailsOverride)
      })
    },
  }
}
