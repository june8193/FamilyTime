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

interface EntryFieldsSectionProps {
  activityType: ActivityTypeDescriptor
  supportsTimer: boolean
  form: EntryFormState
  prefill?: EntryPrefillHints
  readOnly?: boolean
  hadSavedEndedAt?: boolean
  allowClearEndedAt?: boolean
  onChange: (patch: Partial<EntryFormState>) => void
  onStartedAtChange: (val: string) => void
}

function ChoiceButton({
  label,
  selected,
  disabled,
  onClick,
}: {
  label: string
  selected: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
        selected
          ? 'border-blue-600 bg-blue-50 text-blue-700'
          : 'border-stone-200 bg-stone-50 text-slate-600'
      }`}
    >
      {label}
    </button>
  )
}

function TemperatureField({
  id,
  value,
  readOnly,
  onChange,
}: {
  id: string
  value: string
  readOnly: boolean
  onChange: (val: string) => void
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-600">
        체온 (℃, 선택)
      </label>
      <input
        id={id}
        type="number"
        step="0.1"
        min={30}
        max={45}
        disabled={readOnly}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
      />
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
  onChange,
  onStartedAtChange,
}: EntryFieldsSectionProps) {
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

  return (
    <>
      {code === 'sleep' && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-600">
            수면 구분 (19:00~05:00 밤잠 자동 제안)
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(['밤잠', '낮잠'] as const satisfies readonly SleepType[]).map((option) => (
              <button
                key={option}
                type="button"
                disabled={readOnly}
                aria-pressed={form.sleepType === option}
                onClick={() => onChange({ sleepType: option, sleepManuallySet: true })}
                className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                  form.sleepType === option
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-stone-200 bg-stone-50 text-slate-600'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}

      {code === 'breastfeeding' && (
        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">수유 방향</span>
            {prefill?.breastfeeding_last_side && recommendedSide && (
              <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                직전: {prefill.breastfeeding_last_side} → 반대편({recommendedSide}) 추천
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {(['좌', '우'] as const satisfies readonly BreastfeedingSide[]).map((option) => (
              <button
                key={option}
                type="button"
                disabled={readOnly}
                aria-pressed={form.side === option}
                onClick={() => onChange({ side: option })}
                className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                  form.side === option
                    ? 'border-pink-500 bg-pink-50 text-pink-700'
                    : 'border-stone-200 bg-stone-50 text-slate-600'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}

      {code === 'formula' && (
        <div>
          <label htmlFor="formula-amount" className="block text-xs font-semibold text-slate-600">
            수유량 (ml)
          </label>
          <input
            id="formula-amount"
            type="number"
            min={1}
            max={2000}
            required
            disabled={readOnly}
            value={form.amountMl}
            onChange={(e) => onChange({ amountMl: e.target.value })}
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2.5 text-sm font-semibold text-slate-900 disabled:bg-stone-50"
          />
        </div>
      )}

      {code === 'baby_food' && (
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="baby-food-menu" className="block text-xs font-semibold text-slate-600">
              메뉴
            </label>
            <input
              id="baby-food-menu"
              type="text"
              required
              disabled={readOnly}
              value={form.menu}
              onChange={(e) => onChange({ menu: e.target.value })}
              placeholder="예: 소고기 미음"
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
            />
          </div>
          <div>
            <label htmlFor="baby-food-g" className="block text-xs font-semibold text-slate-600">
              양 (g, 선택)
            </label>
            <input
              id="baby-food-g"
              type="number"
              min={1}
              max={2000}
              disabled={readOnly}
              value={form.amountG}
              onChange={(e) => onChange({ amountG: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
            />
          </div>
        </div>
      )}

      {code === 'diaper' && (
        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-600">기저귀 구분</p>
          <div className="grid grid-cols-3 gap-2">
            {(['소변', '대변', '혼합'] as const satisfies readonly DiaperType[]).map((option) => (
              <button
                key={option}
                type="button"
                disabled={readOnly}
                aria-pressed={form.diaperType === option}
                onClick={() => onChange({ diaperType: option })}
                className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition ${
                  form.diaperType === option
                    ? 'border-teal-600 bg-teal-50 text-teal-700'
                    : 'border-stone-200 bg-stone-50 text-slate-600'
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      )}

      {code === 'medication' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="med-name" className="block text-xs font-semibold text-slate-600">
                약명
              </label>
              <input
                id="med-name"
                type="text"
                required
                disabled={readOnly}
                value={form.medicineName}
                onChange={(e) => onChange({ medicineName: e.target.value })}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
              />
            </div>
            <div>
              <label htmlFor="med-dosage" className="block text-xs font-semibold text-slate-600">
                용량
              </label>
              <input
                id="med-dosage"
                type="text"
                required
                disabled={readOnly}
                value={form.dosage}
                onChange={(e) => onChange({ dosage: e.target.value })}
                placeholder="예: 5ml"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
              />
            </div>
          </div>
          <TemperatureField
            id="med-temp"
            value={form.temperatureC}
            readOnly={readOnly}
            onChange={(temperatureC) => onChange({ temperatureC })}
          />
        </div>
      )}

      {code === 'hospital' && (
        <div className="space-y-3">
          <div>
            <label htmlFor="hosp-name" className="block text-xs font-semibold text-slate-600">
              병원명
            </label>
            <input
              id="hosp-name"
              type="text"
              required
              disabled={readOnly}
              value={form.hospitalName}
              onChange={(e) => onChange({ hospitalName: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
            />
          </div>
          <div>
            <label htmlFor="hosp-diag" className="block text-xs font-semibold text-slate-600">
              진료 내용
            </label>
            <input
              id="hosp-diag"
              type="text"
              required
              disabled={readOnly}
              value={form.diagnosis}
              onChange={(e) => onChange({ diagnosis: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
            />
          </div>
          <TemperatureField
            id="hosp-temp"
            value={form.temperatureC}
            readOnly={readOnly}
            onChange={(temperatureC) => onChange({ temperatureC })}
          />
        </div>
      )}

      {Array.isArray(fieldSchema) && fieldSchema.length > 0 && (
        <div className="space-y-3">
          {fieldSchema.map((field) => {
            const rawVal = form.customDetails[field.key]
            const strVal = typeof rawVal === 'string' ? rawVal : ''
            const inputId = `custom-field-${field.key}`
            const labelText = `${field.label}${field.unit ? ` (${field.unit})` : ''}${field.required ? ' *' : ''}`

            if (field.type === 'number' || field.type === 'text') {
              return (
                <div key={field.key}>
                  <label htmlFor={inputId} className="block text-xs font-semibold text-slate-600">
                    {labelText}
                  </label>
                  <input
                    id={inputId}
                    type={field.type}
                    step={field.type === 'number' ? 'any' : undefined}
                    required={field.required}
                    disabled={readOnly}
                    value={strVal}
                    onChange={(e) => updateCustomField(field.key, e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
                  />
                </div>
              )
            }

            if (field.type === 'select') {
              const options = field.options ?? []
              if (field.display_mode === 'dropdown') {
                return (
                  <div key={field.key}>
                    <label htmlFor={inputId} className="block text-xs font-semibold text-slate-600">
                      {labelText}
                    </label>
                    <select
                      id={inputId}
                      required={field.required}
                      disabled={readOnly}
                      value={strVal}
                      onChange={(e) => updateCustomField(field.key, e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm disabled:bg-stone-50"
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
                <div key={field.key}>
                  <p className="mb-1.5 text-xs font-semibold text-slate-600">{labelText}</p>
                  <div className="flex flex-wrap gap-2">
                    {options.map((opt) => (
                      <ChoiceButton
                        key={opt}
                        label={opt}
                        selected={strVal === opt}
                        disabled={readOnly}
                        onClick={() => updateCustomField(field.key, opt)}
                      />
                    ))}
                  </div>
                </div>
              )
            }

            return (
              <div key={field.key}>
                <p className="mb-1.5 text-xs font-semibold text-slate-600">{labelText}</p>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: '예', value: true },
                    { label: '아니오', value: false },
                  ].map((opt) => (
                    <ChoiceButton
                      key={opt.label}
                      label={opt.label}
                      selected={rawVal === opt.value}
                      disabled={readOnly}
                      onClick={() => updateCustomField(field.key, opt.value)}
                    />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div>
          <label htmlFor="entry-started-at" className="block text-xs font-semibold text-slate-600">
            시작 시각
          </label>
          <input
            id="entry-started-at"
            type="datetime-local"
            required
            disabled={readOnly}
            value={form.startedAt}
            onChange={(e) => onStartedAtChange(e.target.value)}
            className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs disabled:bg-stone-50"
          />
        </div>
        {supportsTimer && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="entry-ended-at" className="block text-xs font-semibold text-slate-600">
                종료 시각 (선택)
              </label>
              {allowClearEndedAt && !readOnly && form.endedAt !== '' && (
                <button
                  type="button"
                  aria-label="종료 시각 삭제"
                  onClick={() => onChange({ endedAt: '' })}
                  className="text-xs font-semibold text-rose-600 hover:text-rose-700"
                >
                  삭제
                </button>
              )}
            </div>
            <input
              id="entry-ended-at"
              type="datetime-local"
              disabled={readOnly}
              value={form.endedAt}
              onChange={(e) => onChange({ endedAt: e.target.value })}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-xs disabled:bg-stone-50"
            />
          </div>
        )}
      </div>

      {supportsTimer && !readOnly && hadSavedEndedAt && form.endedAt === '' && (
        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800"
        >
          종료 시각을 비우고 저장하면 진행 중 타이머로 전환됩니다.
        </p>
      )}

      <div>
        <label htmlFor="entry-memo" className="block text-xs font-semibold text-slate-600">
          {code === 'memo' ? '메모 내용' : '메모 (선택)'}
        </label>
        <textarea
          id="entry-memo"
          rows={2}
          required={code === 'memo'}
          disabled={readOnly}
          value={form.memo}
          onChange={(e) => onChange({ memo: e.target.value })}
          placeholder="특이사항을 입력하세요"
          className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm disabled:bg-stone-50"
        />
      </div>
    </>
  )
}
