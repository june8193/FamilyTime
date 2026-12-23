import type { WorkoutRoutineItem } from '../types/tracker'

/** Remove items referencing a deleted muscle group and re-index display_order. */
export function removeMuscleGroupFromRoutineItems(
  items: readonly WorkoutRoutineItem[],
  muscleGroupId: number,
): WorkoutRoutineItem[] {
  return items
    .filter((item) => item.muscle_group_id !== muscleGroupId)
    .map((item, order) => ({ ...item, display_order: order }))
}
