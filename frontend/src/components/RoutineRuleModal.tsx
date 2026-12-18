import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import type {
  ActivityTypeItem,
  RoutineRuleAnchor,
  RoutineRuleIntent,
  RoutineRuleItem,
  RoutineRuleType,
  SourceActivityFilters,
} from '../types/tracker'
import { ROUTINE_BADGE_META } from '../utils/routineBadgeMeta'
import { getActivitySelectFilterFields } from '../utils/activityCatalog'
import {
  removeActivityFromSourceFilters,
  sanitizeSourceActivityFilters,
  toggleSourceFilterOption,
} from '../utils/routineRuleFilters'
import type { RoutineRulePayload } from '../transport/trackerTransport'
import { formatMinutesAsDuration } from '../utils/stats'
import { BottomSheetDialog } from './NativeDialog'

interface RoutineRuleModalProps {
  open: boolean
  initialRule: RoutineRuleItem | null
  activityTypes: readonly ActivityTypeItem[]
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

function toggleIdInList(list: readonly number[], id: number): number[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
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

function splitMinutes(totalMinutes: number | null | undefined, fallbackMinutes: number | null): {
  hours: string
  minutes: string
} {
  const value = totalMinutes ?? fallbackMinutes
  if (value === null || value === undefined) {
    return { hours: '', minutes: '' }
  }
  return {
    hours: String(Math.floor(value / 60)),
    minutes: String(value % 60),
  }
}

type ParsedDurationResult =
  | { ok: true; totalMinutes: number | null }
  | { ok: false; error: string }

function parseDurationFields(
  hoursStr: string,
  minutesStr: string,
  label: string,
  required: boolean,
): ParsedDurationResult {
  const hTrim = hoursStr.trim()
  const mTrim = minutesStr.trim()

  if (hTrim === '' && mTrim === '') {
    return required
      ? { ok: false, error: `${label} 시간을 입력해 주세요.` }
      : { ok: true, totalMinutes: null }
  }

  const h = hTrim === '' ? 0 : Number(hTrim)
  const m = mTrim === '' ? 0 : Number(mTrim)

  if (!Number.isInteger(h) || h < 0 || h > 48) {
    return { ok: false, error: `${label}의 시간은 0~48 사이의 정수여야 합니다.` }
  }
  if (!Number.isInteger(m) || m < 0 || m > 59) {
    return { ok: false, error: `${label}의 분은 0~59 사이의 정수여야 합니다.` }
  }

  const total = h * 60 + m
  if (total > 2880) {
    return { ok: false, error: `${label} 시간은 최대 48시간(2880분) 이하여야 합니다.` }
  }
  if (required && total < 1) {
    return { ok: false, error: `${label} 시간은 최소 1분 이상이어야 합니다.` }
  }

  return { ok: true, totalMinutes: total }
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

const HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/

export function RoutineRuleModal({
  open,
  initialRule,
  activityTypes,
  onClose,
  onSave,
}: RoutineRuleModalProps) {
  const titleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)

  const activeTypes = activityTypes.filter((at) => at.is_active !== false)
  const activeTypeById = new Map(activeTypes.map((at) => [at.id, at]))
  const hadInactiveReferences = initialRule
    ? [...initialRule.source_activity_type_ids, ...initialRule.target_activity_type_ids].some(
        (id) => !activeTypeById.has(id),
      )
    : false
  const initialActiveSourceIds = (initialRule?.source_activity_type_ids ?? []).filter((id) =>
    activeTypeById.has(id),
  )
  const sanitizedInitialFilters = sanitizeSourceActivityFilters(
    initialRule?.source_activity_filters,
    initialActiveSourceIds,
    activeTypeById,
  )

  const [name, setName] = useState(initialRule?.name ?? '')
  const [intent, setIntent] = useState<RoutineRuleIntent>(initialRule?.intent ?? 'recommended')
  const [ruleType, setRuleType] = useState<RoutineRuleType>(initialRule?.rule_type ?? 'elapsed_interval')
  const [sourceIds, setSourceIds] = useState<number[]>(initialActiveSourceIds)
  const [sourceFilters, setSourceFilters] = useState<SourceActivityFilters>(sanitizedInitialFilters.filters)
  const initialActiveTargets = (initialRule?.target_activity_type_ids ?? []).filter((id) =>
    activeTypeById.has(id),
  )
  const [useSeparateTargets, setUseSeparateTargets] = useState(initialActiveTargets.length > 0)
  const [targetIds, setTargetIds] = useState<number[]>(initialActiveTargets)
  const [anchor, setAnchor] = useState<RoutineRuleAnchor>(initialRule?.anchor ?? 'start')
  const initialMin = splitMinutes(initialRule?.min_minutes, 180)
  const initialMax = splitMinutes(initialRule?.max_minutes, null)
  const [minHours, setMinHours] = useState(initialMin.hours)
  const [minMinutes, setMinMinutes] = useState(initialMin.minutes)
  const [maxHours, setMaxHours] = useState(initialMax.hours)
  const [maxMinutes, setMaxMinutes] = useState(initialMax.minutes)
  const [useActiveWindow, setUseActiveWindow] = useState(
    Boolean(initialRule?.active_window_start && initialRule?.active_window_end),
  )
  const [activeStart, setActiveStart] = useState(initialRule?.active_window_start ?? '07:00')
  const [activeEnd, setActiveEnd] = useState(initialRule?.active_window_end ?? '21:00')
  const [dailyStart, setDailyStart] = useState(initialRule?.daily_start ?? '20:30')
  const [dailyEnd, setDailyEnd] = useState(initialRule?.daily_end ?? '22:00')
  const [message, setMessage] = useState(initialRule?.message ?? '')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const sourceFilterGroups = sourceIds
    .map((id) => {
      const activityType = activeTypeById.get(id)
      if (!activityType) return null
      const fields = getActivitySelectFilterFields(activityType)
      return fields.length > 0 ? { activityType, fields } : null
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)

  const previewMeta = ROUTINE_BADGE_META[intent === 'restricted' ? 'restricted' : 'active']
  const parsedPreviewMin = parseDurationFields(minHours, minMinutes, '최소 경과', true)
  const previewTiming =
    ruleType === 'daily_window'
      ? `${dailyStart || '00:00'} ~ ${dailyEnd || '00:00'}`
      : parsedPreviewMin.ok && parsedPreviewMin.totalMinutes !== null
        ? `${formatMinutesAsDuration(parsedPreviewMin.totalMinutes)} 경과`
        : '경과 시간'
  const firstSourceActivity =
    ruleType === 'elapsed_interval' && sourceIds.length > 0
      ? activeTypes.find((at) => at.id === sourceIds[0])
      : undefined
  const previewAnchorLabel = firstSourceActivity?.supports_timer
    ? anchor === 'start'
      ? ' 시작'
      : ' 종료'
    : ''
  const previewReferenceSubtitle =
    ruleType === 'elapsed_interval'
      ? firstSourceActivity
        ? `기준: ${firstSourceActivity.name}${previewAnchorLabel} (예시 10:00)`
        : '기준 활동을 선택하면 기준 시각이 표시됩니다'
      : null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmedName = name.trim()
    if (!trimmedName) {
      setError('규칙 이름을 입력해 주세요.')
      return
    }

    const effectiveTargets = useSeparateTargets ? targetIds : []
    let payload: RoutineRulePayload

    if (ruleType === 'elapsed_interval') {
      if (sourceIds.length === 0) {
        setError('기준 활동을 1개 이상 선택해 주세요.')
        return
      }
      const minResult = parseDurationFields(minHours, minMinutes, '최소 경과', true)
      if (!minResult.ok || minResult.totalMinutes === null) {
        setError(minResult.ok ? '최소 경과 시간을 입력해 주세요.' : minResult.error)
        return
      }
      const minVal = minResult.totalMinutes

      const maxResult = parseDurationFields(maxHours, maxMinutes, '최대 경과', false)
      if (!maxResult.ok) {
        setError(maxResult.error)
        return
      }
      const maxVal = maxResult.totalMinutes
      if (maxVal !== null && maxVal <= minVal) {
        setError('최대 경과 시간은 최소 경과 시간보다 커야 합니다.')
        return
      }
      if (useActiveWindow) {
        if (!HHMM_REGEX.test(activeStart) || !HHMM_REGEX.test(activeEnd) || activeStart === activeEnd) {
          setError('적용 시간대의 시작·종료 시각이 올바르지 않습니다.')
          return
        }
      }

      payload = {
        name: trimmedName,
        intent,
        rule_type: 'elapsed_interval',
        source_activity_type_ids: sourceIds,
        source_activity_filters: sourceFilters,
        target_activity_type_ids: effectiveTargets,
        anchor,
        min_minutes: minVal,
        max_minutes: maxVal,
        active_window_start: useActiveWindow ? activeStart : null,
        active_window_end: useActiveWindow ? activeEnd : null,
        daily_start: null,
        daily_end: null,
        message: message.trim() || null,
        is_enabled: initialRule?.is_enabled ?? true,
      }
    } else {
      if (!HHMM_REGEX.test(dailyStart) || !HHMM_REGEX.test(dailyEnd) || dailyStart === dailyEnd) {
        setError('시작 시각과 종료 시각을 서로 다르게 입력해 주세요.')
        return
      }

      payload = {
        name: trimmedName,
        intent,
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        source_activity_filters: {},
        target_activity_type_ids: effectiveTargets,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: dailyStart,
        daily_end: dailyEnd,
        message: message.trim() || null,
        is_enabled: initialRule?.is_enabled ?? true,
      }
    }

    setError(null)
    setSaving(true)
    try {
      const err = await onSave(payload, initialRule?.id ?? null)
      if (err) {
        setError(err)
        return
      }
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <BottomSheetDialog open={open} onClose={onClose} labelledBy={titleId} lightDismiss>
      <div className="w-full">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--ft-border)] pb-3">
          <h3 id={titleId} className="min-w-0 text-base font-bold text-[var(--ft-text-primary)]">
            {initialRule ? '일과 규칙 편집' : '일과 규칙 추가'}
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
          {hadInactiveReferences && (
            <p className="rounded-lg border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-3 py-2 text-xs text-[var(--ft-warn-text)]">
              비활성화된 활동 유형은 선택에서 제외되었습니다.
            </p>
          )}
          {sanitizedInitialFilters.hadInvalidFilters && (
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
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 권장 식사, 저녁 간식 제한"
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <fieldset className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
              <legend className="px-1 text-xs font-semibold text-[var(--ft-text-secondary)]">규칙 성격</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-intent`}
                    checked={intent === 'recommended'}
                    onChange={() => setIntent('recommended')}
                  />
                  <span>권장</span>
                </label>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-intent`}
                    checked={intent === 'restricted'}
                    onChange={() => setIntent('restricted')}
                  />
                  <span>제한</span>
                </label>
              </div>
            </fieldset>

            <fieldset className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
              <legend className="px-1 text-xs font-semibold text-[var(--ft-text-secondary)]">규칙 유형</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-type`}
                    checked={ruleType === 'elapsed_interval'}
                    onChange={() => setRuleType('elapsed_interval')}
                  />
                  <span>경과 시간 기반</span>
                </label>
                <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs">
                  <input
                    type="radio"
                    name={`${titleId}-type`}
                    checked={ruleType === 'daily_window'}
                    onChange={() => setRuleType('daily_window')}
                  />
                  <span>하루 고정 시간대</span>
                </label>
              </div>
            </fieldset>
          </div>

          {ruleType === 'elapsed_interval' ? (
            <>
              <ActivityCheckboxGroup
                legend="기준 활동"
                activityTypes={activeTypes}
                selectedIds={sourceIds}
                onToggle={(id) => {
                  const wasSelected = sourceIds.includes(id)
                  setSourceIds((prev) => toggleIdInList(prev, id))
                  if (wasSelected) {
                    setSourceFilters((prev) => removeActivityFromSourceFilters(prev, id))
                  }
                }}
              />

              {sourceFilterGroups.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
                  <p className="text-xs font-semibold text-[var(--ft-text-secondary)]">세부 속성 필터 (선택)</p>
                  {sourceFilterGroups.map(({ activityType: at, fields }) =>
                    fields.map((field) => {
                      const selectedValues = sourceFilters[String(at.id)]?.[field.key] ?? []
                      const isAll = selectedValues.length === 0
                      const groupLabel =
                        at.source_type === 'built-in'
                          ? `${at.name} 세부 필터`
                          : `${at.name} · ${field.label} 세부 필터`
                      return (
                        <div key={`${at.id}-${field.key}`} role="group" aria-label={groupLabel} className="space-y-1">
                          <span className="block ft-text-xs font-medium text-[var(--ft-text-muted)]">
                            {at.source_type === 'built-in' ? at.name : `${at.name} · ${field.label}`}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            <FilterChipButton
                              label="전체"
                              active={isAll}
                              onClick={() =>
                                setSourceFilters((prev) =>
                                  toggleSourceFilterOption(prev, at.id, field.key, null, field.options),
                                )
                              }
                            />
                            {field.options.map((opt) => (
                              <FilterChipButton
                                key={opt}
                                label={opt}
                                active={selectedValues.includes(opt)}
                                onClick={() =>
                                  setSourceFilters((prev) =>
                                    toggleSourceFilterOption(prev, at.id, field.key, opt, field.options),
                                  )
                                }
                              />
                            ))}
                          </div>
                        </div>
                      )
                    }),
                  )}
                </div>
              )}

              <div>
                <label htmlFor={`${titleId}-anchor`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                  기준 시각
                </label>
                <select
                  id={`${titleId}-anchor`}
                  value={anchor}
                  onChange={(e) => setAnchor(e.target.value as RoutineRuleAnchor)}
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
                  hoursValue={minHours}
                  minutesValue={minMinutes}
                  onHoursChange={setMinHours}
                  onMinutesChange={setMinMinutes}
                />
                <DurationFieldGroup
                  legend="최대 경과 (선택)"
                  hoursId={`${titleId}-max-hours`}
                  minutesId={`${titleId}-max-minutes`}
                  hoursValue={maxHours}
                  minutesValue={maxMinutes}
                  onHoursChange={setMaxHours}
                  onMinutesChange={setMaxMinutes}
                />
              </div>

              <div className="space-y-2 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ft-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={useActiveWindow}
                    onChange={(e) => setUseActiveWindow(e.target.checked)}
                    className="accent-[var(--ft-accent)]"
                  />
                  <span>특정 시간대만 적용</span>
                </label>
                {useActiveWindow && (
                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                    <div className="min-w-0">
                      <label htmlFor={`${titleId}-active-start`} className="block ft-text-xs text-[var(--ft-text-muted)]">
                        적용 시작
                      </label>
                      <input
                        id={`${titleId}-active-start`}
                        type="time"
                        value={activeStart}
                        onChange={(e) => setActiveStart(e.target.value)}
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
                        onChange={(e) => setActiveEnd(e.target.value)}
                        className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
                      />
                    </div>
                  </div>
                )}
              </div>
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
                  value={dailyStart}
                  onChange={(e) => setDailyStart(e.target.value)}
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
                  value={dailyEnd}
                  onChange={(e) => setDailyEnd(e.target.value)}
                  className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)]"
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--ft-text-secondary)]">
              <input
                type="checkbox"
                checked={useSeparateTargets}
                onChange={(e) => setUseSeparateTargets(e.target.checked)}
                className="accent-[var(--ft-accent)]"
              />
              <span>강조할 버튼 따로 지정</span>
            </label>
            {useSeparateTargets && (
              <ActivityCheckboxGroup
                legend="강조할 버튼 활동"
                activityTypes={activeTypes}
                selectedIds={targetIds}
                onToggle={(id) => setTargetIds((prev) => toggleIdInList(prev, id))}
              />
            )}
          </div>

          <div>
            <label htmlFor={`${titleId}-message`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
              안내 문구 (선택)
            </label>
            <input
              id={`${titleId}-message`}
              type="text"
              maxLength={160}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="예: 수유할 시간이에요."
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
            />
          </div>

          <div className="space-y-1.5 border-t border-[var(--ft-border)] pt-3">
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">메인 화면 강조 카드 미리보기</p>
            <div
              data-testid="routine-rule-preview"
              className={`rounded-2xl border px-4 py-3 shadow-2xs ${previewMeta.cardContainerClass}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${previewMeta.badgeClass}`}>
                    {previewMeta.label}
                  </span>
                  <span className={`truncate text-sm font-bold ${previewMeta.cardTextClass}`}>
                    {name.trim() || '규칙 이름 미리보기'}
                  </span>
                </div>
                <span className={`shrink-0 text-[11px] font-semibold tabular-nums ${previewMeta.cardTextClass}`}>
                  {previewTiming}
                </span>
              </div>
              {previewReferenceSubtitle && (
                <p
                  className={`mt-1 text-[11px] tabular-nums ${
                    firstSourceActivity ? 'text-[var(--ft-text-secondary)]' : 'text-[var(--ft-text-muted)]'
                  }`}
                >
                  {previewReferenceSubtitle}
                </p>
              )}
              {message.trim() && (
                <p className="mt-1 text-xs text-[var(--ft-text-primary)]">{message.trim()}</p>
              )}
            </div>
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
              className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              규칙 저장
            </button>
          </div>
        </form>
      </div>
    </BottomSheetDialog>
  )
}
