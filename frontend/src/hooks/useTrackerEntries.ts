import { useCallback, useEffect, useRef, useState } from 'react'
import type { EntryItem, EntryPrefillHints } from '../types/tracker'
import { readErrorDetail } from '../utils/api'

const EMPTY_PREFILL: EntryPrefillHints = {
  breastfeeding_last_side: null,
  formula_last_amount_ml: null,
}

async function fetchTrackerEntries(trackerId: number): Promise<EntryItem[]> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/entries`, { credentials: 'include' })
    if (!res.ok) return []
    return (await res.json()) as EntryItem[]
  } catch {
    return []
  }
}

async function fetchTrackerPrefill(trackerId: number): Promise<EntryPrefillHints> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/entries/prefill`, {
      credentials: 'include',
    })
    if (!res.ok) return EMPTY_PREFILL
    return (await res.json()) as EntryPrefillHints
  } catch {
    return EMPTY_PREFILL
  }
}

async function fetchActiveTimers(trackerId: number): Promise<EntryItem[]> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/timers`, { credentials: 'include' })
    if (!res.ok) return []
    return (await res.json()) as EntryItem[]
  } catch {
    return []
  }
}

async function fetchTrackerSnapshot(trackerId: number) {
  const [entryList, prefillHints, timerList] = await Promise.all([
    fetchTrackerEntries(trackerId),
    fetchTrackerPrefill(trackerId),
    fetchActiveTimers(trackerId),
  ])
  return { entryList, prefillHints, timerList }
}

export function useTrackerEntries(trackerId: number | null) {
  const [entries, setEntries] = useState<EntryItem[]>([])
  const [activeTimers, setActiveTimers] = useState<EntryItem[]>([])
  const [prefill, setPrefill] = useState<EntryPrefillHints>(EMPTY_PREFILL)
  const [undoToast, setUndoToast] = useState<{ entryId: number; name: string } | null>(null)
  const [statusToast, setStatusToast] = useState<string | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const statusTimerRef = useRef<number | null>(null)

  const showStatusToast = useCallback((message: string) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current)
    }
    setStatusToast(message)
    statusTimerRef.current = window.setTimeout(() => {
      setStatusToast(null)
      statusTimerRef.current = null
    }, 4500)
  }, [])

  const refreshTrackerData = useCallback(async () => {
    if (trackerId === null) return
    const { entryList, prefillHints, timerList } = await fetchTrackerSnapshot(trackerId)
    setEntries(entryList)
    setPrefill(prefillHints)
    setActiveTimers(timerList)
  }, [trackerId])

  useEffect(() => {
    if (trackerId === null) return
    let cancelled = false
    async function load() {
      const { entryList, prefillHints, timerList } = await fetchTrackerSnapshot(trackerId as number)
      if (!cancelled) {
        setEntries(entryList)
        setPrefill(prefillHints)
        setActiveTimers(timerList)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [trackerId])

  useEffect(() => {
    if (trackerId === null) return

    let eventSource: EventSource | null = null
    if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource(`/api/trackers/${trackerId}/events`)
      eventSource.addEventListener('tracker_updated', () => {
        void refreshTrackerData()
      })
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshTrackerData()
      }
    }
    const handleOnline = () => {
      void refreshTrackerData()
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('online', handleOnline)

    return () => {
      eventSource?.close()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('online', handleOnline)
    }
  }, [trackerId, refreshTrackerData])

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current)
      }
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current)
      }
    }
  }, [])

  const handleSoftDeleted = useCallback(
    async (deletedEntry: EntryItem) => {
      await refreshTrackerData()
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current)
      }
      setUndoToast({ entryId: deletedEntry.id, name: deletedEntry.activity_type_name })
      undoTimerRef.current = window.setTimeout(() => {
        setUndoToast(null)
        undoTimerRef.current = null
      }, 5000)
    },
    [refreshTrackerData],
  )

  const handleUndoDelete = useCallback(async () => {
    if (!undoToast || trackerId === null) return
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    const targetId = undoToast.entryId
    setUndoToast(null)
    const res = await fetch(`/api/trackers/${trackerId}/entries/${targetId}/restore`, {
      method: 'POST',
      credentials: 'include',
    })
    if (res.ok) {
      await refreshTrackerData()
    }
  }, [trackerId, undoToast, refreshTrackerData])

  const handleStopTimer = useCallback(
    async (timer: EntryItem) => {
      if (trackerId === null) return
      const res = await fetch(`/api/trackers/${trackerId}/timers/${timer.id}/stop`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      if (!res.ok) {
        const message = await readErrorDetail(res, '타이머 종료에 실패했습니다.')
        showStatusToast(message)
      }
      await refreshTrackerData()
    },
    [trackerId, refreshTrackerData, showStatusToast],
  )

  return {
    entries,
    activeTimers,
    prefill,
    undoToast,
    statusToast,
    showStatusToast,
    refreshTrackerData,
    handleSoftDeleted,
    handleUndoDelete,
    handleStopTimer,
  }
}
