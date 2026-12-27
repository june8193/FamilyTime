import { useId, useMemo, useReducer, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import type { RoutineRulePayload } from '../transport/trackerTransport'
import type {
  ActivityDetailFilters,
  ActivityTypeItem,
  EntryFieldPresetItem,
  RoutineRuleAnchor,
  RoutineRuleItem,
  RoutineRuleTargetUnit,
  RoutineRuleType,
} from '../types/tracker'
import {
  getActivitySelectFilterFields,
  getActivityTextFilterFields,
  type SelectFilterField,
  type TextFilterField,
} from '../utils/activityCatalog'
import {
  CONSECUTIVE_DAYS_MAX,
  CONSECUTIVE_DAYS_MIN,
  EXPIRATION_PRESET_OPTIONS,
  compileRoutineRuleDraft,
  computeExpirationPresetIso,
  createRoutineRuleDraft,
  formatExpirationLabel,
  parseLocalDateTimeInputToIso,
  projectRoutineRulePreview,
  routineRuleDraftReducer,
  toOptionalLocalDateTimeInputValue,
  type ExpirationPreset,
} from '../utils/routineRules'
import { BottomSheetDialog } from './NativeDialog'
import { RoutineGuideCard } from './RoutineGuideCard'

interface RoutineRuleModalProps {
  open: boolean
  initialRule: RoutineRuleItem | null
  activityTypes: readonly ActivityTypeItem[]
  presets?: readonly EntryFieldPresetItem[]
  defaultRuleType?: RoutineRuleType
  requireExpiration?: boolean
  onClose: () => void
  onSave: (payload: RoutineRulePayload, editingRuleId: number | null) => Promise<string | null>
}

interface ActivityCheckboxGroupProps {
  legend: string
  activityTypes: readonly ActivityTypeItem[]
  selectedIds: readonly number[]
  onToggle: (id: number) => void
}

function ActivityCheckboxGroup({
  legend,
  activityTypes,
  selectedIds,
  onToggle,
}: ActivityCheckboxGroupProps) {
  return (
    <fieldset className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
      <legend className="px-1 text-xs font-semibold text-[var(--ft-text-secondary)]">{legend}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {activityTypes.map((at) => {
          const checked = selectedIds.includes(at.id)
          return (
            <label
              key={at.id}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                checked
                  ? 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                  : 'border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] text-[var(--ft-text-secondary)]'
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggle(at.id)}
                className="accent-[var(--ft-accent)]"
              />
              <span>{at.name}</span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

const CHIP_BASE_CLASS = 'rounded-full border px-2.5 py-0.5 text-xs font-medium transition'
const CHIP_ACTIVE_CLASS = 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
const CHIP_INACTIVE_CLASS = 'border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] text-[var(--ft-text-secondary)]'

function FilterChipButton({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`${CHIP_BASE_CLASS} ${active ? CHIP_ACTIVE_CLASS : CHIP_INACTIVE_CLASS}`}
    >
      {label}
    </button>
  )
}

interface FilterGroupItem {
  activityType: ActivityTypeItem
  selectFields: SelectFilterField[]
  textFields: TextFilterField[]
}

function buildFilterGroups(
  selectedIds: readonly number[],
  activeById: ReadonlyMap<number, ActivityTypeItem>,
): FilterGroupItem[] {
  return selectedIds
    .map((id) => {
      const activityType = activeById.get(id)
      if (!activityType) return null
      const selectFields = getActivitySelectFilterFields(activityType)
      const textFields = getActivityTextFilterFields(activityType)
      return selectFields.length > 0 || textFields.length > 0
        ? { activityType, selectFields, textFields }
        : null
    })
    .filter((item): item is FilterGroupItem => item !== null)
}

interface TextFilterControlProps {
  activityType: ActivityTypeItem
  field: TextFilterField
  selectedValues: readonly string[]
  presetSuggestions: readonly string[]
  groupLabel: string
  onChangeValues: (values: string[]) => void
}

function TextFilterControl({
  activityType,
  field,
  selectedValues,
  presetSuggestions,
  groupLabel,
  onChangeValues,
}: TextFilterControlProps) {
  const inputId = useId()
  const [inputText, setInputText] = useState(() => selectedValues.join(', '))
  const normalizedSelected = useMemo(
    () => new Set(selectedValues.map((v) => v.trim().toLowerCase())),
    [selectedValues],
  )

  const handleInputChange = (raw: string) => {
    setInputText(raw)
    onChangeValues(raw.split(','))
  }

  const handleTogglePreset = (presetValue: string) => {
    const normalizedPreset = presetValue.trim().toLowerCase()
    const exists = normalizedSelected.has(normalizedPreset)
    const nextValues = exists
      ? selectedValues.filter((v) => v.trim().toLowerCase() !== normalizedPreset)
      : [...selectedValues, presetValue]
    setInputText(nextValues.join(', '))
    onChangeValues(nextValues)
  }

  return (
    <div role="group" aria-label={groupLabel} className="space-y-1.5">
      <label htmlFor={inputId} className="block ft-text-xs font-medium text-[var(--ft-text-muted)]">
        {activityType.name} · {field.label}
      </label>
      <input
        id={inputId}
        type="text"
        maxLength={field.maxLength ?? undefined}
        value={inputText}
        onChange={(e) => handleInputChange(e.target.value)}
        placeholder={field.placeholder ? `${field.placeholder} (쉼표로 여러 개 구분)` : '예: 푸시업 (쉼표로 여러 개 구분)'}
        className="w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)]"
      />
      {presetSuggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {presetSuggestions.map((presetValue) => {
            const active = normalizedSelected.has(presetValue.trim().toLowerCase())
            return (
              <FilterChipButton
                key={presetValue}
                label={presetValue}
                active={active}
                onClick={() => handleTogglePreset(presetValue)}
              />
            )
          })}
        </div>
      )}
    </div>
  )
}

interface DetailFilterGroupsProps {
  title: string
  groups: readonly FilterGroupItem[]
  filters: ActivityDetailFilters
  presetsByActivityAndField: ReadonlyMap<string, readonly string[]>
  groupLabelPrefix?: string
  onToggleFilter: (
    activityTypeId: number,
    fieldKey: string,
    option: string | null,
    allOptions: readonly string[],
  ) => void
  onChangeTextFilter: (activityTypeId: number, fieldKey: string, values: string[]) => void
}

function DetailFilterGroups({
  title,
  groups,
  filters,
  presetsByActivityAndField,
  groupLabelPrefix = '',
  onToggleFilter,
  onChangeTextFilter,
}: DetailFilterGroupsProps) {
  if (groups.length === 0) return null
  return (
    <div className="space-y-2 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
      <p className="text-xs font-semibold text-[var(--ft-text-secondary)]">{title}</p>
      {groups.map(({ activityType: at, selectFields, textFields }) => (
        <div key={at.id} className="space-y-2">
          {selectFields.map((field) => {
            const selectedValues = filters[String(at.id)]?.[field.key] ?? []
            const isAll = selectedValues.length === 0
            const baseName = at.source_type === 'built-in' ? at.name : `${at.name} · ${field.label}`
            const groupLabel = `${groupLabelPrefix}${baseName} 세부 필터`
            return (
              <div key={`${at.id}-${field.key}`} role="group" aria-label={groupLabel} className="space-y-1">
                <span className="block ft-text-xs font-medium text-[var(--ft-text-muted)]">{baseName}</span>
                <div className="flex flex-wrap gap-1.5">
                  <FilterChipButton
                    label="전체"
                    active={isAll}
                    onClick={() => onToggleFilter(at.id, field.key, null, field.options)}
                  />
                  {field.options.map((opt) => (
                    <FilterChipButton
                      key={opt}
                      label={opt}
                      active={selectedValues.includes(opt)}
                      onClick={() => onToggleFilter(at.id, field.key, opt, field.options)}
                    />
                  ))}
                </div>
              </div>
            )
          })}
          {textFields.map((field) => {
            const selectedValues = filters[String(at.id)]?.[field.key] ?? []
            const groupLabel = `${groupLabelPrefix}${at.name} · ${field.label} 세부 필터`
            const presetSuggestions = presetsByActivityAndField.get(`${at.id}:${field.key}`) ?? []
            return (
              <TextFilterControl
                key={`${at.id}-${field.key}`}
                activityType={at}
                field={field}
                selectedValues={selectedValues}
                presetSuggestions={presetSuggestions}
                groupLabel={groupLabel}
                onChangeValues={(values) => onChangeTextFilter(at.id, field.key, values)}
              />
            )
          })}
        </div>
      ))}
    </div>
  )
}

interface ActiveWindowSectionProps {
  titleId: string
  enabled: boolean
  activeStart: string
  activeEnd: string
  onToggleEnabled: (enabled: boolean) => void
  onStartChange: (value: string) => void
  onEndChange: (value: string) => void
}

function ActiveWindowSection({
  titleId,
  enabled,
  activeStart,
  activeEnd,
  onToggleEnabled,
  onStartChange,
  onEndChange,
}: ActiveWindowSectionProps) {
  return (
    <div className="space-y-2 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ft-text-secondary)]">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => onToggleEnabled(e.target.checked)}
          className="accent-[var(--ft-accent)]"
        />
        <span>특정 시간대만 적용</span>
      </label>
      {enabled && (
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor={`${titleId}-active-start`} className="block ft-text-xs text-[var(--ft-text-muted)]">
              적용 시작
            </label>
            <input
              id={`${titleId}-active-start`}
              type="time"
              value={activeStart}
              onChange={(e) => onStartChange(e.target.value)}
              className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor={`${titleId}-active-end`} className="block ft-text-xs text-[var(--ft-text-muted)]">
              적용 종료
            </label>
            <input
              id={`${titleId}-active-end`}
              type="time"
              value={activeEnd}
              onChange={(e) => onEndChange(e.target.value)}
              className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
            />
          </div>
        </div>
      )}
    </div>
  )
}

interface DurationFieldGroupProps {
  legend: string
  hoursId: string
  minutesId: string
  hoursValue: string
  minutesValue: string
  onHoursChange: (value: string) => void
  onMinutesChange: (value: string) => void
}

function DurationFieldGroup({
  legend,
  hoursId,
  minutesId,
  hoursValue,
  minutesValue,
  onHoursChange,
  onMinutesChange,
}: DurationFieldGroupProps) {
  return (
    <fieldset className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
      <legend className="px-1 text-xs font-semibold text-[var(--ft-text-secondary)]">{legend}</legend>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <input
            id={hoursId}
            type="number"
            inputMode="numeric"
            min={0}
            max={48}
            step={1}
            value={hoursValue}
            onChange={(e) => onHoursChange(e.target.value)}
            className="w-16 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
          />
          <label htmlFor={hoursId} className="shrink-0 whitespace-nowrap text-xs text-[var(--ft-text-secondary)]">
            시간
          </label>
        </div>
        <div className="flex items-center gap-1.5">
          <input
            id={minutesId}
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            step={1}
            value={minutesValue}
            onChange={(e) => onMinutesChange(e.target.value)}
            className="w-16 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
          />
          <label htmlFor={minutesId} className="shrink-0 whitespace-nowrap text-xs text-[var(--ft-text-secondary)]">
            분
          </label>
        </div>
      </div>
    </fieldset>
  )
}

/** Declarative routine rule editor modal backed by the routineRules draft reducer, compiler, and RoutineGuideCard. */
export function RoutineRuleModal({
  open,
  initialRule,
  activityTypes,
  presets = [],
  defaultRuleType,
  requireExpiration = false,
  onClose,
  onSave,
}: RoutineRuleModalProps) {
  const titleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)

  const [referenceNowMs, setReferenceNowMs] = useState(() => Date.now())
  const [draft, dispatch] = useReducer(
    routineRuleDraftReducer,
    { initialRule, activityTypes, defaultRuleType, requireExpiration, nowMs: referenceNowMs },
    (init) =>
      createRoutineRuleDraft(init.initialRule, init.activityTypes, {
        defaultRuleType: init.defaultRuleType,
        defaultExpiresAt:
          !init.initialRule && (init.requireExpiration || init.defaultRuleType === 'temporary_guide')
            ? computeExpirationPresetIso('today_midnight', init.nowMs)
            : null,
      }),
  )
  const [expirationState, setExpirationState] = useState<{
    preset: ExpirationPreset
    customInput: string
    enabled: boolean
  }>(() => ({
    preset: initialRule?.expires_at ? 'custom' : 'today_midnight',
    customInput: toOptionalLocalDateTimeInputValue(draft.expiresAt),
    enabled: requireExpiration || draft.ruleType === 'temporary_guide' || Boolean(initialRule?.expires_at),
  }))
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const expirationRequired = requireExpiration || draft.ruleType === 'temporary_guide'
  const showExpirationControls = expirationRequired || expirationState.enabled

  const activeTypes = useMemo(
    () => activityTypes.filter((at) => at.is_active !== false),
    [activityTypes],
  )
  const activeById = useMemo(
    () => new Map(activeTypes.map((at) => [at.id, at])),
    [activeTypes],
  )
  const sourceFilterGroups = useMemo(
    () => buildFilterGroups(draft.sourceIds, activeById),
    [activeById, draft.sourceIds],
  )
  const targetFilterGroups = useMemo(
    () => buildFilterGroups(draft.targetIds, activeById),
    [activeById, draft.targetIds],
  )
  const presetsByActivityAndField = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const preset of presets) {
      const key = `${preset.activity_type_id}:${preset.field_key}`
      const list = map.get(key)
      if (list) {
        if (!list.includes(preset.value)) list.push(preset.value)
      } else {
        map.set(key, [preset.value])
      }
    }
    return map
  }, [presets])

  const handleToggleTargetFilter = (
    activityTypeId: number,
    fieldKey: string,
    option: string | null,
    allOptions: readonly string[],
  ) =>
    dispatch({
      type: 'toggle_target_filter',
      activityTypeId,
      fieldKey,
      option,
      allOptions,
    })

  const handleChangeTargetTextFilter = (
    activityTypeId: number,
    fieldKey: string,
    values: string[],
  ) =>
    dispatch({
      type: 'set_target_text_filter',
      activityTypeId,
      fieldKey,
      values,
    })

  const previewCard = useMemo(
    () => projectRoutineRulePreview(draft, activityTypes, referenceNowMs),
    [draft, activityTypes, referenceNowMs],
  )

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const expirationChanged = draft.expiresAt !== (initialRule?.expires_at ?? null)
    const shouldRejectPast =
      draft.expiresAt !== null && (!initialRule || expirationChanged)
    const compiled = compileRoutineRuleDraft(draft, activityTypes, {
      requireExpiration,
      rejectPastExpirationNowMs: shouldRejectPast ? Date.now() : undefined,
    })
    if (!compiled.ok) {
      setError(compiled.error)
      return
    }

    setError(null)
    setSaving(true)
    try {
      const err = await onSave(compiled.payload, draft.editingRuleId)
      if (err) {
        setError(err)
        return
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const handleSelectExpirationPreset = (preset: ExpirationPreset) => {
    if (preset === 'custom') {
      const seedInput = expirationState.customInput || toOptionalLocalDateTimeInputValue(draft.expiresAt)
      setExpirationState((prev) => ({ ...prev, preset: 'custom', customInput: seedInput, enabled: true }))
      dispatch({
        type: 'set_expires_at',
        value: parseLocalDateTimeInputToIso(seedInput),
      })
      return
    }
    const nextNow = Date.now()
    setReferenceNowMs(nextNow)
    const iso = computeExpirationPresetIso(preset, nextNow)
    setExpirationState({ preset, customInput: toOptionalLocalDateTimeInputValue(iso), enabled: true })
    dispatch({ type: 'set_expires_at', value: iso })
  }

  const handleToggleExpirationEnabled = (enabled: boolean) => {
    if (!enabled) {
      setExpirationState((prev) => ({ ...prev, enabled: false }))
      dispatch({ type: 'set_expires_at', value: null })
      return
    }
    handleSelectExpirationPreset('today_midnight')
  }

  const resolvedTitle = initialRule
    ? '일과 규칙 편집'
    : requireExpiration
      ? '임시 가이드 추가'
      : '일과 규칙 추가'
  const submitLabel = requireExpiration && !initialRule ? '임시 가이드 저장' : '규칙 저장'
  const expirationPreview = formatExpirationLabel(draft.expiresAt, referenceNowMs)

  return (
    <BottomSheetDialog open={open} onClose={onClose} labelledBy={titleId} lightDismiss>
      <div className="w-full">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--ft-border)] pb-3">
          <h3 id={titleId} className="min-w-0 text-base font-bold text-[var(--ft-text-primary)]">
            {resolvedTitle}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
          >
            닫기
          </button>
        </div>

        <form ref={formRef} noValidate onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
          {draft.hadInactiveReferences && (
            <p className="rounded-lg border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-3 py-2 text-xs text-[var(--ft-warn-text)]">
              비활성화된 활동 유형은 선택에서 제외되었습니다.
            </p>
          )}
          {draft.hadInvalidFilters && (
            <p className="rounded-lg border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-3 py-2 text-xs text-[var(--ft-warn-text)]">
              변경되거나 삭제된 세부 옵션 필터는 선택에서 제외되었습니다.
            </p>
          )}
          {error && (
            <p role="alert" className="rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]">
              {error}
            </p>
          )}

          <div>
            <label htmlFor={`${titleId}-name`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
              규칙 이름
            </label>
            <input
              id={`${titleId}-name`}
              type="text"
              required
              maxLength={80}
              value={draft.name}
              onChange={(e) => dispatch({ type: 'set_name', name: e.target.value })}
              placeholder="예: 권장 식사, 저녁 간식 제한"
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <fieldset className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
              <legend className="px-1 text-xs font-semibold text-[var(--ft-text-secondary)]">규칙 성격</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                <label
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs ${
                    draft.ruleType === 'consecutive_days'
                      ? 'cursor-not-allowed text-[var(--ft-text-muted)] opacity-60'
                      : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="radio"
                    name={`${titleId}-intent`}
                    checked={draft.intent === 'recommended'}
                    disabled={draft.ruleType === 'consecutive_days'}
                    onChange={() => dispatch({ type: 'set_intent', intent: 'recommended' })}
                  />
                  <span>권장</span>
                </label>
                <label
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-xs ${
                    draft.ruleType === 'daily_goal'
                      ? 'cursor-not-allowed text-[var(--ft-text-muted)] opacity-60'
                      : 'cursor-pointer'
                  }`}
                >
                  <input
                    type="radio"
                    name={`${titleId}-intent`}
                    checked={draft.intent === 'restricted'}
                    disabled={draft.ruleType === 'daily_goal'}
                    onChange={() => dispatch({ type: 'set_intent', intent: 'restricted' })}
                  />
                  <span>제한</span>
                </label>
              </div>
              {draft.ruleType === 'consecutive_days' && (
                <p className="mt-1.5 ft-text-xs text-[var(--ft-text-muted)]">
                  연속 사용일 규칙은 제한 성격으로만 설정할 수 있습니다.
                </p>
              )}
              {draft.ruleType === 'daily_goal' && (
                <p className="mt-1.5 ft-text-xs text-[var(--ft-text-muted)]">
                  일일 목표 규칙은 권장 성격으로만 설정할 수 있습니다.
                </p>
              )}
            </fieldset>

            <fieldset className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
              <legend className="px-1 text-xs font-semibold text-[var(--ft-text-secondary)]">규칙 유형</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-type`}
                    checked={draft.ruleType === 'elapsed_interval'}
                    onChange={() => dispatch({ type: 'set_rule_type', ruleType: 'elapsed_interval' })}
                  />
                  <span>경과 시간 기반</span>
                </label>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-type`}
                    checked={draft.ruleType === 'daily_window'}
                    onChange={() => dispatch({ type: 'set_rule_type', ruleType: 'daily_window' })}
                  />
                  <span>하루 고정 시간대</span>
                </label>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-type`}
                    checked={draft.ruleType === 'count_interval'}
                    onChange={() => dispatch({ type: 'set_rule_type', ruleType: 'count_interval' })}
                  />
                  <span>횟수 누적 기반</span>
                </label>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-type`}
                    checked={draft.ruleType === 'consecutive_days'}
                    onChange={() => dispatch({ type: 'set_rule_type', ruleType: 'consecutive_days' })}
                  />
                  <span>연속 사용일</span>
                </label>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-type`}
                    checked={draft.ruleType === 'daily_goal'}
                    onChange={() => dispatch({ type: 'set_rule_type', ruleType: 'daily_goal' })}
                  />
                  <span>일일 목표</span>
                </label>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-type`}
                    checked={draft.ruleType === 'temporary_guide'}
                    onChange={() => {
                      if (!draft.expiresAt) {
                        handleSelectExpirationPreset('today_midnight')
                      }
                      dispatch({ type: 'set_rule_type', ruleType: 'temporary_guide' })
                    }}
                  />
                  <span>임시 안내</span>
                </label>
              </div>
            </fieldset>
          </div>

          {draft.ruleType === 'temporary_guide' ? (
            <ActiveWindowSection
              titleId={titleId}
              enabled={draft.useActiveWindow}
              activeStart={draft.activeStart}
              activeEnd={draft.activeEnd}
              onToggleEnabled={(enabled) => dispatch({ type: 'set_use_active_window', enabled })}
              onStartChange={(value) => dispatch({ type: 'set_active_start', value })}
              onEndChange={(value) => dispatch({ type: 'set_active_end', value })}
            />
          ) : draft.ruleType !== 'daily_window' ? (
            <>
              <ActivityCheckboxGroup
                legend="기준 활동"
                activityTypes={activeTypes}
                selectedIds={draft.sourceIds}
                onToggle={(id) => dispatch({ type: 'toggle_source_id', activityTypeId: id })}
              />

              <DetailFilterGroups
                title={
                  draft.ruleType === 'count_interval'
                    ? '기준 활동 세부 필터 (선택)'
                    : '세부 속성 필터 (선택)'
                }
                groups={sourceFilterGroups}
                filters={draft.sourceFilters}
                presetsByActivityAndField={presetsByActivityAndField}
                onToggleFilter={(activityTypeId, fieldKey, option, allOptions) =>
                  dispatch({
                    type: 'toggle_source_filter',
                    activityTypeId,
                    fieldKey,
                    option,
                    allOptions,
                  })
                }
                onChangeTextFilter={(activityTypeId, fieldKey, values) =>
                  dispatch({
                    type: 'set_source_text_filter',
                    activityTypeId,
                    fieldKey,
                    values,
                  })
                }
              />

              {draft.ruleType === 'elapsed_interval' ? (
                <>
                  <div>
                    <label htmlFor={`${titleId}-anchor`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                      기준 시각
                    </label>
                    <select
                      id={`${titleId}-anchor`}
                      value={draft.anchor}
                      onChange={(e) => dispatch({ type: 'set_anchor', anchor: e.target.value as RoutineRuleAnchor })}
                      className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-2 text-xs text-[var(--ft-text-primary)]"
                    >
                      <option value="start">시작 시각</option>
                      <option value="end_or_start">종료 시각(없으면 시작)</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <DurationFieldGroup
                      legend="최소 경과"
                      hoursId={`${titleId}-min-hours`}
                      minutesId={`${titleId}-min-minutes`}
                      hoursValue={draft.minHours}
                      minutesValue={draft.minMinutes}
                      onHoursChange={(value) => dispatch({ type: 'set_min_hours', value })}
                      onMinutesChange={(value) => dispatch({ type: 'set_min_minutes', value })}
                    />
                    <DurationFieldGroup
                      legend="최대 경과 (선택)"
                      hoursId={`${titleId}-max-hours`}
                      minutesId={`${titleId}-max-minutes`}
                      hoursValue={draft.maxHours}
                      minutesValue={draft.maxMinutes}
                      onHoursChange={(value) => dispatch({ type: 'set_max_hours', value })}
                      onMinutesChange={(value) => dispatch({ type: 'set_max_minutes', value })}
                    />
                  </div>
                </>
              ) : draft.ruleType === 'daily_goal' ? (
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label
                      htmlFor={`${titleId}-daily-goal-count`}
                      className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
                    >
                      목표 수량
                    </label>
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <input
                        id={`${titleId}-daily-goal-count`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={99}
                        step={1}
                        value={draft.targetCount}
                        onChange={(e) => dispatch({ type: 'set_target_count', value: e.target.value })}
                        className="w-20 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
                      />
                      <span className="text-xs text-[var(--ft-text-secondary)]">(1~99)</span>
                    </div>
                  </div>

                  <fieldset className="min-w-0">
                    <legend className="text-xs font-semibold text-[var(--ft-text-secondary)]">
                      집계 단위
                    </legend>
                    <div className="mt-2 flex flex-wrap gap-3">
                      {(
                        [
                          { value: 'sets', label: '세트 수' },
                          { value: 'entries', label: '기록 건수' },
                        ] as const satisfies readonly { value: RoutineRuleTargetUnit; label: string }[]
                      ).map((opt) => (
                        <label
                          key={opt.value}
                          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs"
                        >
                          <input
                            type="radio"
                            name={`${titleId}-target-unit`}
                            checked={draft.targetUnit === opt.value}
                            onChange={() => dispatch({ type: 'set_target_unit', unit: opt.value })}
                          />
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </div>
              ) : draft.ruleType === 'consecutive_days' ? (
                <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5 sm:grid-cols-2">
                  {[
                    {
                      id: `${titleId}-max-consecutive-days`,
                      label: '최대 연속 사용 일수',
                      value: draft.maxConsecutiveDays,
                      actionType: 'set_max_consecutive_days' as const,
                    },
                    {
                      id: `${titleId}-rest-days`,
                      label: '필요 휴약 일수',
                      value: draft.restDays,
                      actionType: 'set_rest_days' as const,
                    },
                  ].map((field) => (
                    <div key={field.id} className="min-w-0">
                      <label
                        htmlFor={field.id}
                        className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
                      >
                        {field.label}
                      </label>
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <input
                          id={field.id}
                          type="number"
                          inputMode="numeric"
                          min={CONSECUTIVE_DAYS_MIN}
                          max={CONSECUTIVE_DAYS_MAX}
                          step={1}
                          value={field.value}
                          onChange={(e) => dispatch({ type: field.actionType, value: e.target.value })}
                          className="w-20 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
                        />
                        <span className="text-xs text-[var(--ft-text-secondary)]">
                          일 ({CONSECUTIVE_DAYS_MIN}~{CONSECUTIVE_DAYS_MAX})
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
                    <label
                      htmlFor={`${titleId}-target-count`}
                      className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
                    >
                      누적 횟수 (N회)
                    </label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <input
                        id={`${titleId}-target-count`}
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={99}
                        step={1}
                        value={draft.targetCount}
                        onChange={(e) => dispatch({ type: 'set_target_count', value: e.target.value })}
                        className="w-20 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
                      />
                      <span className="text-xs text-[var(--ft-text-secondary)]">회 누적 시 안내 (1~99)</span>
                    </div>
                  </div>

                  <ActivityCheckboxGroup
                    legend="대상/리셋 활동"
                    activityTypes={activeTypes}
                    selectedIds={draft.targetIds}
                    onToggle={(id) => dispatch({ type: 'toggle_target_id', activityTypeId: id })}
                  />

                  <DetailFilterGroups
                    title="대상/리셋 활동 세부 필터 (선택)"
                    groups={targetFilterGroups}
                    filters={draft.targetFilters}
                    presetsByActivityAndField={presetsByActivityAndField}
                    groupLabelPrefix="대상 "
                    onToggleFilter={handleToggleTargetFilter}
                    onChangeTextFilter={handleChangeTargetTextFilter}
                  />
                </>
              )}

              {draft.ruleType !== 'consecutive_days' && draft.ruleType !== 'daily_goal' && (
                <ActiveWindowSection
                  titleId={titleId}
                  enabled={draft.useActiveWindow}
                  activeStart={draft.activeStart}
                  activeEnd={draft.activeEnd}
                  onToggleEnabled={(enabled) => dispatch({ type: 'set_use_active_window', enabled })}
                  onStartChange={(value) => dispatch({ type: 'set_active_start', value })}
                  onEndChange={(value) => dispatch({ type: 'set_active_end', value })}
                />
              )}
            </>
          ) : (
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor={`${titleId}-daily-start`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                  시작 시각
                </label>
                <input
                  id={`${titleId}-daily-start`}
                  type="time"
                  required
                  value={draft.dailyStart}
                  onChange={(e) => dispatch({ type: 'set_daily_start', value: e.target.value })}
                  className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
                />
              </div>
              <div className="min-w-0">
                <label htmlFor={`${titleId}-daily-end`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                  종료 시각
                </label>
                <input
                  id={`${titleId}-daily-end`}
                  type="time"
                  required
                  value={draft.dailyEnd}
                  onChange={(e) => dispatch({ type: 'set_daily_end', value: e.target.value })}
                  className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
                />
              </div>
            </div>
          )}

          {draft.ruleType !== 'count_interval' &&
            draft.ruleType !== 'daily_goal' &&
            draft.ruleType !== 'temporary_guide' && (
            <div className="space-y-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ft-text-secondary)]">
                <input
                  type="checkbox"
                  checked={draft.useSeparateTargets}
                  onChange={(e) => dispatch({ type: 'set_use_separate_targets', enabled: e.target.checked })}
                  className="accent-[var(--ft-accent)]"
                />
                <span>대상 활동 따로 지정</span>
              </label>
              {draft.useSeparateTargets && (
                <>
                  <ActivityCheckboxGroup
                    legend="대상 활동"
                    activityTypes={activeTypes}
                    selectedIds={draft.targetIds}
                    onToggle={(id) => dispatch({ type: 'toggle_target_id', activityTypeId: id })}
                  />
                  {draft.ruleType === 'daily_window' && (
                    <DetailFilterGroups
                      title="대상 활동 세부 필터 (선택)"
                      groups={targetFilterGroups}
                      filters={draft.targetFilters}
                      presetsByActivityAndField={presetsByActivityAndField}
                      groupLabelPrefix="대상 "
                      onToggleFilter={handleToggleTargetFilter}
                      onChangeTextFilter={handleChangeTargetTextFilter}
                    />
                  )}
                  {draft.intent === 'recommended' && (
                    <p className="ft-text-xs text-[var(--ft-text-muted)]">
                      권장 규칙에서는 선택한 대상 활동이 기록되면 안내가 자동으로 해제됩니다.
                    </p>
                  )}
                </>
              )}
            </div>
          )}

          {showExpirationControls ? (
            <fieldset className="space-y-2 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <legend className="px-1 text-xs font-semibold text-[var(--ft-text-secondary)]">
                  만료 시각
                </legend>
                {!expirationRequired && (
                  <label className="inline-flex cursor-pointer items-center gap-1.5 ft-text-xs text-[var(--ft-text-secondary)]">
                    <input
                      type="checkbox"
                      checked={expirationState.enabled}
                      onChange={(e) => handleToggleExpirationEnabled(e.target.checked)}
                      className="accent-[var(--ft-accent)]"
                    />
                    <span>임시 규칙</span>
                  </label>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {EXPIRATION_PRESET_OPTIONS.map((preset) => (
                  <FilterChipButton
                    key={preset.value}
                    label={preset.label}
                    active={expirationState.preset === preset.value}
                    onClick={() => handleSelectExpirationPreset(preset.value)}
                  />
                ))}
              </div>
              {expirationState.preset === 'custom' && (
                <div>
                  <label
                    htmlFor={`${titleId}-expires-at`}
                    className="block ft-text-xs text-[var(--ft-text-muted)]"
                  >
                    만료 시각
                  </label>
                  <input
                    id={`${titleId}-expires-at`}
                    type="datetime-local"
                    required
                    value={expirationState.customInput}
                    onChange={(e) => {
                      const nextValue = e.target.value
                      setExpirationState((prev) => ({ ...prev, customInput: nextValue }))
                      dispatch({
                        type: 'set_expires_at',
                        value: parseLocalDateTimeInputToIso(nextValue),
                      })
                    }}
                    className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
                  />
                </div>
              )}
              {expirationPreview && (
                <p className="ft-text-xs tabular-nums text-[var(--ft-text-muted)]">
                  만료 예정: {expirationPreview}
                </p>
              )}
            </fieldset>
          ) : (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ft-text-secondary)]">
              <input
                type="checkbox"
                checked={false}
                onChange={(e) => handleToggleExpirationEnabled(e.target.checked)}
                className="accent-[var(--ft-accent)]"
              />
              <span>임시 규칙으로 만료 시각 설정</span>
            </label>
          )}

          <div>
            <label htmlFor={`${titleId}-message`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
              안내 문구 (선택)
            </label>
            <input
              id={`${titleId}-message`}
              type="text"
              maxLength={160}
              value={draft.message}
              onChange={(e) => dispatch({ type: 'set_message', message: e.target.value })}
              placeholder="예: 수유할 시간이에요."
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
            />
          </div>

          <div className="space-y-1.5 border-t border-[var(--ft-border)] pt-3">
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">메인 화면 강조 카드 미리보기</p>
            <RoutineGuideCard card={previewCard} testId="routine-rule-preview" />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] px-3 py-2 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={saving}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
            >
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
    </BottomSheetDialog>
  )
}
