import { useId, type ReactNode } from 'react'
import type { FieldPresetsController } from '../hooks/useFieldPresets'
import type {
  BreastfeedingSide,
  DiaperType,
  EntryPrefillHints,
  SleepType,
} from '../types/tracker'
import {
  getOppositeBreastfeedingSide,
  type ActivityTypeDescriptor,
  type EntryFormState,
} from '../utils/babycare'
import type { PresetApplyMode } from '../utils/presets'
import { FieldPresetChips } from './FieldPresetChips'

interface EntryFieldsSectionProps {
  activityType: ActivityTypeDescriptor
  supportsTimer: boolean
  form: EntryFormState
  prefill?: EntryPrefillHints
  readOnly?: boolean
  hadSavedEndedAt?: boolean
  allowClearEndedAt?: boolean
  presets?: FieldPresetsController
  onChange: (patch: Partial<EntryFormState>) => void
  onStartedAtChange: (val: string) => void
}

interface RadioOption<T extends string> {
  label: string
  value: T
}

function RadioChipGroup<T extends string>({
  legend,
  legendExtra,
  name,
  options,
  value,
  disabled,
  required,
  tone = 'blue',
  layout = 'grid-2',
  size = 'sm',
  onSelect,
}: {
  legend: string
  legendExtra?: ReactNode
  name: string
  options: readonly RadioOption<T>[]
  value: T | null
  disabled: boolean
  required?: boolean
  tone?: 'blue' | 'pink' | 'teal'
  layout?: 'grid-2' | 'grid-3' | 'wrap'
  size?: 'xs' | 'sm'
  onSelect: (value: T) => void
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
          <span className="flex items-center justify-between gap-2">
            <span>{legend}</span>
            {legendExtra}
          </span>
        ) : (
          legend
        )}
      </legend>
      <div className={layoutClass}>
        {options.map((opt) => (
          <label
            key={opt.value}
            data-tone={tone}
            className={`ft-radio-chip ${sizeClass}`}
          >
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={value === opt.value}
              required={required}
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

function TemperatureField({
  id,
  value,
  readOnly,
  presetChips,
  onChange,
}: {
  id: string
  value: string
  readOnly: boolean
  presetChips?: ReactNode
  onChange: (val: string) => void
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
        체온 (℃, 선택)
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step="0.1"
        min={30}
        max={45}
        disabled={readOnly}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
      />
      {presetChips}
    </div>
  )
}

export function EntryFieldsSection({
  activityType,
  supportsTimer,
  form,
  prefill,
  readOnly = false,
  hadSavedEndedAt = false,
  allowClearEndedAt = true,
  presets,
  onChange,
  onStartedAtChange,
}: EntryFieldsSectionProps) {
  const idPrefix = useId()
  const { code, field_schema: fieldSchema } = activityType
  const recommendedSide = prefill?.breastfeeding_last_side
    ? getOppositeBreastfeedingSide(prefill.breastfeeding_last_side)
    : null

  const updateCustomField = (key: string, value: string | boolean) => {
    onChange({
      customDetails: {
        ...form.customDetails,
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

  return (
    <>
      {code === 'sleep' && (
        <RadioChipGroup
          legend="수면 구분 (19:00~05:00 밤잠 자동 제안)"
          name={`${idPrefix}-sleep-type`}
          options={(['밤잠', '낮잠'] as const satisfies readonly SleepType[]).map((o) => ({
            label: o,
            value: o,
          }))}
          value={form.sleepType}
          disabled={readOnly}
          onSelect={(option) => onChange({ sleepType: option, sleepManuallySet: true })}
        />
      )}

      {code === 'breastfeeding' && (
        <RadioChipGroup
          legend="수유 방향"
          legendExtra={
            prefill?.breastfeeding_last_side && recommendedSide ? (
              <span className="rounded-full border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-2.5 py-0.5 ft-text-xs font-semibold text-[var(--ft-warn-text)]">
                직전: {prefill.breastfeeding_last_side} → 반대편({recommendedSide}) 추천
              </span>
            ) : undefined
          }
          name={`${idPrefix}-breastfeeding-side`}
          options={(['좌', '우'] as const satisfies readonly BreastfeedingSide[]).map((o) => ({
            label: o,
            value: o,
          }))}
          value={form.side}
          disabled={readOnly}
          tone="pink"
          onSelect={(option) => onChange({ side: option })}
        />
      )}

      {code === 'formula' && (
        <div>
          <label htmlFor={`${idPrefix}-formula-amount`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
            수유량 (ml, 선택)
          </label>
          <input
            id={`${idPrefix}-formula-amount`}
            type="number"
            inputMode="numeric"
            min={1}
            max={2000}
            disabled={readOnly}
            value={form.amountMl}
            data-error={`${idPrefix}-formula-amount-error`}
            onChange={(e) => onChange({ amountMl: e.target.value })}
            className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2.5 text-sm font-semibold text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
          />
          <p id={`${idPrefix}-formula-amount-error`} className="ft-field-error">
            수유량을 입력하세요 (1~2000ml).
          </p>
          {renderPresetChips('amount_ml', 'replace', form.amountMl, (amountMl) =>
            onChange({ amountMl }),
          )}
        </div>
      )}

      {code === 'baby_food' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor={`${idPrefix}-baby-food-menu`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
              메뉴 (선택)
            </label>
            <input
              id={`${idPrefix}-baby-food-menu`}
              type="text"
              disabled={readOnly}
              value={form.menu}
              data-error={`${idPrefix}-baby-food-menu-error`}
              onChange={(e) => onChange({ menu: e.target.value })}
              placeholder="예: 소고기 미음"
              className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
            />
            <p id={`${idPrefix}-baby-food-menu-error`} className="ft-field-error">
              메뉴를 입력하세요.
            </p>
            {renderPresetChips('menu', 'append', form.menu, (menu) => onChange({ menu }))}
          </div>
          <div>
            <label htmlFor={`${idPrefix}-baby-food-g`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
              양 (g, 선택)
            </label>
            <input
              id={`${idPrefix}-baby-food-g`}
              type="number"
              inputMode="numeric"
              min={1}
              max={2000}
              disabled={readOnly}
              value={form.amountG}
              onChange={(e) => onChange({ amountG: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
            />
            {renderPresetChips('amount_g', 'replace', form.amountG, (amountG) =>
              onChange({ amountG }),
            )}
          </div>
        </div>
      )}

      {code === 'diaper' && (
        <RadioChipGroup
          legend="기저귀 구분"
          name={`${idPrefix}-diaper-type`}
          options={(['소변', '대변', '혼합'] as const satisfies readonly DiaperType[]).map((o) => ({
            label: o,
            value: o,
          }))}
          value={form.diaperType}
          disabled={readOnly}
          tone="teal"
          layout="grid-3"
          onSelect={(option) => onChange({ diaperType: option })}
        />
      )}

      {code === 'medication' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`${idPrefix}-med-name`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                약명 (선택)
              </label>
              <input
                id={`${idPrefix}-med-name`}
                type="text"
                disabled={readOnly}
                value={form.medicineName}
                data-error={`${idPrefix}-med-name-error`}
                onChange={(e) => onChange({ medicineName: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
              />
              <p id={`${idPrefix}-med-name-error`} className="ft-field-error">
                약명을 입력하세요.
              </p>
              {renderPresetChips('medicine_name', 'replace', form.medicineName, (medicineName) =>
                onChange({ medicineName }),
              )}
            </div>
            <div>
              <label htmlFor={`${idPrefix}-med-dosage`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                용량 (선택)
              </label>
              <input
                id={`${idPrefix}-med-dosage`}
                type="text"
                disabled={readOnly}
                value={form.dosage}
                data-error={`${idPrefix}-med-dosage-error`}
                onChange={(e) => onChange({ dosage: e.target.value })}
                placeholder="예: 5ml"
                className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
              />
              <p id={`${idPrefix}-med-dosage-error`} className="ft-field-error">
                용량을 입력하세요.
              </p>
              {renderPresetChips('dosage', 'replace', form.dosage, (dosage) =>
                onChange({ dosage }),
              )}
            </div>
          </div>
          <TemperatureField
            id={`${idPrefix}-med-temp`}
            value={form.temperatureC}
            readOnly={readOnly}
            presetChips={renderPresetChips('temperature_c', 'replace', form.temperatureC, (temperatureC) =>
              onChange({ temperatureC }),
            )}
            onChange={(temperatureC) => onChange({ temperatureC })}
          />
        </div>
      )}

      {code === 'hospital' && (
        <div className="space-y-3">
          <div>
            <label htmlFor={`${idPrefix}-hosp-name`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
              병원명 (선택)
            </label>
            <input
              id={`${idPrefix}-hosp-name`}
              type="text"
              disabled={readOnly}
              value={form.hospitalName}
              data-error={`${idPrefix}-hosp-name-error`}
              onChange={(e) => onChange({ hospitalName: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
            />
            <p id={`${idPrefix}-hosp-name-error`} className="ft-field-error">
              병원명을 입력하세요.
            </p>
            {renderPresetChips('hospital_name', 'replace', form.hospitalName, (hospitalName) =>
              onChange({ hospitalName }),
            )}
          </div>
          <div>
            <label htmlFor={`${idPrefix}-hosp-diag`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
              진료 내용 (선택)
            </label>
            <input
              id={`${idPrefix}-hosp-diag`}
              type="text"
              disabled={readOnly}
              value={form.diagnosis}
              data-error={`${idPrefix}-hosp-diag-error`}
              onChange={(e) => onChange({ diagnosis: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
            />
            <p id={`${idPrefix}-hosp-diag-error`} className="ft-field-error">
              진료 내용을 입력하세요.
            </p>
            {renderPresetChips('diagnosis', 'append', form.diagnosis, (diagnosis) =>
              onChange({ diagnosis }),
            )}
          </div>
          <TemperatureField
            id={`${idPrefix}-hosp-temp`}
            value={form.temperatureC}
            readOnly={readOnly}
            presetChips={renderPresetChips('temperature_c', 'replace', form.temperatureC, (temperatureC) =>
              onChange({ temperatureC }),
            )}
            onChange={(temperatureC) => onChange({ temperatureC })}
          />
        </div>
      )}

      {Array.isArray(fieldSchema) && fieldSchema.length > 0 && (
        <div className="space-y-3">
          {fieldSchema.map((field) => {
            const rawVal = form.customDetails[field.key]
            const strVal = typeof rawVal === 'string' ? rawVal : ''
            const inputId = `${idPrefix}-custom-field-${field.key}`
            const labelText = `${field.label}${field.unit ? ` (${field.unit})` : ''}${field.required ? ' *' : ''}`

            if (field.type === 'number' || field.type === 'text') {
              return (
                <div key={field.key}>
                  <label htmlFor={inputId} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                    {labelText}
                  </label>
                  <input
                    id={inputId}
                    type={field.type}
                    inputMode={field.type === 'number' ? 'decimal' : undefined}
                    step={field.type === 'number' ? 'any' : undefined}
                    required={field.required}
                    disabled={readOnly}
                    value={strVal}
                    data-error={field.required ? `${inputId}-error` : undefined}
                    onChange={(e) => updateCustomField(field.key, e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
                  />
                  {field.required && (
                    <p id={`${inputId}-error`} className="ft-field-error">
                      {field.label} 값을 입력하세요.
                    </p>
                  )}
                  {renderPresetChips(
                    field.key,
                    field.type === 'text' ? 'append' : 'replace',
                    strVal,
                    (val) => updateCustomField(field.key, val),
                  )}
                </div>
              )
            }

            if (field.type === 'select') {
              const options = field.options ?? []
              if (field.display_mode === 'dropdown') {
                return (
                  <div key={field.key}>
                    <label htmlFor={inputId} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                      {labelText}
                    </label>
                    <select
                      id={inputId}
                      required={field.required}
                      disabled={readOnly}
                      value={strVal}
                      onChange={(e) => updateCustomField(field.key, e.target.value)}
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

              return (
                <RadioChipGroup
                  key={field.key}
                  legend={labelText}
                  name={`${idPrefix}-custom-${field.key}`}
                  options={options.map((opt) => ({ label: opt, value: opt }))}
                  value={strVal || null}
                  disabled={readOnly}
                  required={field.required}
                  layout="wrap"
                  size="xs"
                  onSelect={(opt) => updateCustomField(field.key, opt)}
                />
              )
            }

            return (
              <RadioChipGroup
                key={field.key}
                legend={labelText}
                name={`${idPrefix}-custom-${field.key}`}
                options={[
                  { label: '예', value: 'true' },
                  { label: '아니오', value: 'false' },
                ]}
                value={typeof rawVal === 'boolean' ? String(rawVal) : null}
                disabled={readOnly}
                required={field.required}
                size="xs"
                onSelect={(val) => updateCustomField(field.key, val === 'true')}
              />
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idPrefix}-started-at`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
            시작 시각
          </label>
          <input
            id={`${idPrefix}-started-at`}
            type="datetime-local"
            required
            disabled={readOnly}
            value={form.startedAt}
            onChange={(e) => onStartedAtChange(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
          />
        </div>
        {supportsTimer && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={`${idPrefix}-ended-at`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
                종료 시각 (선택)
              </label>
              {allowClearEndedAt && !readOnly && form.endedAt !== '' && (
                <button
                  type="button"
                  aria-label="종료 시각 삭제"
                  onClick={() => onChange({ endedAt: '' })}
                  className="text-xs font-semibold text-[var(--ft-danger-text)] hover:opacity-80"
                >
                  삭제
                </button>
              )}
            </div>
            <input
              id={`${idPrefix}-ended-at`}
              type="datetime-local"
              disabled={readOnly}
              value={form.endedAt}
              onChange={(e) => onChange({ endedAt: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
            />
          </div>
        )}
      </div>

      {supportsTimer && !readOnly && hadSavedEndedAt && form.endedAt === '' && (
        <p
          role="status"
          className="rounded-xl border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-warn-text)]"
        >
          종료 시각을 비우고 저장하면 진행 중 타이머로 전환됩니다.
        </p>
      )}

      <div>
        <label htmlFor={`${idPrefix}-memo`} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
          {code === 'memo' ? '메모 내용' : '메모 (선택)'}
        </label>
        <textarea
          id={`${idPrefix}-memo`}
          rows={2}
          required={code === 'memo'}
          disabled={readOnly}
          value={form.memo}
          data-error={code === 'memo' ? `${idPrefix}-memo-error` : undefined}
          onChange={(e) => onChange({ memo: e.target.value })}
          placeholder="특이사항을 입력하세요"
          className="ft-textarea-autosize mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] disabled:bg-[var(--ft-bg-subtle)]"
        />
        {code === 'memo' && (
          <p id={`${idPrefix}-memo-error`} className="ft-field-error">
            메모 내용을 입력하세요.
          </p>
        )}
        {renderPresetChips('memo', 'append', form.memo, (memo) => onChange({ memo }))}
      </div>
    </>
  )
}
