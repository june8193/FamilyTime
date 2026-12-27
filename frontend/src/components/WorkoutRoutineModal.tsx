import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useScrollableError } from '../hooks/useScrollableError'
import type { WorkoutRoutineItemInput, WorkoutRoutinePayload } from '../transport/trackerTransport'
import {
  WORKOUT_BENCHMARK_UNITS,
  type ActivityTypeItem,
  type WorkoutBenchmarkUnit,
  type WorkoutMuscleGroup,
  type WorkoutRoutine,
  type WorkoutRoutineGoalType,
  type WorkoutRoutineType,
} from '../types/tracker'
import {
  isActivityColorKey,
  resolveActivityTypeColor,
  type ActivityColorKey,
} from '../utils/activityColor'
import type { MuscleGroupFilterValue } from '../utils/muscleGroupFilter'
import { canUseGoalPerSide } from '../utils/workoutToday'
import { BottomSheetActionHeader } from './BottomSheetActionHeader'
import { BottomSheetErrorAlert } from './BottomSheetErrorAlert'
import { ColorSwatchPicker } from './ColorSwatchPicker'
import {
  GHOST_ACCENT_BTN_CLASS,
  GHOST_DANGER_BTN_CLASS,
  GHOST_ICON_BTN_CLASS,
  MUTED_BADGE_TONE_CLASS,
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
  TONAL_BTN_CLASS,
} from './layoutStyles'
import { BottomSheetDialog } from './NativeDialog'
import { WorkoutActivityPicker } from './WorkoutActivityPicker'

const GOAL_TYPE_OPTIONS: readonly { value: WorkoutRoutineGoalType; label: string }[] = [
  { value: 'none', label: '없음' },
  { value: 'reps', label: '횟수' },
  { value: 'sets', label: '세트' },
  { value: 'seconds', label: '시간(초)' },
  { value: 'minutes', label: '시간(분)' },
  { value: 'count', label: '건수(완료)' },
]

type DraftTargetType = 'activity' | 'muscle_group'

interface DraftRoutineItem {
  key: number
  target_type: DraftTargetType
  activity_type_id: string
  muscle_group_id: string
  goal_type: WorkoutRoutineGoalType
  goal_value: string
  goal_per_side: boolean
  metric_unit: WorkoutBenchmarkUnit
  note: string
}

interface WorkoutRoutineModalProps {
  open: boolean
  initialRoutine: WorkoutRoutine | null
  activityTypes: ActivityTypeItem[]
  muscleGroups?: WorkoutMuscleGroup[]
  onClose: () => void
  onSave: (payload: WorkoutRoutinePayload, editingRoutineId: number | null) => Promise<string | null>
}

export function WorkoutRoutineModal({
  open,
  initialRoutine,
  activityTypes,
  muscleGroups = [],
  onClose,
  onSave,
}: WorkoutRoutineModalProps) {
  const titleId = useId()
  const formId = useId()
  const nameInputId = useId()
  const typeSelectId = useId()
  const memoInputId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  const { error, scrollBodyRef, showError, clearError } = useScrollableError()
  useAccessibleFormValidation(formRef)

  const activeActivityTypes = activityTypes.filter((a) => a.is_active)
  const activeActivityById = new Map(activeActivityTypes.map((a) => [String(a.id), a]))
  const allActivityById = new Map(activityTypes.map((a) => [String(a.id), a]))
  const muscleGroupById = new Map(muscleGroups.map((g) => [g.id, g]))
  const defaultActivityId = activeActivityTypes[0] ? String(activeActivityTypes[0].id) : ''
  const defaultMuscleGroupId = muscleGroups[0] ? String(muscleGroups[0].id) : ''

  const isItemGoalPerSideEligible = (
    item: Pick<DraftRoutineItem, 'target_type' | 'activity_type_id' | 'goal_type'>,
    targetRoutineType: WorkoutRoutineType,
  ): boolean =>
    canUseGoalPerSide({
      routineType: targetRoutineType,
      targetKind: item.target_type,
      goalType: item.goal_type,
      supportsSide: Boolean(activeActivityById.get(item.activity_type_id)?.template_fields?.side),
    })

  const [nextItemKey, setNextItemKey] = useState(
    () => (initialRoutine?.items.length ?? 0) + 1,
  )
  const [name, setName] = useState(() => initialRoutine?.name ?? '')
  const [routineType, setRoutineType] = useState<WorkoutRoutineType>(
    () => initialRoutine?.routine_type ?? 'regular',
  )
  const [color, setColor] = useState<ActivityColorKey | null>(() =>
    initialRoutine?.color && isActivityColorKey(initialRoutine.color) ? initialRoutine.color : null,
  )
  const [memo, setMemo] = useState(() => initialRoutine?.memo ?? '')
  const [items, setItems] = useState<DraftRoutineItem[]>(() =>
    initialRoutine
      ? initialRoutine.items.map((item, idx) => {
          const targetType: DraftTargetType =
            item.muscle_group_id != null ? 'muscle_group' : 'activity'
          const activityTypeId =
            item.activity_type_id !== null ? String(item.activity_type_id) : defaultActivityId
          const goalType: WorkoutRoutineGoalType = item.goal_type ?? 'none'
          const eligible = isItemGoalPerSideEligible(
            { target_type: targetType, activity_type_id: activityTypeId, goal_type: goalType },
            initialRoutine.routine_type,
          )
          return {
            key: idx + 1,
            target_type: targetType,
            activity_type_id: activityTypeId,
            muscle_group_id:
              item.muscle_group_id != null ? String(item.muscle_group_id) : defaultMuscleGroupId,
            goal_type: goalType,
            goal_value: item.goal_value !== null ? String(item.goal_value) : '',
            goal_per_side: eligible && Boolean(item.goal_per_side),
            metric_unit: item.metric_unit ?? '회',
            note: item.note ?? '',
          }
        })
      : [],
  )
  const [saving, setSaving] = useState(false)
  const [addPickerOpen, setAddPickerOpen] = useState(false)
  const [replacingItemKey, setReplacingItemKey] = useState<number | null>(null)

  const includedActivityIds = new Set(
    items
      .filter((it) => it.target_type === 'activity')
      .map((it) => Number(it.activity_type_id))
      .filter((id) => Number.isInteger(id) && id > 0),
  )

  const getInitialFilterForActivity = (
    activity: ActivityTypeItem | undefined,
  ): MuscleGroupFilterValue => {
    const groupId = activity?.muscle_group_id
    if (groupId != null && muscleGroupById.has(groupId)) return groupId
    return 'unassigned'
  }

  const handleToggleAddPicker = () => {
    if (addPickerOpen) {
      setAddPickerOpen(false)
      return
    }
    setReplacingItemKey(null)
    setAddPickerOpen(true)
  }

  const handleToggleReplacePicker = (key: number) => {
    if (replacingItemKey === key) {
      setReplacingItemKey(null)
      return
    }
    setAddPickerOpen(false)
    setReplacingItemKey(key)
  }

  const handleAddItem = (targetType: DraftTargetType, activityTypeId?: number) => {
    setItems((prev) => [
      ...prev,
      {
        key: nextItemKey,
        target_type: targetType,
        activity_type_id:
          activityTypeId !== undefined ? String(activityTypeId) : defaultActivityId,
        muscle_group_id: defaultMuscleGroupId,
        goal_type: targetType === 'muscle_group' ? 'sets' : 'none',
        goal_value: '',
        goal_per_side: false,
        metric_unit: '회',
        note: '',
      },
    ])
    setNextItemKey((k) => k + 1)
  }

  const handleUpdateItem = (key: number, patch: Partial<DraftRoutineItem>) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item
        const next = { ...item, ...patch }
        if (!isItemGoalPerSideEligible(next, routineType)) {
          next.goal_per_side = false
        }
        return next
      }),
    )
  }

  const handleMoveItem = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= items.length) return
    setItems((prev) => {
      const copy = [...prev]
      const [moved] = copy.splice(index, 1)
      copy.splice(target, 0, moved)
      return copy
    })
  }

  const handleRemoveItem = (key: number) => {
    setItems((prev) => prev.filter((item) => item.key !== key))
    setReplacingItemKey((prev) => (prev === key ? null : prev))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    clearError()
    const trimmedName = name.trim()
    if (!trimmedName) {
      showError('루틴 이름을 입력해 주세요.')
      return
    }

    const compiledItems: WorkoutRoutineItemInput[] = []
    const parsePositiveId = (raw: string): number | null => {
      const parsed = Number(raw)
      return Number.isInteger(parsed) && parsed > 0 ? parsed : null
    }
    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      if (routineType === 'benchmark' && item.target_type === 'muscle_group') {
        showError('기록 측정 루틴은 개별 활동만 포함할 수 있습니다.')
        return
      }
      const isMuscleGroup = routineType === 'regular' && item.target_type === 'muscle_group'
      const targetId = parsePositiveId(isMuscleGroup ? item.muscle_group_id : item.activity_type_id)
      if (targetId === null) {
        showError(
          `${i + 1}번째 항목의 ${isMuscleGroup ? '운동 부위를' : '활동을'} 선택해 주세요.`,
        )
        return
      }
      if (routineType === 'benchmark') {
        compiledItems.push({
          activity_type_id: targetId,
          muscle_group_id: null,
          metric_unit: item.metric_unit,
          note: item.note.trim() || null,
        })
        continue
      }

      let goalValue: number | null = null
      if (item.goal_type !== 'none') {
        const parsed = parsePositiveId(item.goal_value)
        if (parsed === null) {
          showError(`${i + 1}번째 항목의 목표 값을 1 이상의 정수로 입력해 주세요.`)
          return
        }
        goalValue = parsed
      }
      compiledItems.push({
        activity_type_id: isMuscleGroup ? null : targetId,
        muscle_group_id: isMuscleGroup ? targetId : null,
        goal_type: item.goal_type,
        goal_value: goalValue,
        goal_per_side: isItemGoalPerSideEligible(item, routineType) && item.goal_per_side,
        note: item.note.trim() || null,
      })
    }

    const payload: WorkoutRoutinePayload = {
      name: trimmedName,
      routine_type: routineType,
      color,
      memo: memo.trim() || null,
      items: compiledItems,
    }

    setSaving(true)
    try {
      const err = await onSave(payload, initialRoutine?.id ?? null)
      if (err) {
        showError(err)
        return
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <BottomSheetDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      lightDismiss
      scrollBodyRef={scrollBodyRef}
      header={
        <BottomSheetActionHeader
          titleId={titleId}
          title={initialRoutine ? '운동 루틴 수정' : '운동 루틴 추가'}
          dismissLabel="취소"
          onClose={onClose}
          submitAction={{
            formId,
            label: saving ? '저장 중...' : '저장',
            submitting: saving,
          }}
        />
      }
    >
      <BottomSheetErrorAlert message={error} />

      <form id={formId} ref={formRef} noValidate onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor={nameInputId}
                className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
              >
                루틴 이름
              </label>
              <input
                id={nameInputId}
                type="text"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="예: 홈트 GTG, 체력 측정 (PR)"
                className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)]"
              />
            </div>

            <div>
              <label
                htmlFor={typeSelectId}
                className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
              >
                루틴 유형
              </label>
              <select
                id={typeSelectId}
                value={routineType}
                onChange={(e) => {
                  const nextType = e.target.value as WorkoutRoutineType
                  setRoutineType(nextType)
                  if (nextType === 'benchmark') {
                    setItems((prev) => prev.map((it) => ({ ...it, goal_per_side: false })))
                  }
                }}
                className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)]"
              >
                <option value="regular">일반 운동</option>
                <option value="benchmark">기록 측정</option>
              </select>
            </div>
          </div>

          <ColorSwatchPicker
            legend="색상"
            value={color}
            onChange={setColor}
            disabled={saving}
          />

          <div>
            <label
              htmlFor={memoInputId}
              className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
            >
              메모 (선택)
            </label>
            <input
              id={memoInputId}
              type="text"
              maxLength={500}
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              placeholder="루틴 설명이나 진행 팁"
              className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)]"
            />
          </div>

          <div className="space-y-2 border-t border-[var(--ft-border)] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ft-text-secondary)]">
                배치 항목 ({items.length})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {routineType === 'regular' && (
                  <button
                    type="button"
                    onClick={() => handleAddItem('muscle_group')}
                    disabled={muscleGroups.length === 0}
                    className={TONAL_BTN_CLASS}
                  >
                    + 부위 목표 추가
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={addPickerOpen}
                  onClick={handleToggleAddPicker}
                  disabled={activeActivityTypes.length === 0}
                  className={TONAL_BTN_CLASS}
                >
                  + 활동 추가
                </button>
              </div>
            </div>

            {addPickerOpen && (
              <WorkoutActivityPicker
                key="add-activity-picker"
                title="활동 추가"
                activityTypes={activeActivityTypes}
                muscleGroups={muscleGroups}
                markedActivityIds={includedActivityIds}
                onSelect={(activityId) => handleAddItem('activity', activityId)}
                onClose={() => setAddPickerOpen(false)}
              />
            )}

            {items.length === 0 ? (
              <p className="rounded-xl bg-[var(--ft-bg-subtle)] px-3 py-4 text-center ft-text-xs text-[var(--ft-text-muted)]">
                {routineType === 'regular'
                  ? "'부위 목표 추가' 또는 '활동 추가'를 눌러 루틴 목표를 배치하세요."
                  : "'활동 추가'를 눌러 기록 측정할 운동 활동을 배치하세요."}
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((item, idx) => {
                  const isMg = routineType === 'regular' && item.target_type === 'muscle_group'
                  const selectedActivity = isMg
                    ? undefined
                    : allActivityById.get(item.activity_type_id)
                  const assignedGroup =
                    selectedActivity?.muscle_group_id != null
                      ? muscleGroupById.get(selectedActivity.muscle_group_id) ?? null
                      : null
                  const isReplacing = !isMg && replacingItemKey === item.key

                  return (
                    <li
                      key={item.key}
                      className="space-y-2 rounded-xl bg-[var(--ft-bg-subtle)] p-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">
                            #{idx + 1}
                          </span>
                          {routineType === 'regular' && (
                            <span
                              className={`${STATUS_BADGE_BASE_CLASS} ${
                                isMg
                                  ? STATUS_BADGE_TONE_CLASSES.accent
                                  : STATUS_BADGE_TONE_CLASSES.neutral
                              }`}
                            >
                              {isMg ? '부위 목표' : '개별 활동'}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleMoveItem(idx, -1)}
                            disabled={idx === 0}
                            aria-label={`항목 ${idx + 1} 위로`}
                            className={GHOST_ICON_BTN_CLASS}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveItem(idx, 1)}
                            disabled={idx === items.length - 1}
                            aria-label={`항목 ${idx + 1} 아래로`}
                            className={GHOST_ICON_BTN_CLASS}
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.key)}
                            aria-label={`항목 ${idx + 1} 제거`}
                            className={GHOST_DANGER_BTN_CLASS}
                          >
                            제거
                          </button>
                        </div>
                      </div>

                      {!isMg && (
                        <>
                          <div className="flex min-w-0 items-center justify-between gap-2 rounded-lg bg-[var(--ft-bg-surface)] px-2.5 py-1.5">
                            <div className="flex min-w-0 items-center gap-1.5">
                              {selectedActivity && (
                                <span
                                  aria-hidden="true"
                                  data-activity-color={resolveActivityTypeColor(selectedActivity)}
                                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)]"
                                />
                              )}
                              <span className="truncate text-xs font-semibold text-[var(--ft-text-primary)]">
                                {selectedActivity?.name ?? '알 수 없는 활동'}
                              </span>
                              {assignedGroup && (
                                <span
                                  className={`${STATUS_BADGE_BASE_CLASS} ${MUTED_BADGE_TONE_CLASS}`}
                                >
                                  {assignedGroup.name}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              aria-label={`활동 ${idx + 1} 변경`}
                              aria-expanded={isReplacing}
                              disabled={activeActivityTypes.length === 0}
                              onClick={() => handleToggleReplacePicker(item.key)}
                              className={GHOST_ACCENT_BTN_CLASS}
                            >
                              변경
                            </button>
                          </div>

                          {isReplacing && (
                            <WorkoutActivityPicker
                              key={`replace-picker-${item.key}`}
                              title={`활동 ${idx + 1} 변경`}
                              activityTypes={activeActivityTypes}
                              muscleGroups={muscleGroups}
                              initialGroupFilter={getInitialFilterForActivity(selectedActivity)}
                              selectedActivityId={selectedActivity?.id ?? null}
                              surface="surface"
                              onSelect={(activityId) => {
                                handleUpdateItem(item.key, {
                                  activity_type_id: String(activityId),
                                })
                                setReplacingItemKey(null)
                              }}
                              onClose={() => setReplacingItemKey(null)}
                            />
                          )}
                        </>
                      )}

                      <div className={`grid gap-2 ${isMg ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                        {isMg && (
                          <label className="block">
                            <span className="sr-only">부위 {idx + 1}</span>
                            <select
                              aria-label={`부위 ${idx + 1}`}
                              value={item.muscle_group_id}
                              onChange={(e) =>
                                handleUpdateItem(item.key, {
                                  muscle_group_id: e.target.value,
                                })
                              }
                              className="w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1.5 text-xs text-[var(--ft-text-primary)]"
                            >
                              {muscleGroups.map((opt) => (
                                <option key={opt.id} value={String(opt.id)}>
                                  {opt.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}

                        {routineType === 'regular' ? (
                          <>
                            <label className="block">
                              <span className="sr-only">목표 유형 {idx + 1}</span>
                              <select
                                aria-label={`목표 유형 ${idx + 1}`}
                                value={item.goal_type}
                                onChange={(e) =>
                                  handleUpdateItem(item.key, {
                                    goal_type: e.target.value as WorkoutRoutineGoalType,
                                  })
                                }
                                className="w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1.5 text-xs text-[var(--ft-text-primary)]"
                              >
                                {GOAL_TYPE_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </label>

                            {item.goal_type !== 'none' && (
                              <label className="block">
                                <span className="sr-only">목표 값 {idx + 1}</span>
                                <input
                                  type="number"
                                  min={1}
                                  aria-label={`목표 값 ${idx + 1}`}
                                  value={item.goal_value}
                                  onChange={(e) =>
                                    handleUpdateItem(item.key, { goal_value: e.target.value })
                                  }
                                  placeholder="목표 값"
                                  className="w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1.5 text-xs text-[var(--ft-text-primary)]"
                                />
                              </label>
                            )}
                          </>
                        ) : (
                          <label className="block">
                            <span className="sr-only">측정 단위 {idx + 1}</span>
                            <select
                              aria-label={`측정 단위 ${idx + 1}`}
                              value={item.metric_unit}
                              onChange={(e) =>
                                handleUpdateItem(item.key, {
                                  metric_unit: e.target.value as WorkoutBenchmarkUnit,
                                })
                              }
                              className="w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1.5 text-xs text-[var(--ft-text-primary)]"
                            >
                              {WORKOUT_BENCHMARK_UNITS.map((unit) => (
                                <option key={unit} value={unit}>
                                  {unit}
                                </option>
                              ))}
                            </select>
                          </label>
                        )}
                      </div>

                      {isItemGoalPerSideEligible(item, routineType) && (
                        <div className="space-y-0.5 pt-0.5">
                          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ft-text-primary)]">
                            <input
                              type="checkbox"
                              aria-label={`좌/우 각각 목표 ${idx + 1}`}
                              checked={item.goal_per_side}
                              onChange={(e) =>
                                handleUpdateItem(item.key, { goal_per_side: e.target.checked })
                              }
                              className="h-3.5 w-3.5 accent-[var(--ft-accent)]"
                            />
                            <span>좌/우 각각 목표</span>
                          </label>
                          <p className="pl-5 ft-text-2xs text-[var(--ft-text-muted)]">
                            좌·우 각각 목표 값을 달성해야 완료로 처리됩니다.
                          </p>
                        </div>
                      )}

                      <input
                        type="text"
                        maxLength={160}
                        aria-label={`항목 메모 ${idx + 1}`}
                        value={item.note}
                        onChange={(e) => handleUpdateItem(item.key, { note: e.target.value })}
                        placeholder="항목 메모 (예: 정자세, 1RM)"
                        className="w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1.5 text-xs text-[var(--ft-text-primary)]"
                      />
                    </li>
                  )
                })}
              </ul>
            )}
          </div>

      </form>
    </BottomSheetDialog>
  )
}
