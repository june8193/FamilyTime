import { useState } from 'react'
import {
  getEndTimeStepperState,
  isAtOrAfterNowMinute,
  nudgeEndTimeDuration,
  nudgeStartTime,
  parseLocalDateTimeMinutesMs,
  setEndTimeToNow,
  setStartTimeToNow,
  type EndTimeAdjustmentResult,
  type StartTimeAdjustmentResult,
} from '../utils/timeAdjustment'
import { useActionClock } from './useActionClock'

export interface UseEntryTimeRangeOptions {
  startedAt: string
  endedAt?: string
  supportsTimer?: boolean
  readOnly?: boolean
  now?: () => number
  onStartedAtChange: (nextStartedAt: string) => void
  onEndedAtChange?: (nextEndedAt: string) => void
}

export interface EntryTimeControlState {
  value: string
  plusDisabled: boolean
  minusDisabled: boolean
  statusMessage: string | null
  onInputChange: (nextValue: string) => void
  onSetNow: () => void
  onNudge: (deltaMinutes: number) => void
}

export interface EntryEndTimeControlState extends EntryTimeControlState {
  onClear: () => void
}

export interface EntryTimeRangeState {
  start: EntryTimeControlState
  end: EntryEndTimeControlState
}

interface StartStatusFeedback {
  message: string
  linkedEndedAt?: string
  fallbackMessage?: string | null
}

/**
 * Owns start/end time pair adjustments, action clock updates, clamping,
 * reversal prevention, and linked status feedback lifecycle.
 */
export function useEntryTimeRange({
  startedAt,
  endedAt,
  supportsTimer = false,
  readOnly = false,
  now,
  onStartedAtChange,
  onEndedAtChange,
}: UseEntryTimeRangeOptions): EntryTimeRangeState {
  const normalizedEndedAt = endedAt ?? ''
  const [startStatusFeedback, setStartStatusFeedback] = useState<StartStatusFeedback | null>(null)
  const [endStatusMessage, setEndStatusMessage] = useState<string | null>(null)
  const [trackedStartedAt, setTrackedStartedAt] = useState(startedAt)
  const [trackedEndedAt, setTrackedEndedAt] = useState(endedAt)
  const getNow = now ?? Date.now
  const { currentNowMs: clockNowMs, recordActionNow } = useActionClock(
    !readOnly && now === undefined,
  )
  const currentNowMs = now ? now() : clockNowMs

  if (trackedStartedAt !== startedAt) {
    setTrackedStartedAt(startedAt)
    if (endStatusMessage !== null) {
      setEndStatusMessage(null)
    }
  }

  if (trackedEndedAt !== endedAt) {
    setTrackedEndedAt(endedAt)
    if (
      startStatusFeedback?.linkedEndedAt !== undefined &&
      startStatusFeedback.linkedEndedAt !== endedAt
    ) {
      setStartStatusFeedback(
        startStatusFeedback.fallbackMessage
          ? { message: startStatusFeedback.fallbackMessage }
          : null,
      )
    }
  }

  const hasValidStart = parseLocalDateTimeMinutesMs(startedAt) !== null
  const startAtOrAfterNow = isAtOrAfterNowMinute(startedAt, currentNowMs)
  const endStepper = getEndTimeStepperState(startedAt, normalizedEndedAt, currentNowMs)

  const applyStartAdjustment = (result: StartTimeAdjustmentResult | null, nowMs: number) => {
    recordActionNow(nowMs)
    if (!result) return
    setStartStatusFeedback(
      result.statusMessage
        ? {
            message: result.statusMessage,
            linkedEndedAt: result.endedAt,
            fallbackMessage: result.endedAt !== undefined ? result.clampMessage : null,
          }
        : null,
    )
    onStartedAtChange(result.startedAt)
    if (result.endedAt !== undefined && onEndedAtChange) {
      onEndedAtChange(result.endedAt)
    }
  }

  const applyEndAdjustment = (result: EndTimeAdjustmentResult | null, nowMs: number) => {
    recordActionNow(nowMs)
    if (!result) return
    setEndStatusMessage(result.statusMessage)
    onEndedAtChange?.(result.endedAt)
  }

  return {
    start: {
      value: startedAt,
      plusDisabled: !hasValidStart || startAtOrAfterNow,
      minusDisabled: !hasValidStart,
      statusMessage: readOnly ? null : (startStatusFeedback?.message ?? null),
      onInputChange: (nextValue) => {
        if (readOnly) return
        setStartStatusFeedback(null)
        onStartedAtChange(nextValue)
      },
      onSetNow: () => {
        if (readOnly) return
        const nowMs = getNow()
        applyStartAdjustment(setStartTimeToNow({ endedAt, supportsTimer, nowMs }), nowMs)
      },
      onNudge: (deltaMinutes) => {
        if (readOnly) return
        const nowMs = getNow()
        applyStartAdjustment(
          nudgeStartTime(startedAt, deltaMinutes, { endedAt, supportsTimer, nowMs }),
          nowMs,
        )
      },
    },
    end: {
      value: normalizedEndedAt,
      plusDisabled: endStepper.plusDisabled,
      minusDisabled: endStepper.minusDisabled,
      statusMessage: readOnly || !supportsTimer ? null : endStatusMessage,
      onInputChange: (nextValue) => {
        if (readOnly || !supportsTimer) return
        setEndStatusMessage(null)
        onEndedAtChange?.(nextValue)
      },
      onSetNow: () => {
        if (readOnly || !supportsTimer) return
        const nowMs = getNow()
        applyEndAdjustment(setEndTimeToNow({ startedAt, nowMs }), nowMs)
      },
      onNudge: (deltaMinutes) => {
        if (readOnly || !supportsTimer) return
        const nowMs = getNow()
        applyEndAdjustment(
          nudgeEndTimeDuration(normalizedEndedAt, deltaMinutes, { startedAt, nowMs }),
          nowMs,
        )
      },
      onClear: () => {
        if (readOnly || !supportsTimer) return
        setEndStatusMessage(null)
        onEndedAtChange?.('')
      },
    },
  }
}
