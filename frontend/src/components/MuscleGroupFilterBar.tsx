import type { WorkoutMuscleGroup } from '../types/tracker'
import { isActivityColorKey } from '../utils/activityColor'
import {
  computeMuscleGroupFilterCounts,
  normalizeMuscleGroupFilter,
  type MuscleGroupFilterableItem,
  type MuscleGroupFilterValue,
} from '../utils/muscleGroupFilter'
import { getChoiceChipClass } from './layoutStyles'

interface MuscleGroupFilterBarProps {
  muscleGroups: readonly WorkoutMuscleGroup[]
  items: readonly MuscleGroupFilterableItem[]
  value: MuscleGroupFilterValue
  onChange: (next: MuscleGroupFilterValue) => void
  ariaLabel?: string
  className?: string
}

export function MuscleGroupFilterBar({
  muscleGroups,
  items,
  value,
  onChange,
  ariaLabel = '운동 부위 필터',
  className = '',
}: MuscleGroupFilterBarProps) {
  if (muscleGroups.length === 0) return null

  const counts = computeMuscleGroupFilterCounts(muscleGroups, items)
  const effectiveValue = normalizeMuscleGroupFilter(value, muscleGroups, items)

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`flex flex-wrap items-center gap-1.5 ${className}`.trim()}
    >
      <button
        type="button"
        aria-pressed={effectiveValue === 'all'}
        onClick={() => onChange('all')}
        className={getChoiceChipClass(effectiveValue === 'all')}
      >
        <span>전체</span>{' '}
        <span className="tabular-nums opacity-75">{counts.total}</span>
      </button>

      {muscleGroups.map((group) => {
        const isSelected = effectiveValue === group.id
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
          aria-pressed={effectiveValue === 'unassigned'}
          onClick={() => onChange('unassigned')}
          className={getChoiceChipClass(effectiveValue === 'unassigned')}
        >
          <span>미지정</span>{' '}
          <span className="tabular-nums opacity-75">{counts.unassigned}</span>
        </button>
      )}
    </div>
  )
}
