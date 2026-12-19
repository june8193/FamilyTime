import type { ToastController } from '../controllers/toastController'
import {
  EMPTY_PREFILL,
  TransportError,
  type ActivityColorUpdatePayload,
  type ActivityTypePayload,
  type SleepSettingsUpdatePayload,
  type NoticeCreatePayload,
  type NoticeUpdatePayload,
  type PresetCreatePayload,
  type RoutineRulePayload,
  type TrackerEventName,
  type TrackerEventPayload,
  type TrackerTransport,
} from '../transport/trackerTransport'
import type {
  ActivityTypeItem,
  EntryFieldPresetItem,
  EntryItem,
  EntryPrefillHints,
  RoutineRuleItem,
  SubjectWithTrackers,
  TrackerDetail,
  TrackerNoticeItem,
} from '../types/tracker'
import { buildDirectEntryDetails, resolveNightSleepWindow } from '../utils/activityCatalog'

export interface TrackerStoreSnapshot {
  subjects: SubjectWithTrackers[]
  loadingSubjects: boolean
  loadingTrackerData: boolean
  selectedTrackerId: number | null
  activeTracker: TrackerDetail | null
  allActivityTypes: ActivityTypeItem[]
  entries: EntryItem[]
  activeTimers: EntryItem[]
  presets: EntryFieldPresetItem[]
  routineRules: RoutineRuleItem[]
  notices: TrackerNoticeItem[]
  prefill: EntryPrefillHints
  quickSubmitting: boolean
  error: string | null
}

const EMPTY_TRACKER_SLICES = {
  activeTracker: null,
  allActivityTypes: [] as ActivityTypeItem[],
  entries: [] as EntryItem[],
  activeTimers: [] as EntryItem[],
  presets: [] as EntryFieldPresetItem[],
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
  createNotice(payload: NoticeCreatePayload): Promise<string | null>
  updateNotice(noticeId: number, payload: NoticeUpdatePayload): Promise<string | null>
  deleteNotice(noticeId: number): Promise<string | null>
  reorderNotices(nextNotices: TrackerNoticeItem[]): Promise<string | null>
  createRoutineRule(payload: RoutineRulePayload): Promise<string | null>
  updateRoutineRule(ruleId: number, payload: Partial<RoutineRulePayload>): Promise<string | null>
  deleteRoutineRule(ruleId: number): Promise<string | null>
  reorderRoutineRules(nextRules: RoutineRuleItem[]): Promise<string | null>
  createPreset(payload: PresetCreatePayload): Promise<string | null>
  deletePreset(presetId: number): Promise<string | null>
  reorderPresets(
    activityTypeId: number,
    fieldKey: string,
    nextFieldPresets: EntryFieldPresetItem[],
  ): Promise<string | null>
  createActivityType(payload: ActivityTypePayload): Promise<string | null>
  updateActivityType(
    activityTypeId: number,
    payload: Partial<ActivityTypePayload> & { is_active?: boolean },
  ): Promise<string | null>
  deactivateActivityType(activityTypeId: number): Promise<string | null>
  updateActivityColors(
    updates: Array<{ activityTypeId: number; payload: ActivityColorUpdatePayload }>,
  ): Promise<string | null>
  updateSleepSettings(payload: SleepSettingsUpdatePayload): Promise<string | null>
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

function replaceFieldPresets(
  prev: EntryFieldPresetItem[],
  activityTypeId: number,
  fieldKey: string,
  nextFieldPresets: EntryFieldPresetItem[],
): EntryFieldPresetItem[] {
  return [
    ...prev.filter(
      (item) => !(item.activity_type_id === activityTypeId && item.field_key === fieldKey),
    ),
    ...nextFieldPresets,
  ]
}

/**
 * Single authoritative live store for Tracker state, synchronized via TrackerTransport.
 */
export interface TrackerLiveStoreOptions {
  onSseReconnect?: () => void
}

export function createTrackerLiveStore(
  transport: TrackerTransport,
  toast: ToastController,
  options?: TrackerLiveStoreOptions,
): TrackerLiveStore {
  let snapshot: TrackerStoreSnapshot = {
    subjects: [],
    loadingSubjects: true,
    loadingTrackerData: false,
    selectedTrackerId: null,
    ...EMPTY_TRACKER_SLICES,
    quickSubmitting: false,
  }

  const listeners = new Set<() => void>()
  let loadGeneration = 0
  let isConnected = false
  let quickSubmittingLock = false
  let unsubscribeSse: (() => void) | null = null
  let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null
  let inFlightSyncTrackerId: number | null = null
  let pendingResyncTrackerId: number | null = null

  const SSE_SYNC_DEBOUNCE_MS = 80

  const clearPendingSync = () => {
    if (syncDebounceTimer !== null) {
      clearTimeout(syncDebounceTimer)
      syncDebounceTimer = null
    }
    pendingResyncTrackerId = null
  }

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      listener()
    }
  }

  const updateSnapshot = (patch: Partial<TrackerStoreSnapshot>) => {
    snapshot = { ...snapshot, ...patch }
    notify()
  }

  const applyEntrySlices = (
    patch: Partial<TrackerStoreSnapshot>,
    entriesRes: PromiseSettledResult<EntryItem[]>,
    prefillRes: PromiseSettledResult<EntryPrefillHints>,
    timersRes: PromiseSettledResult<EntryItem[]>,
    recordError: (msg: string) => void,
  ) => {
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
          transport.listPresets(trackerId),
          transport.listActivityTypes(trackerId, { includeInactive: true }),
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
    applyEntrySlices(patch, entriesRes, prefillRes, timersRes, recordError)

    if (secondaryResults) {
      const [rulesRes, noticesRes, presetsRes, allActivityTypesRes] = secondaryResults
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
      readSettledList(
        presetsRes,
        '프리셋 목록을 불러오지 못했습니다.',
        (v) => { patch.presets = v },
        recordError,
      )
      readSettledList(
        allActivityTypesRes,
        '활동 유형 목록을 불러오지 못했습니다.',
        (v) => { patch.allActivityTypes = v },
        recordError,
      )
    }

    patch.loadingTrackerData = false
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

  const syncEntrySlices = async (trackerId: number) => {
    const generation = loadGeneration
    const [entriesRes, prefillRes, timersRes] = await Promise.allSettled([
      transport.listEntries(trackerId),
      transport.getPrefill(trackerId),
      transport.listTimers(trackerId),
    ])
    if (generation !== loadGeneration || snapshot.selectedTrackerId !== trackerId) {
      return
    }

    const patch: Partial<TrackerStoreSnapshot> = {}
    let firstError: string | null = null
    const recordError = (msg: string) => {
      firstError ??= msg
    }

    applyEntrySlices(patch, entriesRes, prefillRes, timersRes, recordError)

    patch.error = firstError
    updateSnapshot(patch)
  }

  const runLightweightSync = async (trackerId: number) => {
    if (inFlightSyncTrackerId === trackerId) {
      pendingResyncTrackerId = trackerId
      return
    }
    inFlightSyncTrackerId = trackerId
    try {
      await syncEntrySlices(trackerId)
    } finally {
      inFlightSyncTrackerId = null
    }
    if (
      pendingResyncTrackerId === trackerId &&
      isConnected &&
      snapshot.selectedTrackerId === trackerId
    ) {
      pendingResyncTrackerId = null
      void runLightweightSync(trackerId)
    }
  }

  const scheduleLightweightSync = (trackerId: number) => {
    if (inFlightSyncTrackerId === trackerId) {
      pendingResyncTrackerId = trackerId
      return
    }
    if (syncDebounceTimer !== null) {
      clearTimeout(syncDebounceTimer)
    }
    syncDebounceTimer = setTimeout(() => {
      syncDebounceTimer = null
      if (!isConnected || snapshot.selectedTrackerId !== trackerId) return
      void runLightweightSync(trackerId)
    }, SSE_SYNC_DEBOUNCE_MS)
  }

  const handleSseEvent = (
    trackerId: number,
    event: TrackerEventName,
    payload?: TrackerEventPayload,
  ) => {
    if (event === 'tracker_updated') {
      if (payload?.origin_client_id && payload.origin_client_id === transport.clientId) {
        return
      }
      scheduleLightweightSync(trackerId)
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
    unsubscribeSse = transport.subscribeTrackerEvents(
      trackerId,
      (event, payload) => {
        handleSseEvent(trackerId, event, payload)
      },
      { onReconnect: options?.onSseReconnect },
    )
  }

  const selectTracker = async (trackerId: number | null) => {
    if (trackerId === null) {
      clearPendingSync()
      loadGeneration++
      updateSnapshot({
        selectedTrackerId: null,
        loadingTrackerData: false,
        ...EMPTY_TRACKER_SLICES,
      })
      syncSseSubscription()
      return
    }

    const changed = snapshot.selectedTrackerId !== trackerId
    if (changed) {
      clearPendingSync()
      updateSnapshot({
        selectedTrackerId: trackerId,
        loadingTrackerData: true,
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

  const runSettingsAction = async (
    fallbackError: string,
    action: (trackerId: number) => Promise<void>,
  ): Promise<string | null> => {
    const trackerId = snapshot.selectedTrackerId
    if (trackerId === null) return fallbackError
    try {
      await action(trackerId)
      return null
    } catch (error) {
      return toErrorMessage(error, fallbackError)
    }
  }

  const runSliceMutation = async <K extends 'notices' | 'routineRules' | 'presets'>(params: {
    slice: K
    fallbackError: string
    mutate: (trackerId: number, current: TrackerStoreSnapshot[K]) => Promise<TrackerStoreSnapshot[K]>
  }): Promise<string | null> =>
    runSettingsAction(params.fallbackError, async (trackerId) => {
      const nextValue = await params.mutate(trackerId, snapshot[params.slice])
      if (snapshot.selectedTrackerId === trackerId) {
        updateSnapshot({ [params.slice]: nextValue, error: null } as Partial<TrackerStoreSnapshot>)
      }
    })

  const runOptimisticSliceUpdate = async <K extends 'notices' | 'routineRules' | 'presets'>(params: {
    slice: K
    optimisticValue: TrackerStoreSnapshot[K]
    fallbackError: string
    commit: (trackerId: number) => Promise<TrackerStoreSnapshot[K]>
  }): Promise<string | null> => {
    const previousValue = snapshot[params.slice]
    updateSnapshot({ [params.slice]: params.optimisticValue } as Partial<TrackerStoreSnapshot>)
    const err = await runSettingsAction(params.fallbackError, async (trackerId) => {
      const nextValue = await params.commit(trackerId)
      if (snapshot.selectedTrackerId === trackerId) {
        updateSnapshot({ [params.slice]: nextValue, error: null } as Partial<TrackerStoreSnapshot>)
      }
    })
    if (err !== null) {
      updateSnapshot({ [params.slice]: previousValue } as Partial<TrackerStoreSnapshot>)
    }
    return err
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
        clearPendingSync()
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
            details: buildDirectEntryDetails(
              activityType,
              undefined,
              new Date(),
              resolveNightSleepWindow(snapshot.activeTracker),
            ),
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
            details: buildDirectEntryDetails(
              activityType,
              snapshot.prefill,
              new Date(),
              resolveNightSleepWindow(snapshot.activeTracker),
            ),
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

    createNotice: (payload) =>
      runSliceMutation({
        slice: 'notices',
        fallbackError: '공지를 추가하지 못했습니다.',
        mutate: async (trackerId, current) => [
          ...current,
          await transport.createNotice(trackerId, payload),
        ],
      }),

    updateNotice: (noticeId, payload) =>
      runSliceMutation({
        slice: 'notices',
        fallbackError: '공지를 수정하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.updateNotice(trackerId, noticeId, payload)
          return current.map((n) => (n.id === noticeId ? updated : n))
        },
      }),

    deleteNotice: (noticeId) =>
      runSliceMutation({
        slice: 'notices',
        fallbackError: '공지를 삭제하지 못했습니다.',
        mutate: async (trackerId, current) => {
          await transport.deleteNotice(trackerId, noticeId)
          return current.filter((n) => n.id !== noticeId)
        },
      }),

    reorderNotices: (nextNotices) =>
      runOptimisticSliceUpdate({
        slice: 'notices',
        optimisticValue: nextNotices,
        fallbackError: '공지 순서를 변경하지 못했습니다.',
        commit: (trackerId) =>
          transport.reorderNotices(
            trackerId,
            nextNotices.map((n) => n.id),
          ),
      }),

    createRoutineRule: (payload) =>
      runSliceMutation({
        slice: 'routineRules',
        fallbackError: '일과 규칙을 저장하지 못했습니다.',
        mutate: async (trackerId, current) => [
          ...current,
          await transport.createRoutineRule(trackerId, payload),
        ],
      }),

    updateRoutineRule: (ruleId, payload) =>
      runSliceMutation({
        slice: 'routineRules',
        fallbackError: '일과 규칙을 수정하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.updateRoutineRule(trackerId, ruleId, payload)
          return current.map((r) => (r.id === ruleId ? updated : r))
        },
      }),

    deleteRoutineRule: (ruleId) =>
      runSliceMutation({
        slice: 'routineRules',
        fallbackError: '일과 규칙을 삭제하지 못했습니다.',
        mutate: async (trackerId, current) => {
          await transport.deleteRoutineRule(trackerId, ruleId)
          return current.filter((r) => r.id !== ruleId)
        },
      }),

    reorderRoutineRules: (nextRules) =>
      runOptimisticSliceUpdate({
        slice: 'routineRules',
        optimisticValue: nextRules,
        fallbackError: '일과 규칙 순서 변경에 실패했습니다.',
        commit: (trackerId) =>
          transport.reorderRoutineRules(
            trackerId,
            nextRules.map((r) => r.id),
          ),
      }),

    createPreset: (payload) =>
      runSliceMutation({
        slice: 'presets',
        fallbackError: '프리셋 저장에 실패했습니다.',
        mutate: async (trackerId, current) => [
          ...current,
          await transport.createPreset(trackerId, payload),
        ],
      }),

    deletePreset: (presetId) =>
      runSliceMutation({
        slice: 'presets',
        fallbackError: '프리셋 삭제에 실패했습니다.',
        mutate: async (trackerId, current) => {
          await transport.deletePreset(trackerId, presetId)
          return current.filter((p) => p.id !== presetId)
        },
      }),

    reorderPresets: (activityTypeId, fieldKey, nextFieldPresets) =>
      runOptimisticSliceUpdate({
        slice: 'presets',
        optimisticValue: replaceFieldPresets(
          snapshot.presets,
          activityTypeId,
          fieldKey,
          nextFieldPresets,
        ),
        fallbackError: '프리셋 순서 변경에 실패했습니다.',
        commit: async (trackerId) => {
          const reordered = await transport.reorderPresets(trackerId, {
            activity_type_id: activityTypeId,
            field_key: fieldKey,
            preset_ids: nextFieldPresets.map((p) => p.id),
          })
          return replaceFieldPresets(snapshot.presets, activityTypeId, fieldKey, reordered)
        },
      }),

    createActivityType: (payload) =>
      runSettingsAction('커스텀 활동 유형을 저장하지 못했습니다.', async (trackerId) => {
        await transport.createActivityType(trackerId, payload)
        await refreshTrackerData()
      }),

    updateActivityType: (activityTypeId, payload) =>
      runSettingsAction('커스텀 활동 유형을 저장하지 못했습니다.', async (trackerId) => {
        await transport.updateActivityType(trackerId, activityTypeId, payload)
        await refreshTrackerData()
      }),

    deactivateActivityType: (activityTypeId) =>
      runSettingsAction('활동 유형 상태를 변경하지 못했습니다.', async (trackerId) => {
        await transport.deactivateActivityType(trackerId, activityTypeId)
        await refreshTrackerData()
      }),

    updateActivityColors: (updates) =>
      runSettingsAction('활동 색상을 저장하지 못했습니다.', async (trackerId) => {
        await Promise.all(
          updates.map((u) => transport.updateActivityColors(trackerId, u.activityTypeId, u.payload)),
        )
        await refreshTrackerData()
      }),

    updateSleepSettings: (payload) =>
      runSettingsAction('밤잠 기준 시간대를 저장하지 못했습니다.', async (trackerId) => {
        await transport.updateSleepSettings(trackerId, payload)
        await refreshTrackerData()
      }),
  }
}
