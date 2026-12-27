import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import type { TrackerLiveStore } from '../stores/trackerLiveStore'
import type { ActivityColorUpdatePayload } from '../transport/trackerTransport'
import type {
  ActivityTypeItem,
  CustomFieldDefinition,
  CustomFieldType,
  WorkoutMuscleGroup,
  WorkoutTemplateFields,
} from '../types/tracker'
import {
  getBuiltInCoreFields,
  getBuiltInDefaultColor,
  getBuiltInRecommendedColorPresets,
  getSubtypeColorOptions,
  type CatalogFieldDescriptor,
} from '../utils/activityCatalog'
import {
  ACTIVITY_COLOR_LABELS,
  isActivityColorKey,
  resolveActivityTypeColor,
  type ActivityColorKey,
} from '../utils/activityColor'
import {
  matchesActivityNameSearch,
  matchesMuscleGroupFilter,
  normalizeMuscleGroupFilter,
  type MuscleGroupFilterValue,
} from '../utils/muscleGroupFilter'
import { ColorSwatchPicker } from './ColorSwatchPicker'
import { MuscleGroupFilterBar } from './MuscleGroupFilterBar'
import {
  EDITABLE_CHIP_DELETE_BTN_CLASS,
  EDITABLE_CHIP_WRAPPER_CLASS,
  GHOST_ACCENT_BTN_CLASS,
  GHOST_BTN_CLASS,
  GHOST_DANGER_BTN_CLASS,
  MUTED_BADGE_TONE_CLASS,
  PRIMARY_COMPACT_BTN_CLASS,
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
  TONAL_BTN_CLASS,
} from './layoutStyles'

interface DraftField {
  uid: string
  key: string
  label: string
  type: CustomFieldType
  required: boolean
  unit: string
  optionsText: string
  displayMode: 'chip' | 'dropdown'
}

function generateFieldKey(fields: readonly DraftField[], reservedKeys?: ReadonlySet<string>): string {
  const used = new Set(fields.map((f) => f.key))
  let idx = fields.length + 1
  let candidate = `field_${idx}`
  while (used.has(candidate) || reservedKeys?.has(candidate)) {
    idx += 1
    candidate = `extra_${idx}`
  }
  return candidate
}

function emptyDraftField(
  uid: string,
  fields: readonly DraftField[],
  reservedKeys?: ReadonlySet<string>,
): DraftField {
  return {
    uid,
    key: generateFieldKey(fields, reservedKeys),
    label: '',
    type: 'text',
    required: false,
    unit: '',
    optionsText: '',
    displayMode: 'chip',
  }
}

function toDraftFields(
  schema: CustomFieldDefinition[] | null,
  makeUid: () => string,
): DraftField[] {
  if (!Array.isArray(schema)) return []
  return schema.map((f) => ({
    uid: makeUid(),
    key: f.key,
    label: f.label,
    type: f.type,
    required: f.required,
    unit: f.unit ?? '',
    optionsText: Array.isArray(f.options) ? f.options.join(', ') : '',
    displayMode: f.display_mode === 'dropdown' ? 'dropdown' : 'chip',
  }))
}

function toFieldSchemaPayload(fields: DraftField[]): CustomFieldDefinition[] {
  return fields.map((f, idx) => ({
    key: f.key.trim() || `field_${idx + 1}`,
    label: f.label.trim(),
    type: f.type,
    required: f.required,
    unit: f.type === 'number' && f.unit.trim() ? f.unit.trim() : null,
    options:
      f.type === 'select'
        ? f.optionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : null,
    display_mode: f.type === 'select' ? f.displayMode : null,
  }))
}

interface ActivityBasicFieldsProps {
  idPrefix: string
  nameLabel: string
  namePlaceholder?: string
  name: string
  supportsTimer: boolean
  copyPreviousEntry: boolean
  disabled?: boolean
  onNameChange: (value: string) => void
  onSupportsTimerChange: (checked: boolean) => void
  onCopyPreviousEntryChange: (checked: boolean) => void
}

function ActivityBasicFields({
  idPrefix,
  nameLabel,
  namePlaceholder,
  name,
  supportsTimer,
  copyPreviousEntry,
  disabled = false,
  onNameChange,
  onSupportsTimerChange,
  onCopyPreviousEntryChange,
}: ActivityBasicFieldsProps) {
  const nameInputId = `${idPrefix}-name`
  const timerCheckId = `${idPrefix}-timer`
  const copyPrevCheckId = `${idPrefix}-copy-prev`

  return (
    <div className="flex flex-wrap items-end gap-3">
      <div className="min-w-0 flex-1 basis-40">
        <label
          htmlFor={nameInputId}
          className="block text-xs font-medium text-[var(--ft-text-secondary)]"
        >
          {nameLabel}
        </label>
        <input
          id={nameInputId}
          type="text"
          required
          disabled={disabled}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder={namePlaceholder}
          className="mt-1 w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs text-[var(--ft-text-primary)]"
        />
      </div>
      <label
        htmlFor={timerCheckId}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap pb-1.5 text-xs font-medium text-[var(--ft-text-secondary)]"
      >
        <input
          id={timerCheckId}
          type="checkbox"
          disabled={disabled}
          checked={supportsTimer}
          onChange={(e) => onSupportsTimerChange(e.target.checked)}
        />
        <span>타이머 지원</span>
      </label>
      <label
        htmlFor={copyPrevCheckId}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap pb-1.5 text-xs font-medium text-[var(--ft-text-secondary)]"
      >
        <input
          id={copyPrevCheckId}
          type="checkbox"
          disabled={disabled}
          checked={copyPreviousEntry}
          onChange={(e) => onCopyPreviousEntryChange(e.target.checked)}
        />
        <span>추가 시 이전 기록 복사</span>
      </label>
    </div>
  )
}

interface CustomFieldSchemaEditorProps {
  idPrefix: string
  heading: string
  fields: DraftField[]
  disabled?: boolean
  reservedKeys?: ReadonlySet<string>
  makeUid: () => string
  onChange: (next: DraftField[]) => void
}

function CustomFieldSchemaEditor({
  idPrefix,
  heading,
  fields,
  disabled = false,
  reservedKeys,
  makeUid,
  onChange,
}: CustomFieldSchemaEditorProps) {
  const updateField = (idx: number, patch: Partial<DraftField>) => {
    onChange(fields.map((f, i) => (i === idx ? { ...f, ...patch } : f)))
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums">
          {heading} ({fields.length})
        </span>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange([...fields, emptyDraftField(makeUid(), fields, reservedKeys)])}
          className={GHOST_ACCENT_BTN_CLASS}
        >
          + 필드 추가
        </button>
      </div>

      {fields.map((field, idx) => {
        const labelInputId = `${idPrefix}-${field.uid}-label`
        const typeSelectId = `${idPrefix}-${field.uid}-type`
        const unitInputId = `${idPrefix}-${field.uid}-unit`
        const optionsInputId = `${idPrefix}-${field.uid}-options`
        const modeSelectId = `${idPrefix}-${field.uid}-mode`
        const requiredCheckId = `${idPrefix}-${field.uid}-required`

        return (
          <div
            key={field.uid}
            className="space-y-2 rounded-xl bg-[var(--ft-bg-subtle)] p-2.5"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={labelInputId}
                  className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                >
                  필드 {idx + 1} 이름
                </label>
                <input
                  id={labelInputId}
                  type="text"
                  required
                  disabled={disabled}
                  value={field.label}
                  onChange={(e) => updateField(idx, { label: e.target.value })}
                  placeholder="예: 수면 장소, 체온"
                  className="mt-1 w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs text-[var(--ft-text-primary)]"
                />
              </div>

              <div>
                <label
                  htmlFor={typeSelectId}
                  className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                >
                  필드 {idx + 1} 타입
                </label>
                <select
                  id={typeSelectId}
                  disabled={disabled}
                  value={field.type}
                  onChange={(e) =>
                    updateField(idx, { type: e.target.value as CustomFieldType })
                  }
                  className="mt-1 w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs text-[var(--ft-text-primary)]"
                >
                  <option value="text">텍스트</option>
                  <option value="number">숫자</option>
                  <option value="select">선택</option>
                  <option value="boolean">예/아니오</option>
                </select>
              </div>
            </div>

            {field.type === 'number' && (
              <div>
                <label
                  htmlFor={unitInputId}
                  className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                >
                  필드 {idx + 1} 단위
                </label>
                <input
                  id={unitInputId}
                  type="text"
                  disabled={disabled}
                  value={field.unit}
                  onChange={(e) => updateField(idx, { unit: e.target.value })}
                  placeholder="예: ℃, ml, 분"
                  className="mt-1 w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs text-[var(--ft-text-primary)]"
                />
              </div>
            )}

            {field.type === 'select' && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={optionsInputId}
                    className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                  >
                    필드 {idx + 1} 선택지 (쉼표 구분)
                  </label>
                  <input
                    id={optionsInputId}
                    type="text"
                    required
                    disabled={disabled}
                    value={field.optionsText}
                    onChange={(e) => updateField(idx, { optionsText: e.target.value })}
                    placeholder="예: 아기침대, 안아서"
                    className="mt-1 w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs text-[var(--ft-text-primary)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={modeSelectId}
                    className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                  >
                    필드 {idx + 1} 표시 방식
                  </label>
                  <select
                    id={modeSelectId}
                    disabled={disabled}
                    value={field.displayMode}
                    onChange={(e) =>
                      updateField(idx, {
                        displayMode: e.target.value === 'dropdown' ? 'dropdown' : 'chip',
                      })
                    }
                    className="mt-1 w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs text-[var(--ft-text-primary)]"
                  >
                    <option value="chip">칩 버튼</option>
                    <option value="dropdown">드롭다운</option>
                  </select>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label
                htmlFor={requiredCheckId}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap ft-text-xs text-[var(--ft-text-secondary)]"
              >
                <input
                  id={requiredCheckId}
                  type="checkbox"
                  disabled={disabled}
                  checked={field.required}
                  onChange={(e) => updateField(idx, { required: e.target.checked })}
                />
                <span>필드 {idx + 1} 필수</span>
              </label>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(fields.filter((_, i) => i !== idx))}
                className={GHOST_DANGER_BTN_CLASS}
              >
                삭제
              </button>
            </div>
          </div>
        )
      })}
    </div>
  )
}

const DEFAULT_WORKOUT_TEMPLATE_FIELDS: WorkoutTemplateFields = {
  sets: false,
  reps: false,
  duration_seconds: false,
  side: false,
  memo: true,
}

function resolveInitialTemplateFields(
  activityType: ActivityTypeItem,
): WorkoutTemplateFields {
  if (activityType.template_fields) {
    return {
      sets: Boolean(activityType.template_fields.sets),
      reps: Boolean(activityType.template_fields.reps),
      duration_seconds: Boolean(activityType.template_fields.duration_seconds),
      side: Boolean(activityType.template_fields.side),
      memo: activityType.template_fields.memo !== false,
    }
  }
  return { ...DEFAULT_WORKOUT_TEMPLATE_FIELDS }
}

function getWorkoutTemplateReservedKeys(
  isWorkout: boolean,
  isBuiltIn: boolean,
  templateFields: WorkoutTemplateFields,
): ReadonlySet<string> | undefined {
  if (!isWorkout || isBuiltIn) return undefined
  const keys = new Set<string>()
  if (templateFields.sets) keys.add('sets')
  if (templateFields.reps) keys.add('reps')
  if (templateFields.duration_seconds) keys.add('duration_seconds')
  if (templateFields.side) keys.add('side')
  return keys.size > 0 ? keys : undefined
}

interface WorkoutTemplateOptionsProps {
  idPrefix: string
  templateFields: WorkoutTemplateFields
  standalone: boolean
  disabled?: boolean
  onTemplateFieldsChange: (next: WorkoutTemplateFields) => void
  onStandaloneChange: (checked: boolean) => void
}

const WORKOUT_TEMPLATE_FIELD_OPTIONS: ReadonlyArray<{
  key: keyof WorkoutTemplateFields
  label: string
}> = [
  { key: 'sets', label: '세트(중량/횟수)' },
  { key: 'reps', label: '횟수' },
  { key: 'duration_seconds', label: '시간(초)' },
  { key: 'side', label: '좌/우 방향' },
  { key: 'memo', label: '메모' },
]

function WorkoutTemplateOptions({
  idPrefix,
  templateFields,
  standalone,
  disabled = false,
  onTemplateFieldsChange,
  onStandaloneChange,
}: WorkoutTemplateOptionsProps) {
  const standaloneId = `${idPrefix}-standalone`

  return (
    <div className="space-y-2 rounded-xl bg-[var(--ft-bg-subtle)] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--ft-text-secondary)]">
          기본 입력 템플릿
        </span>
        <label
          htmlFor={standaloneId}
          className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[var(--ft-text-secondary)]"
        >
          <input
            id={standaloneId}
            type="checkbox"
            disabled={disabled}
            checked={standalone}
            onChange={(e) => onStandaloneChange(e.target.checked)}
          />
          <span>바로 기록 노출</span>
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {WORKOUT_TEMPLATE_FIELD_OPTIONS.map((opt) => {
          const inputId = `${idPrefix}-tpl-${opt.key}`
          return (
            <label
              key={opt.key}
              htmlFor={inputId}
              className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[var(--ft-text-secondary)]"
            >
              <input
                id={inputId}
                type="checkbox"
                disabled={disabled}
                checked={templateFields[opt.key]}
                onChange={(e) =>
                  onTemplateFieldsChange({ ...templateFields, [opt.key]: e.target.checked })
                }
              />
              <span>{opt.label}</span>
            </label>
          )
        })}
      </div>
    </div>
  )
}

interface MuscleGroupSelectProps {
  id: string
  muscleGroups: WorkoutMuscleGroup[]
  value: number | null
  disabled: boolean
  onChange: (value: number | null) => void
}

function MuscleGroupSelect({
  id,
  muscleGroups,
  value,
  disabled,
  onChange,
}: MuscleGroupSelectProps) {
  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-[var(--ft-text-secondary)]"
      >
        운동 부위
      </label>
      <select
        id={id}
        disabled={disabled}
        value={value === null ? '' : String(value)}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
        className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs text-[var(--ft-text-primary)]"
      >
        <option value="">미지정</option>
        {muscleGroups.map((g) => (
          <option key={g.id} value={g.id}>
            {g.name}
          </option>
        ))}
      </select>
    </div>
  )
}

interface CoreFieldOptionsEditorProps {
  field: CatalogFieldDescriptor
  activityType: ActivityTypeItem
  canManage: boolean
  disabled: boolean
  store: TrackerLiveStore
}

function CoreFieldOptionsEditor({
  field,
  activityType,
  canManage,
  disabled,
  store,
}: CoreFieldOptionsEditorProps) {
  const draftInputId = useId()
  const [adding, setAdding] = useState(false)
  const [draftOption, setDraftOption] = useState('')
  const [saving, setSaving] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const itemLabel = field.optionItemLabel ?? field.label
  const hasOverride = Boolean(
    activityType.core_field_options && field.key in activityType.core_field_options,
  )
  const currentOptions = hasOverride
    ? (activityType.core_field_options?.[field.key] ?? [])
    : (field.options ?? [])
  const isDisabled = disabled || saving

  const persistOptions = async (nextMap: Record<string, string[]> | null): Promise<boolean> => {
    setLocalError(null)
    setSaving(true)
    try {
      const err = await store.updateActivityType(activityType.id, {
        core_field_options: nextMap,
      })
      if (err) {
        setLocalError(err)
        return false
      }
      return true
    } finally {
      setSaving(false)
    }
  }

  const handleAdd = async () => {
    const trimmed = draftOption.trim()
    if (!trimmed) {
      setLocalError(`${itemLabel} 이름을 입력해 주세요.`)
      return
    }
    if (currentOptions.includes(trimmed)) {
      setLocalError(`이미 있는 ${itemLabel}입니다.`)
      return
    }
    const ok = await persistOptions({
      ...(activityType.core_field_options ?? {}),
      [field.key]: [...currentOptions, trimmed],
    })
    if (ok) {
      setDraftOption('')
      setAdding(false)
    }
  }

  const handleDelete = async (opt: string) => {
    await persistOptions({
      ...(activityType.core_field_options ?? {}),
      [field.key]: currentOptions.filter((o) => o !== opt),
    })
  }

  const handleRestoreDefaults = async () => {
    const rest = { ...(activityType.core_field_options ?? {}) }
    delete rest[field.key]
    await persistOptions(Object.keys(rest).length > 0 ? rest : null)
  }

  return (
    <div className="mt-2 space-y-2 border-t border-[var(--ft-border)] pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {currentOptions.length > 0 ? (
            currentOptions.map((opt) => (
              <span
                key={opt}
                className={EDITABLE_CHIP_WRAPPER_CLASS}
              >
                <span>{opt}</span>
                {canManage && (
                  <button
                    type="button"
                    aria-label={`${opt} 삭제`}
                    disabled={isDisabled}
                    onClick={() => void handleDelete(opt)}
                    className={EDITABLE_CHIP_DELETE_BTN_CLASS}
                  >
                    ×
                  </button>
                )}
              </span>
            ))
          ) : (
            <span className="text-xs text-[var(--ft-text-muted)]">
              등록된 {itemLabel}이(가) 없습니다.
            </span>
          )}
        </div>

        {canManage && (
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            {!adding && (
              <button
                type="button"
                disabled={isDisabled}
                onClick={() => {
                  setLocalError(null)
                  setAdding(true)
                }}
                className={GHOST_ACCENT_BTN_CLASS}
              >
                + {itemLabel} 추가
              </button>
            )}
            <button
              type="button"
              disabled={isDisabled || !hasOverride}
              onClick={() => void handleRestoreDefaults()}
              className={GHOST_BTN_CLASS}
            >
              기본 {itemLabel} 복원
            </button>
          </div>
        )}
      </div>

      {canManage && adding && (
        <div className="flex flex-wrap items-center gap-1.5">
          <label htmlFor={draftInputId} className="sr-only">
            새 {itemLabel} 이름
          </label>
          <input
            id={draftInputId}
            type="text"
            value={draftOption}
            disabled={isDisabled}
            placeholder={field.optionPlaceholder ?? `새 ${itemLabel} 이름`}
            onChange={(e) => {
              setDraftOption(e.target.value)
              if (localError) setLocalError(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
                void handleAdd()
              } else if (e.key === 'Escape') {
                e.preventDefault()
                setAdding(false)
                setDraftOption('')
                setLocalError(null)
              }
            }}
            className="min-w-0 flex-1 basis-36 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs text-[var(--ft-text-primary)]"
          />
          <button
            type="button"
            disabled={isDisabled}
            onClick={() => void handleAdd()}
            className={PRIMARY_COMPACT_BTN_CLASS}
          >
            추가
          </button>
          <button
            type="button"
            disabled={isDisabled}
            onClick={() => {
              setAdding(false)
              setDraftOption('')
              setLocalError(null)
            }}
            className={GHOST_BTN_CLASS}
          >
            취소
          </button>
        </div>
      )}

      {localError && (
        <p role="alert" className="text-xs font-medium text-[var(--ft-danger-text)]">
          {localError}
        </p>
      )}
    </div>
  )
}

interface ActivityAccordionItemProps {
  activityType: ActivityTypeItem
  isWorkout: boolean
  muscleGroups: WorkoutMuscleGroup[]
  canManage: boolean
  store: TrackerLiveStore
  bulkSaving: boolean
  makeUid: () => string
  onError: (msg: string | null) => void
}

function ActivityAccordionItem({
  activityType,
  isWorkout,
  muscleGroups,
  canManage,
  store,
  bulkSaving,
  makeUid,
  onError,
}: ActivityAccordionItemProps) {
  const isBuiltIn = activityType.source_type === 'built-in'
  const currentlyActive = activityType.is_active !== false
  const effectiveColor = resolveActivityTypeColor(activityType)
  const assignedMuscleGroup =
    isWorkout && activityType.muscle_group_id
      ? muscleGroups.find((g) => g.id === activityType.muscle_group_id) ?? null
      : null
  const formResetKey = JSON.stringify([
    activityType.name,
    activityType.supports_timer,
    Boolean(activityType.copy_previous_entry),
    Boolean(activityType.standalone),
    activityType.template_fields ?? null,
    activityType.color ?? null,
    activityType.subtype_colors ?? null,
    activityType.muscle_group_id ?? null,
    activityType.field_schema ?? null,
  ])

  return (
    <details
      className={`group overflow-hidden rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] ${
        currentlyActive ? '' : 'opacity-70'
      }`}
    >
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-xs font-semibold text-[var(--ft-text-primary)] [&::-webkit-details-marker]:hidden">
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="h-3.5 w-3.5 shrink-0 text-[var(--ft-text-muted)] transition-transform group-open:rotate-90 motion-reduce:transition-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M6 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span
          aria-hidden="true"
          data-activity-color={effectiveColor}
          className="inline-block h-3 w-3 shrink-0 rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)]"
        />
        <span className="min-w-0 truncate">{activityType.name}</span>
        <span className={`${STATUS_BADGE_BASE_CLASS} ${STATUS_BADGE_TONE_CLASSES.neutral}`}>
          {isBuiltIn ? '기본' : '커스텀'}
        </span>
        {assignedMuscleGroup && (
          <span className={`${STATUS_BADGE_BASE_CLASS} ${MUTED_BADGE_TONE_CLASS}`}>
            {assignedMuscleGroup.name}
          </span>
        )}
        {!currentlyActive && (
          <span className={`${STATUS_BADGE_BASE_CLASS} ${STATUS_BADGE_TONE_CLASSES.warn}`}>
            숨김
          </span>
        )}
        <span className="ml-auto shrink-0 whitespace-nowrap ft-text-xs font-normal text-[var(--ft-text-muted)]">
          {ACTIVITY_COLOR_LABELS[effectiveColor]}
        </span>
      </summary>

      <ActivityAccordionForm
        key={formResetKey}
        activityType={activityType}
        isWorkout={isWorkout}
        muscleGroups={muscleGroups}
        canManage={canManage}
        store={store}
        bulkSaving={bulkSaving}
        makeUid={makeUid}
        onError={onError}
      />
    </details>
  )
}

function ActivityAccordionForm({
  activityType,
  isWorkout,
  muscleGroups,
  canManage,
  store,
  bulkSaving,
  makeUid,
  onError,
}: ActivityAccordionItemProps) {
  const itemPrefix = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)

  const isBuiltIn = activityType.source_type === 'built-in'
  const currentlyActive = activityType.is_active !== false
  const effectiveColor = resolveActivityTypeColor(activityType)
  const defaultColor = isBuiltIn ? getBuiltInDefaultColor(activityType.code) : null
  const initialSelectedRepColor =
    isBuiltIn && defaultColor !== null && effectiveColor === defaultColor
      ? null
      : isActivityColorKey(activityType.color)
        ? activityType.color
        : null

  const [name, setName] = useState(activityType.name)
  const [supportsTimer, setSupportsTimer] = useState(activityType.supports_timer)
  const [copyPreviousEntry, setCopyPreviousEntry] = useState(
    Boolean(activityType.copy_previous_entry),
  )
  const [standalone, setStandalone] = useState(Boolean(activityType.standalone))
  const [templateFields, setTemplateFields] = useState<WorkoutTemplateFields>(() =>
    resolveInitialTemplateFields(activityType),
  )
  const [muscleGroupId, setMuscleGroupId] = useState<number | null>(
    activityType.muscle_group_id ?? null,
  )
  const [repColor, setRepColor] = useState<ActivityColorKey | null>(initialSelectedRepColor)
  const [subtypeColors, setSubtypeColors] = useState<Record<string, ActivityColorKey | null>>(() => {
    const initial: Record<string, ActivityColorKey | null> = {}
    if (activityType.subtype_colors) {
      for (const [k, v] of Object.entries(activityType.subtype_colors)) {
        initial[k] = isActivityColorKey(v) ? v : null
      }
    }
    return initial
  })
  const [fields, setFields] = useState<DraftField[]>(() =>
    toDraftFields(activityType.field_schema, makeUid),
  )
  const [saving, setSaving] = useState(false)

  const coreFields = isBuiltIn ? getBuiltInCoreFields(activityType.code) : []
  const coreKeySet = new Set(coreFields.map((f) => f.key))
  const customReservedKeys = getWorkoutTemplateReservedKeys(isWorkout, isBuiltIn, templateFields)
  const subtypeOptions = isBuiltIn ? getSubtypeColorOptions(activityType.code) : []
  const isBusy = bulkSaving || saving || !canManage

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    onError(null)
    setSaving(true)
    try {
      const payload: Parameters<TrackerLiveStore['updateActivityType']>[1] = {
        name: name.trim(),
        supports_timer: supportsTimer,
        copy_previous_entry: copyPreviousEntry,
        color: repColor,
        field_schema: toFieldSchemaPayload(fields),
      }
      if (isWorkout && !isBuiltIn) {
        payload.standalone = standalone
        payload.template_fields = templateFields
        payload.muscle_group_id = muscleGroupId
      }
      if (isBuiltIn && subtypeOptions.length > 0) {
        const cleanedSubtypes: Record<string, string | null> = {}
        for (const sub of subtypeOptions) {
          cleanedSubtypes[sub.key] = subtypeColors[sub.key] ?? null
        }
        payload.subtype_colors = cleanedSubtypes
      }
      const err = await store.updateActivityType(activityType.id, payload)
      if (err) {
        onError(err)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async () => {
    onError(null)
    setSaving(true)
    try {
      const err = await store.updateActivityType(activityType.id, {
        is_active: !currentlyActive,
      })
      if (err) {
        onError(err)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      ref={formRef}
      onSubmit={(e) => void handleSave(e)}
      className="space-y-3 border-t border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-3"
    >
      <ActivityBasicFields
        idPrefix={itemPrefix}
        nameLabel="활동 이름"
        name={name}
        supportsTimer={supportsTimer}
        copyPreviousEntry={copyPreviousEntry}
        disabled={isBusy}
        onNameChange={setName}
        onSupportsTimerChange={setSupportsTimer}
        onCopyPreviousEntryChange={setCopyPreviousEntry}
      />

      {isWorkout && !isBuiltIn && (
        <>
          <MuscleGroupSelect
            id={`${itemPrefix}-muscle-group`}
            muscleGroups={muscleGroups}
            value={muscleGroupId}
            disabled={isBusy}
            onChange={setMuscleGroupId}
          />
          <WorkoutTemplateOptions
            idPrefix={itemPrefix}
            templateFields={templateFields}
            standalone={standalone}
            disabled={isBusy}
            onTemplateFieldsChange={setTemplateFields}
            onStandaloneChange={setStandalone}
          />
        </>
      )}

      <ColorSwatchPicker
        legend="대표 색상"
        resetLabel={isBuiltIn ? '기본값' : '자동'}
        value={repColor}
        disabled={isBusy}
        ringOffsetClass="peer-checked:ring-offset-[var(--ft-bg-surface)]"
        onChange={setRepColor}
      />

      {subtypeOptions.map((sub) => (
        <div key={sub.key} className="border-t border-[var(--ft-border)] pt-3">
          <ColorSwatchPicker
            legend={sub.label}
            resetLabel={sub.resetLabel}
            value={subtypeColors[sub.key] ?? null}
            disabled={isBusy}
            ringOffsetClass="peer-checked:ring-offset-[var(--ft-bg-surface)]"
            onChange={(next) =>
              setSubtypeColors((prev) => ({ ...prev, [sub.key]: next }))
            }
          />
        </div>
      ))}

      {isBuiltIn && coreFields.length > 0 && (
        <div className="space-y-1.5 border-t border-[var(--ft-border)] pt-3">
          <span className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
            핵심 기본 필드
          </span>
          <ul className="space-y-1.5">
            {coreFields.map((core) => (
              <li
                key={core.key}
                className="rounded-xl bg-[var(--ft-bg-subtle)] px-2.5 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate font-medium text-[var(--ft-text-primary)]">
                    {core.label}
                  </span>
                  <span className={`${STATUS_BADGE_BASE_CLASS} ${MUTED_BADGE_TONE_CLASS}`}>
                    {core.allowOptionOverride ? '기본 필드 · 옵션 편집' : '기본 필드 · 보호됨'}
                  </span>
                </div>
                {core.allowOptionOverride && (
                  <CoreFieldOptionsEditor
                    field={core}
                    activityType={activityType}
                    canManage={canManage}
                    disabled={isBusy}
                    store={store}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="border-t border-[var(--ft-border)] pt-3">
        <CustomFieldSchemaEditor
          idPrefix={`${itemPrefix}-fields`}
          heading={isBuiltIn ? '추가 커스텀 필드' : '입력 필드'}
          fields={fields}
          disabled={isBusy}
          reservedKeys={isBuiltIn ? coreKeySet : customReservedKeys}
          makeUid={makeUid}
          onChange={setFields}
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--ft-border)] pt-3">
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleToggleActive()}
          className={TONAL_BTN_CLASS}
        >
          {currentlyActive ? '숨기기' : '다시 표시'}
        </button>
        <button
          type="submit"
          disabled={isBusy}
          className={PRIMARY_COMPACT_BTN_CLASS}
        >
          {saving ? '저장 중…' : '저장'}
        </button>
      </div>
    </form>
  )
}

interface ActivityManagementSectionProps {
  store: TrackerLiveStore
  onError: (msg: string | null) => void
}

export function ActivityManagementSection({
  store,
  onError,
}: ActivityManagementSectionProps) {
  const idPrefix = useId()
  const headingId = `${idPrefix}-heading`
  const nextUidRef = useRef(0)
  const makeUid = () => `${idPrefix}-uid-${nextUidRef.current++}`
  const createFormRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(createFormRef)

  const { allActivityTypes, activeTracker, muscleGroups } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
  )
  const isWorkout = activeTracker?.category === 'workout'
  const canManage =
    activeTracker?.my_role === 'Owner' || activeTracker?.my_role === 'Editor'
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newSupportsTimer, setNewSupportsTimer] = useState(false)
  const [newCopyPrevious, setNewCopyPrevious] = useState(isWorkout)
  const [newStandalone, setNewStandalone] = useState(false)
  const [newTemplateFields, setNewTemplateFields] = useState<WorkoutTemplateFields>({
    ...DEFAULT_WORKOUT_TEMPLATE_FIELDS,
  })
  const [newMuscleGroupId, setNewMuscleGroupId] = useState<number | null>(null)
  const [newColor, setNewColor] = useState<ActivityColorKey | null>(null)
  const [newFields, setNewFields] = useState<DraftField[]>([])
  const [creating, setCreating] = useState(false)
  const [bulkSaving, setBulkSaving] = useState(false)
  const [muscleGroupFilter, setMuscleGroupFilter] = useState<MuscleGroupFilterValue>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const searchInputId = `${idPrefix}-search`

  const builtInTypes = allActivityTypes.filter((t) => t.source_type === 'built-in')
  const validGroupIds = new Set(muscleGroups.map((g) => g.id))
  const effectiveMuscleGroupFilter = isWorkout
    ? normalizeMuscleGroupFilter(muscleGroupFilter, muscleGroups, allActivityTypes)
    : 'all'
  if (isWorkout && effectiveMuscleGroupFilter !== muscleGroupFilter) {
    setMuscleGroupFilter(effectiveMuscleGroupFilter)
  }
  if (isWorkout && newMuscleGroupId !== null && !validGroupIds.has(newMuscleGroupId)) {
    setNewMuscleGroupId(null)
  }
  const visibleActivityTypes = isWorkout
    ? allActivityTypes.filter(
        (t) =>
          matchesMuscleGroupFilter(t, effectiveMuscleGroupFilter, validGroupIds) &&
          matchesActivityNameSearch(t, searchQuery),
      )
    : allActivityTypes
  const hasActiveFilter =
    isWorkout && (effectiveMuscleGroupFilter !== 'all' || searchQuery.trim().length > 0)

  const handleResetFilters = () => {
    setMuscleGroupFilter('all')
    setSearchQuery('')
  }

  const resetCreateForm = () => {
    setNewName('')
    setNewSupportsTimer(false)
    setNewCopyPrevious(isWorkout)
    setNewStandalone(false)
    setNewTemplateFields({ ...DEFAULT_WORKOUT_TEMPLATE_FIELDS })
    setNewMuscleGroupId(null)
    setNewColor(null)
    setNewFields([])
    setCreateOpen(false)
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    onError(null)
    setCreating(true)
    try {
      const err = await store.createActivityType({
        name: newName.trim(),
        supports_timer: newSupportsTimer,
        copy_previous_entry: newCopyPrevious,
        ...(isWorkout
          ? {
              standalone: newStandalone,
              template_fields: newTemplateFields,
              muscle_group_id: newMuscleGroupId,
            }
          : {}),
        color: newColor,
        field_schema: toFieldSchemaPayload(newFields),
      })
      if (err) {
        onError(err)
        return
      }
      resetCreateForm()
    } finally {
      setCreating(false)
    }
  }

  const applyColorUpdates = async (
    updates: Array<{ activityTypeId: number; payload: ActivityColorUpdatePayload }>,
  ) => {
    onError(null)
    setBulkSaving(true)
    try {
      const err = await store.updateActivityColors(updates)
      if (err) {
        onError(err)
      }
    } finally {
      setBulkSaving(false)
    }
  }

  const handleApplyRecommended = () => {
    const presets = getBuiltInRecommendedColorPresets()
    void applyColorUpdates(
      builtInTypes
        .filter((t) => t.code in presets)
        .map((t) => ({ activityTypeId: t.id, payload: presets[t.code] })),
    )
  }

  const handleResetAllColors = () => {
    const customized = builtInTypes.filter((t) => {
      const defaultColor = getBuiltInDefaultColor(t.code)
      const hasCustomRep = defaultColor !== null && resolveActivityTypeColor(t) !== defaultColor
      const hasCustomSubtypes = Boolean(t.subtype_colors && Object.keys(t.subtype_colors).length > 0)
      return hasCustomRep || hasCustomSubtypes
    })
    const targets = customized.length > 0 ? customized : builtInTypes
    void applyColorUpdates(
      targets.map((t) => ({ activityTypeId: t.id, payload: { color: null, subtype_colors: null } })),
    )
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          <h3 id={headingId} className="text-sm font-semibold text-[var(--ft-text-primary)]">
            활동 유형 관리
          </h3>
          <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
            기본 활동과 커스텀 활동의 이름, 타이머, 이전 기록 복사, 색상, 입력 필드를 한 곳에서 관리할 수 있습니다.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1">
          <button
            type="button"
            aria-expanded={createOpen}
            onClick={() => {
              if (createOpen) {
                resetCreateForm()
                return
              }
              setNewMuscleGroupId(
                isWorkout && typeof effectiveMuscleGroupFilter === 'number'
                  ? effectiveMuscleGroupFilter
                  : null,
              )
              setCreateOpen(true)
            }}
            className={PRIMARY_COMPACT_BTN_CLASS}
          >
            + 새 활동 추가
          </button>
          {builtInTypes.length > 0 && (
            <>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={handleApplyRecommended}
                className={GHOST_BTN_CLASS}
              >
                추천 색상
              </button>
              <button
                type="button"
                disabled={bulkSaving}
                onClick={handleResetAllColors}
                className={GHOST_BTN_CLASS}
              >
                색상 초기화
              </button>
            </>
          )}
        </div>
      </div>

      {createOpen && (
        <form
          ref={createFormRef}
          onSubmit={(e) => void handleCreate(e)}
          className="space-y-3 rounded-xl bg-[var(--ft-bg-subtle)] p-3"
        >
          <ActivityBasicFields
            idPrefix={`${idPrefix}-new`}
            nameLabel="활동 유형 이름"
            namePlaceholder={isWorkout ? '예: 푸시업, 스쿼트' : '예: 체온 측정, 터미타임'}
            name={newName}
            supportsTimer={newSupportsTimer}
            copyPreviousEntry={newCopyPrevious}
            disabled={creating}
            onNameChange={setNewName}
            onSupportsTimerChange={setNewSupportsTimer}
            onCopyPreviousEntryChange={setNewCopyPrevious}
          />

          {isWorkout && (
            <>
              <MuscleGroupSelect
                id={`${idPrefix}-new-muscle-group`}
                muscleGroups={muscleGroups}
                value={newMuscleGroupId}
                disabled={creating}
                onChange={setNewMuscleGroupId}
              />
              <WorkoutTemplateOptions
                idPrefix={`${idPrefix}-new`}
                templateFields={newTemplateFields}
                standalone={newStandalone}
                disabled={creating}
                onTemplateFieldsChange={setNewTemplateFields}
                onStandaloneChange={setNewStandalone}
              />
            </>
          )}

          <ColorSwatchPicker
            legend="대표 색상"
            resetLabel="자동"
            value={newColor}
            disabled={creating}
            onChange={setNewColor}
          />

          <CustomFieldSchemaEditor
            idPrefix={`${idPrefix}-create-fields`}
            heading={isWorkout ? '추가 커스텀 필드' : '입력 필드'}
            fields={newFields}
            disabled={creating}
            reservedKeys={getWorkoutTemplateReservedKeys(isWorkout, false, newTemplateFields)}
            makeUid={makeUid}
            onChange={setNewFields}
          />

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={creating}
              onClick={resetCreateForm}
              className={GHOST_BTN_CLASS}
            >
              취소
            </button>
            <button
              type="submit"
              disabled={creating}
              className={PRIMARY_COMPACT_BTN_CLASS}
            >
              {creating ? '저장 중…' : '활동 추가'}
            </button>
          </div>
        </form>
      )}

      {isWorkout && (
        <div className="space-y-2">
          <MuscleGroupFilterBar
            muscleGroups={muscleGroups}
            items={allActivityTypes}
            value={effectiveMuscleGroupFilter}
            onChange={setMuscleGroupFilter}
          />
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
              className="w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs text-[var(--ft-text-primary)] placeholder:text-[var(--ft-text-muted)]"
            />
          </div>
        </div>
      )}

      {hasActiveFilter && visibleActivityTypes.length === 0 ? (
        <div className="space-y-2 rounded-xl bg-[var(--ft-bg-subtle)] px-4 py-6 text-center">
          <p className="text-xs text-[var(--ft-text-muted)]">
            조건에 맞는 활동 유형이 없습니다.
          </p>
          <button
            type="button"
            onClick={handleResetFilters}
            className={GHOST_ACCENT_BTN_CLASS}
          >
            필터 초기화
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {visibleActivityTypes.map((activityType) => (
            <ActivityAccordionItem
              key={activityType.id}
              activityType={activityType}
              isWorkout={isWorkout}
              muscleGroups={muscleGroups}
              canManage={canManage}
              store={store}
              bulkSaving={bulkSaving}
              makeUid={makeUid}
              onError={onError}
            />
          ))}
        </div>
      )}
    </section>
  )
}
