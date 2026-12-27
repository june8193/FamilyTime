import type { ActivityTypeItem, WorkoutMuscleGroup } from '../types/tracker'

export type MuscleGroupFilterValue = 'all' | 'unassigned' | number

export type MuscleGroupFilterableItem = Pick<ActivityTypeItem, 'muscle_group_id'>

export interface MuscleGroupFilterCounts {
  total: number
  byGroupId: Map<number, number>
  unassigned: number
}

function isAssignedToKnownGroup(
  groupId: number | null | undefined,
  knownGroups: Pick<ReadonlySet<number>, 'has'>,
): groupId is number {
  return groupId !== null && groupId !== undefined && knownGroups.has(groupId)
}

export function computeMuscleGroupFilterCounts(
  muscleGroups: readonly WorkoutMuscleGroup[],
  items: readonly MuscleGroupFilterableItem[],
): MuscleGroupFilterCounts {
  const byGroupId = new Map<number, number>()
  for (const group of muscleGroups) {
    byGroupId.set(group.id, 0)
  }

  let unassigned = 0
  for (const item of items) {
    const groupId = item.muscle_group_id
    if (isAssignedToKnownGroup(groupId, byGroupId)) {
      byGroupId.set(groupId, (byGroupId.get(groupId) ?? 0) + 1)
    } else {
      unassigned += 1
    }
  }

  return {
    total: items.length,
    byGroupId,
    unassigned,
  }
}

export function normalizeMuscleGroupFilter(
  filter: MuscleGroupFilterValue,
  muscleGroups: readonly WorkoutMuscleGroup[],
  items: readonly MuscleGroupFilterableItem[],
  counts?: MuscleGroupFilterCounts,
): MuscleGroupFilterValue {
  if (muscleGroups.length === 0 || filter === 'all') return 'all'
  const resolvedCounts = counts ?? computeMuscleGroupFilterCounts(muscleGroups, items)
  if (filter === 'unassigned') {
    return resolvedCounts.unassigned > 0 ? 'unassigned' : 'all'
  }
  return resolvedCounts.byGroupId.has(filter) ? filter : 'all'
}

export function resolveMuscleGroupFilter(
  filter: MuscleGroupFilterValue,
  muscleGroups: readonly WorkoutMuscleGroup[],
  items: readonly MuscleGroupFilterableItem[],
): { counts: MuscleGroupFilterCounts; effectiveFilter: MuscleGroupFilterValue } {
  const counts = computeMuscleGroupFilterCounts(muscleGroups, items)
  const effectiveFilter = normalizeMuscleGroupFilter(filter, muscleGroups, items, counts)
  return { counts, effectiveFilter }
}

export function matchesMuscleGroupFilter(
  item: MuscleGroupFilterableItem,
  filter: MuscleGroupFilterValue,
  validGroupIds: ReadonlySet<number>,
): boolean {
  if (filter === 'all') return true
  const isAssigned = isAssignedToKnownGroup(item.muscle_group_id, validGroupIds)
  if (filter === 'unassigned') return !isAssigned
  return isAssigned && item.muscle_group_id === filter
}

export function matchesActivityNameSearch(
  item: Pick<ActivityTypeItem, 'name'>,
  query: string,
): boolean {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return true
  return item.name.toLowerCase().includes(trimmed)
}
