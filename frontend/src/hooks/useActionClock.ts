import { useState } from 'react'
import { useVisibilityNow } from './useVisibilityNow'

interface ActionClockSnapshot {
  nowMs: number
  tickSnapshotMs: number
}

const ACTION_CLOCK_INTERVAL_MS = 15_000

/**
 * Tracks a live visibility-aware clock while overriding it immediately on
 * user actions so disabled states re-evaluate before the next periodic tick.
 */
export function useActionClock(enabled: boolean) {
  const tickNowMs = useVisibilityNow(ACTION_CLOCK_INTERVAL_MS, enabled)
  const [lastActionClock, setLastActionClock] = useState<ActionClockSnapshot | null>(null)

  const currentNowMs =
    lastActionClock && lastActionClock.tickSnapshotMs === tickNowMs
      ? lastActionClock.nowMs
      : tickNowMs

  const recordActionNow = (nowMs: number) => {
    setLastActionClock({ nowMs, tickSnapshotMs: tickNowMs })
  }

  return { currentNowMs, recordActionNow }
}
