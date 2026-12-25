import type { ToastController } from '../controllers/toastController'
import { removeMuscleGroupFromRoutineItems } from '../utils/workoutRoutines'
import {
  EMPTY_PREFILL,
  TransportError,
  type ActivityColorUpdatePayload,
  type ActivityTypePayload,
  type ElapsedSummarySettingsUpdatePayload,
  type EntryCreatePayload,
  type EntryPageResponse,
  type EntryUpdatePayload,
  type SleepSettingsUpdatePayload,
  type NoticeCreatePayload,
  type NoticeUpdatePayload,
  type PresetCreatePayload,
  type RoutineRulePayload,
  type TimerStartPayload,
  type TimerStopPayload,
  type TimerUpdatePayload,
  type TrackerEventName,
  type TrackerEventPayload,
  type TrackerTransport,
  type WorkoutMuscleGroupCreatePayload,
  type WorkoutMuscleGroupUpdatePayload,
  type WorkoutRoutinePayload,
} from '../transport/trackerTransport'
import type {
  ActivityTypeItem,
  EntryFieldPresetItem,
  EntryItem,
  EntryPrefillHints,
  RoutineRuleItem,
  TrackerDetail,
  TrackerNoticeItem,
  TrackerSummary,
  WorkoutMuscleGroup,
  WorkoutRoutine,
} from '../types/tracker'
import { buildDirectEntryPayload, resolveNightSleepWindow } from '../utils/activityCatalog'

export interface TrackerStoreSnapshot {
  trackers: TrackerSummary[]
  loadingTrackers: boolean
  loadingTrackerData: boolean
  selectedTrackerId: number | null
  activeTracker: TrackerDetail | null
  allActivityTypes: ActivityTypeItem[]
  entries: EntryItem[]
  entriesNextCursor: string | null
  entriesHasMore: boolean
  loadingMoreEntries: boolean
  loadMoreEntriesError: string | null
  activeTimers: EntryItem[]
  presets: EntryFieldPresetItem[]
  routineRules: RoutineRuleItem[]
  workoutRoutines: WorkoutRoutine[]
  muscleGroups: WorkoutMuscleGroup[]
  routineRuleHistory: EntryItem[]
  routineEvaluationEntries: EntryItem[]
  notices: TrackerNoticeItem[]
  prefill: EntryPrefillHints
  pendingEntryIds: ReadonlySet<number>
  pendingTimerActivityTypeIds: ReadonlySet<number>
  error: string | null
}

const EMPTY_TRACKER_SLICES = {
  activeTracker: null,
  allActivityTypes: [] as ActivityTypeItem[],
  entries: [] as EntryItem[],
  entriesNextCursor: null as string | null,
  entriesHasMore: false,
  loadingMoreEntries: false,
  loadMoreEntriesError: null as string | null,
  activeTimers: [] as EntryItem[],
  presets: [] as EntryFieldPresetItem[],
  routineRules: [] as RoutineRuleItem[],
  workoutRoutines: [] as WorkoutRoutine[],
  muscleGroups: [] as WorkoutMuscleGroup[],
  routineRuleHistory: [] as EntryItem[],
  routineEvaluationEntries: [] as EntryItem[],
  notices: [] as TrackerNoticeItem[],
  prefill: EMPTY_PREFILL,
  pendingEntryIds: new Set<number>() as ReadonlySet<number>,
  pendingTimerActivityTypeIds: new Set<number>() as ReadonlySet<number>,
  error: null,
}

export interface TrackerLiveStore {
  getSnapshot(): TrackerStoreSnapshot
  subscribe(listener: () => void): () => void
  connect(): () => void
  loadTrackers(preferredTrackerId?: number): Promise<void>
  selectTracker(trackerId: number | null): Promise<void>
  refreshTrackerData(): Promise<void>
  loadMoreEntries(): Promise<void>
  createDirectEntry(activityType: ActivityTypeItem): Promise<void>
  startDirectTimer(
    activityType: ActivityTypeItem,
    detailsOverride?: Record<string, unknown>,
  ): Promise<void>
  createEntry(payload: EntryCreatePayload): Promise<string | null>
  startTimer(payload: TimerStartPayload): Promise<string | null>
  stopTimer(timer: EntryItem): Promise<void>
  updateEntry(entryId: number, payload: EntryUpdatePayload): Promise<string | null>
  updateTimer(timerId: number, payload: TimerUpdatePayload): Promise<string | null>
  stopTimerWithCorrection(timerId: number, payload: TimerStopPayload): Promise<string | null>
  cancelTimer(timerId: number): Promise<string | null>
  deleteEntry(entry: EntryItem): Promise<void>
  undoDelete(): Promise<void>
  createNotice(payload: NoticeCreatePayload): Promise<string | null>
  updateNotice(noticeId: number, payload: NoticeUpdatePayload): Promise<string | null>
  deleteNotice(noticeId: number): Promise<string | null>
  reorderNotices(nextNotices: TrackerNoticeItem[]): Promise<string | null>
  createRoutineRule(payload: RoutineRulePayload): Promise<string | null>
  updateRoutineRule(ruleId: number, payload: Partial<RoutineRulePayload>): Promise<string | null>
  deleteRoutineRule(ruleId: number): Promise<string | null>
  deleteExpiredRoutineRules(): Promise<string | null>
  reorderRoutineRules(nextRules: RoutineRuleItem[]): Promise<string | null>
  dismissRoutineRule(ruleId: number): Promise<string | null>
  restoreRoutineRule(ruleId: number): Promise<string | null>
  createWorkoutRoutine(payload: WorkoutRoutinePayload): Promise<string | null>
  updateWorkoutRoutine(
    routineId: number,
    payload: Partial<WorkoutRoutinePayload>,
  ): Promise<string | null>
  deleteWorkoutRoutine(routineId: number): Promise<string | null>
  reorderWorkoutRoutines(nextRoutines: WorkoutRoutine[]): Promise<string | null>
  activateWorkoutRoutine(routineId: number, activatedDate?: string): Promise<string | null>
  deactivateWorkoutRoutine(routineId: number): Promise<string | null>
  createMuscleGroup(payload: WorkoutMuscleGroupCreatePayload): Promise<string | null>
  updateMuscleGroup(
    muscleGroupId: number,
    payload: WorkoutMuscleGroupUpdatePayload,
  ): Promise<string | null>
  deleteMuscleGroup(muscleGroupId: number): Promise<string | null>
  reorderMuscleGroups(nextGroups: WorkoutMuscleGroup[]): Promise<string | null>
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
    payload: Partial<ActivityTypePayload> & {
      is_active?: boolean
      subtype_colors?: Record<string, string | null> | null
      core_field_options?: Record<string, string[]> | null
    },
  ): Promise<string | null>
  deactivateActivityType(activityTypeId: number): Promise<string | null>
  updateActivityColors(
    updates: Array<{ activityTypeId: number; payload: ActivityColorUpdatePayload }>,
  ): Promise<string | null>
  updateSleepSettings(payload: SleepSettingsUpdatePayload): Promise<string | null>
  updateElapsedSummarySettings(
    payload: ElapsedSummarySettingsUpdatePayload,
  ): Promise<string | null>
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

function addIdToSet(set: ReadonlySet<number>, id: number): ReadonlySet<number> {
  if (set.has(id)) return set
  const next = new Set(set)
  next.add(id)
  return next
}

function removeIdFromSet(set: ReadonlySet<number>, id: number): ReadonlySet<number> {
  if (!set.has(id)) return set
  const next = new Set(set)
  next.delete(id)
  return next
}

function withLatestByActivity(
  prev: EntryPrefillHints,
  activityTypeId: number,
  entry: Pick<EntryItem, 'details' | 'memo'> | null,
): EntryPrefillHints {
  const nextLatestMap = { ...(prev.latest_by_activity ?? {}) }
  const key = String(activityTypeId)
  if (entry) {
    nextLatestMap[key] = {
      details: entry.details,
      memo: entry.memo ?? null,
    }
  } else {
    delete nextLatestMap[key]
  }
  return { ...prev, latest_by_activity: nextLatestMap }
}

function applyPrefillFromEntry(
  prev: EntryPrefillHints,
  entry: Pick<EntryItem, 'activity_type_id' | 'activity_type_code' | 'details' | 'memo' | 'deleted_at'>,
): EntryPrefillHints {
  const next =
    entry.deleted_at === null
      ? withLatestByActivity(prev, entry.activity_type_id, entry)
      : prev
  if (
    entry.activity_type_code === 'breastfeeding' &&
    (entry.details.side === '좌' || entry.details.side === '우')
  ) {
    return { ...next, breastfeeding_last_side: entry.details.side }
  }
  if (
    entry.activity_type_code === 'formula' &&
    typeof entry.details.amount_ml === 'number'
  ) {
    return { ...next, formula_last_amount_ml: entry.details.amount_ml }
  }
  return next
}

function buildOptimisticEntry(
  trackerId: number,
  tempId: number,
  activityType: ActivityTypeItem,
  startedAt: string,
  details: Record<string, unknown>,
  memo: string | null = null,
): EntryItem {
  return {
    id: tempId,
    tracker_id: trackerId,
    activity_type_id: activityType.id,
    activity_type_code: activityType.code,
    activity_type_name: activityType.name,
    started_at: startedAt,
    ended_at: null,
    memo,
    details,
    created_by: null,
    created_by_name: null,
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: startedAt,
    updated_at: startedAt,
  }
}

function replaceOptimisticItem(
  items: EntryItem[],
  tempId: number,
  confirmed: EntryItem,
): EntryItem[] {
  let replaced = false
  const next: EntryItem[] = []
  for (const item of items) {
    if (item.id === tempId || item.id === confirmed.id) {
      if (!replaced) {
        next.push(confirmed)
        replaced = true
      }
      continue
    }
    next.push(item)
  }
  if (!replaced) {
    next.unshift(confirmed)
  }
  return next
}

function mergePendingTempItems(
  current: EntryItem[],
  serverItems: EntryItem[],
  pendingEntryIds: ReadonlySet<number>,
): EntryItem[] {
  const pendingTempItems = current.filter((item) => item.id < 0 && pendingEntryIds.has(item.id))
  if (pendingTempItems.length === 0) return serverItems
  const serverIds = new Set(serverItems.map((item) => item.id))
  return [...pendingTempItems.filter((item) => !serverIds.has(item.id)), ...serverItems]
}

function compareEntryDesc(a: EntryItem, b: EntryItem): number {
  return Date.parse(b.started_at) - Date.parse(a.started_at) || b.id - a.id
}

function sortEntriesDesc(items: EntryItem[]): EntryItem[] {
  return [...items].sort(compareEntryDesc)
}

function mergeLatestPageWithLoadedEntries(
  current: EntryItem[],
  page: EntryPageResponse,
  pendingEntryIds: ReadonlySet<number>,
  prevNextCursor: string | null,
  prevHasMore: boolean,
): { entries: EntryItem[]; nextCursor: string | null; hasMore: boolean } {
  const sortedPage = sortEntriesDesc(Array.isArray(page?.items) ? page.items : [])
  if (!page.has_more) {
    return {
      entries: mergePendingTempItems(current, sortedPage, pendingEntryIds),
      nextCursor: null,
      hasMore: false,
    }
  }
  if (sortedPage.length === 0) {
    return {
      entries: mergePendingTempItems(current, [], pendingEntryIds),
      nextCursor: page.next_cursor,
      hasMore: page.has_more,
    }
  }
  const boundary = sortedPage[sortedPage.length - 1]
  const pageIds = new Set(sortedPage.map((item) => item.id))
  const olderLoaded = current.filter(
    (item) => item.id > 0 && !pageIds.has(item.id) && compareEntryDesc(item, boundary) > 0,
  )
  if (olderLoaded.length > 0) {
    const merged = sortEntriesDesc([...sortedPage, ...olderLoaded])
    return {
      entries: mergePendingTempItems(current, merged, pendingEntryIds),
      nextCursor: prevNextCursor,
      hasMore: prevHasMore,
    }
  }
  return {
    entries: mergePendingTempItems(current, sortedPage, pendingEntryIds),
    nextCursor: page.next_cursor,
    hasMore: page.has_more,
  }
}

function upsertEntry(items: EntryItem[], entry: EntryItem): EntryItem[] {
  return sortEntriesDesc([entry, ...items.filter((item) => item.id !== entry.id)])
}

function mergeRoutineEvaluationEntries(
  entries: readonly EntryItem[],
  history: readonly EntryItem[],
): EntryItem[] {
  const seenIds = new Set<number>()
  const merged: EntryItem[] = []
  for (const item of entries) {
    if (!seenIds.has(item.id)) {
      seenIds.add(item.id)
      merged.push(item)
    }
  }
  for (const item of history) {
    if (!seenIds.has(item.id)) {
      seenIds.add(item.id)
      merged.push(item)
    }
  }
  return merged
}

function hasActiveConsecutiveDaysRule(rules: readonly RoutineRuleItem[]): boolean {
  return rules.some((r) => r.rule_type === 'consecutive_days' && r.is_enabled)
}

function isTimerCapable(tracker: TrackerDetail | null, activityTypeId: number): boolean {
  return tracker?.activity_types.some((a) => a.id === activityTypeId && a.supports_timer) ?? false
}

function syncActiveTimersForEntry(
  activeTimers: EntryItem[],
  tracker: TrackerDetail | null,
  entry: EntryItem,
): EntryItem[] {
  const shouldBeActiveTimer =
    entry.ended_at === null && isTimerCapable(tracker, entry.activity_type_id)
  return shouldBeActiveTimer
    ? upsertEntry(activeTimers, entry)
    : activeTimers.filter((t) => t.id !== entry.id)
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
    trackers: [],
    loadingTrackers: true,
    loadingTrackerData: false,
    selectedTrackerId: null,
    ...EMPTY_TRACKER_SLICES,
  }

  const listeners = new Set<() => void>()
  const deletedEntryCache = new Map<number, EntryItem>()
  let loadGeneration = 0
  let nextTempEntryId = -1
  let isConnected = false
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
    const next = { ...snapshot, ...patch }
    if ('entries' in patch || 'routineRuleHistory' in patch) {
      next.routineEvaluationEntries = mergeRoutineEvaluationEntries(
        next.entries,
        next.routineRuleHistory,
      )
    }
    snapshot = next
    notify()
  }

  const applyEntrySlices = (
    patch: Partial<TrackerStoreSnapshot>,
    entriesRes: PromiseSettledResult<EntryPageResponse>,
    prefillRes: PromiseSettledResult<EntryPrefillHints>,
    timersRes: PromiseSettledResult<EntryItem[]>,
    recordError: (msg: string) => void,
    mode: 'replace' | 'merge',
  ) => {
    readSettledValue(
      entriesRes,
      '기록 목록을 불러오지 못했습니다.',
      (page) => {
        if (mode === 'merge') {
          const merged = mergeLatestPageWithLoadedEntries(
            snapshot.entries,
            page,
            snapshot.pendingEntryIds,
            snapshot.entriesNextCursor,
            snapshot.entriesHasMore,
          )
          patch.entries = merged.entries
          patch.entriesNextCursor = merged.nextCursor
          patch.entriesHasMore = merged.hasMore
        } else {
          patch.entries = mergePendingTempItems(
            snapshot.entries,
            sortEntriesDesc(Array.isArray(page?.items) ? page.items : []),
            snapshot.pendingEntryIds,
          )
          patch.entriesNextCursor = page?.next_cursor ?? null
          patch.entriesHasMore = Boolean(page?.has_more)
          patch.loadingMoreEntries = false
          patch.loadMoreEntriesError = null
        }
      },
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
      (v) => {
        patch.activeTimers = mergePendingTempItems(
          snapshot.activeTimers,
          v,
          snapshot.pendingEntryIds,
        )
      },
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
          transport.listRoutineRuleHistory(trackerId),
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
    applyEntrySlices(patch, entriesRes, prefillRes, timersRes, recordError, 'replace')

    if (secondaryResults) {
      const [rulesRes, historyRes, noticesRes, presetsRes, allActivityTypesRes] = secondaryResults
      readSettledList(
        rulesRes,
        '일과 규칙을 불러오지 못했습니다.',
        (v) => { patch.routineRules = v },
        recordError,
      )
      readSettledList(
        historyRes,
        '일과 규칙 이력을 불러오지 못했습니다.',
        (v) => { patch.routineRuleHistory = v },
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
      if (patch.activeTracker?.category === 'workout') {
        const [routinesRes, muscleGroupsRes] = await Promise.allSettled([
          transport.listWorkoutRoutines(trackerId),
          transport.listMuscleGroups(trackerId),
        ])
        if (generation !== loadGeneration || snapshot.selectedTrackerId !== trackerId) {
          return
        }
        readSettledList(
          routinesRes,
          '운동 루틴 목록을 불러오지 못했습니다.',
          (v) => { patch.workoutRoutines = v },
          recordError,
        )
        readSettledList(
          muscleGroupsRes,
          '운동 부위 목록을 불러오지 못했습니다.',
          (v) => { patch.muscleGroups = v },
          recordError,
        )
      } else {
        patch.workoutRoutines = []
        patch.muscleGroups = []
      }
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

  const isCurrentTrackerGeneration = (trackerId: number, generation: number): boolean =>
    generation === loadGeneration && snapshot.selectedTrackerId === trackerId

  const normalizeList = <T>(items: T[]): T[] => (Array.isArray(items) ? items : [])

  const syncRoutineRuleHistory = async (trackerId: number) => {
    const generation = loadGeneration
    try {
      const history = await transport.listRoutineRuleHistory(trackerId)
      if (!isCurrentTrackerGeneration(trackerId, generation)) return
      updateSnapshot({ routineRuleHistory: normalizeList(history) })
    } catch {
      // Non-fatal background refresh; primary state remains intact.
    }
  }

  const maybeSyncRoutineRuleHistory = (trackerId: number, nextRules: readonly RoutineRuleItem[]) => {
    if (hasActiveConsecutiveDaysRule(nextRules) || snapshot.routineRuleHistory.length > 0) {
      void syncRoutineRuleHistory(trackerId)
    }
  }

  const syncEntrySlices = async (trackerId: number) => {
    const generation = loadGeneration
    const shouldFetchHistory = hasActiveConsecutiveDaysRule(snapshot.routineRules)
    const [entriesRes, prefillRes, timersRes, historyRes] = await Promise.allSettled([
      transport.listEntries(trackerId),
      transport.getPrefill(trackerId),
      transport.listTimers(trackerId),
      shouldFetchHistory ? transport.listRoutineRuleHistory(trackerId) : Promise.resolve(null),
    ])
    if (generation !== loadGeneration || snapshot.selectedTrackerId !== trackerId) {
      return
    }

    const patch: Partial<TrackerStoreSnapshot> = {}
    let firstError: string | null = null
    const recordError = (msg: string) => {
      firstError ??= msg
    }

    applyEntrySlices(patch, entriesRes, prefillRes, timersRes, recordError, 'merge')
    if (shouldFetchHistory && historyRes.status === 'fulfilled' && Array.isArray(historyRes.value)) {
      patch.routineRuleHistory = historyRes.value
    }

    patch.error = firstError
    updateSnapshot(patch)
  }

  const resyncOnConflict = async (
    trackerId: number,
    error: unknown,
    message: string,
    statuses: readonly number[] = [409],
  ) => {
    if (error instanceof TransportError && error.status !== undefined && statuses.includes(error.status)) {
      await syncEntrySlices(trackerId)
      if (snapshot.selectedTrackerId === trackerId) {
        updateSnapshot({ error: message })
      }
    }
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
      const generation = loadGeneration
      void Promise.all([
        transport.listRoutineRules(trackerId),
        transport.listRoutineRuleHistory(trackerId),
      ])
        .then(([routineRules, routineRuleHistory]) => {
          if (!isCurrentTrackerGeneration(trackerId, generation)) return
          updateSnapshot({
            routineRules: normalizeList(routineRules),
            routineRuleHistory: normalizeList(routineRuleHistory),
            error: null,
          })
        })
        .catch((error) => {
          if (!isCurrentTrackerGeneration(trackerId, generation)) return
          updateSnapshot({ error: toErrorMessage(error, '일과 규칙을 불러오지 못했습니다.') })
        })
    } else if (event === 'notices_updated') {
      void refreshListSlice(
        trackerId,
        transport.listNotices,
        (notices) => ({ notices }),
        '공지 목록을 불러오지 못했습니다.',
      )
    } else if (event === 'workout_routines_updated') {
      void refreshListSlice(
        trackerId,
        transport.listWorkoutRoutines,
        (workoutRoutines) => ({ workoutRoutines }),
        '운동 루틴 목록을 불러오지 못했습니다.',
      )
    } else if (event === 'muscle_groups_updated') {
      void refreshListSlice(
        trackerId,
        transport.listMuscleGroups,
        (muscleGroups) => ({ muscleGroups }),
        '운동 부위 목록을 불러오지 못했습니다.',
      )
      if (payload?.reason === 'muscle_group_deleted') {
        void refreshListSlice(
          trackerId,
          transport.listWorkoutRoutines,
          (workoutRoutines) => ({ workoutRoutines }),
          '운동 루틴 목록을 불러오지 못했습니다.',
        )
      }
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
      deletedEntryCache.clear()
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
      deletedEntryCache.clear()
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

  const loadMoreEntries = async () => {
    const trackerId = snapshot.selectedTrackerId
    const cursor = snapshot.entriesNextCursor
    if (
      trackerId === null ||
      !snapshot.entriesHasMore ||
      !cursor ||
      snapshot.loadingMoreEntries
    ) {
      return
    }
    const generation = loadGeneration
    updateSnapshot({ loadingMoreEntries: true, loadMoreEntriesError: null })
    try {
      const page = await transport.listEntries(trackerId, { cursor })
      if (generation !== loadGeneration || snapshot.selectedTrackerId !== trackerId) {
        return
      }
      const existingIds = new Set(snapshot.entries.map((item) => item.id))
      const appended = page.items.filter((item) => !existingIds.has(item.id))
      updateSnapshot({
        entries: sortEntriesDesc([...snapshot.entries, ...appended]),
        entriesNextCursor: page.next_cursor,
        entriesHasMore: page.has_more,
        loadingMoreEntries: false,
        loadMoreEntriesError: null,
      })
    } catch (error) {
      if (generation !== loadGeneration || snapshot.selectedTrackerId !== trackerId) {
        return
      }
      updateSnapshot({
        loadingMoreEntries: false,
        loadMoreEntriesError: toErrorMessage(error, '이전 기록을 불러오지 못했습니다.'),
      })
    }
  }

  const runDirectPatchAction = async (params: {
    fallbackError: string
    commit: (trackerId: number) => Promise<Partial<TrackerStoreSnapshot>>
  }): Promise<string | null> => {
    const trackerId = snapshot.selectedTrackerId
    if (trackerId === null) return params.fallbackError
    try {
      const patch = await params.commit(trackerId)
      if (snapshot.selectedTrackerId === trackerId) {
        updateSnapshot({ ...patch, error: null })
      }
      return null
    } catch (error) {
      const message = toErrorMessage(error, params.fallbackError)
      if (snapshot.selectedTrackerId === trackerId) {
        if (error instanceof TransportError && (error.status === 409 || error.status === 404)) {
          toast.showToast(message, 'alert')
        }
        updateSnapshot({ error: message })
        await resyncOnConflict(trackerId, error, message, [409, 404])
      }
      return message
    }
  }

  const runDirectCreateAction = (
    fallbackError: string,
    create: (trackerId: number) => Promise<EntryItem>,
  ): Promise<string | null> =>
    runDirectPatchAction({
      fallbackError,
      commit: async (trackerId) => {
        const created = await create(trackerId)
        return {
          entries: upsertEntry(snapshot.entries, created),
          activeTimers: syncActiveTimersForEntry(snapshot.activeTimers, snapshot.activeTracker, created),
          prefill: applyPrefillFromEntry(snapshot.prefill, created),
        }
      },
    })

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

  const runSliceMutation = async <
    K extends 'notices' | 'routineRules' | 'workoutRoutines' | 'muscleGroups' | 'presets',
  >(params: {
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

  const runOptimisticSliceUpdate = async <
    K extends 'notices' | 'routineRules' | 'workoutRoutines' | 'muscleGroups' | 'presets',
  >(params: {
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

  const runOptimisticCreate = async (params: {
    activityType: ActivityTypeItem
    isTimer: boolean
    detailsOverride?: Record<string, unknown>
    fallbackError: string
    commit: (
      trackerId: number,
      startedAt: string,
      details: Record<string, unknown>,
      memo: string | null,
    ) => Promise<EntryItem>
  }) => {
    const trackerId = snapshot.selectedTrackerId
    if (trackerId === null) return
    if (params.isTimer && snapshot.pendingTimerActivityTypeIds.has(params.activityType.id)) return

    const now = new Date()
    const startedAt = now.toISOString()
    const { details, memo } = buildDirectEntryPayload(
      params.activityType,
      snapshot.prefill,
      now,
      resolveNightSleepWindow(snapshot.activeTracker),
      params.isTimer,
      params.detailsOverride,
    )
    const tempId = nextTempEntryId--
    const optimisticItem = buildOptimisticEntry(
      trackerId,
      tempId,
      params.activityType,
      startedAt,
      details,
      memo,
    )
    const previousPrefill = snapshot.prefill

    updateSnapshot({
      ...(params.isTimer ? { activeTimers: [optimisticItem, ...snapshot.activeTimers] } : {}),
      entries: [optimisticItem, ...snapshot.entries],
      pendingEntryIds: addIdToSet(snapshot.pendingEntryIds, tempId),
      ...(params.isTimer
        ? {
            pendingTimerActivityTypeIds: addIdToSet(
              snapshot.pendingTimerActivityTypeIds,
              params.activityType.id,
            ),
          }
        : {}),
      prefill: applyPrefillFromEntry(snapshot.prefill, optimisticItem),
      error: null,
    })

    const clearPendingPatch = (): Partial<TrackerStoreSnapshot> => ({
      pendingEntryIds: removeIdFromSet(snapshot.pendingEntryIds, tempId),
      ...(params.isTimer
        ? {
            pendingTimerActivityTypeIds: removeIdFromSet(
              snapshot.pendingTimerActivityTypeIds,
              params.activityType.id,
            ),
          }
        : {}),
    })

    try {
      const created = await params.commit(trackerId, startedAt, details, memo)
      if (snapshot.selectedTrackerId !== trackerId) return
      updateSnapshot({
        ...(params.isTimer
          ? { activeTimers: replaceOptimisticItem(snapshot.activeTimers, tempId, created) }
          : {}),
        entries: replaceOptimisticItem(snapshot.entries, tempId, created),
        ...clearPendingPatch(),
        prefill: applyPrefillFromEntry(snapshot.prefill, created),
        error: null,
      })
    } catch (error) {
      if (snapshot.selectedTrackerId !== trackerId) return
      const message = toErrorMessage(error, params.fallbackError)
      toast.showToast(message, 'alert')
      updateSnapshot({
        ...(params.isTimer
          ? { activeTimers: snapshot.activeTimers.filter((t) => t.id !== tempId) }
          : {}),
        entries: snapshot.entries.filter((e) => e.id !== tempId),
        ...clearPendingPatch(),
        prefill: previousPrefill,
        error: message,
      })
      if (params.isTimer) {
        await resyncOnConflict(trackerId, error, message)
      }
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
        clearPendingSync()
        unsubscribeSse?.()
        unsubscribeSse = null
        document.removeEventListener('visibilitychange', handleVisibilityChange)
        window.removeEventListener('online', handleOnline)
      }
    },

    async loadTrackers(preferredTrackerId) {
      try {
        const trackers = await transport.listTrackers()
        const allTrackerIds = trackers.map((t) => t.id)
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
          trackers,
          loadingTrackers: false,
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
          loadingTrackers: false,
          error: toErrorMessage(error, '트래커 목록을 불러오지 못했습니다.'),
        })
      }
    },

    selectTracker,
    refreshTrackerData,
    loadMoreEntries,

    createDirectEntry(activityType) {
      return runOptimisticCreate({
        activityType,
        isTimer: false,
        fallbackError: '기록 추가에 실패했습니다.',
        commit: (trackerId, startedAt, details, memo) =>
          transport.createEntry(trackerId, {
            activity_type_id: activityType.id,
            started_at: startedAt,
            ended_at: null,
            memo,
            details,
          }),
      })
    },

    startDirectTimer(activityType, detailsOverride) {
      return runOptimisticCreate({
        activityType,
        isTimer: true,
        detailsOverride,
        fallbackError: '타이머 시작에 실패했습니다.',
        commit: (trackerId, startedAt, details, memo) =>
          transport.startTimer(trackerId, {
            activity_type_id: activityType.id,
            started_at: startedAt,
            memo,
            details,
          }),
      })
    },

    createEntry: (payload) =>
      runDirectCreateAction('기록 추가에 실패했습니다.', (trackerId) =>
        transport.createEntry(trackerId, payload),
      ),

    startTimer: (payload) =>
      runDirectCreateAction('타이머 시작에 실패했습니다.', (trackerId) =>
        transport.startTimer(trackerId, payload),
      ),

    async stopTimer(timer) {
      const trackerId = snapshot.selectedTrackerId
      if (trackerId === null || snapshot.pendingEntryIds.has(timer.id)) return

      const previousTimer = snapshot.activeTimers.find((t) => t.id === timer.id) ?? timer
      const previousEntry = snapshot.entries.find((e) => e.id === timer.id)
      const endedAt = new Date().toISOString()

      updateSnapshot({
        activeTimers: snapshot.activeTimers.filter((t) => t.id !== timer.id),
        entries: snapshot.entries.map((e) =>
          e.id === timer.id ? { ...e, ended_at: endedAt, updated_at: endedAt } : e,
        ),
        pendingEntryIds: addIdToSet(snapshot.pendingEntryIds, timer.id),
        error: null,
      })

      try {
        const stopped = await transport.stopTimer(trackerId, timer.id, {})
        if (snapshot.selectedTrackerId !== trackerId) return
        updateSnapshot({
          activeTimers: snapshot.activeTimers.filter((t) => t.id !== stopped.id),
          entries: snapshot.entries.map((e) => (e.id === stopped.id ? stopped : e)),
          pendingEntryIds: removeIdFromSet(snapshot.pendingEntryIds, timer.id),
          prefill: applyPrefillFromEntry(snapshot.prefill, stopped),
          error: null,
        })
      } catch (error) {
        if (snapshot.selectedTrackerId !== trackerId) return
        const message = toErrorMessage(error, '타이머 종료에 실패했습니다.')
        toast.showToast(message, 'alert')
        updateSnapshot({
          activeTimers: snapshot.activeTimers.some((t) => t.id === previousTimer.id)
            ? snapshot.activeTimers
            : [previousTimer, ...snapshot.activeTimers],
          entries: previousEntry
            ? snapshot.entries.map((e) => (e.id === previousEntry.id ? previousEntry : e))
            : snapshot.entries,
          pendingEntryIds: removeIdFromSet(snapshot.pendingEntryIds, timer.id),
          error: message,
        })
        await resyncOnConflict(trackerId, error, message)
      }
    },

    updateEntry: (entryId, payload) =>
      runDirectPatchAction({
        fallbackError: '기록 수정에 실패했습니다.',
        commit: async (trackerId) => {
          const updated = await transport.updateEntry(trackerId, entryId, payload)
          return {
            entries: upsertEntry(snapshot.entries, updated),
            activeTimers: syncActiveTimersForEntry(snapshot.activeTimers, snapshot.activeTracker, updated),
            prefill: applyPrefillFromEntry(snapshot.prefill, updated),
          }
        },
      }),

    updateTimer: (timerId, payload) =>
      runDirectPatchAction({
        fallbackError: '타이머 수정에 실패했습니다.',
        commit: async (trackerId) => {
          const updated = await transport.updateTimer(trackerId, timerId, payload)
          return {
            activeTimers: upsertEntry(snapshot.activeTimers, updated),
            entries: upsertEntry(snapshot.entries, updated),
            prefill: applyPrefillFromEntry(snapshot.prefill, updated),
          }
        },
      }),

    stopTimerWithCorrection: (timerId, payload) =>
      runDirectPatchAction({
        fallbackError: '타이머 종료에 실패했습니다.',
        commit: async (trackerId) => {
          const stopped = await transport.stopTimer(trackerId, timerId, payload)
          return {
            activeTimers: snapshot.activeTimers.filter((t) => t.id !== stopped.id),
            entries: upsertEntry(snapshot.entries, stopped),
            prefill: applyPrefillFromEntry(snapshot.prefill, stopped),
          }
        },
      }),

    cancelTimer: (timerId) =>
      runDirectPatchAction({
        fallbackError: '타이머 취소에 실패했습니다.',
        commit: async (trackerId) => {
          await transport.cancelTimer(trackerId, timerId)
          return {
            activeTimers: snapshot.activeTimers.filter((t) => t.id !== timerId),
            entries: snapshot.entries.filter((e) => e.id !== timerId),
          }
        },
      }),

    async deleteEntry(entry) {
      const trackerId = snapshot.selectedTrackerId
      if (trackerId === null || snapshot.pendingEntryIds.has(entry.id)) return

      const previousEntry = snapshot.entries.find((e) => e.id === entry.id) ?? entry
      const previousHistoryEntry = snapshot.routineRuleHistory.find((e) => e.id === entry.id)
      const previousActiveTimer = snapshot.activeTimers.find((t) => t.id === entry.id)
      deletedEntryCache.set(entry.id, previousEntry)

      updateSnapshot({
        entries: snapshot.entries.filter((e) => e.id !== entry.id),
        routineRuleHistory: snapshot.routineRuleHistory.filter((e) => e.id !== entry.id),
        activeTimers: snapshot.activeTimers.filter((t) => t.id !== entry.id),
        error: null,
      })
      toast.showUndoToast({
        entryId: entry.id,
        name: entry.activity_type_name,
      })

      try {
        await transport.deleteEntry(trackerId, entry.id)
        if (snapshot.selectedTrackerId === trackerId) {
          const remainingLatest = snapshot.entries.find(
            (e) => e.activity_type_id === entry.activity_type_id && e.deleted_at === null,
          )
          updateSnapshot({
            prefill: withLatestByActivity(
              snapshot.prefill,
              entry.activity_type_id,
              remainingLatest ?? null,
            ),
          })
        }
      } catch (error) {
        if (snapshot.selectedTrackerId !== trackerId) return
        deletedEntryCache.delete(entry.id)
        if (toast.getSnapshot().undoToast?.entryId === entry.id) {
          toast.dismissUndoToast()
        }
        const message = toErrorMessage(error, '기록 삭제에 실패했습니다.')
        toast.showToast(message, 'alert')
        updateSnapshot({
          entries: upsertEntry(snapshot.entries, previousEntry),
          ...(previousHistoryEntry
            ? { routineRuleHistory: upsertEntry(snapshot.routineRuleHistory, previousHistoryEntry) }
            : {}),
          ...(previousActiveTimer
            ? { activeTimers: upsertEntry(snapshot.activeTimers, previousActiveTimer) }
            : {}),
          error: message,
        })
        await resyncOnConflict(trackerId, error, message, [409, 404])
      }
    },

    async undoDelete() {
      const undoToast = toast.getSnapshot().undoToast
      const trackerId = snapshot.selectedTrackerId
      if (!undoToast || trackerId === null) return

      const entryId = undoToast.entryId
      const cachedEntry = deletedEntryCache.get(entryId)
      toast.dismissUndoToast()

      if (cachedEntry) {
        updateSnapshot({
          entries: upsertEntry(snapshot.entries, cachedEntry),
          activeTimers: syncActiveTimersForEntry(snapshot.activeTimers, snapshot.activeTracker, cachedEntry),
          pendingEntryIds: addIdToSet(snapshot.pendingEntryIds, entryId),
          error: null,
        })
      }

      try {
        const restored = await transport.restoreEntry(trackerId, entryId)
        if (snapshot.selectedTrackerId !== trackerId) return
        deletedEntryCache.delete(entryId)
        updateSnapshot({
          entries: upsertEntry(snapshot.entries, restored),
          activeTimers: syncActiveTimersForEntry(snapshot.activeTimers, snapshot.activeTracker, restored),
          pendingEntryIds: removeIdFromSet(snapshot.pendingEntryIds, entryId),
          prefill: applyPrefillFromEntry(snapshot.prefill, restored),
          error: null,
        })
      } catch (error) {
        if (snapshot.selectedTrackerId !== trackerId) return
        deletedEntryCache.delete(entryId)
        const message = toErrorMessage(error, '기록 복구에 실패했습니다.')
        toast.showToast(message, 'alert')
        updateSnapshot({
          entries: snapshot.entries.filter((e) => e.id !== entryId),
          activeTimers: snapshot.activeTimers.filter((t) => t.id !== entryId),
          pendingEntryIds: removeIdFromSet(snapshot.pendingEntryIds, entryId),
          error: message,
        })
        await resyncOnConflict(trackerId, error, message)
      }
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
        mutate: async (trackerId, current) => {
          const next = [...current, await transport.createRoutineRule(trackerId, payload)]
          maybeSyncRoutineRuleHistory(trackerId, next)
          return next
        },
      }),

    updateRoutineRule: (ruleId, payload) =>
      runSliceMutation({
        slice: 'routineRules',
        fallbackError: '일과 규칙을 수정하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.updateRoutineRule(trackerId, ruleId, payload)
          const next = current.map((r) => (r.id === ruleId ? updated : r))
          maybeSyncRoutineRuleHistory(trackerId, next)
          return next
        },
      }),

    deleteRoutineRule: (ruleId) =>
      runSliceMutation({
        slice: 'routineRules',
        fallbackError: '일과 규칙을 삭제하지 못했습니다.',
        mutate: async (trackerId, current) => {
          await transport.deleteRoutineRule(trackerId, ruleId)
          const next = current.filter((r) => r.id !== ruleId)
          maybeSyncRoutineRuleHistory(trackerId, next)
          return next
        },
      }),

    deleteExpiredRoutineRules: () =>
      runSliceMutation({
        slice: 'routineRules',
        fallbackError: '만료된 임시 규칙을 정리하지 못했습니다.',
        mutate: async (trackerId) => {
          await transport.deleteExpiredRoutineRules(trackerId)
          const next = normalizeList(await transport.listRoutineRules(trackerId))
          maybeSyncRoutineRuleHistory(trackerId, next)
          return next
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

    dismissRoutineRule: (ruleId) =>
      runSliceMutation({
        slice: 'routineRules',
        fallbackError: '일과 규칙을 해제하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.dismissRoutineRule(trackerId, ruleId)
          return current.map((r) => (r.id === ruleId ? updated : r))
        },
      }),

    restoreRoutineRule: (ruleId) =>
      runSliceMutation({
        slice: 'routineRules',
        fallbackError: '일과 규칙을 복원하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.restoreRoutineRule(trackerId, ruleId)
          return current.map((r) => (r.id === ruleId ? updated : r))
        },
      }),

    createWorkoutRoutine: (payload) =>
      runSliceMutation({
        slice: 'workoutRoutines',
        fallbackError: '운동 루틴을 저장하지 못했습니다.',
        mutate: async (trackerId, current) => [
          ...current,
          await transport.createWorkoutRoutine(trackerId, payload),
        ],
      }),

    updateWorkoutRoutine: (routineId, payload) =>
      runSliceMutation({
        slice: 'workoutRoutines',
        fallbackError: '운동 루틴을 수정하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.updateWorkoutRoutine(trackerId, routineId, payload)
          return current.map((r) => (r.id === routineId ? updated : r))
        },
      }),

    deleteWorkoutRoutine: (routineId) =>
      runSliceMutation({
        slice: 'workoutRoutines',
        fallbackError: '운동 루틴을 삭제하지 못했습니다.',
        mutate: async (trackerId, current) => {
          await transport.deleteWorkoutRoutine(trackerId, routineId)
          return current.filter((r) => r.id !== routineId)
        },
      }),

    reorderWorkoutRoutines: (nextRoutines) =>
      runOptimisticSliceUpdate({
        slice: 'workoutRoutines',
        optimisticValue: nextRoutines,
        fallbackError: '운동 루틴 순서 변경에 실패했습니다.',
        commit: (trackerId) =>
          transport.reorderWorkoutRoutines(
            trackerId,
            nextRoutines.map((r) => r.id),
          ),
      }),

    activateWorkoutRoutine: (routineId, activatedDate) =>
      runSliceMutation({
        slice: 'workoutRoutines',
        fallbackError: '운동 루틴을 활성화하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.activateWorkoutRoutine(
            trackerId,
            routineId,
            activatedDate,
          )
          return current.map((r) => (r.id === routineId ? updated : r))
        },
      }),

    deactivateWorkoutRoutine: (routineId) =>
      runSliceMutation({
        slice: 'workoutRoutines',
        fallbackError: '운동 루틴을 비활성화하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.deactivateWorkoutRoutine(trackerId, routineId)
          return current.map((r) => (r.id === routineId ? updated : r))
        },
      }),

    createMuscleGroup: (payload) =>
      runSliceMutation({
        slice: 'muscleGroups',
        fallbackError: '운동 부위를 추가하지 못했습니다.',
        mutate: async (trackerId, current) => [
          ...current,
          await transport.createMuscleGroup(trackerId, payload),
        ],
      }),

    updateMuscleGroup: (muscleGroupId, payload) =>
      runSliceMutation({
        slice: 'muscleGroups',
        fallbackError: '운동 부위를 수정하지 못했습니다.',
        mutate: async (trackerId, current) => {
          const updated = await transport.updateMuscleGroup(trackerId, muscleGroupId, payload)
          return current.map((g) => (g.id === muscleGroupId ? updated : g))
        },
      }),

    deleteMuscleGroup: async (muscleGroupId) => {
      const err = await runSliceMutation({
        slice: 'muscleGroups',
        fallbackError: '운동 부위를 삭제하지 못했습니다.',
        mutate: async (trackerId, current) => {
          await transport.deleteMuscleGroup(trackerId, muscleGroupId)
          return current.filter((g) => g.id !== muscleGroupId)
        },
      })
      if (err === null) {
        const clearLink = (at: ActivityTypeItem): ActivityTypeItem =>
          at.muscle_group_id === muscleGroupId ? { ...at, muscle_group_id: null } : at
        const nextAll = snapshot.allActivityTypes.map(clearLink)
        const nextActive = snapshot.activeTracker
          ? {
              ...snapshot.activeTracker,
              activity_types: snapshot.activeTracker.activity_types.map(clearLink),
            }
          : null
        const nextRoutines = snapshot.workoutRoutines.map((routine) => ({
          ...routine,
          items: removeMuscleGroupFromRoutineItems(routine.items, muscleGroupId),
        }))
        updateSnapshot({
          allActivityTypes: nextAll,
          activeTracker: nextActive,
          workoutRoutines: nextRoutines,
        })
      }
      return err
    },

    reorderMuscleGroups: (nextGroups) =>
      runOptimisticSliceUpdate({
        slice: 'muscleGroups',
        optimisticValue: nextGroups,
        fallbackError: '운동 부위 순서 변경에 실패했습니다.',
        commit: (trackerId) =>
          transport.reorderMuscleGroups(
            trackerId,
            nextGroups.map((g) => g.id),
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

    updateElapsedSummarySettings: (payload) =>
      runSettingsAction('경과 요약 항목 설정을 저장하지 못했습니다.', async (trackerId) => {
        await transport.updateElapsedSummarySettings(trackerId, payload)
        await refreshTrackerData()
      }),
  }
}
