import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import type {
  ActivityTypeItem,
  EntryItem,
  EntryPrefillHints,
  RoutineRuleItem,
  TrackerNoticeItem,
} from '../types/tracker'
import { readErrorDetail } from '../utils/api'
import { buildDirectEntryDetails } from '../utils/babycare'

function clearTimerRef(timerRef: MutableRefObject<number | null>) {
  if (timerRef.current !== null) {
    window.clearTimeout(timerRef.current)
    timerRef.current = null
  }
}

function scheduleTimerRef(
  timerRef: MutableRefObject<number | null>,
  delayMs: number,
  onExpire: () => void,
) {
  clearTimerRef(timerRef)
  timerRef.current = window.setTimeout(() => {
    timerRef.current = null
    onExpire()
  }, delayMs)
}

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

async function fetchRoutineRules(trackerId: number): Promise<RoutineRuleItem[]> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/routine-rules`, {
      credentials: 'include',
    })
    if (!res.ok) return []
    const data: unknown = await res.json()
    return Array.isArray(data) ? (data as RoutineRuleItem[]) : []
  } catch {
    return []
  }
}

async function fetchNotices(trackerId: number): Promise<TrackerNoticeItem[]> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/notices`, {
      credentials: 'include',
    })
    if (!res.ok) return []
    const data: unknown = await res.json()
    return Array.isArray(data) ? (data as TrackerNoticeItem[]) : []
  } catch {
    return []
  }
}

async function fetchTrackerSnapshot(trackerId: number) {
  const [entryList, prefillHints, timerList, ruleList, noticeList] = await Promise.all([
    fetchTrackerEntries(trackerId),
    fetchTrackerPrefill(trackerId),
    fetchActiveTimers(trackerId),
    fetchRoutineRules(trackerId),
    fetchNotices(trackerId),
  ])
  return { entryList, prefillHints, timerList, ruleList, noticeList }
}

export function useTrackerEntries(trackerId: number | null) {
  const [entries, setEntries] = useState<EntryItem[]>([])
  const [activeTimers, setActiveTimers] = useState<EntryItem[]>([])
  const [routineRules, setRoutineRules] = useState<RoutineRuleItem[]>([])
  const [notices, setNotices] = useState<TrackerNoticeItem[]>([])
  const [prefill, setPrefill] = useState<EntryPrefillHints>(EMPTY_PREFILL)
  const [undoToast, setUndoToast] = useState<{ entryId: number; name: string } | null>(null)
  const [statusToast, setStatusToast] = useState<string | null>(null)
  const [alertToast, setAlertToast] = useState<string | null>(null)
  const [quickSubmitting, setQuickSubmitting] = useState(false)
  const quickSubmittingRef = useRef(false)
  const undoTimerRef = useRef<number | null>(null)
  const statusTimerRef = useRef<number | null>(null)
  const alertTimerRef = useRef<number | null>(null)

  const showToast = useCallback((message: string, variant: 'status' | 'alert' = 'status') => {
    const setTarget = variant === 'alert' ? setAlertToast : setStatusToast
    const timerRef = variant === 'alert' ? alertTimerRef : statusTimerRef
    setTarget((prev) => (prev === message ? `${message}\u00A0` : message))
    scheduleTimerRef(timerRef, 4500, () => setTarget(null))
  }, [])

  const dismissStatusToast = useCallback(() => {
    clearTimerRef(statusTimerRef)
    setStatusToast(null)
  }, [])

  const dismissAlertToast = useCallback(() => {
    clearTimerRef(alertTimerRef)
    setAlertToast(null)
  }, [])

  const dismissUndoToast = useCallback(() => {
    clearTimerRef(undoTimerRef)
    setUndoToast(null)
  }, [])

  const pauseUndoTimer = useCallback(() => {
    clearTimerRef(undoTimerRef)
  }, [])

  const resumeUndoTimer = useCallback(() => {
    if (!undoToast || undoTimerRef.current !== null) return
    scheduleTimerRef(undoTimerRef, 5000, () => setUndoToast(null))
  }, [undoToast])

  const applySnapshot = useCallback(
    (snapshot: Awaited<ReturnType<typeof fetchTrackerSnapshot>>) => {
      setEntries(snapshot.entryList)
      setPrefill(snapshot.prefillHints)
      setActiveTimers(snapshot.timerList)
      setRoutineRules(snapshot.ruleList)
      setNotices(snapshot.noticeList)
    },
    [],
  )

  const refreshTrackerData = useCallback(async () => {
    if (trackerId === null) return
    applySnapshot(await fetchTrackerSnapshot(trackerId))
  }, [trackerId, applySnapshot])

  useEffect(() => {
    if (trackerId === null) return
    let cancelled = false
    async function load() {
      const snapshot = await fetchTrackerSnapshot(trackerId as number)
      if (!cancelled) {
        applySnapshot(snapshot)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [trackerId, applySnapshot])

  useEffect(() => {
    if (trackerId === null) return

    let eventSource: EventSource | null = null
    if (typeof EventSource !== 'undefined') {
      eventSource = new EventSource(`/api/trackers/${trackerId}/events`)
      eventSource.addEventListener('tracker_updated', () => {
        void refreshTrackerData()
      })
      eventSource.addEventListener('routine_rules_updated', () => {
        void refreshTrackerData()
      })
      eventSource.addEventListener('notices_updated', () => {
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
      clearTimerRef(undoTimerRef)
      clearTimerRef(statusTimerRef)
      clearTimerRef(alertTimerRef)
    }
  }, [])

  const handleSoftDeleted = useCallback(
    async (deletedEntry: EntryItem) => {
      await refreshTrackerData()
      setUndoToast({ entryId: deletedEntry.id, name: deletedEntry.activity_type_name })
      scheduleTimerRef(undoTimerRef, 5000, () => setUndoToast(null))
    },
    [refreshTrackerData],
  )

  const handleUndoDelete = useCallback(async () => {
    if (!undoToast || trackerId === null) return
    clearTimerRef(undoTimerRef)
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
        showToast(message, 'alert')
      }
      await refreshTrackerData()
    },
    [trackerId, refreshTrackerData, showToast],
  )

  const runQuickAction = useCallback(
    async (params: {
      url: string
      body: Record<string, unknown>
      fallbackError: string
      refreshOn409?: boolean
    }) => {
      if (trackerId === null || quickSubmittingRef.current) return
      quickSubmittingRef.current = true
      setQuickSubmitting(true)
      try {
        const res = await fetch(params.url, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params.body),
        })
        if (!res.ok) {
          showToast(await readErrorDetail(res, params.fallbackError), 'alert')
          if (params.refreshOn409 && res.status === 409) {
            await refreshTrackerData()
          }
          return
        }
        await refreshTrackerData()
      } catch {
        showToast('네트워크 오류가 발생했습니다.', 'alert')
      } finally {
        quickSubmittingRef.current = false
        setQuickSubmitting(false)
      }
    },
    [trackerId, refreshTrackerData, showToast],
  )

  const createDirectEntry = useCallback(
    async (activityType: ActivityTypeItem) => {
      if (trackerId === null) return
      await runQuickAction({
        url: `/api/trackers/${trackerId}/entries`,
        body: {
          activity_type_id: activityType.id,
          started_at: new Date().toISOString(),
          ended_at: null,
          memo: null,
          details: buildDirectEntryDetails(activityType),
        },
        fallbackError: '기록 추가에 실패했습니다.',
      })
    },
    [trackerId, runQuickAction],
  )

  const startDirectTimer = useCallback(
    async (activityType: ActivityTypeItem) => {
      if (trackerId === null) return
      await runQuickAction({
        url: `/api/trackers/${trackerId}/timers/start`,
        body: {
          activity_type_id: activityType.id,
          started_at: new Date().toISOString(),
          memo: null,
          details: buildDirectEntryDetails(activityType, prefill),
        },
        fallbackError: '타이머 시작에 실패했습니다.',
        refreshOn409: true,
      })
    },
    [trackerId, prefill, runQuickAction],
  )

  return {
    entries,
    activeTimers,
    routineRules,
    notices,
    prefill,
    quickSubmitting,
    undoToast,
    statusToast,
    alertToast,
    showToast,
    dismissStatusToast,
    dismissAlertToast,
    dismissUndoToast,
    pauseUndoTimer,
    resumeUndoTimer,
    refreshTrackerData,
    handleSoftDeleted,
    handleUndoDelete,
    handleStopTimer,
    createDirectEntry,
    startDirectTimer,
  }
}
