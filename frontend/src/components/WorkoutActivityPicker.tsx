import { useId, useState } from 'react'
import type { ActivityTypeItem, WorkoutMuscleGroup } from '../types/tracker'
import { resolveActivityTypeColor } from '../utils/activityColor'
import {
  matchesActivityNameSearch,
  matchesMuscleGroupFilter,
  normalizeMuscleGroupFilter,
  type MuscleGroupFilterValue,
} from '../utils/muscleGroupFilter'
import {
  CONTROL_FOCUS_RING_CLASS,
  GHOST_ACCENT_BTN_CLASS,
  GHOST_BTN_CLASS,
  MUTED_BADGE_TONE_CLASS,
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
} from './layoutStyles'
import { MuscleGroupFilterBar } from './MuscleGroupFilterBar'

interface WorkoutActivityLabelProps {
  activity: ActivityTypeItem | undefined
  muscleGroup: WorkoutMuscleGroup | null
  nameClassName?: string
}

export function WorkoutActivityLabel({
  activity,
  muscleGroup,
  nameClassName = 'truncate',
}: WorkoutActivityLabelProps) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      {activity && (
        <span
          aria-hidden="true"
          data-activity-color={resolveActivityTypeColor(activity)}
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)]"
        />
      )}
      <span className={nameClassName}>{activity?.name ?? '알 수 없는 활동'}</span>
      {muscleGroup && (
        <span className={`${STATUS_BADGE_BASE_CLASS} ${MUTED_BADGE_TONE_CLASS}`}>
          {muscleGroup.name}
        </span>
      )}
    </span>
  )
}

interface WorkoutActivityPickerProps {
  title: string
  activityTypes: readonly ActivityTypeItem[]
  muscleGroups: readonly WorkoutMuscleGroup[]
  initialGroupFilter?: MuscleGroupFilterValue
  addedActivityIds?: ReadonlySet<number>
  selectedActivityId?: number | null
  surface?: 'subtle' | 'surface'
  onSelect: (activityId: number) => void
  onClose: () => void
}

export function WorkoutActivityPicker({
  title,
  activityTypes,
  muscleGroups,
  initialGroupFilter = 'all',
  addedActivityIds,
  selectedActivityId = null,
  surface = 'subtle',
  onSelect,
  onClose,
}: WorkoutActivityPickerProps) {
  const headingId = useId()
  const searchInputId = useId()
  const [groupFilter, setGroupFilter] = useState<MuscleGroupFilterValue>(initialGroupFilter)
  const [searchQuery, setSearchQuery] = useState('')

  const muscleGroupById = new Map(muscleGroups.map((g) => [g.id, g]))
  const validGroupIds = new Set(muscleGroupById.keys())
  const effectiveFilter = normalizeMuscleGroupFilter(groupFilter, muscleGroups, activityTypes)
  if (effectiveFilter !== groupFilter) {
    setGroupFilter(effectiveFilter)
  }

  const filteredActivities = activityTypes.filter(
    (activity) =>
      matchesMuscleGroupFilter(activity, effectiveFilter, validGroupIds) &&
      matchesActivityNameSearch(activity, searchQuery),
  )
  const hasActiveFilter = effectiveFilter !== 'all' || searchQuery.trim().length > 0

  const containerClass =
    surface === 'surface'
      ? 'space-y-2 rounded-lg bg-[var(--ft-bg-surface)] p-2.5'
      : 'space-y-2 rounded-xl bg-[var(--ft-bg-subtle)] p-2.5'
  const itemBtnIdleClass =
    surface === 'surface'
      ? 'bg-[var(--ft-bg-subtle)] text-[var(--ft-text-primary)] hover:bg-[var(--ft-bg-muted)]'
      : 'bg-[var(--ft-bg-surface)] text-[var(--ft-text-primary)] hover:bg-[var(--ft-bg-muted)]'

  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className={containerClass}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          id={headingId}
          className="text-xs font-semibold text-[var(--ft-text-primary)]"
        >
          {title}
        </span>
        <button
          type="button"
          onClick={onClose}
          className={GHOST_BTN_CLASS}
        >
          닫기
        </button>
      </div>

      <div>
        <label htmlFor={searchInputId} className="sr-only">
          활동 이름 검색
        </label>
        <input
          id={searchInputId}
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="활동 이름으로 검색"
          className="w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)] placeholder:text-[var(--ft-text-muted)]"
        />
      </div>

      <MuscleGroupFilterBar
        muscleGroups={muscleGroups}
        items={activityTypes}
        value={effectiveFilter}
        onChange={setGroupFilter}
      />

      {filteredActivities.length === 0 ? (
        <div className="space-y-1.5 rounded-lg bg-[var(--ft-bg-surface)] px-3 py-4 text-center">
          <p className="ft-text-xs text-[var(--ft-text-muted)]">
            조건에 맞는 활동이 없습니다.
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setGroupFilter('all')
                setSearchQuery('')
              }}
              className={GHOST_ACCENT_BTN_CLASS}
            >
              필터 초기화
            </button>
          )}
        </div>
      ) : (
        <ul className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto sm:grid-cols-2">
          {filteredActivities.map((activity) => {
            const assignedGroup =
              activity.muscle_group_id != null
                ? muscleGroupById.get(activity.muscle_group_id) ?? null
                : null
            const isAdded = Boolean(addedActivityIds?.has(activity.id))
            const isSelected = selectedActivityId === activity.id

            return (
              <li key={activity.id}>
                <button
                  type="button"
                  aria-current={isSelected ? 'true' : undefined}
                  onClick={() => onSelect(activity.id)}
                  className={`ft-touch-target flex w-full min-w-0 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${CONTROL_FOCUS_RING_CLASS} ${
                    isSelected
                      ? 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                      : itemBtnIdleClass
                  }`}
                >
                  <WorkoutActivityLabel
                    activity={activity}
                    muscleGroup={assignedGroup}
                  />
                  {isSelected ? (
                    <span className={`${STATUS_BADGE_BASE_CLASS} ${STATUS_BADGE_TONE_CLASSES.accent}`}>
                      현재
                    </span>
                  ) : isAdded ? (
                    <span className="shrink-0 font-bold text-[var(--ft-accent-text)]">
                      <span aria-hidden="true">✓</span>
                      <span className="sr-only"> (추가됨)</span>
                    </span>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
