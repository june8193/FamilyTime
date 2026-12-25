import { useId, useState } from 'react'
import { useVisibilityNow } from '../hooks/useVisibilityNow'
import {
  START_TIME_NUDGE_OPTIONS,
  isAtOrAfterNowMinute,
  nudgeStartTime,
  parseLocalDateTimeMinutesMs,
  setStartTimeToNow,
  type StartTimeAdjustmentResult,
} from '../utils/timeAdjustment'
import { ENTRY_DATETIME_INPUT_CLASS, ENTRY_WARN_STATUS_CLASS } from './layoutStyles'

interface StartTimeFieldProps {
  label: string
  value: string
  endedAt?: string
  supportsTimer?: boolean
  readOnly?: boolean
  onChange: (nextValue: string) => void
  onAdjustEndedAt?: (nextEndedAt: string) => void
}

interface ActionClockSnapshot {
  nowMs: number
  tickSnapshotMs: number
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
  const tickNowMs = useVisibilityNow(15_000, !readOnly)
  // Captures the click-time clock so `+` buttons re-evaluate immediately before the next 15s tick.
  const [lastActionClock, setLastActionClock] = useState<ActionClockSnapshot | null>(null)

  if (trackedEndedAt !== endedAt) {
    setTrackedEndedAt(endedAt)
    if (statusFeedback?.linkedEndedAt !== undefined && statusFeedback.linkedEndedAt !== endedAt) {
      setStatusFeedback(
        statusFeedback.fallbackMessage ? { message: statusFeedback.fallbackMessage } : null,
      )
    }
  }

  const currentNowMs =
    lastActionClock && lastActionClock.tickSnapshotMs === tickNowMs
      ? lastActionClock.nowMs
      : tickNowMs
  const hasValidValue = parseLocalDateTimeMinutesMs(value) !== null
  const atOrAfterNow = isAtOrAfterNowMinute(value, currentNowMs)
  const statusMessage = statusFeedback?.message ?? null

  const applyAdjustment = (result: StartTimeAdjustmentResult | null, nowMs: number) => {
    setLastActionClock({ nowMs, tickSnapshotMs: tickNowMs })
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
            className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--ft-accent-text)] hover:bg-[var(--ft-accent-soft)]"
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
          className="mt-1.5 grid grid-cols-3 gap-1.5 sm:grid-cols-6"
        >
          {START_TIME_NUDGE_OPTIONS.map((opt) => (
            <button
              key={opt.label}
              type="button"
              disabled={!hasValidValue || (opt.deltaMinutes > 0 && atOrAfterNow)}
              onClick={() => handleNudgeClick(opt.deltaMinutes)}
              className="min-w-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-1.5 py-1.5 text-center text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums hover:bg-[var(--ft-bg-muted)] disabled:cursor-not-allowed disabled:opacity-45"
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
