import { useId } from 'react'
import type { EntryTimeControlState } from '../hooks/useEntryTimeRange'
import { START_TIME_NUDGE_OPTIONS } from '../utils/timeAdjustment'
import {
  ENTRY_DATETIME_INPUT_CLASS,
  ENTRY_TIME_NOW_BTN_CLASS,
  ENTRY_TIME_STEPPER_BTN_CLASS,
  ENTRY_TIME_STEPPER_GROUP_CLASS,
  ENTRY_WARN_STATUS_CLASS,
} from './layoutStyles'

interface StartTimeFieldProps {
  label: string
  control: EntryTimeControlState
  readOnly?: boolean
}

export function StartTimeField({
  label,
  control,
  readOnly = false,
}: StartTimeFieldProps) {
  const inputId = useId()
  const statusId = useId()
  const { statusMessage } = control

  return (
    <div className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
        >
          {label}
        </label>
        {!readOnly && (
          <button
            type="button"
            aria-label={`${label} 지금`}
            onClick={control.onSetNow}
            className={ENTRY_TIME_NOW_BTN_CLASS}
          >
            지금
          </button>
        )}
      </div>
      <input
        id={inputId}
        type="datetime-local"
        required
        disabled={readOnly}
        value={control.value}
        aria-describedby={!readOnly && statusMessage ? statusId : undefined}
        onChange={(e) => control.onInputChange(e.target.value)}
        className={ENTRY_DATETIME_INPUT_CLASS}
      />
      {!readOnly && (
        <div
          role="group"
          aria-label={`${label} 상대 증감`}
          className={`mt-1.5 ${ENTRY_TIME_STEPPER_GROUP_CLASS}`}
        >
          {START_TIME_NUDGE_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              disabled={opt.deltaMinutes > 0 ? control.plusDisabled : control.minusDisabled}
              onClick={() => control.onNudge(opt.deltaMinutes)}
              className={ENTRY_TIME_STEPPER_BTN_CLASS}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
      {!readOnly && statusMessage && (
        <p id={statusId} role="status" className={`mt-1.5 ${ENTRY_WARN_STATUS_CLASS}`}>
          {statusMessage}
        </p>
      )}
    </div>
  )
}
