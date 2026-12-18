import { useCallback, useEffect, useMemo, useState } from 'react'
import { useThemePreference } from '../hooks/useThemePreference'
import { useTrackerEntries } from '../hooks/useTrackerEntries'
import { useVisibilityNow } from '../hooks/useVisibilityNow'
import type { LogSummaryResponse } from '../types/logs'
import type {
  ActivityTypeItem,
  EntryItem,
  MemberProfile,
  SubjectWithTrackers,
  TrackerDetail,
} from '../types/tracker'
import { formatSubjectAgeLabel } from '../utils/age'
import { buildQuickActionStatusMap, evaluateRoutineRules } from '../utils/routineRules'
import { ActiveTimerBanner } from './ActiveTimerBanner'
import { ActiveTimerSheet } from './ActiveTimerSheet'
import { AppSettingsView, type AppSettingsSubTab } from './AppSettingsView'
import { AiCopyModal } from './AiCopyModal'
import { CreateSubjectTrackerModal } from './CreateSubjectTrackerModal'
import { ElapsedSummaryBanner } from './ElapsedSummaryBanner'
import { EntryDetailModal } from './EntryDetailModal'
import { EntryTimeline } from './EntryTimeline'
import { NavigationShell, type PrimaryNavItem } from './NavigationChrome'
import { NoticeManagementModal } from './NoticeManagementModal'
import { TrackerNoticeSection } from './TrackerNoticeSection'
import type { PrimaryView } from './PrimaryNavIcon'
import { QuickActionBar } from './QuickActionBar'
import { QuickOrderModal } from './QuickOrderModal'
import { RoutineGuideSection } from './RoutineGuideSection'
import { StatsDashboard } from './StatsDashboard'
import { TodaySummaryCard } from './TodaySummaryCard'
import { ToastRegion } from './ToastRegion'
import { TrackerSettingsView, type TrackerSettingsSubTab } from './TrackerSettingsView'

interface TrackerShellProps {
  member: MemberProfile
  isAdminRoute: boolean
  onLogout: () => Promise<void>
}

async function fetchSubjectsList(): Promise<SubjectWithTrackers[]> {
  try {
    const res = await fetch('/api/subjects', { credentials: 'include' })
    if (!res.ok) return []
    return (await res.json()) as SubjectWithTrackers[]
  } catch {
    return []
  }
}

async function fetchTrackerDetailById(trackerId: number): Promise<TrackerDetail | null> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}`, { credentials: 'include' })
    if (!res.ok) return null
    return (await res.json()) as TrackerDetail
  } catch {
    return null
  }
}

const LARGE_TEXT_STORAGE_KEY = 'familytime:large-text'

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

export function TrackerShell({ member, isAdminRoute, onLogout }: TrackerShellProps) {
  const [subjects, setSubjects] = useState<SubjectWithTrackers[]>([])
  const [selectedTrackerId, setSelectedTrackerId] = useState<number | null>(null)
  const [activeTracker, setActiveTracker] = useState<TrackerDetail | null>(null)
  const [loadingSubjects, setLoadingSubjects] = useState(true)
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
  const {
    entries,
    activeTimers,
    routineRules,
    notices,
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
  } = useTrackerEntries(selectedTrackerId)
  const [selectedEntry, setSelectedEntry] = useState<EntryItem | null>(null)
  const [selectedActiveTimer, setSelectedActiveTimer] = useState<EntryItem | null>(null)
  const [reorderModalOpen, setReorderModalOpen] = useState(false)
  const [aiCopyModalOpen, setAiCopyModalOpen] = useState(false)
  const [noticeModalOpen, setNoticeModalOpen] = useState(false)
  const [quickOrderCodes, setQuickOrderCodes] = useState<string[]>([])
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

  const activeActivityTypeIds = useMemo(
    () =>
      new Set(
        (activeTracker?.activity_types ?? [])
          .filter((at) => at.is_active !== false)
          .map((at) => at.id),
      ),
    [activeTracker],
  )
  const evaluatedRoutineRules = useMemo(
    () =>
      evaluateRoutineRules(routineRules, {
        entries,
        activeTimers,
        nowMs,
        activeActivityTypeIds,
      }),
    [routineRules, entries, activeTimers, nowMs, activeActivityTypeIds],
  )
  const quickActionRuleStatusMap = useMemo(
    () => buildQuickActionStatusMap(evaluatedRoutineRules),
    [evaluatedRoutineRules],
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

  const syncSubjects = useCallback(async (preferredTrackerId?: number) => {
    const data = await fetchSubjectsList()
    setSubjects(data)
    const allTrackerIds = data.flatMap((s) => s.trackers.map((t) => t.id))
    setSelectedTrackerId((prev) => {
      if (preferredTrackerId && allTrackerIds.includes(preferredTrackerId)) {
        return preferredTrackerId
      }
      if (prev && allTrackerIds.includes(prev)) {
        return prev
      }
      return allTrackerIds[0] ?? null
    })
    setLoadingSubjects(false)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function init() {
      const data = await fetchSubjectsList()
      if (cancelled) return
      setSubjects(data)
      const firstId = data.flatMap((s) => s.trackers.map((t) => t.id))[0] ?? null
      setSelectedTrackerId((prev) => prev ?? firstId)
      setLoadingSubjects(false)
    }
    void init()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (selectedTrackerId === null) return
    let cancelled = false
    async function initDetail() {
      const tid = selectedTrackerId as number
      const detail = await fetchTrackerDetailById(tid)
      if (!cancelled) {
        setActiveTracker(detail)
        setQuickOrderCodes(readSavedQuickOrder(tid))
      }
    }
    void initDetail()
    return () => {
      cancelled = true
    }
  }, [selectedTrackerId])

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
    setQuickOrderCodes(codes)
    if (selectedTrackerId !== null) {
      try {
        localStorage.setItem(getQuickOrderStorageKey(selectedTrackerId), JSON.stringify(codes))
      } catch {
        // ignore storage errors
      }
    }
  }

  const handleSelectTracker = (trackerId: number) => {
    setSelectedTrackerId(trackerId)
    const nextSummary = subjects.flatMap((s) => s.trackers).find((t) => t.id === trackerId)
    if (nextSummary) {
      setPrimaryView((prev) => {
        if (prev === 'settings' && nextSummary.my_role === 'Viewer') return 'log'
        if (prev === 'summary' && nextSummary.category !== 'babycare') return 'log'
        return prev
      })
    }
  }

  const handleRefreshAfterUpdate = async () => {
    await syncSubjects(selectedTrackerId ?? undefined)
    if (selectedTrackerId !== null) {
      setActiveTracker(await fetchTrackerDetailById(selectedTrackerId))
    }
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

  const handleSelectActivityType = (activityType: ActivityTypeItem) => {
    if (activityType.supports_timer) {
      const runningTimer = activeTimers.find((t) => t.activity_type_id === activityType.id)
      if (runningTimer) {
        setSelectedActiveTimer(runningTimer)
        return
      }
      void startDirectTimer(activityType)
      return
    }
    void createDirectEntry(activityType)
  }

  const handleSelectTimelineEntry = (entry: EntryItem) => {
    const matchedType = activeTracker?.activity_types.find((a) => a.id === entry.activity_type_id)
    if (entry.ended_at === null && matchedType?.supports_timer) {
      setSelectedActiveTimer(entry)
      return
    }
    setSelectedEntry(entry)
  }

  const isBabycareTracker = activeTracker?.category === 'babycare'
  const canAccessTrackerSettings =
    activeTracker?.my_role === 'Owner' || activeTracker?.my_role === 'Editor'
  const effectiveView: PrimaryView = (() => {
    if (primaryView === 'app-settings') return 'app-settings'
    if (!activeTracker) return 'log'
    if (primaryView === 'summary' && isBabycareTracker) return 'summary'
    if (primaryView === 'settings' && canAccessTrackerSettings) return 'settings'
    return 'log'
  })()
  const statsRefreshKey = useMemo(
    () =>
      `${entries.map((e) => `${e.id}:${e.updated_at}`).join('|')}::${activeTimers
        .map((t) => `${t.id}:${t.updated_at}`)
        .join('|')}`,
    [entries, activeTimers],
  )

  const ageLabel = activeTracker ? formatSubjectAgeLabel(activeTracker.subject.birth_date) : null

  const trackerNavItems: ReadonlyArray<PrimaryNavItem> = [
    ...(activeTracker ? [{ view: 'log' as const, label: '기록' }] : []),
    ...(activeTracker && isBabycareTracker ? [{ view: 'summary' as const, label: '요약·통계' }] : []),
    ...(activeTracker && canAccessTrackerSettings
      ? [{ view: 'settings' as const, label: '트래커 설정' }]
      : []),
  ]

  const mobileNavItems: ReadonlyArray<PrimaryNavItem> = [
    ...trackerNavItems,
    { view: 'app-settings' as const, label: '앱 설정' },
  ]

  return (
    <div className="min-h-dvh bg-[var(--ft-bg-canvas)] text-[var(--ft-text-primary)] ft-safe-bottom">
      <NavigationShell
        member={member}
        subjects={subjects}
        loadingSubjects={loadingSubjects}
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
      >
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
            />
          ) : activeTracker ? (
            effectiveView === 'summary' && isBabycareTracker ? (
              <div className="space-y-4">
                <TodaySummaryCard
                  trackerId={activeTracker.id}
                  refreshTrigger={statsRefreshKey}
                  activityTypes={activeTracker.activity_types}
                  onOpenAiCopy={() => setAiCopyModalOpen(true)}
                />
                <StatsDashboard
                  trackerId={activeTracker.id}
                  refreshTrigger={statsRefreshKey}
                  activityTypes={activeTracker.activity_types}
                  active={true}
                />
              </div>
            ) : effectiveView === 'settings' && canAccessTrackerSettings ? (
              <TrackerSettingsView
                key={`${activeTracker.id}-${trackerSettingsInitialSubTab ?? 'default'}`}
                tracker={activeTracker}
                initialSubTab={trackerSettingsInitialSubTab}
                onUpdated={handleRefreshAfterUpdate}
                onRoutineRulesChanged={() => void refreshTrackerData()}
                onNoticesChanged={() => void refreshTrackerData()}
              />
            ) : (
              <>
                <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-4 py-3.5 shadow-sm sm:px-5 sm:py-4">
                  <div className="min-w-0">
                    <h1 className="break-words text-xl font-extrabold tracking-tight text-[var(--ft-text-primary)]">
                      {activeTracker.name}
                    </h1>
                    <p className="mt-0.5 text-xs text-[var(--ft-text-muted)]">
                      {activeTracker.subject.name}
                      {ageLabel ? ` · ${ageLabel}` : ''}
                    </p>
                  </div>
                  {activeTracker.my_role === 'Viewer' ? (
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-[var(--ft-bg-muted)] px-3 py-1 text-xs font-semibold text-[var(--ft-text-secondary)]">
                      읽기 전용
                    </span>
                  ) : (
                    notices.length === 0 &&
                    canAccessTrackerSettings && (
                      <button
                        type="button"
                        onClick={() => setNoticeModalOpen(true)}
                        className={`shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-1.5 font-semibold text-[var(--ft-text-secondary)] transition hover:border-[var(--ft-border-strong)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] ${
                          largeTextMode ? 'text-sm' : 'text-xs'
                        }`}
                      >
                        + 공지
                      </button>
                    )
                  )}
                </section>

                <div className="mt-4 space-y-4">
                  <TrackerNoticeSection
                    trackerId={selectedTrackerId}
                    notices={notices}
                    largeTextMode={largeTextMode}
                    onManageNotices={
                      canAccessTrackerSettings ? () => setNoticeModalOpen(true) : undefined
                    }
                  />

                  <ElapsedSummaryBanner
                    trackerId={selectedTrackerId}
                    activityTypes={orderedActivityTypes}
                    entries={entries}
                    activeTimers={activeTimers}
                  />

                  <RoutineGuideSection
                    evaluatedRules={evaluatedRoutineRules}
                    nowMs={nowMs}
                    largeTextMode={largeTextMode}
                    canEdit={canAccessTrackerSettings}
                    onOpenSettings={handleOpenRoutineSettings}
                  />

                  <ActiveTimerBanner
                    timers={activeTimers}
                    activityTypes={activeTracker.activity_types}
                    myRole={activeTracker.my_role}
                    largeTextMode={largeTextMode}
                    onStopTimer={handleStopTimer}
                    onSelectTimer={setSelectedActiveTimer}
                  />

                  <QuickActionBar
                    activityTypes={orderedActivityTypes}
                    myRole={activeTracker.my_role}
                    largeTextMode={largeTextMode}
                    submitting={quickSubmitting}
                    ruleStatusByActivityTypeId={quickActionRuleStatusMap}
                    onOpenReorder={() => setReorderModalOpen(true)}
                    onSelectActivityType={handleSelectActivityType}
                  />

                  <EntryTimeline
                    entries={entries}
                    activityTypes={activeTracker.activity_types}
                    largeTextMode={largeTextMode}
                    onSelectEntry={handleSelectTimelineEntry}
                  />
                </div>
              </>
            )
          ) : (
            <section className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-6 text-center shadow-sm">
              <h1 className="text-lg font-bold text-[var(--ft-text-primary)]">FamilyTime 트래커</h1>
              <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
                {loadingSubjects
                  ? '트래커를 불러오는 중...'
                  : '새 대상자와 트래커를 만들어 기록을 시작하세요.'}
              </p>
              {!loadingSubjects && (
                <>
                  <p className="mt-2 text-xs text-[var(--ft-text-muted)]">
                    기존 트래커를 공유받으려면 해당 트래커의 소유자가 &apos;트래커 설정&apos;에서 권한을 부여해야 합니다.
                  </p>
                  <button
                    type="button"
                    onClick={() => setCreateModalOpen(true)}
                    className="mt-4 rounded-xl bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    새 대상자 / 트래커 만들기
                  </button>
                </>
              )}
            </section>
          )}
      </NavigationShell>

      {createModalOpen && (
        <CreateSubjectTrackerModal
          subjects={subjects}
          currentMemberId={member.id}
          onClose={() => setCreateModalOpen(false)}
          onCreated={async (trackerId) => {
            await syncSubjects(trackerId)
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

      {aiCopyModalOpen && activeTracker && (
        <AiCopyModal
          trackerId={activeTracker.id}
          onClose={() => setAiCopyModalOpen(false)}
          onCopied={() => showToast('클립보드에 복사되었습니다.', 'status')}
        />
      )}

      {noticeModalOpen && activeTracker && (
        <NoticeManagementModal
          open={noticeModalOpen}
          trackerId={activeTracker.id}
          notices={notices}
          onClose={() => setNoticeModalOpen(false)}
          onNoticesChanged={refreshTrackerData}
        />
      )}

      {selectedActiveTimer && activeTracker && (
        <ActiveTimerSheet
          trackerId={activeTracker.id}
          timer={selectedActiveTimer}
          canEdit={activeTracker.my_role !== 'Viewer'}
          fieldSchema={
            activeTracker.activity_types.find((a) => a.id === selectedActiveTimer.activity_type_id)
              ?.field_schema
          }
          onClose={() => setSelectedActiveTimer(null)}
          onUpdated={refreshTrackerData}
          onConflict={(msg) => showToast(msg, 'alert')}
        />
      )}

      {selectedEntry && activeTracker && (
        <EntryDetailModal
          trackerId={activeTracker.id}
          entry={selectedEntry}
          canEdit={activeTracker.my_role !== 'Viewer'}
          supportsTimer={
            activeTracker.activity_types.find((a) => a.id === selectedEntry.activity_type_id)
              ?.supports_timer ?? false
          }
          fieldSchema={
            activeTracker.activity_types.find((a) => a.id === selectedEntry.activity_type_id)
              ?.field_schema
          }
          onClose={() => setSelectedEntry(null)}
          onUpdated={refreshTrackerData}
          onSoftDeleted={handleSoftDeleted}
        />
      )}

      <ToastRegion
        statusToast={statusToast}
        alertToast={alertToast}
        undoToast={undoToast}
        onDismissStatus={dismissStatusToast}
        onDismissAlert={dismissAlertToast}
        onDismissUndo={dismissUndoToast}
        onUndoDelete={() => void handleUndoDelete()}
        onPauseUndo={pauseUndoTimer}
        onResumeUndo={resumeUndoTimer}
      />
    </div>
  )
}
