import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  createAppUpdateController,
  type AppUpdateController,
} from '../controllers/appUpdateController'
import { createToastController } from '../controllers/toastController'
import { useDocumentTitle } from '../hooks/useDocumentTitle'
import { scrollElementIntoView } from '../hooks/useHorizontalScrollFade'
import { useThemePreference } from '../hooks/useThemePreference'
import { useVisibilityNow } from '../hooks/useVisibilityNow'
import { createTrackerLiveStore } from '../stores/trackerLiveStore'
import { createHttpTrackerTransport } from '../transport/httpTrackerTransport'
import type { TrackerTransport } from '../transport/trackerTransport'
import type { LogSummaryResponse } from '../types/logs'
import type { AiCopyResponse } from '../types/stats'
import type {
  ActivityTypeItem,
  EntryItem,
  EntrySide,
  MemberProfile,
} from '../types/tracker'
import { formatBabyAgeLabel } from '../utils/age'
import { copyAsyncTextWithGesture } from '../utils/clipboard'
import { buildFieldPresetsController } from '../utils/presets'
import {
  buildDirectEntryDetails,
  buildDirectEntryPayload,
  getOppositeSide,
  resolveNightSleepWindow,
  requiresQuickEntryModal,
} from '../utils/activityCatalog'
import { supportsElapsedSummary } from '../utils/elapsedSummary'
import { projectDietTodaySummary } from '../utils/dietTodaySummary'
import { getLocalDateKey } from '../utils/localDateKey'
import {
  findMatchingRestrictedRules,
  projectRoutineGuide,
  supportsRoutineRules,
  type RestrictedRuleWarningItem,
} from '../utils/routineRules'
import type { WorkoutBenchmarkModalContext } from '../utils/workoutToday'
import { projectWorkoutToday } from '../utils/workoutToday'
import { fetchTrackerAiCopy } from '../utils/stats'
import { ActiveTimerBanner } from './ActiveTimerBanner'
import { ActiveTimerSheet } from './ActiveTimerSheet'
import { AppSettingsView, type AppSettingsSubTab } from './AppSettingsView'
import { AiCopyModal, type AiCopyFeedback } from './AiCopyModal'
import { CreateTrackerModal } from './CreateTrackerModal'
import { DietTodaySummaryBar } from './DietTodaySummaryBar'
import { ElapsedSummaryBanner } from './ElapsedSummaryBanner'
import { EntryDetailModal } from './EntryDetailModal'
import { EntryTimeline } from './EntryTimeline'
import { NavigationShell, type PrimaryNavItem } from './NavigationChrome'
import { NoticeManagementModal } from './NoticeManagementModal'
import { TrackerNoticeSection } from './TrackerNoticeSection'
import type { PrimaryView } from './PrimaryNavIcon'
import { QuickActionBar } from './QuickActionBar'
import { QuickEntryModal } from './QuickEntryModal'
import { QuickOrderModal } from './QuickOrderModal'
import { RestrictedRuleConfirmModal } from './RestrictedRuleConfirmModal'
import { RoutineGuideSection } from './RoutineGuideSection'
import { RoutineRuleModal } from './RoutineRuleModal'
import { StatsDashboard } from './StatsDashboard'
import { TodaySummaryCard } from './TodaySummaryCard'
import { ToastRegion } from './ToastRegion'
import { TrackerCategoryBadge } from './TrackerCategoryBadge'
import { TrackerSettingsView, type TrackerSettingsSubTab } from './TrackerSettingsView'
import { UpdateBanner } from './UpdateBanner'
import { WorkoutTodaySection } from './WorkoutTodaySection'
import { EDGE_DIVIDER_STACK_CLASS } from './layoutStyles'

interface TrackerShellProps {
  member: MemberProfile
  isAdminRoute: boolean
  onLogout: () => Promise<void>
  transport?: TrackerTransport
  updateController?: AppUpdateController
}

const LARGE_TEXT_STORAGE_KEY = 'familytime:large-text'

function getLastTrackerStorageKey(memberId: number): string {
  return `familytime:last-tracker:${memberId}`
}

function readLastTrackerId(memberId: number): number | undefined {
  try {
    const raw = localStorage.getItem(getLastTrackerStorageKey(memberId))
    if (!raw) return undefined
    const parsed = Number(raw.trim())
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined
  } catch {
    return undefined
  }
}

function writeLastTrackerId(memberId: number, trackerId: number): void {
  try {
    localStorage.setItem(getLastTrackerStorageKey(memberId), String(trackerId))
  } catch {
    // ignore storage errors
  }
}

function removeLastTrackerId(memberId: number): void {
  try {
    localStorage.removeItem(getLastTrackerStorageKey(memberId))
  } catch {
    // ignore storage errors
  }
}

function getQuickOrderStorageKey(trackerId: number): string {
  return `familytime:quick-order:${trackerId}`
}

function readSavedQuickOrder(trackerId: number): string[] {
  try {
    const raw = localStorage.getItem(getQuickOrderStorageKey(trackerId))
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function TrackerShell({
  member,
  isAdminRoute,
  onLogout,
  transport,
  updateController: providedUpdateController,
}: TrackerShellProps) {
  const [toastController] = useState(() => createToastController())
  const [ownsUpdateController] = useState(() => providedUpdateController === undefined)
  const [updateController] = useState<AppUpdateController>(
    () => providedUpdateController ?? createAppUpdateController(),
  )
  const [store] = useState(() =>
    createTrackerLiveStore(transport ?? createHttpTrackerTransport(), toastController, {
      onSseReconnect: () => updateController.handleSseReconnect(),
    }),
  )
  const storeSnapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const toastSnapshot = useSyncExternalStore(
    toastController.subscribe,
    toastController.getSnapshot,
  )
  const updateSnapshot = useSyncExternalStore(
    updateController.subscribe,
    updateController.getSnapshot,
  )
  const {
    trackers,
    selectedTrackerId,
    activeTracker,
    allActivityTypes,
    loadingTrackers,
    entries,
    entriesHasMore,
    loadingMoreEntries,
    loadMoreEntriesError,
    activeTimers,
    prefill,
    presets,
    routineRules,
    workoutRoutines,
    muscleGroups,
    routineEvaluationEntries,
    notices,
    pendingEntryIds,
    pendingTimerActivityTypeIds,
  } = storeSnapshot
  const { statusToast, alertToast, undoToast } = toastSnapshot
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [primaryView, setPrimaryView] = useState<PrimaryView>(() =>
    isAdminRoute && member.is_system_admin ? 'app-settings' : 'log',
  )
  const [appSettingsInitialSubTab, setAppSettingsInitialSubTab] = useState<AppSettingsSubTab>(() =>
    isAdminRoute && member.is_system_admin ? 'family' : 'general',
  )
  const [trackerSettingsInitialSubTab, setTrackerSettingsInitialSubTab] = useState<
    TrackerSettingsSubTab | undefined
  >(undefined)
  const [unacknowledgedErrorCount, setUnacknowledgedErrorCount] = useState(0)
  const [selectedEntry, setSelectedEntry] = useState<EntryItem | null>(null)
  const [selectedActiveTimer, setSelectedActiveTimer] = useState<EntryItem | null>(null)
  const [quickEntryActivityType, setQuickEntryActivityType] = useState<ActivityTypeItem | null>(null)
  const [quickEntryBenchmarkContext, setQuickEntryBenchmarkContext] =
    useState<WorkoutBenchmarkModalContext | null>(null)
  const [reorderModalOpen, setReorderModalOpen] = useState(false)
  const [aiCopyModalState, setAiCopyModalState] = useState<{
    initialResult: AiCopyResponse | null
    initialFeedback: AiCopyFeedback | null
  } | null>(null)
  const [copyingTimelineRoutine, setCopyingTimelineRoutine] = useState(false)
  const copyingTimelineRef = useRef(false)
  const [noticeModalOpen, setNoticeModalOpen] = useState(false)
  const [quickTempGuideOpen, setQuickTempGuideOpen] = useState(false)
  const [pendingRestrictedConfirmation, setPendingRestrictedConfirmation] = useState<{
    activityName: string
    rules: RestrictedRuleWarningItem[]
    resolve: (confirmed: boolean) => void
  } | null>(null)
  const [quickOrderOverride, setQuickOrderOverride] = useState<{
    trackerId: number
    codes: string[]
  } | null>(null)
  const quickOrderCodes = useMemo(() => {
    if (selectedTrackerId === null) return []
    if (quickOrderOverride?.trackerId === selectedTrackerId) {
      return quickOrderOverride.codes
    }
    return readSavedQuickOrder(selectedTrackerId)
  }, [selectedTrackerId, quickOrderOverride])
  const [largeTextMode, setLargeTextMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LARGE_TEXT_STORAGE_KEY) === 'true'
    } catch {
      return false
    }
  })
  const { preference: themePreference, osScheme, setPreference: setThemePreference } =
    useThemePreference()
  const nowMs = useVisibilityNow(60_000)

  const routineGuideProjection = useMemo(
    () =>
      projectRoutineGuide({
        rules: routineRules,
        entries: routineEvaluationEntries,
        activeTimers,
        activityTypes: activeTracker?.activity_types ?? [],
        nowMs,
      }),
    [routineRules, routineEvaluationEntries, activeTimers, activeTracker, nowMs],
  )

  useEffect(() => {
    if (!member.is_system_admin) return
    let cancelled = false
    async function loadLogSummary() {
      try {
        const res = await fetch('/api/admin/logs/summary', { credentials: 'include' })
        if (!res.ok || cancelled) return
        const data = (await res.json()) as LogSummaryResponse
        if (!cancelled) {
          setUnacknowledgedErrorCount(data.unacknowledged_error_count)
        }
      } catch {
        // Non-blocking badge summary fetch
      }
    }
    void loadLogSummary()
    return () => {
      cancelled = true
    }
  }, [member.is_system_admin])

  useEffect(() => {
    const disconnectStore = store.connect()
    const disconnectUpdate = updateController.connect()
    void store.loadTrackers(readLastTrackerId(member.id))
    return () => {
      disconnectStore()
      disconnectUpdate()
      toastController.dispose()
      if (ownsUpdateController) {
        updateController.dispose()
      }
    }
  }, [store, toastController, updateController, ownsUpdateController, member.id])

  useEffect(() => {
    if (loadingTrackers) return
    if (selectedTrackerId !== null) {
      writeLastTrackerId(member.id, selectedTrackerId)
    } else if (storeSnapshot.error === null) {
      removeLastTrackerId(member.id)
    }
  }, [member.id, loadingTrackers, selectedTrackerId, storeSnapshot.error])

  const orderedActivityTypes = useMemo(() => {
    if (!activeTracker) return []
    if (quickOrderCodes.length === 0) return activeTracker.activity_types
    const rank = new Map(quickOrderCodes.map((code, idx) => [code, idx]))
    return activeTracker.activity_types.toSorted((a, b) => {
      const ra = rank.get(a.code) ?? Number.MAX_SAFE_INTEGER
      const rb = rank.get(b.code) ?? Number.MAX_SAFE_INTEGER
      if (ra !== rb) return ra - rb
      return a.display_order - b.display_order
    })
  }, [activeTracker, quickOrderCodes])

  const workoutTodayProjection = useMemo(
    () =>
      projectWorkoutToday({
        routines: workoutRoutines,
        activityTypes: orderedActivityTypes,
        muscleGroups,
        entries,
        activeTimers,
        nowMs,
      }),
    [workoutRoutines, orderedActivityTypes, muscleGroups, entries, activeTimers, nowMs],
  )
  const dietTodaySummary = useMemo(
    () =>
      projectDietTodaySummary({
        entries,
        activityTypes: orderedActivityTypes,
        nowMs,
      }),
    [entries, orderedActivityTypes, nowMs],
  )

  const toggleLargeText = () => {
    setLargeTextMode((prev) => {
      const next = !prev
      try {
        localStorage.setItem(LARGE_TEXT_STORAGE_KEY, String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const handleSaveQuickOrder = (codes: string[]) => {
    if (selectedTrackerId !== null) {
      setQuickOrderOverride({ trackerId: selectedTrackerId, codes })
      try {
        localStorage.setItem(getQuickOrderStorageKey(selectedTrackerId), JSON.stringify(codes))
      } catch {
        // ignore storage errors
      }
    }
  }

  const handleSelectTracker = (trackerId: number) => {
    writeLastTrackerId(member.id, trackerId)
    void store.selectTracker(trackerId)
    const nextSummary = trackers.find((t) => t.id === trackerId)
    if (nextSummary) {
      setPrimaryView((prev) => {
        if (prev === 'settings' && nextSummary.my_role === 'Viewer') return 'log'
        if (prev === 'summary' && nextSummary.category !== 'babycare') return 'log'
        return prev
      })
    }
  }

  const handleRefreshAfterUpdate = async () => {
    await store.loadTrackers(selectedTrackerId ?? undefined)
  }

  const handleSelectView = (view: PrimaryView) => {
    if (view === 'app-settings') {
      setAppSettingsInitialSubTab('general')
    }
    if (view === 'settings') {
      setTrackerSettingsInitialSubTab(undefined)
    }
    setPrimaryView(view)
  }

  const handleOpenRoutineSettings = () => {
    setTrackerSettingsInitialSubTab('routine-rules')
    setPrimaryView('settings')
  }

  const handleOpenWorkoutRoutineSettings = () => {
    setTrackerSettingsInitialSubTab('workout-routines')
    setPrimaryView('settings')
  }

  const confirmRestrictedAction = (
    activityType: ActivityTypeItem,
    details: Record<string, unknown> | null | undefined,
  ): Promise<boolean> => {
    const matchedRules = findMatchingRestrictedRules(
      routineGuideProjection.evaluatedRules,
      activityType.id,
      details,
      nowMs,
    )
    if (matchedRules.length === 0) {
      return Promise.resolve(true)
    }
    return new Promise<boolean>((resolve) => {
      setPendingRestrictedConfirmation((prev) => {
        if (prev) prev.resolve(false)
        return {
          activityName: activityType.name,
          rules: matchedRules,
          resolve,
        }
      })
    })
  }

  const handleResolveRestrictedConfirmation = (confirmed: boolean) => {
    setPendingRestrictedConfirmation((prev) => {
      if (prev) prev.resolve(confirmed)
      return null
    })
  }

  const activeDailyGoalRuleIds = useMemo(
    () =>
      new Set(
        routineGuideProjection.evaluatedRules
          .filter(
            (item) =>
              item.rule.rule_type === 'daily_goal' &&
              (item.status === 'active' || item.status === 'completed'),
          )
          .map((item) => item.rule.id),
      ),
    [routineGuideProjection.evaluatedRules],
  )

  const handleSelectActivityType = async (activityType: ActivityTypeItem) => {
    if (activityType.supports_timer) {
      const runningTimer = activeTimers.find((t) => t.activity_type_id === activityType.id)
      if (runningTimer) {
        if (!pendingEntryIds.has(runningTimer.id)) {
          setSelectedActiveTimer(runningTimer)
        }
        return
      }
    }
    if (requiresQuickEntryModal(activityType)) {
      setQuickEntryBenchmarkContext(null)
      setQuickEntryActivityType(activityType)
      return
    }
    const candidateDetails = buildDirectEntryDetails(
      activityType,
      activityType.supports_timer ? storeSnapshot.prefill : undefined,
      new Date(),
      resolveNightSleepWindow(activeTracker),
    )
    const confirmed = await confirmRestrictedAction(activityType, candidateDetails)
    if (!confirmed) return
    if (activityType.supports_timer) {
      void store.startDirectTimer(activityType)
      return
    }
    void store.createDirectEntry(activityType)
  }

  const handleFocusActiveTimer = (activityTypeId: number) => {
    const runningTimer = activeTimers.find((t) => t.activity_type_id === activityTypeId)
    const target =
      (runningTimer
        ? document.querySelector<HTMLElement>(`[data-testid="active-timer-${runningTimer.id}"]`)
        : null) ?? document.querySelector<HTMLElement>('[data-testid="active-timers-section"]')
    scrollElementIntoView(target, { block: 'center' })
  }

  const handleStartDirectTimerFromRoutine = async (
    activityType: ActivityTypeItem,
    side?: EntrySide,
  ): Promise<void> => {
    if (!activityType.supports_timer) return
    if (activeTimers.some((t) => t.activity_type_id === activityType.id)) {
      handleFocusActiveTimer(activityType.id)
      return
    }
    const detailsOverride = side ? { side } : undefined
    const { details: candidateDetails } = buildDirectEntryPayload(
      activityType,
      store.getSnapshot().prefill,
      new Date(),
      resolveNightSleepWindow(activeTracker),
      true,
      detailsOverride,
    )
    const confirmed = await confirmRestrictedAction(activityType, candidateDetails)
    if (!confirmed) return
    void store.startDirectTimer(activityType, detailsOverride)
  }

  const handleQuickLogWorkoutActivity = async (activityType: ActivityTypeItem): Promise<void> => {
    const latest = store.getSnapshot().prefill.latest_by_activity?.[String(activityType.id)]
    if (!latest) return
    const details = structuredClone(latest.details)
    if (activityType.template_fields?.side) {
      details.side = getOppositeSide(latest.details.side)
    }
    const confirmed = await confirmRestrictedAction(activityType, details)
    if (!confirmed) return
    const errorMessage = await store.createEntry({
      activity_type_id: activityType.id,
      started_at: new Date().toISOString(),
      ended_at: null,
      memo: null,
      details,
    })
    if (errorMessage === null) {
      toastController.showToast(`${activityType.name} 기록이 저장되었습니다.`, 'status')
    } else {
      toastController.showToast(errorMessage, 'alert')
    }
  }

  const resolvedActivityTypes =
    allActivityTypes.length > 0 ? allActivityTypes : (activeTracker?.activity_types ?? [])

  const handleSelectActiveTimer = (timer: EntryItem) => {
    if (!pendingEntryIds.has(timer.id)) {
      setSelectedActiveTimer(timer)
    }
  }

  const handleSelectTimelineEntry = (entry: EntryItem) => {
    if (pendingEntryIds.has(entry.id)) return
    const matchedType = resolvedActivityTypes.find((a) => a.id === entry.activity_type_id)
    if (entry.ended_at === null && matchedType?.supports_timer) {
      setSelectedActiveTimer(entry)
      return
    }
    setSelectedEntry(entry)
  }

  const isBabycareTracker = activeTracker?.category === 'babycare'
  const isWorkoutTracker = activeTracker?.category === 'workout'
  const isDietTracker = activeTracker?.category === 'diet'
  const showElapsedSummary = supportsElapsedSummary(activeTracker?.category)
  const showRoutineRules = supportsRoutineRules(activeTracker?.category)
  const hasSummaryTab = Boolean(activeTracker)
  const canAccessTrackerSettings =
    activeTracker?.my_role === 'Owner' || activeTracker?.my_role === 'Editor'
  const effectiveView: PrimaryView = (() => {
    if (primaryView === 'app-settings') return 'app-settings'
    if (!activeTracker) return 'log'
    if (primaryView === 'summary' && hasSummaryTab) return 'summary'
    if (primaryView === 'settings' && canAccessTrackerSettings) return 'settings'
    return 'log'
  })()
  useDocumentTitle(
    effectiveView === 'app-settings' ? '앱 설정' : (activeTracker?.name ?? null),
  )
  const statsRefreshKey = useMemo(
    () =>
      `${entries.map((e) => `${e.id}:${e.updated_at}`).join('|')}::${activeTimers
        .map((t) => `${t.id}:${t.updated_at}`)
        .join('|')}`,
    [entries, activeTimers],
  )

  const ageLabel =
    activeTracker && isBabycareTracker ? formatBabyAgeLabel(activeTracker.birth_date) : null

  const trackerNavItems: ReadonlyArray<PrimaryNavItem> = [
    ...(activeTracker ? [{ view: 'log' as const, label: '기록' }] : []),
    ...(activeTracker && hasSummaryTab ? [{ view: 'summary' as const, label: '요약·통계' }] : []),
    ...(activeTracker && canAccessTrackerSettings
      ? [{ view: 'settings' as const, label: '트래커 설정' }]
      : []),
  ]

  const mobileNavItems: ReadonlyArray<PrimaryNavItem> = [
    ...trackerNavItems,
    { view: 'app-settings' as const, label: '앱 설정' },
  ]

  const openAiCopyModal = (
    initialResult: AiCopyResponse | null = null,
    initialFeedback: AiCopyFeedback | null = null,
  ) => {
    setAiCopyModalState({ initialResult, initialFeedback })
  }

  const handleQuickCopyTimelineRoutine = () => {
    if (!activeTracker || copyingTimelineRef.current) return
    const trackerId = activeTracker.id
    copyingTimelineRef.current = true
    setCopyingTimelineRoutine(true)

    void copyAsyncTextWithGesture(
      () => fetchTrackerAiCopy(trackerId, { preset: 'last_24h' }),
      (data) => data.markdown,
    )
      .then((outcome) => {
        if (outcome.status === 'copied') {
          toastController.showToast('최근 24시간 일과가 클립보드에 복사되었습니다.', 'status')
          return
        }
        if (outcome.status === 'fetch_failed') {
          toastController.showToast('일과를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.', 'alert')
          return
        }
        openAiCopyModal(outcome.value, {
          kind: 'error',
          message: '클립보드 복사에 실패했습니다. 아래 텍스트를 직접 선택해 복사해주세요.',
        })
      })
      .finally(() => {
        copyingTimelineRef.current = false
        setCopyingTimelineRoutine(false)
      })
  }

  return (
    <div className="min-h-dvh bg-[var(--ft-bg-canvas)] text-[var(--ft-text-primary)] ft-safe-bottom">
      <NavigationShell
        member={member}
        trackers={trackers}
        loadingTrackers={loadingTrackers}
        selectedTrackerId={selectedTrackerId}
        activeTracker={activeTracker}
        effectiveView={effectiveView}
        trackerNavItems={trackerNavItems}
        mobileNavItems={mobileNavItems}
        largeTextMode={largeTextMode}
        onSelectTracker={handleSelectTracker}
        onSelectView={handleSelectView}
        onOpenCreateTracker={() => setCreateModalOpen(true)}
        onLogout={onLogout}
        unacknowledgedErrorCount={unacknowledgedErrorCount}
        hasAppUpdate={updateSnapshot.updateAvailable}
        ageLabel={ageLabel}
        showAddNoticeAction={notices.length === 0 && canAccessTrackerSettings}
        onOpenNotices={() => setNoticeModalOpen(true)}
      >
          {updateSnapshot.bannerVisible && updateSnapshot.bannerMessage && (
            <UpdateBanner
              message={updateSnapshot.bannerMessage}
              onUpdate={() => updateController.applyUpdate()}
              onDismiss={() => updateController.dismissBanner()}
            />
          )}

          {isAdminRoute && !member.is_system_admin && (
            <div className="rounded-2xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] p-4 text-center">
              <p className="text-sm font-medium text-[var(--ft-danger-text)]">접근 권한이 없습니다 (403)</p>
              <p className="mt-1 text-xs text-[var(--ft-danger-text)]">
                시스템 관리자 권한이 있는 가족 구성원만 접근할 수 있습니다.
              </p>
            </div>
          )}

          {effectiveView === 'app-settings' ? (
            <AppSettingsView
              member={member}
              initialSubTab={appSettingsInitialSubTab}
              themePreference={themePreference}
              osScheme={osScheme}
              onChangeTheme={setThemePreference}
              largeTextMode={largeTextMode}
              onToggleLargeText={toggleLargeText}
              onLogout={onLogout}
              unacknowledgedErrorCount={unacknowledgedErrorCount}
              onLogsAcknowledged={() => setUnacknowledgedErrorCount(0)}
              updateSnapshot={updateSnapshot}
              onCheckUpdate={() => updateController.checkForUpdate()}
              onApplyUpdate={() => updateController.applyUpdate()}
            />
          ) : activeTracker ? (
            effectiveView === 'summary' && hasSummaryTab ? (
              <div
                data-testid="summary-view-sections"
                className={EDGE_DIVIDER_STACK_CLASS}
              >
                <TodaySummaryCard
                  trackerId={activeTracker.id}
                  refreshTrigger={statsRefreshKey}
                  activityTypes={activeTracker.activity_types}
                  dietTodaySleepMinutes={isDietTracker ? dietTodaySummary.todaySleepMinutes : undefined}
                  onOpenAiCopy={() => openAiCopyModal()}
                />
                <StatsDashboard
                  trackerId={activeTracker.id}
                  refreshTrigger={statsRefreshKey}
                  category={activeTracker.category}
                  activityTypes={activeTracker.activity_types}
                  active={true}
                  onOpenAiCopy={() => openAiCopyModal()}
                />
              </div>
            ) : effectiveView === 'settings' && canAccessTrackerSettings ? (
              <TrackerSettingsView
                key={`${activeTracker.id}-${trackerSettingsInitialSubTab ?? 'default'}`}
                tracker={activeTracker}
                store={store}
                initialSubTab={trackerSettingsInitialSubTab}
                onUpdated={handleRefreshAfterUpdate}
              />
            ) : (
              <>
                <section
                  data-testid="tracker-home-title-card"
                  className="lg:flex lg:flex-wrap lg:items-center lg:justify-between lg:gap-3 lg:rounded-2xl lg:border lg:border-[var(--ft-border)] lg:bg-[var(--ft-bg-surface)] lg:px-5 lg:py-4 lg:shadow-sm"
                >
                  <div className="sr-only min-w-0 lg:not-sr-only">
                    <h1 className="break-words text-xl font-extrabold tracking-tight text-[var(--ft-text-primary)]">
                      {activeTracker.name}
                    </h1>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--ft-text-muted)]">
                      <TrackerCategoryBadge category={activeTracker.category} />
                      {ageLabel && <span>{ageLabel}</span>}
                    </p>
                  </div>
                  {activeTracker.my_role === 'Viewer' ? (
                    <span className="hidden shrink-0 whitespace-nowrap rounded-full bg-[var(--ft-bg-muted)] px-3 py-1 text-xs font-semibold text-[var(--ft-text-secondary)] lg:inline-flex">
                      읽기 전용
                    </span>
                  ) : (
                    notices.length === 0 &&
                    canAccessTrackerSettings && (
                      <button
                        type="button"
                        onClick={() => setNoticeModalOpen(true)}
                        className={`hidden shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-1.5 font-semibold text-[var(--ft-text-secondary)] transition hover:border-[var(--ft-border-strong)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] lg:inline-flex ${
                          largeTextMode ? 'text-sm' : 'text-xs'
                        }`}
                      >
                        + 공지
                      </button>
                    )
                  )}
                </section>

                <div
                  data-testid="tracker-home-sections"
                  className={`${EDGE_DIVIDER_STACK_CLASS} lg:mt-4`}
                >
                  <TrackerNoticeSection
                    trackerId={selectedTrackerId}
                    notices={notices}
                    largeTextMode={largeTextMode}
                    onManageNotices={
                      canAccessTrackerSettings ? () => setNoticeModalOpen(true) : undefined
                    }
                  />

                  {showElapsedSummary && (
                    <ElapsedSummaryBanner
                      trackerId={selectedTrackerId}
                      category={activeTracker.category}
                      elapsedSummaryKeys={activeTracker.elapsed_summary_keys ?? null}
                      canEdit={canAccessTrackerSettings}
                      activityTypes={orderedActivityTypes}
                      entries={entries}
                      activeTimers={activeTimers}
                      onSaveKeys={(keys) =>
                        store.updateElapsedSummarySettings({ elapsed_summary_keys: keys })
                      }
                    />
                  )}

                  {isDietTracker && (
                    <DietTodaySummaryBar
                      summary={dietTodaySummary}
                      largeTextMode={largeTextMode}
                    />
                  )}

                  {showRoutineRules && (
                    <RoutineGuideSection
                      triggeredCards={routineGuideProjection.triggeredCards}
                      upcomingRules={routineGuideProjection.upcomingRules}
                      dismissedRules={routineGuideProjection.dismissedRules}
                      waitingWindowRules={routineGuideProjection.waitingWindowRules}
                      standbyDailyGoals={routineGuideProjection.standbyDailyGoals}
                      deactivatableRuleIds={activeDailyGoalRuleIds}
                      largeTextMode={largeTextMode}
                      canEdit={canAccessTrackerSettings}
                      onOpenSettings={handleOpenRoutineSettings}
                      onQuickAddTemporaryGuide={() => setQuickTempGuideOpen(true)}
                      onActivateDailyGoal={(ruleId) =>
                        store.updateRoutineRule(ruleId, { activated_date: getLocalDateKey(nowMs) })
                      }
                      onDeactivateDailyGoal={(ruleId) =>
                        store.updateRoutineRule(ruleId, { activated_date: null })
                      }
                      onDismissRule={store.dismissRoutineRule}
                      onRestoreRule={store.restoreRoutineRule}
                    />
                  )}

                  <ActiveTimerBanner
                    timers={activeTimers}
                    activityTypes={resolvedActivityTypes}
                    myRole={activeTracker.my_role}
                    largeTextMode={largeTextMode}
                    pendingEntryIds={pendingEntryIds}
                    onStopTimer={store.stopTimer}
                    onSelectTimer={handleSelectActiveTimer}
                  />

                  {isWorkoutTracker ? (
                    <WorkoutTodaySection
                      trackerId={activeTracker.id}
                      projection={workoutTodayProjection}
                      myRole={activeTracker.my_role}
                      largeTextMode={largeTextMode}
                      pendingTimerActivityTypeIds={pendingTimerActivityTypeIds}
                      pendingEntryIds={pendingEntryIds}
                      latestByActivity={prefill.latest_by_activity}
                      onActivateRoutine={(routineId) =>
                        store.activateWorkoutRoutine(routineId, workoutTodayProjection.todayKey)
                      }
                      onDeactivateRoutine={(routineId) => store.deactivateWorkoutRoutine(routineId)}
                      onSelectActivityType={(activityType) => void handleSelectActivityType(activityType)}
                      onQuickLogActivityType={handleQuickLogWorkoutActivity}
                      onStartDirectTimer={handleStartDirectTimerFromRoutine}
                      onStopTimer={store.stopTimer}
                      onSelectTimer={handleSelectActiveTimer}
                      onSelectBenchmarkItem={(selection) => {
                        setQuickEntryBenchmarkContext(selection.context)
                        setQuickEntryActivityType(selection.activityType)
                      }}
                      onOpenSettings={handleOpenWorkoutRoutineSettings}
                    />
                  ) : (
                    <QuickActionBar
                      activityTypes={orderedActivityTypes}
                      myRole={activeTracker.my_role}
                      largeTextMode={largeTextMode}
                      pendingTimerActivityTypeIds={pendingTimerActivityTypeIds}
                      ruleStatusByActivityTypeId={
                        showRoutineRules ? routineGuideProjection.quickActionStatusMap : undefined
                      }
                      onOpenReorder={() => setReorderModalOpen(true)}
                      onSelectActivityType={(activityType) => void handleSelectActivityType(activityType)}
                    />
                  )}

                  <EntryTimeline
                    entries={entries}
                    activityTypes={resolvedActivityTypes}
                    largeTextMode={largeTextMode}
                    pendingEntryIds={pendingEntryIds}
                    hasMore={entriesHasMore}
                    loadingMore={loadingMoreEntries}
                    loadMoreError={loadMoreEntriesError}
                    onLoadMore={() => void store.loadMoreEntries()}
                    onSelectEntry={handleSelectTimelineEntry}
                    onQuickCopy24h={handleQuickCopyTimelineRoutine}
                    onOpenCopyModal={() => openAiCopyModal()}
                    copyingRoutine={copyingTimelineRoutine}
                  />
                </div>
              </>
            )
          ) : (
            <section className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-6 text-center shadow-sm">
              <h1 className="text-lg font-bold text-[var(--ft-text-primary)]">FamilyTime 트래커</h1>
              <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
                {loadingTrackers
                  ? '트래커를 불러오는 중...'
                  : '새 트래커를 만들어 기록을 시작하세요.'}
              </p>
              {!loadingTrackers && (
                <>
                  <p className="mt-2 text-xs text-[var(--ft-text-muted)]">
                    기존 트래커를 공유받으려면 해당 트래커의 소유자가 &apos;트래커 설정&apos;에서 권한을 부여해야 합니다.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(true)}
                    className="mt-4 rounded-xl bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    새 트래커 만들기
                  </button>
                </>
              )}
            </section>
          )}
      </NavigationShell>

      {createModalOpen && (
        <CreateTrackerModal
          currentMemberId={member.id}
          onClose={() => setCreateModalOpen(false)}
          onCreated={async (trackerId) => {
            writeLastTrackerId(member.id, trackerId)
            await store.loadTrackers(trackerId)
          }}
        />
      )}

      {reorderModalOpen && activeTracker && (
        <QuickOrderModal
          activityTypes={orderedActivityTypes}
          onSave={handleSaveQuickOrder}
          onClose={() => setReorderModalOpen(false)}
        />
      )}

      {aiCopyModalState && activeTracker && (
        <AiCopyModal
          trackerId={activeTracker.id}
          initialResult={aiCopyModalState.initialResult}
          initialFeedback={aiCopyModalState.initialFeedback}
          onClose={() => setAiCopyModalState(null)}
          onCopied={() => toastController.showToast('클립보드에 복사되었습니다.', 'status')}
        />
      )}

      {noticeModalOpen && activeTracker && (
        <NoticeManagementModal
          open={noticeModalOpen}
          store={store}
          onClose={() => setNoticeModalOpen(false)}
        />
      )}

      {quickTempGuideOpen && activeTracker && showRoutineRules && (
        <RoutineRuleModal
          open={quickTempGuideOpen}
          initialRule={null}
          activityTypes={activeTracker.activity_types}
          presets={presets}
          defaultRuleType="temporary_guide"
          requireExpiration
          onClose={() => setQuickTempGuideOpen(false)}
          onSave={async (payload) => store.createRoutineRule(payload)}
        />
      )}

      {(() => {
        const buildPresetsForActivity = (activityTypeId: number) =>
          activeTracker && activeTracker.my_role !== 'Viewer'
            ? buildFieldPresetsController(presets, activityTypeId, store)
            : undefined
        const buildCoreFieldOptionsUpdater = (targetType: ActivityTypeItem | undefined) =>
          activeTracker && activeTracker.my_role !== 'Viewer' && targetType
            ? (fieldKey: string, options: string[]) =>
                store.updateActivityType(targetType.id, {
                  core_field_options: {
                    ...(targetType.core_field_options ?? {}),
                    [fieldKey]: options,
                  },
                })
            : undefined

        return (
          <>
            {quickEntryActivityType && activeTracker && (() => {
              const currentQuickType =
                resolvedActivityTypes.find((a) => a.id === quickEntryActivityType.id) ??
                quickEntryActivityType
              return (
                <QuickEntryModal
                  activityType={currentQuickType}
                  prefill={prefill}
                  fieldPresets={buildPresetsForActivity(currentQuickType.id)}
                  nightSleepWindow={resolveNightSleepWindow(activeTracker)}
                  benchmarkContext={quickEntryBenchmarkContext}
                  onClose={() => {
                    setQuickEntryActivityType(null)
                    setQuickEntryBenchmarkContext(null)
                  }}
                  onCreateEntry={store.createEntry}
                  onStartTimer={store.startTimer}
                  onUpdateCoreFieldOptions={buildCoreFieldOptionsUpdater(currentQuickType)}
                  confirmRestrictedAction={(activityTypeId, details) => {
                    const targetType =
                      activeTracker.activity_types.find((a) => a.id === activityTypeId) ??
                      currentQuickType
                    return confirmRestrictedAction(targetType, details)
                  }}
                />
              )
            })()}

            {selectedActiveTimer && activeTracker && (
              <ActiveTimerSheet
                timer={selectedActiveTimer}
                canEdit={activeTracker.my_role !== 'Viewer'}
                activityType={resolvedActivityTypes.find(
                  (a) => a.id === selectedActiveTimer.activity_type_id,
                )}
                fieldPresets={buildPresetsForActivity(selectedActiveTimer.activity_type_id)}
                nightSleepWindow={resolveNightSleepWindow(activeTracker)}
                onClose={() => setSelectedActiveTimer(null)}
                onSaveProgress={store.updateTimer}
                onStopWithCorrection={store.stopTimerWithCorrection}
                onCancelTimer={store.cancelTimer}
              />
            )}

            {selectedEntry && activeTracker && (() => {
              const matchedEntryType = resolvedActivityTypes.find(
                (a) => a.id === selectedEntry.activity_type_id,
              )
              return (
              <EntryDetailModal
                entry={selectedEntry}
                canEdit={activeTracker.my_role !== 'Viewer'}
                supportsTimer={matchedEntryType?.supports_timer ?? false}
                activityType={matchedEntryType}
                fieldPresets={buildPresetsForActivity(selectedEntry.activity_type_id)}
                nightSleepWindow={resolveNightSleepWindow(activeTracker)}
                onClose={() => setSelectedEntry(null)}
                onSave={store.updateEntry}
                onDelete={(target) => void store.deleteEntry(target)}
                onUpdateCoreFieldOptions={buildCoreFieldOptionsUpdater(matchedEntryType)}
              />
              )
            })()}

            {pendingRestrictedConfirmation && (
              <RestrictedRuleConfirmModal
                activityName={pendingRestrictedConfirmation.activityName}
                rules={pendingRestrictedConfirmation.rules}
                onCancel={() => handleResolveRestrictedConfirmation(false)}
                onConfirm={() => handleResolveRestrictedConfirmation(true)}
              />
            )}
          </>
        )
      })()}

      <ToastRegion
        statusToast={statusToast}
        alertToast={alertToast}
        undoToast={undoToast}
        onDismissStatus={toastController.dismissStatusToast}
        onDismissAlert={toastController.dismissAlertToast}
        onDismissUndo={toastController.dismissUndoToast}
        onUndoDelete={() => void store.undoDelete()}
        onPauseUndo={toastController.pauseUndoTimer}
        onResumeUndo={toastController.resumeUndoTimer}
      />
    </div>
  )
}
