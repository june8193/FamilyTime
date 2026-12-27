import { useState } from 'react'
import {
  getEndTimeStepperState,
  getStartTimeStepperState,
  nudgeEndTimeDuration,
  nudgeStartTime,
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
  const endDisabled = readOnly || !supportsTimer
  const canAdjustEndedAt = supportsTimer && onEndedAtChange !== undefined
  const [startStatusFeedback, setStartStatusFeedback] = useState<StartStatusFeedback | null>(null)
  const [endStatusMessage, setEndStatusMessage] = useState<string | null>(null)
  const [trackedStartedAt, setTrackedStartedAt] = useState(startedAt)
  const [trackedEndedAt, setTrackedEndedAt] = useState(endedAt)
  const [trackedSupportsTimer, setTrackedSupportsTimer] = useState(supportsTimer)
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

  if (trackedSupportsTimer !== supportsTimer) {
    setTrackedSupportsTimer(supportsTimer)
    if (!supportsTimer && endStatusMessage !== null) {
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

  const startStepper = getStartTimeStepperState(startedAt, currentNowMs)
  const endStepper = getEndTimeStepperState(startedAt, normalizedEndedAt, currentNowMs)

  const runAdjustment = <TResult,>(
    disabled: boolean,
    compute: (nowMs: number) => TResult | null,
    apply: (result: TResult) => void,
  ) => {
    if (disabled) return
    const nowMs = getNow()
    recordActionNow(nowMs)
    const result = compute(nowMs)
    if (result) apply(result)
  }

  const applyStartAdjustment = (result: StartTimeAdjustmentResult) => {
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

  const applyEndAdjustment = (result: EndTimeAdjustmentResult) => {
    setEndStatusMessage(result.statusMessage)
    onEndedAtChange?.(result.endedAt)
  }

  const startOptions = (nowMs: number) => ({ endedAt, supportsTimer: canAdjustEndedAt, nowMs })

  return {
    start: {
      value: startedAt,
      plusDisabled: startStepper.plusDisabled,
      minusDisabled: startStepper.minusDisabled,
      statusMessage: readOnly ? null : (startStatusFeedback?.message ?? null),
      onInputChange: (nextValue) => {
        if (readOnly) return
        setStartStatusFeedback(null)
        onStartedAtChange(nextValue)
      },
      onSetNow: () => runAdjustment(readOnly, (nowMs) => setStartTimeToNow(startOptions(nowMs)), applyStartAdjustment),
      onNudge: (deltaMinutes) =>
        runAdjustment(
          readOnly,
          (nowMs) => nudgeStartTime(startedAt, deltaMinutes, startOptions(nowMs)),
          applyStartAdjustment,
        ),
    },
    end: {
      value: normalizedEndedAt,
      plusDisabled: endStepper.plusDisabled,
      minusDisabled: endStepper.minusDisabled,
      statusMessage: endDisabled ? null : endStatusMessage,
      onInputChange: (nextValue) => {
        if (endDisabled) return
        setEndStatusMessage(null)
        onEndedAtChange?.(nextValue)
      },
      onSetNow: () =>
        runAdjustment(
          endDisabled,
          (nowMs) => setEndTimeToNow({ startedAt, nowMs }),
          applyEndAdjustment,
        ),
      onNudge: (deltaMinutes) =>
        runAdjustment(
          endDisabled,
          (nowMs) => nudgeEndTimeDuration(normalizedEndedAt, deltaMinutes, { startedAt, nowMs }),
          applyEndAdjustment,
        ),
      onClear: () => {
        if (endDisabled) return
        setEndStatusMessage(null)
        onEndedAtChange?.('')
      },
    },
  }
}
