import { useCallback, useEffect, useRef, useState } from 'react'
import type { EntryItem, EntryPrefillHints } from '../types/tracker'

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

export function useTrackerEntries(trackerId: number | null) {
  const [entries, setEntries] = useState<EntryItem[]>([])
  const [prefill, setPrefill] = useState<EntryPrefillHints>(EMPTY_PREFILL)
  const [undoToast, setUndoToast] = useState<{ entryId: number; name: string } | null>(null)
  const undoTimerRef = useRef<number | null>(null)

  const refreshTrackerData = useCallback(async () => {
    if (trackerId === null) return
    const [entryList, prefillHints] = await Promise.all([
      fetchTrackerEntries(trackerId),
      fetchTrackerPrefill(trackerId),
    ])
    setEntries(entryList)
    setPrefill(prefillHints)
  }, [trackerId])

  useEffect(() => {
    if (trackerId === null) return
    let cancelled = false
    async function load() {
      const tid = trackerId as number
      const [entryList, prefillHints] = await Promise.all([
        fetchTrackerEntries(tid),
        fetchTrackerPrefill(tid),
      ])
      if (!cancelled) {
        setEntries(entryList)
        setPrefill(prefillHints)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [trackerId])

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current)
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

  return {
    entries,
    prefill,
    undoToast,
    refreshTrackerData,
    handleSoftDeleted,
    handleUndoDelete,
  }
}
