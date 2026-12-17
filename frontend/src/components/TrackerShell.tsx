import { useCallback, useEffect, useMemo, useState } from 'react'
import { useThemePreference } from '../hooks/useThemePreference'
import { useTrackerEntries } from '../hooks/useTrackerEntries'
import type {
  ActivityTypeItem,
  EntryItem,
  MemberProfile,
  SubjectWithTrackers,
  TrackerDetail,
  TrackerRole,
} from '../types/tracker'
import { formatSubjectAgeLabel } from '../utils/age'
import { ActiveTimerBanner } from './ActiveTimerBanner'
import { ActiveTimerSheet } from './ActiveTimerSheet'
import { AdminWhitelistPanel } from './AdminWhitelistPanel'
import { AiCopyModal } from './AiCopyModal'
import { CreateSubjectTrackerModal } from './CreateSubjectTrackerModal'
import { ElapsedSummaryBanner } from './ElapsedSummaryBanner'
import { EntryDetailModal } from './EntryDetailModal'
import { EntryFormSheet } from './EntryFormSheet'
import { EntryTimeline } from './EntryTimeline'
import { QuickActionBar } from './QuickActionBar'
import { QuickOrderModal } from './QuickOrderModal'
import { StatsDashboard } from './StatsDashboard'
import { TodaySummaryCard } from './TodaySummaryCard'
import { ThemeToggle } from './ThemeToggle'
import { TrackerSettingsModal } from './TrackerSettingsModal'

interface TrackerShellProps {
  member: MemberProfile
  isAdminRoute: boolean
  onLogout: () => Promise<void>
}

const ROLE_BADGE_CLASS: Record<TrackerRole, string> = {
  Owner: 'bg-blue-50 text-blue-700 border-blue-200',
  Editor: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Viewer: 'bg-slate-100 text-slate-600 border-slate-200',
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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [settingsModalOpen, setSettingsModalOpen] = useState(false)
  const {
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
  } = useTrackerEntries(selectedTrackerId)
  const [activeSheetType, setActiveSheetType] = useState<ActivityTypeItem | null>(null)
  const [selectedEntry, setSelectedEntry] = useState<EntryItem | null>(null)
  const [selectedActiveTimer, setSelectedActiveTimer] = useState<EntryItem | null>(null)
  const [reorderModalOpen, setReorderModalOpen] = useState(false)
  const [aiCopyModalOpen, setAiCopyModalOpen] = useState(false)
  const [activeTab, setActiveTab] = useState<'timeline' | 'stats'>('timeline')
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
    return [...activeTracker.activity_types].sort((a, b) => {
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
    setMobileMenuOpen(false)
  }

  const handleRefreshAfterUpdate = async () => {
    await syncSubjects(selectedTrackerId ?? undefined)
    if (selectedTrackerId !== null) {
      setActiveTracker(await fetchTrackerDetailById(selectedTrackerId))
    }
  }

  const isBabycareTracker = activeTracker?.category === 'babycare'
  const effectiveTab = isBabycareTracker ? activeTab : 'timeline'
  const statsRefreshKey = useMemo(
    () =>
      `${entries.map((e) => `${e.id}:${e.updated_at}`).join('|')}::${activeTimers
        .map((t) => `${t.id}:${t.updated_at}`)
        .join('|')}`,
    [entries, activeTimers],
  )

  const ageLabel = activeTracker ? formatSubjectAgeLabel(activeTracker.subject.birth_date) : null

  const sidebarContent = (
    <>
      <div className="flex items-center justify-between border-b border-[var(--ft-border)] pb-3">
        <span className="text-lg font-bold tracking-tight text-[var(--ft-text-primary)]">FamilyTime</span>
        {member.is_system_admin && (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 ft-text-xs font-medium text-amber-800">
            System Admin
          </span>
        )}
      </div>

      <div className="mt-3 rounded-xl bg-[var(--ft-bg-subtle)] px-3 py-2.5">
        <p className="text-sm font-semibold text-[var(--ft-text-primary)]">{member.display_name}</p>
        <p className="truncate text-xs text-[var(--ft-text-muted)]">{member.email}</p>
      </div>

      <div className="mt-4 flex items-center justify-between px-1">
        <span className="ft-text-xs font-bold uppercase tracking-wider text-[var(--ft-text-muted)]">
          Subject &gt; Tracker
        </span>
        <button
          type="button"
          onClick={() => setCreateModalOpen(true)}
          className="rounded-lg bg-[var(--ft-accent-soft)] px-2 py-1 ft-text-xs font-semibold text-[var(--ft-accent-text)] hover:opacity-90"
        >
          + 새 트래커
        </button>
      </div>

      <nav aria-label="Subject 및 Tracker 목록" className="mt-2 space-y-3">
        {subjects.length === 0 && !loadingSubjects && (
          <p className="px-2 py-3 text-xs text-[var(--ft-text-muted)]">
            접근 가능한 트래커가 없습니다.
          </p>
        )}
        {subjects.map((subject) => (
          <div key={subject.id}>
            <p className="px-2 text-xs font-bold text-[var(--ft-text-secondary)]">{subject.name}</p>
            <ul className="mt-1 space-y-1">
              {subject.trackers.map((tracker) => {
                const isActive = tracker.id === selectedTrackerId
                return (
                  <li key={tracker.id}>
                    <button
                      type="button"
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => handleSelectTracker(tracker.id)}
                      className={`flex w-full items-center justify-between rounded-xl border-l-4 px-2.5 py-2 text-left text-xs font-semibold transition ${
                        isActive
                          ? 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                          : 'border-transparent text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {isActive && (
                          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                        )}
                        <span className="truncate">{tracker.name}</span>
                      </span>
                      <span
                        className={`ml-2 shrink-0 rounded-full border px-2 py-0.5 ft-text-2xs font-semibold ${ROLE_BADGE_CLASS[tracker.my_role]}`}
                      >
                        {tracker.my_role}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <ThemeToggle preference={themePreference} osScheme={osScheme} onChange={setThemePreference} />

      <div className="mt-4 border-t border-[var(--ft-border)] pt-3">
        <button
          type="button"
          onClick={() => void onLogout()}
          className="w-full rounded-xl border border-[var(--ft-border-strong)] px-3 py-2 text-xs font-medium text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-subtle)]"
        >
          로그아웃
        </button>
      </div>
    </>
  )

  return (
    <div className="min-h-dvh bg-[var(--ft-bg-canvas)] text-[var(--ft-text-primary)] ft-safe-bottom">
      {/* Mobile single-column header (< lg) */}
      <header
        data-testid="mobile-header"
        className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-4 py-3 lg:hidden"
      >
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          className="rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--ft-text-primary)]"
        >
          {activeTracker ? `${activeTracker.subject.name} · ${activeTracker.name}` : '트래커 선택'}
        </button>
        <span className="text-xs font-bold tracking-tight text-[var(--ft-text-secondary)]">FamilyTime</span>
      </header>

      {mobileMenuOpen && (
        <div
          data-testid="mobile-drawer"
          className="border-b border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-4 shadow-md lg:hidden"
        >
          {sidebarContent}
        </div>
      )}

      {/* Desktop Option B: Left Sidebar + Center Main Column + Right Auxiliary Column */}
      <div className="mx-auto max-w-[1280px] px-4 py-4 lg:grid lg:grid-cols-[240px_minmax(0,1.35fr)_minmax(320px,0.95fr)] lg:items-start lg:gap-5 lg:py-6">
        <aside
          data-testid="desktop-sidebar"
          className="hidden rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-4 shadow-sm lg:sticky lg:top-6 lg:block"
        >
          {sidebarContent}
        </aside>

        <main
          data-testid="main-column"
          className={`min-w-0 space-y-4 ${largeTextMode ? 'text-base' : ''}`}
        >
          <div data-testid="tracker-content" data-large-text={largeTextMode ? 'true' : 'false'}>
          {isAdminRoute && !member.is_system_admin && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-center">
              <p className="text-sm font-medium text-rose-700">접근 권한이 없습니다 (403)</p>
              <p className="mt-1 text-xs text-rose-600">
                System Admin 권한이 있는 가족 구성원만 접근할 수 있습니다.
              </p>
            </div>
          )}

          {activeTracker ? (
            <>
              <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-5 py-4 shadow-sm">
                <div>
                  <h1 className="text-xl font-extrabold tracking-tight text-[var(--ft-text-primary)]">
                    {activeTracker.name}
                  </h1>
                  <p className="mt-0.5 text-xs text-[var(--ft-text-muted)]">
                    {activeTracker.subject.name}
                    {ageLabel ? ` · ${ageLabel}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {isBabycareTracker && (
                    <button
                      type="button"
                      data-testid="mobile-ai-copy-trigger"
                      onClick={() => setAiCopyModalOpen(true)}
                      className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--ft-accent-text)] hover:opacity-90 lg:hidden"
                    >
                      AI 일과 복사
                    </button>
                  )}
                  {activeTracker.my_role === 'Viewer' && (
                    <span className="rounded-full bg-[var(--ft-bg-muted)] px-3 py-1 text-xs font-semibold text-[var(--ft-text-secondary)]">
                      읽기 전용 (Viewer)
                    </span>
                  )}
                  {activeTracker.my_role === 'Owner' && (
                    <button
                      type="button"
                      onClick={() => setSettingsModalOpen(true)}
                      className="rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--ft-text-primary)] hover:bg-[var(--ft-bg-muted)]"
                    >
                      트래커 설정
                    </button>
                  )}
                </div>
              </section>

              {isBabycareTracker && (
                <div
                  role="tablist"
                  aria-label="트래커 보기 전환"
                  className="flex gap-1.5 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-1.5 shadow-sm"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTab === 'timeline'}
                    onClick={() => setActiveTab('timeline')}
                    className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                      effectiveTab === 'timeline'
                        ? 'bg-[var(--ft-accent)] text-white'
                        : 'text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
                    }`}
                  >
                    타임라인
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveTab === 'stats'}
                    onClick={() => setActiveTab('stats')}
                    className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold transition ${
                      effectiveTab === 'stats'
                        ? 'bg-[var(--ft-accent)] text-white'
                        : 'text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
                    }`}
                  >
                    통계
                  </button>
                </div>
              )}

              {effectiveTab === 'timeline' ? (
                <>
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
                    onToggleLargeText={toggleLargeText}
                    onOpenReorder={() => setReorderModalOpen(true)}
                    onSelectActivityType={setActiveSheetType}
                  />

                  <EntryTimeline
                    entries={entries}
                    activityTypes={activeTracker.activity_types}
                    largeTextMode={largeTextMode}
                    onSelectEntry={setSelectedEntry}
                  />
                </>
              ) : (
                <StatsDashboard
                  trackerId={activeTracker.id}
                  refreshTrigger={statsRefreshKey}
                />
              )}
            </>
          ) : (
            <section className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-6 text-center shadow-sm">
              <h1 className="text-lg font-bold text-[var(--ft-text-primary)]">FamilyTime 트래커</h1>
              <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
                {loadingSubjects
                  ? '트래커를 불러오는 중...'
                  : '새 Subject와 Tracker를 만들어 기록을 시작하세요.'}
              </p>
              {!loadingSubjects && (
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(true)}
                  className="mt-4 rounded-xl bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
                >
                  새 Subject / Tracker 만들기
                </button>
              )}
            </section>
          )}

          {member.is_system_admin && (
            <section className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 shadow-sm">
              <AdminWhitelistPanel />
            </section>
          )}
          </div>
        </main>

        <aside data-testid="aux-column" className="mt-4 min-w-0 space-y-4 lg:mt-0">
          <ElapsedSummaryBanner
            trackerId={selectedTrackerId}
            activityTypes={orderedActivityTypes}
            entries={entries}
            activeTimers={activeTimers}
          />

          {isBabycareTracker && (
            <TodaySummaryCard
              trackerId={selectedTrackerId}
              refreshTrigger={statsRefreshKey}
              onOpenAiCopy={() => setAiCopyModalOpen(true)}
            />
          )}
        </aside>
      </div>

      {createModalOpen && (
        <CreateSubjectTrackerModal
          subjects={subjects}
          onClose={() => setCreateModalOpen(false)}
          onCreated={async (trackerId) => {
            await syncSubjects(trackerId)
          }}
        />
      )}

      {settingsModalOpen && activeTracker && (
        <TrackerSettingsModal
          tracker={activeTracker}
          onClose={() => setSettingsModalOpen(false)}
          onUpdated={handleRefreshAfterUpdate}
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
          onCopied={() => showStatusToast('클립보드에 복사되었습니다.')}
        />
      )}

      {activeSheetType && activeTracker && (
        <EntryFormSheet
          trackerId={activeTracker.id}
          activityType={activeSheetType}
          prefill={prefill}
          onClose={() => setActiveSheetType(null)}
          onSaved={refreshTrackerData}
          onConflict={showStatusToast}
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
          onConflict={showStatusToast}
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

      {statusToast && (
        <div
          role="alert"
          className="fixed top-5 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl"
        >
          {statusToast}
        </div>
      )}

      {undoToast && (
        <div
          role="status"
          className="fixed ft-toast-bottom left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-xs font-semibold text-white shadow-xl"
        >
          <span>{undoToast.name} 기록이 삭제되었습니다.</span>
          <button
            type="button"
            onClick={() => void handleUndoDelete()}
            className="rounded-lg bg-amber-400 px-2.5 py-1 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            실행 취소
          </button>
        </div>
      )}
    </div>
  )
}
