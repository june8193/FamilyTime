import type { ActivityTypeItem, WorkoutMuscleGroup } from '../types/tracker'

export type MuscleGroupFilterValue = 'all' | 'unassigned' | number

export type MuscleGroupFilterableItem = Pick<ActivityTypeItem, 'muscle_group_id'>

export interface MuscleGroupFilterCounts {
  total: number
  byGroupId: Map<number, number>
  unassigned: number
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
    if (groupId !== null && groupId !== undefined && byGroupId.has(groupId)) {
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
): MuscleGroupFilterValue {
  if (filter === 'all') return 'all'
  const counts = computeMuscleGroupFilterCounts(muscleGroups, items)
  if (filter === 'unassigned') {
    return counts.unassigned > 0 ? 'unassigned' : 'all'
  }
  return counts.byGroupId.has(filter) ? filter : 'all'
}

export function matchesMuscleGroupFilter(
  item: MuscleGroupFilterableItem,
  filter: MuscleGroupFilterValue,
  validGroupIds: ReadonlySet<number>,
): boolean {
  if (filter === 'all') return true
  const groupId = item.muscle_group_id
  const isAssigned = groupId !== null && groupId !== undefined && validGroupIds.has(groupId)
  if (filter === 'unassigned') return !isAssigned
  return isAssigned && groupId === filter
}

export function matchesActivityNameSearch(
  item: Pick<ActivityTypeItem, 'name'>,
  query: string,
): boolean {
  const trimmed = query.trim().toLowerCase()
  if (!trimmed) return true
  return item.name.toLowerCase().includes(trimmed)
}
