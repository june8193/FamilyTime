import { useState, useSyncExternalStore } from 'react'
import type { TrackerLiveStore } from '../stores/trackerLiveStore'
import type { WorkoutRoutinePayload } from '../transport/trackerTransport'
import type { ActivityTypeItem, WorkoutRoutine } from '../types/tracker'
import {
  canUseGoalPerSide,
  formatGoalTargetLabel,
  hasPositiveWorkoutGoal,
} from '../utils/workoutToday'
import { SortableList } from './SortableList'
import { WorkoutRoutineModal } from './WorkoutRoutineModal'

interface TrackerWorkoutRoutinesSectionProps {
  store: TrackerLiveStore
  activityTypes: ActivityTypeItem[]
  canEdit: boolean
  onError: (msg: string | null) => void
}

export function TrackerWorkoutRoutinesSection({
  store,
  activityTypes,
  canEdit,
  onError,
}: TrackerWorkoutRoutinesSectionProps) {
  const {
    workoutRoutines: routines,
    muscleGroups,
    loadingTrackerData: loading,
  } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [busy, setBusy] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingRoutine, setEditingRoutine] = useState<WorkoutRoutine | null>(null)

  const activityById = new Map(activityTypes.map((a) => [a.id, a]))
  const muscleGroupNameById = new Map(muscleGroups.map((g) => [g.id, g.name]))

  const handleReorder = async (nextRoutines: WorkoutRoutine[]) => {
    onError(null)
    setBusy(true)
    try {
      const err = await store.reorderWorkoutRoutines(nextRoutines)
      if (err) {
        onError(err)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (routine: WorkoutRoutine) => {
    onError(null)
    setBusy(true)
    try {
      const err = await store.deleteWorkoutRoutine(routine.id)
      if (err) {
        onError(err)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleSaveModal = async (
    payload: WorkoutRoutinePayload,
    editingRoutineId: number | null,
  ): Promise<string | null> => {
    onError(null)
    if (editingRoutineId !== null) {
      return store.updateWorkoutRoutine(editingRoutineId, payload)
    }
    return store.createWorkoutRoutine(payload)
  }

  const formatItemSummary = (routine: WorkoutRoutine): string => {
    if (routine.items.length === 0) return '배치된 활동 없음'
    return routine.items
      .map((item) => {
        if (item.muscle_group_id != null) {
          const groupName =
            muscleGroupNameById.get(item.muscle_group_id) ?? `부위 #${item.muscle_group_id}`
          if (item.goal_type && hasPositiveWorkoutGoal(item.goal_type, item.goal_value)) {
            return `[부위] ${groupName} ${formatGoalTargetLabel(item.goal_type, item.goal_value)}`
          }
          return `[부위] ${groupName}`
        }
        const activityType =
          item.activity_type_id !== null ? activityById.get(item.activity_type_id) : undefined
        const actName =
          item.activity_type_id !== null
            ? (activityType?.name ?? `활동 #${item.activity_type_id}`)
            : '미지정 활동'
        if (routine.routine_type === 'benchmark') {
          return `${actName}(${item.metric_unit ?? '회'})`
        }
        if (item.goal_type && hasPositiveWorkoutGoal(item.goal_type, item.goal_value)) {
          const perSide =
            Boolean(item.goal_per_side) &&
            canUseGoalPerSide({
              routineType: routine.routine_type,
              targetKind: 'activity',
              goalType: item.goal_type,
              supportsSide: Boolean(activityType?.template_fields?.side),
            })
          return `${actName} ${formatGoalTargetLabel(item.goal_type, item.goal_value, perSide)}`
        }
        return actName
      })
      .join(' · ')
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">운동 루틴 관리</h3>
          <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
            일반 운동 루틴(일일 목표 누적)과 기록 측정 루틴(PR 측정)을 구성해 오늘의 운동에서 활성화할 수 있습니다.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => {
              setEditingRoutine(null)
              setModalOpen(true)
            }}
            className="shrink-0 self-start whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-accent-fg)] hover:opacity-90"
          >
            루틴 추가
          </button>
        )}
      </div>

      {!loading && routines.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-4 py-6 text-center">
          <p className="text-xs font-semibold text-[var(--ft-text-primary)]">
            아직 등록된 운동 루틴이 없습니다.
          </p>
          {canEdit && (
            <p className="mt-1 ft-text-xs text-[var(--ft-text-muted)]">
              상단의 &apos;루틴 추가&apos; 버튼을 눌러 새 운동 루틴을 만들어 보세요.
            </p>
          )}
        </div>
      ) : (
        <div data-testid="workout-routines-list">
          <SortableList
            items={routines}
            getItemKey={(r) => r.id}
            getItemLabel={(r) => r.name}
            onReorder={(nextItems) => void handleReorder(nextItems)}
            disabled={busy || !canEdit}
            aria-label="운동 루틴 목록"
            listClassName="space-y-2"
            itemClassName="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2.5"
            getItemProps={(r) => ({
              'data-testid': `workout-routine-row-${r.id}`,
            })}
            renderItem={(routine) => (
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 ft-text-2xs font-bold ${
                        routine.routine_type === 'benchmark'
                          ? 'bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]'
                          : 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                      }`}
                    >
                      {routine.routine_type === 'benchmark' ? '기록 측정' : '일반 운동'}
                    </span>
                    <span className="truncate text-xs font-semibold text-[var(--ft-text-primary)]">
                      {routine.name}
                    </span>
                  </div>
                  <p className="mt-1 truncate ft-text-xs text-[var(--ft-text-secondary)]">
                    {formatItemSummary(routine)}
                  </p>
                  {routine.memo && (
                    <p className="mt-0.5 truncate ft-text-2xs text-[var(--ft-text-muted)]">
                      {routine.memo}
                    </p>
                  )}
                </div>

                {canEdit && (
                  <div className="flex shrink-0 items-center justify-end gap-1.5">
                    <button
                      type="button"
                      aria-label={`${routine.name} 수정`}
                      onClick={() => {
                        setEditingRoutine(routine)
                        setModalOpen(true)
                      }}
                      disabled={busy}
                      className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ft-text-primary)] hover:bg-[var(--ft-bg-muted)]"
                    >
                      수정
                    </button>
                    <button
                      type="button"
                      aria-label={`${routine.name} 삭제`}
                      onClick={() => void handleDelete(routine)}
                      disabled={busy}
                      className="rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ft-danger-text)] hover:opacity-90"
                    >
                      삭제
                    </button>
                  </div>
                )}
              </div>
            )}
          />
        </div>
      )}

      {modalOpen && (
        <WorkoutRoutineModal
          key={editingRoutine?.id ?? 'new'}
          open={modalOpen}
          initialRoutine={editingRoutine}
          activityTypes={activityTypes}
          muscleGroups={muscleGroups}
          onClose={() => {
            setModalOpen(false)
            setEditingRoutine(null)
          }}
          onSave={handleSaveModal}
        />
      )}
    </section>
  )
}
