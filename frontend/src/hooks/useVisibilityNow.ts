import { useEffect, useState } from 'react'

/**
 * Returns a reactive `Date.now()` timestamp that ticks at `intervalMs` only
 * while `document.visibilityState` is not `'hidden'`, pausing in background
 * tabs and immediately resyncing on foreground return.
 */
export function useVisibilityNow(intervalMs: number, enabled = true): number {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (!enabled) return

    let id: number | null = null
    const start = () => {
      if (id !== null || document.visibilityState === 'hidden') return
      id = window.setInterval(() => {
        setNowMs(Date.now())
      }, intervalMs)
    }
    const stop = () => {
      if (id === null) return
      window.clearInterval(id)
      id = null
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stop()
      } else {
        setNowMs(Date.now())
        start()
      }
    }

    start()
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [intervalMs, enabled])

  return nowMs
}
