import { useState } from 'react'
import type { WorkoutRoutine } from '../types/tracker'
import {
  isBenchmarkItemCompleted,
  type RoutineCompletionMeta,
  type WorkoutBenchmarkItemSummary,
  type WorkoutRegularItemProgress,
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
    getSnapshotIfCompleted: (item: T) => { itemId: number; snapshot: ItemCompletionSnapshot } | null,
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

/** Manages local manual expand/collapse overrides for completed workout items and routines,
 *  automatically pruning stale overrides when completion state or Entry snapshots change. */
export function useWorkoutDisclosureState(projection: WorkoutTodayProjection) {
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

  const toggleRoutineExpand = (routineId: number) => {
    setExpandedRoutines((prev) =>
      prev[routineId] ? withoutKey(prev, routineId) : { ...prev, [routineId]: true },
    )
  }

  const expandItem = (itemId: number, snapshot: ItemCompletionSnapshot) => {
    setExpandedItems((prev) => ({ ...prev, [itemId]: snapshot }))
  }

  const collapseItem = (itemId: number) => {
    setExpandedItems((prev) => withoutKey(prev, itemId))
  }

  const buildRoutineDisclosure = (
    card: RoutineDisclosureCard,
    summaryPrefix: string,
  ): WorkoutRoutineDisclosure => {
    const canToggle = card.allItemsCompleted && !card.hasActiveTimer
    return {
      isCollapsed: canToggle && !activeExpandedRoutines[card.routine.id],
      summaryLabel: `${summaryPrefix} · ${card.completedItemCount}/${card.totalItemCount}`,
      canToggle,
      onToggle: () => toggleRoutineExpand(card.routine.id),
    }
  }

  const isItemExpanded = (
    itemId: number,
    completionSnapshot: ItemCompletionSnapshot,
    hasActiveTimer: boolean,
  ) =>
    hasActiveTimer || isSameCompletionSnapshot(activeExpandedItems[itemId], completionSnapshot)

  return {
    buildRoutineDisclosure,
    isItemExpanded,
    expandItem,
    collapseItem,
  }
}
