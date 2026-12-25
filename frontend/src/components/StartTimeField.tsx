import { useId, useState } from 'react'
import { useActionClock } from '../hooks/useActionClock'
import {
  START_TIME_NUDGE_OPTIONS,
  isAtOrAfterNowMinute,
  nudgeStartTime,
  parseLocalDateTimeMinutesMs,
  setStartTimeToNow,
  type StartTimeAdjustmentResult,
} from '../utils/timeAdjustment'
import {
  ENTRY_DATETIME_INPUT_CLASS,
  ENTRY_TIME_NOW_BTN_CLASS,
  ENTRY_TIME_STEPPER_BTN_CLASS,
  ENTRY_TIME_STEPPER_GROUP_CLASS,
  ENTRY_WARN_STATUS_CLASS,
} from './layoutStyles'

interface StartTimeFieldProps {
  label: string
  value: string
  endedAt?: string
  supportsTimer?: boolean
  readOnly?: boolean
  onChange: (nextValue: string) => void
  onAdjustEndedAt?: (nextEndedAt: string) => void
}

interface StatusFeedback {
  message: string
  linkedEndedAt?: string
  fallbackMessage?: string | null
}

export function StartTimeField({
  label,
  value,
  endedAt,
  supportsTimer = false,
  readOnly = false,
  onChange,
  onAdjustEndedAt,
}: StartTimeFieldProps) {
  const inputId = useId()
  const statusId = useId()
  const [statusFeedback, setStatusFeedback] = useState<StatusFeedback | null>(null)
  const [trackedEndedAt, setTrackedEndedAt] = useState(endedAt)
  const { currentNowMs, recordActionNow } = useActionClock(!readOnly)

  if (trackedEndedAt !== endedAt) {
    setTrackedEndedAt(endedAt)
    if (statusFeedback?.linkedEndedAt !== undefined && statusFeedback.linkedEndedAt !== endedAt) {
      setStatusFeedback(
        statusFeedback.fallbackMessage ? { message: statusFeedback.fallbackMessage } : null,
      )
    }
  }

  const hasValidValue = parseLocalDateTimeMinutesMs(value) !== null
  const atOrAfterNow = isAtOrAfterNowMinute(value, currentNowMs)
  const statusMessage = statusFeedback?.message ?? null

  const applyAdjustment = (result: StartTimeAdjustmentResult | null, nowMs: number) => {
    recordActionNow(nowMs)
    if (!result) return
    setStatusFeedback(
      result.statusMessage
        ? {
            message: result.statusMessage,
            linkedEndedAt: result.endedAt,
            fallbackMessage: result.endedAt !== undefined ? result.clampMessage : null,
          }
        : null,
    )
    onChange(result.startedAt)
    if (result.endedAt !== undefined && onAdjustEndedAt) {
      onAdjustEndedAt(result.endedAt)
    }
  }

  const handleNowClick = () => {
    const nowMs = Date.now()
    applyAdjustment(setStartTimeToNow({ endedAt, supportsTimer, nowMs }), nowMs)
  }

  const handleNudgeClick = (deltaMinutes: number) => {
    const nowMs = Date.now()
    applyAdjustment(nudgeStartTime(value, deltaMinutes, { endedAt, supportsTimer, nowMs }), nowMs)
  }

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
            onClick={handleNowClick}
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
        value={value}
        aria-describedby={!readOnly && statusMessage ? statusId : undefined}
        onChange={(e) => {
          setStatusFeedback(null)
          onChange(e.target.value)
        }}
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
              disabled={!hasValidValue || (opt.deltaMinutes > 0 && atOrAfterNow)}
              onClick={() => handleNudgeClick(opt.deltaMinutes)}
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
