import type { WorkoutMuscleGroup } from '../types/tracker'
import { isActivityColorKey } from '../utils/activityColor'
import {
  resolveMuscleGroupFilter,
  type MuscleGroupFilterableItem,
  type MuscleGroupFilterValue,
} from '../utils/muscleGroupFilter'
import { getChoiceChipClass } from './layoutStyles'

interface MuscleGroupFilterBarProps {
  muscleGroups: readonly WorkoutMuscleGroup[]
  items: readonly MuscleGroupFilterableItem[]
  value: MuscleGroupFilterValue
  onChange: (next: MuscleGroupFilterValue) => void
}

export function MuscleGroupFilterBar({
  muscleGroups,
  items,
  value,
  onChange,
}: MuscleGroupFilterBarProps) {
  if (muscleGroups.length === 0) return null

  const { counts, effectiveFilter } = resolveMuscleGroupFilter(value, muscleGroups, items)

  return (
    <div
      role="group"
      aria-label="운동 부위 필터"
      className="flex flex-wrap items-center gap-1.5"
    >
      <button
        type="button"
        aria-pressed={effectiveFilter === 'all'}
        onClick={() => onChange('all')}
        className={getChoiceChipClass(effectiveFilter === 'all')}
      >
        <span>전체</span>{' '}
        <span className="tabular-nums opacity-75">{counts.total}</span>
      </button>

      {muscleGroups.map((group) => {
        const isSelected = effectiveFilter === group.id
        const colorKey = isActivityColorKey(group.color) ? group.color : 'slate'
        const count = counts.byGroupId.get(group.id) ?? 0
        return (
          <button
            key={group.id}
            type="button"
            aria-pressed={isSelected}
            onClick={() => onChange(group.id)}
            className={getChoiceChipClass(isSelected)}
          >
            <span
              aria-hidden="true"
              data-activity-color={colorKey}
              className="inline-block h-2 w-2 shrink-0 rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)]"
            />
            <span>{group.name}</span>{' '}
            <span className="tabular-nums opacity-75">{count}</span>
          </button>
        )
      })}

      {counts.unassigned > 0 && (
        <button
          type="button"
          aria-pressed={effectiveFilter === 'unassigned'}
          onClick={() => onChange('unassigned')}
          className={getChoiceChipClass(effectiveFilter === 'unassigned')}
        >
          <span>미지정</span>{' '}
          <span className="tabular-nums opacity-75">{counts.unassigned}</span>
        </button>
      )}
    </div>
  )
}
