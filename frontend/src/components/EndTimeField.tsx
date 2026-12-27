import { useId } from 'react'
import type { EntryEndTimeControlState } from '../hooks/useEntryTimeRange'
import { DURATION_NUDGE_OPTIONS } from '../utils/timeAdjustment'
import {
  CONTROL_FOCUS_RING_CLASS,
  ENTRY_DATETIME_INPUT_CLASS,
  ENTRY_TIME_NOW_BTN_CLASS,
  ENTRY_TIME_STEPPER_BTN_CLASS,
  ENTRY_TIME_STEPPER_GROUP_CLASS,
  ENTRY_WARN_STATUS_CLASS,
} from './layoutStyles'

interface EndTimeFieldProps {
  control: EntryEndTimeControlState
  allowClearEndedAt?: boolean
}

export function EndTimeField({
  control,
  allowClearEndedAt = true,
}: EndTimeFieldProps) {
  const inputId = useId()
  const statusId = useId()
  const { readOnly, statusMessage } = control

  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={inputId}
          className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
        >
          종료 시각 (선택)
        </label>
        {!readOnly && (
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-label="종료 시각 지금"
              onClick={control.onSetNow}
              className={ENTRY_TIME_NOW_BTN_CLASS}
            >
              지금
            </button>
            {allowClearEndedAt && control.value !== '' && (
              <button
                type="button"
                aria-label="종료 시각 삭제"
                onClick={control.onClear}
                className={`ft-touch-target inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-2 text-xs font-semibold text-[var(--ft-danger-text)] transition hover:bg-[var(--ft-danger-bg)] ${CONTROL_FOCUS_RING_CLASS}`}
              >
                삭제
              </button>
            )}
          </div>
        )}
      </div>
      <input
        id={inputId}
        type="datetime-local"
        disabled={readOnly}
        value={control.value}
        aria-describedby={statusMessage ? statusId : undefined}
        onChange={(e) => control.onInputChange(e.target.value)}
        className={ENTRY_DATETIME_INPUT_CLASS}
      />
      {!readOnly && (
        <div className="mt-1.5">
          <p aria-hidden="true" className="mb-1 ft-text-xs font-medium text-[var(--ft-text-muted)]">
            소요 시간 조절
          </p>
          <div
            role="group"
            aria-label="소요 시간 조절"
            className={ENTRY_TIME_STEPPER_GROUP_CLASS}
          >
            {DURATION_NUDGE_OPTIONS.map((opt) => (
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
        </div>
      )}
      {statusMessage && (
        <p id={statusId} role="status" className={`mt-1.5 ${ENTRY_WARN_STATUS_CLASS}`}>
          {statusMessage}
        </p>
      )}
    </div>
  )
}
