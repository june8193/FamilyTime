import { useId, useState } from 'react'
import { useActionClock } from '../hooks/useActionClock'
import {
  DURATION_NUDGE_OPTIONS,
  getEndTimeStepperState,
  nudgeEndTimeDuration,
  setEndTimeToNow,
  type EndTimeAdjustmentResult,
} from '../utils/timeAdjustment'
import {
  ENTRY_DATETIME_INPUT_CLASS,
  ENTRY_TIME_NOW_BTN_CLASS,
  ENTRY_TIME_STEPPER_BTN_CLASS,
  ENTRY_TIME_STEPPER_GROUP_CLASS,
  ENTRY_WARN_STATUS_CLASS,
} from './layoutStyles'

interface EndTimeFieldProps {
  startedAt: string
  value: string
  allowClearEndedAt?: boolean
  readOnly?: boolean
  onChange: (nextEndedAt: string) => void
}

export function EndTimeField({
  startedAt,
  value,
  allowClearEndedAt = true,
  readOnly = false,
  onChange,
}: EndTimeFieldProps) {
  const inputId = useId()
  const statusId = useId()
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [trackedStartedAt, setTrackedStartedAt] = useState(startedAt)
  const { currentNowMs, recordActionNow } = useActionClock(!readOnly)

  if (trackedStartedAt !== startedAt) {
    setTrackedStartedAt(startedAt)
    if (statusMessage !== null) {
      setStatusMessage(null)
    }
  }

  const { plusDisabled, minusDisabled } = getEndTimeStepperState(startedAt, value, currentNowMs)

  const applyAdjustment = (result: EndTimeAdjustmentResult | null, nowMs: number) => {
    recordActionNow(nowMs)
    if (!result) return
    setStatusMessage(result.statusMessage)
    onChange(result.endedAt)
  }

  const handleNowClick = () => {
    const nowMs = Date.now()
    applyAdjustment(setEndTimeToNow({ startedAt, nowMs }), nowMs)
  }

  const handleNudgeClick = (deltaMinutes: number) => {
    const nowMs = Date.now()
    applyAdjustment(nudgeEndTimeDuration(value, deltaMinutes, { startedAt, nowMs }), nowMs)
  }

  const handleClearClick = () => {
    setStatusMessage(null)
    onChange('')
  }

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
              onClick={handleNowClick}
              className={ENTRY_TIME_NOW_BTN_CLASS}
            >
              지금
            </button>
            {allowClearEndedAt && value !== '' && (
              <button
                type="button"
                aria-label="종료 시각 삭제"
                onClick={handleClearClick}
                className="shrink-0 whitespace-nowrap text-xs font-semibold text-[var(--ft-danger-text)] hover:opacity-80"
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
        value={value}
        aria-describedby={!readOnly && statusMessage ? statusId : undefined}
        onChange={(e) => {
          setStatusMessage(null)
          onChange(e.target.value)
        }}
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
                disabled={opt.deltaMinutes > 0 ? plusDisabled : minusDisabled}
                onClick={() => handleNudgeClick(opt.deltaMinutes)}
                className={ENTRY_TIME_STEPPER_BTN_CLASS}
              >
                {opt.label}
              </button>
            ))}
          </div>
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
