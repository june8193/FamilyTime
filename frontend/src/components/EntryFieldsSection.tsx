import { useId, type ReactNode } from 'react'
import type { EntryPrefillHints } from '../types/tracker'
import {
  createEmptyWorkoutSet,
  resolveActivityCatalog,
  type ActivityTypeDescriptor,
  type CatalogFieldDescriptor,
  type EntryDraft,
  type EntryDraftDetailValue,
  type NightSleepWindow,
  type WorkoutSetDraft,
} from '../utils/activityCatalog'
import { formatDurationBetween } from '../utils/babycare'
import type { FieldPresetsController, PresetApplyMode } from '../utils/presets'
import { FieldPresetChips } from './FieldPresetChips'
import { MultiSelectChipField } from './MultiSelectChipField'
import { WorkoutSetsField } from './WorkoutSetsField'

interface EntryFieldsSectionProps {
  activityType: ActivityTypeDescriptor
  supportsTimer: boolean
  draft: EntryDraft
  prefill?: EntryPrefillHints
  nightSleepWindow?: NightSleepWindow
  readOnly?: boolean
  hadSavedEndedAt?: boolean
  allowClearEndedAt?: boolean
  presets?: FieldPresetsController
  onUpdateCoreFieldOptions?: (fieldKey: string, options: string[]) => Promise<string | null>
  onChange: (patch: Partial<EntryDraft>) => void
  onStartedAtChange: (val: string) => void
}

interface RadioOption {
  label: string
  value: string
}

function RadioChipGroup({
  legend,
  legendExtra,
  name,
  options,
  value,
  disabled,
  tone = 'blue',
  layout = 'grid-2',
  size = 'sm',
  onSelect,
}: {
  legend: string
  legendExtra?: ReactNode
  name: string
  options: readonly RadioOption[]
  value: string | null
  disabled: boolean
  tone?: 'blue' | 'pink' | 'teal'
  layout?: 'grid-2' | 'grid-3' | 'wrap'
  size?: 'xs' | 'sm'
  onSelect: (value: string) => void
}) {
  const layoutClass =
    layout === 'grid-3'
      ? 'grid grid-cols-3 gap-2'
      : layout === 'wrap'
        ? 'flex flex-wrap gap-2'
        : 'grid grid-cols-2 gap-2'
  const sizeClass = size === 'xs' ? 'px-3 py-2 text-xs font-bold' : 'px-3 py-2.5 text-sm font-bold'

  return (
    <fieldset className="min-w-0 border-0 p-0">
      <legend className="mb-1.5 w-full text-xs font-semibold text-[var(--ft-text-secondary)]">
        {legendExtra ? (
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>{legend}</span>
            {legendExtra}
          </span>
        ) : (
          legend
        )}
      </legend>
      <div className={layoutClass}>
        {options.map((opt) => (
          <label key={opt.value} data-tone={tone} className={`ft-radio-chip ${sizeClass}`}>
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={value === opt.value}
              disabled={disabled}
              onChange={() => onSelect(opt.value)}
              className="visually-hidden"
            />
            <span>{opt.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function formatFieldLabel(field: CatalogFieldDescriptor, isCustomSchema: boolean): string {
  if (isCustomSchema) {
    return `${field.label}${field.unit ? ` (${field.unit})` : ''}${field.required ? ' *' : ''}`
  }
  const suffix = `${field.unit ? `${field.unit}, ` : ''}${field.required ? '필수' : '선택'}`
  return `${field.label} (${suffix})`
}

type FieldRenderBlock =
  | { kind: 'single'; field: CatalogFieldDescriptor }
  | { kind: 'rowGroup'; groupKey: string; fields: CatalogFieldDescriptor[] }

function groupFieldsForLayout(fields: readonly CatalogFieldDescriptor[]): FieldRenderBlock[] {
  const blocks: FieldRenderBlock[] = []
  for (const field of fields) {
    if (field.rowGroup) {
      const prev = blocks[blocks.length - 1]
      if (prev?.kind === 'rowGroup' && prev.groupKey === field.rowGroup) {
        prev.fields.push(field)
        continue
      }
      blocks.push({ kind: 'rowGroup', groupKey: field.rowGroup, fields: [field] })
    } else {
      blocks.push({ kind: 'single', field })
    }
  }
  return blocks
}

export function EntryFieldsSection({
  activityType,
  supportsTimer,
  draft,
  prefill,
  nightSleepWindow,
  readOnly = false,
  hadSavedEndedAt = false,
  allowClearEndedAt = true,
  presets,
  onUpdateCoreFieldOptions,
  onChange,
  onStartedAtChange,
}: EntryFieldsSectionProps) {
  const idPrefix = useId()
  const catalog = resolveActivityCatalog(activityType)

  const updateDetail = (key: string, value: EntryDraftDetailValue) => {
    onChange({
      details: {
        ...draft.details,
        [key]: value,
      },
    })
  }

  const renderPresetChips = (
    fieldKey: string,
    mode: PresetApplyMode,
    currentValue: string,
    onApply: (nextValue: string) => void,
  ) => (
    <FieldPresetChips
      fieldKey={fieldKey}
      mode={mode}
      currentValue={currentValue}
      presets={presets?.presetsByField[fieldKey] ?? []}
      readOnly={readOnly}
      onApply={onApply}
      onAddPreset={presets?.addPreset}
      onDeletePreset={presets?.removePreset}
    />
  )

  const renderCatalogField = (field: CatalogFieldDescriptor) => {
    const rawVal = draft.details[field.key]
    const strVal = typeof rawVal === 'string' ? rawVal : ''
    const inputId = `${idPrefix}-field-${field.key}`
    const isCustomField = Boolean(field.isExtraCustomField)
    const labelText = formatFieldLabel(field, isCustomField)

    if (field.type === 'workout_sets') {
      const setsVal: WorkoutSetDraft[] =
        Array.isArray(rawVal) &&
        rawVal.every((item): item is WorkoutSetDraft => typeof item === 'object' && item !== null && 'reps' in item)
          ? rawVal
          : [createEmptyWorkoutSet()]
      return (
        <WorkoutSetsField
          key={field.key}
          label={field.label}
          required={field.required}
          sets={setsVal}
          readOnly={readOnly}
          onChange={(nextSets) => updateDetail(field.key, nextSets)}
        />
      )
    }

    if (field.type === 'number' || field.type === 'text') {
      return (
        <div key={field.key}>
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
          >
            {labelText}
          </label>
          <input
            id={inputId}
            type={field.type}
            inputMode={field.inputMode}
            step={field.step}
            min={field.min}
            max={field.max}
            maxLength={field.maxLength}
            required={field.required && !isCustomField}
            placeholder={field.placeholder}
            disabled={readOnly}
            value={strVal}
            data-error={`${inputId}-error`}
            onChange={(e) => updateDetail(field.key, e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
          />
          <p id={`${inputId}-error`} className="ft-field-error">
            {field.errorMessage ?? `${field.label} 입력값을 확인하세요.`}
          </p>
          {field.supportsPreset &&
            renderPresetChips(field.key, field.presetMode ?? 'replace', strVal, (val) =>
              updateDetail(field.key, val),
            )}
        </div>
      )
    }

    if (field.type === 'multi_select') {
      const selectedValues = Array.isArray(rawVal)
        ? rawVal.filter((v): v is string => typeof v === 'string')
        : []
      return (
        <MultiSelectChipField
          key={field.key}
          legend={field.legend ?? field.label}
          options={field.options ?? []}
          selectedValues={selectedValues}
          disabled={readOnly}
          tone={field.tone ?? 'teal'}
          layout={field.layout ?? 'wrap'}
          itemLabel={field.optionItemLabel}
          addPlaceholder={field.optionPlaceholder}
          onChangeSelected={(next) => updateDetail(field.key, next)}
          onUpdateOptions={
            !readOnly && field.allowOptionOverride && onUpdateCoreFieldOptions
              ? (nextOptions) => onUpdateCoreFieldOptions(field.key, nextOptions)
              : undefined
          }
        />
      )
    }

    if (field.type === 'select') {
      const options = field.options ?? []
      if (field.display_mode === 'dropdown') {
        return (
          <div key={field.key}>
            <label
              htmlFor={inputId}
              className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
            >
              {labelText}
            </label>
            <select
              id={inputId}
              disabled={readOnly}
              value={strVal}
              onChange={(e) => updateDetail(field.key, e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
            >
              <option value="">선택하세요</option>
              {options.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        )
      }

      const hint = field.legendHint?.(prefill) ?? null
      const chipLegend =
        field.formatLegend?.({ nightSleepWindow, category: activityType.category }) ??
        field.legend ??
        (isCustomField ? labelText : field.label)
      return (
        <RadioChipGroup
          key={field.key}
          legend={chipLegend}
          legendExtra={
            hint ? (
              <span className="rounded-full border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-2.5 py-0.5 ft-text-xs font-semibold text-[var(--ft-warn-text)]">
                {hint}
              </span>
            ) : undefined
          }
          name={`${idPrefix}-field-${field.key}`}
          options={options.map((opt) => ({ label: opt, value: opt }))}
          value={strVal || null}
          disabled={readOnly}
          tone={field.tone ?? 'blue'}
          layout={field.layout ?? 'wrap'}
          size={isCustomField ? 'xs' : 'sm'}
          onSelect={(opt) => updateDetail(field.key, opt)}
        />
      )
    }

    return (
      <RadioChipGroup
        key={field.key}
        legend={labelText}
        name={`${idPrefix}-field-${field.key}`}
        options={[
          { label: '예', value: 'true' },
          { label: '아니오', value: 'false' },
        ]}
        value={typeof rawVal === 'boolean' ? String(rawVal) : null}
        disabled={readOnly}
        size="xs"
        onSelect={(val) => updateDetail(field.key, val === 'true')}
      />
    )
  }

  const fieldBlocks = groupFieldsForLayout(catalog.fields)
  const durationText =
    supportsTimer && draft.startedAt && draft.endedAt
      ? formatDurationBetween(draft.startedAt, draft.endedAt)
      : null

  return (
    <>
      {fieldBlocks.length > 0 && (
        <div className="space-y-3">
          {fieldBlocks.map((block) =>
            block.kind === 'rowGroup' ? (
              <div key={block.groupKey} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {block.fields.map(renderCatalogField)}
              </div>
            ) : (
              renderCatalogField(block.field)
            ),
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label
            htmlFor={`${idPrefix}-started-at`}
            className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
          >
            시작 시각
          </label>
          <input
            id={`${idPrefix}-started-at`}
            type="datetime-local"
            required
            disabled={readOnly}
            value={draft.startedAt}
            onChange={(e) => onStartedAtChange(e.target.value)}
            className="mt-1 w-full min-w-0 max-w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
          />
        </div>
        {supportsTimer && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor={`${idPrefix}-ended-at`}
                className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
              >
                종료 시각 (선택)
              </label>
              {allowClearEndedAt && !readOnly && draft.endedAt !== '' && (
                <button
                  type="button"
                  aria-label="종료 시각 삭제"
                  onClick={() => onChange({ endedAt: '' })}
                  className="shrink-0 whitespace-nowrap text-xs font-semibold text-[var(--ft-danger-text)] hover:opacity-80"
                >
                  삭제
                </button>
              )}
            </div>
            <input
              id={`${idPrefix}-ended-at`}
              type="datetime-local"
              disabled={readOnly}
              value={draft.endedAt}
              onChange={(e) => onChange({ endedAt: e.target.value })}
              className="mt-1 w-full min-w-0 max-w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
            />
          </div>
        )}
      </div>

      {durationText && (
        <p
          data-testid="entry-duration-display"
          className="text-xs font-medium text-[var(--ft-text-secondary)] tabular-nums"
        >
          소요 시간:{' '}
          <span className="font-bold text-[var(--ft-text-primary)]">{durationText}</span>
        </p>
      )}

      {supportsTimer && !readOnly && hadSavedEndedAt && draft.endedAt === '' && (
        <p
          role="status"
          className="rounded-xl border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-warn-text)]"
        >
          종료 시각을 비우고 저장하면 진행 중 타이머로 전환됩니다.
        </p>
      )}

      {catalog.showMemo !== false && (
        <div>
          <label
            htmlFor={`${idPrefix}-memo`}
            className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
          >
            {catalog.memoLabel}
          </label>
          <textarea
            id={`${idPrefix}-memo`}
            rows={2}
            disabled={readOnly}
            value={draft.memo}
            onChange={(e) => onChange({ memo: e.target.value })}
            placeholder="특이사항을 입력하세요"
            className="ft-textarea-autosize mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
          />
          {renderPresetChips('memo', 'append', draft.memo, (memo) => onChange({ memo }))}
        </div>
      )}
    </>
  )
}
