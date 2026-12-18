import type { ToastController } from '../controllers/toastController'
import {
  EMPTY_PREFILL,
  TransportError,
  type TrackerEventName,
  type TrackerTransport,
} from '../transport/trackerTransport'
import type {
  ActivityTypeItem,
  EntryItem,
  EntryPrefillHints,
  RoutineRuleItem,
  SubjectWithTrackers,
  TrackerDetail,
  TrackerNoticeItem,
} from '../types/tracker'
import { buildDirectEntryDetails } from '../utils/babycare'

export interface TrackerStoreSnapshot {
  subjects: SubjectWithTrackers[]
  loadingSubjects: boolean
  selectedTrackerId: number | null
  activeTracker: TrackerDetail | null
  entries: EntryItem[]
  activeTimers: EntryItem[]
  routineRules: RoutineRuleItem[]
  notices: TrackerNoticeItem[]
  prefill: EntryPrefillHints
  quickSubmitting: boolean
  error: string | null
}

const EMPTY_TRACKER_SLICES = {
  activeTracker: null,
  entries: [] as EntryItem[],
  activeTimers: [] as EntryItem[],
  routineRules: [] as RoutineRuleItem[],
  notices: [] as TrackerNoticeItem[],
  prefill: EMPTY_PREFILL,
  error: null,
}

export interface TrackerLiveStore {
  getSnapshot(): TrackerStoreSnapshot
  subscribe(listener: () => void): () => void
  connect(): () => void
  loadSubjects(preferredTrackerId?: number): Promise<void>
  selectTracker(trackerId: number | null): Promise<void>
  refreshTrackerData(): Promise<void>
  createDirectEntry(activityType: ActivityTypeItem): Promise<void>
  startDirectTimer(activityType: ActivityTypeItem): Promise<void>
  stopTimer(timer: EntryItem): Promise<void>
  handleSoftDeleted(deletedEntry: EntryItem): Promise<void>
  undoDelete(): Promise<void>
}

function toErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback
}

function readSettledValue<T>(
  result: PromiseSettledResult<T>,
  fallbackError: string,
  onFulfilled: (value: T) => void,
  onRejected: (message: string) => void,
) {
  if (result.status === 'fulfilled') {
    onFulfilled(result.value)
  } else {
    onRejected(toErrorMessage(result.reason, fallbackError))
  }
}

function readSettledList<T>(
  result: PromiseSettledResult<T[]>,
  fallbackError: string,
  onFulfilled: (items: T[]) => void,
  onRejected: (message: string) => void,
) {
  readSettledValue(
    result,
    fallbackError,
    (value) => onFulfilled(Array.isArray(value) ? value : []),
    onRejected,
  )
}

/**
 * Single authoritative live store for Tracker state, synchronized via TrackerTransport.
 */
export function createTrackerLiveStore(
  transport: TrackerTransport,
  toast: ToastController,
): TrackerLiveStore {
  let snapshot: TrackerStoreSnapshot = {
    subjects: [],
    loadingSubjects: true,
    selectedTrackerId: null,
    ...EMPTY_TRACKER_SLICES,
    quickSubmitting: false,
  }

  const listeners = new Set<() => void>()
  let loadGeneration = 0
  let isConnected = false
  let quickSubmittingLock = false
  let unsubscribeSse: (() => void) | null = null

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      listener()
    }
  }

  const updateSnapshot = (patch: Partial<TrackerStoreSnapshot>) => {
    snapshot = { ...snapshot, ...patch }
    notify()
  }

  const loadSlices = async (
    trackerId: number,
    options: { includeSecondary: boolean; bumpGeneration: boolean },
  ) => {
    const generation = options.bumpGeneration ? ++loadGeneration : loadGeneration
    const corePromise = Promise.allSettled([
      transport.getTracker(trackerId),
      transport.listEntries(trackerId),
      transport.getPrefill(trackerId),
      transport.listTimers(trackerId),
    ])
    const secondaryPromise = options.includeSecondary
      ? Promise.allSettled([
          transport.listRoutineRules(trackerId),
          transport.listNotices(trackerId),
        ])
      : Promise.resolve(null)

    const [coreResults, secondaryResults] = await Promise.all([corePromise, secondaryPromise])
    if (generation !== loadGeneration || snapshot.selectedTrackerId !== trackerId) {
      return
    }

    const patch: Partial<TrackerStoreSnapshot> = {}
    let firstError: string | null = null
    const recordError = (msg: string) => {
      firstError ??= msg
    }
    const [trackerRes, entriesRes, prefillRes, timersRes] = coreResults

    readSettledValue(
      trackerRes,
      '트래커 정보를 불러오지 못했습니다.',
      (v) => { patch.activeTracker = v },
      recordError,
    )
    readSettledList(
      entriesRes,
      '기록 목록을 불러오지 못했습니다.',
      (v) => { patch.entries = v },
      recordError,
    )
    readSettledValue(
      prefillRes,
      '프리필 정보를 불러오지 못했습니다.',
      (v) => { patch.prefill = v },
      recordError,
    )
    readSettledList(
      timersRes,
      '진행 중 타이머를 불러오지 못했습니다.',
      (v) => { patch.activeTimers = v },
      recordError,
    )

    if (secondaryResults) {
      const [rulesRes, noticesRes] = secondaryResults
      readSettledList(
        rulesRes,
        '일과 규칙을 불러오지 못했습니다.',
        (v) => { patch.routineRules = v },
        recordError,
      )
      readSettledList(
        noticesRes,
        '공지 목록을 불러오지 못했습니다.',
        (v) => { patch.notices = v },
        recordError,
      )
    }

    patch.error = firstError
    updateSnapshot(patch)
  }

  const refreshListSlice = async <T>(
    trackerId: number,
    fetcher: (id: number) => Promise<T[]>,
    toPatch: (items: T[]) => Partial<TrackerStoreSnapshot>,
    fallbackError: string,
  ) => {
    const generation = loadGeneration
    try {
      const items = await fetcher(trackerId)
      if (generation !== loadGeneration || snapshot.selectedTrackerId !== trackerId) return
      updateSnapshot({ ...toPatch(Array.isArray(items) ? items : []), error: null })
    } catch (error) {
      if (generation !== loadGeneration || snapshot.selectedTrackerId !== trackerId) return
      updateSnapshot({ error: toErrorMessage(error, fallbackError) })
    }
  }

  const handleSseEvent = (trackerId: number, event: TrackerEventName) => {
    if (event === 'tracker_updated') {
      void loadSlices(trackerId, { includeSecondary: false, bumpGeneration: false })
    } else if (event === 'routine_rules_updated') {
      void refreshListSlice(
        trackerId,
        transport.listRoutineRules,
        (routineRules) => ({ routineRules }),
        '일과 규칙을 불러오지 못했습니다.',
      )
    } else if (event === 'notices_updated') {
      void refreshListSlice(
        trackerId,
        transport.listNotices,
        (notices) => ({ notices }),
        '공지 목록을 불러오지 못했습니다.',
      )
    }
  }

  const syncSseSubscription = () => {
    unsubscribeSse?.()
    unsubscribeSse = null
    if (!isConnected || snapshot.selectedTrackerId === null) return
    const trackerId = snapshot.selectedTrackerId
    unsubscribeSse = transport.subscribeTrackerEvents(trackerId, (event) => {
      handleSseEvent(trackerId, event)
    })
  }

  const selectTracker = async (trackerId: number | null) => {
    if (trackerId === null) {
      loadGeneration++
      updateSnapshot({
        selectedTrackerId: null,
        ...EMPTY_TRACKER_SLICES,
      })
      syncSseSubscription()
      return
    }

    const changed = snapshot.selectedTrackerId !== trackerId
    if (changed) {
      updateSnapshot({
        selectedTrackerId: trackerId,
        ...EMPTY_TRACKER_SLICES,
      })
      syncSseSubscription()
    }
    await loadSlices(trackerId, { includeSecondary: true, bumpGeneration: true })
  }

  const refreshTrackerData = async () => {
    if (snapshot.selectedTrackerId === null) return
    await loadSlices(snapshot.selectedTrackerId, { includeSecondary: true, bumpGeneration: true })
  }

  const executeMutation = async (params: {
    trackerId: number
    action: () => Promise<unknown>
    fallbackError: string
    refreshOn409?: boolean
  }) => {
    try {
      await params.action()
      await refreshTrackerData()
    } catch (error) {
      const message = toErrorMessage(error, params.fallbackError)
      toast.showToast(message, 'alert')
      if (params.refreshOn409 && error instanceof TransportError && error.status === 409) {
        await refreshTrackerData()
      }
      updateSnapshot({ error: message })
    }
  }

  const runQuickAction = async (params: {
    action: (trackerId: number) => Promise<unknown>
    fallbackError: string
    refreshOn409?: boolean
  }) => {
    const trackerId = snapshot.selectedTrackerId
    if (trackerId === null || quickSubmittingLock) return
    quickSubmittingLock = true
    updateSnapshot({ quickSubmitting: true })
    try {
      await executeMutation({
        trackerId,
        action: () => params.action(trackerId),
        fallbackError: params.fallbackError,
        refreshOn409: params.refreshOn409,
      })
    } finally {
      quickSubmittingLock = false
      updateSnapshot({ quickSubmitting: false })
    }
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    connect() {
      isConnected = true
      syncSseSubscription()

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
        isConnected = false
        unsubscribeSse?.()
        unsubscribeSse = null
        document.removeEventListener('visibilitychange', handleVisibilityChange)
        window.removeEventListener('online', handleOnline)
      }
    },

    async loadSubjects(preferredTrackerId) {
      try {
        const subjects = await transport.listSubjects()
        const allTrackerIds = subjects.flatMap((s) => s.trackers.map((t) => t.id))
        const currentId = snapshot.selectedTrackerId
        let nextTrackerId: number | null = null
        if (preferredTrackerId !== undefined && allTrackerIds.includes(preferredTrackerId)) {
          nextTrackerId = preferredTrackerId
        } else if (currentId !== null && allTrackerIds.includes(currentId)) {
          nextTrackerId = currentId
        } else {
          nextTrackerId = allTrackerIds[0] ?? null
        }

        updateSnapshot({
          subjects,
          loadingSubjects: false,
          error: null,
        })

        if (nextTrackerId !== null) {
          if (nextTrackerId === snapshot.selectedTrackerId) {
            const activeTracker = await transport.getTracker(nextTrackerId)
            if (snapshot.selectedTrackerId === nextTrackerId) {
              updateSnapshot({ activeTracker, error: null })
            }
          } else {
            await selectTracker(nextTrackerId)
          }
        } else {
          await selectTracker(null)
        }
      } catch (error) {
        updateSnapshot({
          loadingSubjects: false,
          error: toErrorMessage(error, '대상자 목록을 불러오지 못했습니다.'),
        })
      }
    },

    selectTracker,
    refreshTrackerData,

    async createDirectEntry(activityType) {
      await runQuickAction({
        action: (trackerId) =>
          transport.createEntry(trackerId, {
            activity_type_id: activityType.id,
            started_at: new Date().toISOString(),
            ended_at: null,
            memo: null,
            details: buildDirectEntryDetails(activityType),
          }),
        fallbackError: '기록 추가에 실패했습니다.',
      })
    },

    async startDirectTimer(activityType) {
      await runQuickAction({
        action: (trackerId) =>
          transport.startTimer(trackerId, {
            activity_type_id: activityType.id,
            started_at: new Date().toISOString(),
            memo: null,
            details: buildDirectEntryDetails(activityType, snapshot.prefill),
          }),
        fallbackError: '타이머 시작에 실패했습니다.',
        refreshOn409: true,
      })
    },

    async stopTimer(timer) {
      const trackerId = snapshot.selectedTrackerId
      if (trackerId === null) return
      let errorMessage: string | null = null
      try {
        await transport.stopTimer(trackerId, timer.id, {})
      } catch (error) {
        errorMessage = toErrorMessage(error, '타이머 종료에 실패했습니다.')
        toast.showToast(errorMessage, 'alert')
      }
      await refreshTrackerData()
      if (errorMessage !== null) {
        updateSnapshot({ error: errorMessage })
      }
    },

    async handleSoftDeleted(deletedEntry) {
      await refreshTrackerData()
      toast.showUndoToast({
        entryId: deletedEntry.id,
        name: deletedEntry.activity_type_name,
      })
    },

    async undoDelete() {
      const undoToast = toast.getSnapshot().undoToast
      const trackerId = snapshot.selectedTrackerId
      if (!undoToast || trackerId === null) return
      toast.dismissUndoToast()
      await executeMutation({
        trackerId,
        action: () => transport.restoreEntry(trackerId, undoToast.entryId),
        fallbackError: '기록 복구에 실패했습니다.',
        refreshOn409: true,
      })
    },
  }
}
