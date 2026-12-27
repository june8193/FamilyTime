import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import {
  getSubtabPillClass,
  SETTINGS_VIEW_HEADING_WRAPPER_CLASS,
  SETTINGS_VIEW_SHELL_CLASS,
  SUBTAB_LIST_CLASS,
  SUBTAB_LIST_WRAPPER_CLASS,
} from './subtabStyles'
import { createToastController } from '../controllers/toastController'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import {
  scrollElementIntoViewNearest,
  useHorizontalScrollFade,
} from '../hooks/useHorizontalScrollFade'
import { createTrackerLiveStore, type TrackerLiveStore } from '../stores/trackerLiveStore'
import { createHttpTrackerTransport } from '../transport/httpTrackerTransport'
import {
  TRACKER_ROLE_LABEL,
  TRACKER_ROLES,
  type MemberDirectoryItem,
  type TrackerDetail,
  type TrackerMemberItem,
  type TrackerRole,
} from '../types/tracker'
import { readErrorDetail } from '../utils/api'
import { ActivityManagementSection } from './ActivityManagementSection'
import { supportsElapsedSummary } from '../utils/elapsedSummary'
import { supportsRoutineRules } from '../utils/routineRules'
import { TrackerElapsedSummarySettingsSection } from './TrackerElapsedSummarySettingsSection'
import { TrackerMuscleGroupsSection } from './TrackerMuscleGroupsSection'
import { TrackerNoticesManager } from './TrackerNoticesManager'
import { TrackerPresetsSection } from './TrackerPresetsSection'
import { TrackerRoutineRulesSection } from './TrackerRoutineRulesSection'
import { TrackerSleepSettingsSection } from './TrackerSleepSettingsSection'
import { TrackerWorkoutRoutinesSection } from './TrackerWorkoutRoutinesSection'

export type TrackerSettingsSubTab =
  | 'basic'
  | 'activities'
  | 'presets'
  | 'routine-rules'
  | 'workout-routines'
  | 'notices'

const SETTINGS_SUB_TABS: readonly { id: TrackerSettingsSubTab; label: string }[] = [
  { id: 'basic', label: '기본 · 권한' },
  { id: 'activities', label: '활동 관리' },
  { id: 'presets', label: '입력 프리셋' },
  { id: 'routine-rules', label: '일과 규칙' },
  { id: 'workout-routines', label: '운동 루틴' },
  { id: 'notices', label: '공지' },
]

interface TrackerSettingsViewProps {
  tracker: TrackerDetail
  store?: TrackerLiveStore
  initialSubTab?: TrackerSettingsSubTab
  onUpdated: () => Promise<void>
}

export function TrackerSettingsView({
  tracker: trackerProp,
  store: storeProp,
  initialSubTab,
  onUpdated,
}: TrackerSettingsViewProps) {
  const [store] = useState<TrackerLiveStore>(
    () =>
      storeProp ??
      createTrackerLiveStore(createHttpTrackerTransport(), createToastController()),
  )
  const storeSnapshot = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const tracker = storeProp ? (storeSnapshot.activeTracker ?? trackerProp) : trackerProp

  useEffect(() => {
    if (storeProp) return
    void store.selectTracker(trackerProp.id)
  }, [store, storeProp, trackerProp.id])
  const titleId = useId()
  const trackerFormRef = useRef<HTMLFormElement>(null)
  const tabRefs = useRef<Partial<Record<TrackerSettingsSubTab, HTMLButtonElement | null>>>({})
  useAccessibleFormValidation(trackerFormRef)
  const isOwner = tracker.my_role === 'Owner'
  const canManageActivities = tracker.my_role === 'Owner' || tracker.my_role === 'Editor'
  const isWorkoutTracker = tracker.category === 'workout'
  const showElapsedSummarySettings = supportsElapsedSummary(tracker.category)
  const showRoutineRules = supportsRoutineRules(tracker.category)
  const showSleepSettings =
    (tracker.category === 'babycare' || tracker.category === 'diet') &&
    tracker.activity_types.some((a) => a.code === 'sleep')
  const visibleSubTabs = SETTINGS_SUB_TABS.filter((tab) => {
    if (tab.id === 'basic') return isOwner
    if (tab.id === 'activities') return canManageActivities
    if (tab.id === 'routine-rules') return showRoutineRules
    if (tab.id === 'workout-routines') return isWorkoutTracker
    return true
  })
  const [activeSubTab, setActiveSubTab] = useState<TrackerSettingsSubTab>(
    initialSubTab ?? (isOwner ? 'basic' : 'presets'),
  )
  const effectiveSubTab = visibleSubTabs.some((tab) => tab.id === activeSubTab)
    ? activeSubTab
    : visibleSubTabs[0].id
  const tablistRef = useHorizontalScrollFade(visibleSubTabs.length)

  useEffect(() => {
    scrollElementIntoViewNearest(tabRefs.current[effectiveSubTab])
  }, [effectiveSubTab])
  const [trackerName, setTrackerName] = useState(tracker.name)
  const [birthDate, setBirthDate] = useState(tracker.birth_date ?? '')
  const [members, setMembers] = useState<TrackerMemberItem[]>([])
  const [directory, setDirectory] = useState<MemberDirectoryItem[]>([])
  const [selectedMemberId, setSelectedMemberId] = useState<string>('')
  const [selectedRole, setSelectedRole] = useState<TrackerRole>('Editor')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isOwner) return
    let cancelled = false
    async function load() {
      const [membersRes, dirRes] = await Promise.all([
        fetch(`/api/trackers/${tracker.id}/members`, { credentials: 'include' }),
        fetch('/api/members/directory', { credentials: 'include' }),
      ])
      if (cancelled) return
      if (membersRes.ok) {
        setMembers((await membersRes.json()) as TrackerMemberItem[])
      }
      if (dirRes.ok) {
        setDirectory((await dirRes.json()) as MemberDirectoryItem[])
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [tracker.id, isOwner])

  const unassignedMembers = directory.filter(
    (d) => !members.some((m) => m.member_id === d.id),
  )

  const handleSaveTracker = async (e: FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const trRes = await fetch(`/api/trackers/${tracker.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: trackerName,
          ...(tracker.category === 'babycare' ? { birth_date: birthDate ? birthDate : null } : {}),
        }),
      })
      if (!trRes.ok) {
        setError(await readErrorDetail(trRes, '트래커 설정을 저장하지 못했습니다.'))
        return
      }
      await onUpdated()
    } finally {
      setSaving(false)
    }
  }

  const handleAssignMember = async (e: FormEvent) => {
    e.preventDefault()
    if (!selectedMemberId) return
    setError(null)
    const res = await fetch(`/api/trackers/${tracker.id}/members`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ member_id: Number(selectedMemberId), role: selectedRole }),
    })
    if (!res.ok) {
      setError(await readErrorDetail(res, '권한 부여에 실패했습니다.'))
      return
    }
    const created = (await res.json()) as TrackerMemberItem
    setMembers((prev) => [...prev, created])
    setSelectedMemberId('')
  }

  const handleChangeRole = async (memberId: number, role: TrackerRole) => {
    setError(null)
    const res = await fetch(`/api/trackers/${tracker.id}/members/${memberId}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role }),
    })
    if (!res.ok) {
      setError(await readErrorDetail(res, '역할 변경에 실패했습니다.'))
      return
    }
    const updated = (await res.json()) as TrackerMemberItem
    setMembers((prev) => prev.map((m) => (m.member_id === memberId ? updated : m)))
    await onUpdated()
  }

  const handleRemoveMember = async (memberId: number) => {
    setError(null)
    const res = await fetch(`/api/trackers/${tracker.id}/members/${memberId}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    if (!res.ok) {
      setError(await readErrorDetail(res, '구성원 제거에 실패했습니다.'))
      return
    }
    setMembers((prev) => prev.filter((m) => m.member_id !== memberId))
  }

  const selectSubTab = (nextTab: TrackerSettingsSubTab) => {
    setActiveSubTab(nextTab)
    setError(null)
  }

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % visibleSubTabs.length
    } else if (e.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + visibleSubTabs.length) % visibleSubTabs.length
    } else if (e.key === 'Home') {
      nextIndex = 0
    } else if (e.key === 'End') {
      nextIndex = visibleSubTabs.length - 1
    }
    if (nextIndex === null) return
    e.preventDefault()
    const nextTab = visibleSubTabs[nextIndex]
    selectSubTab(nextTab.id)
    tabRefs.current[nextTab.id]?.focus()
  }

  return (
    <section
      data-testid="tracker-settings-view"
      aria-labelledby={titleId}
      className={SETTINGS_VIEW_SHELL_CLASS}
    >
      <div className={SETTINGS_VIEW_HEADING_WRAPPER_CLASS}>
        <h2 id={titleId} className="text-lg font-semibold text-[var(--ft-text-primary)]">
          트래커 설정
        </h2>
      </div>

      <div className={SUBTAB_LIST_WRAPPER_CLASS}>
        <div
          ref={tablistRef}
          role="tablist"
          aria-label="트래커 설정 영역"
          className={`${SUBTAB_LIST_CLASS} mt-0 lg:mt-4`}
        >
        {visibleSubTabs.map((tab, idx) => {
          const isSelected = effectiveSubTab === tab.id
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el
              }}
              id={`${titleId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => selectSubTab(tab.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={getSubtabPillClass(isSelected)}
            >
              {tab.label}
            </button>
          )
        })}
        </div>
      </div>

      {error && (
        <p role="alert" className="mx-4 mt-3 rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)] lg:mx-0">
          {error}
        </p>
      )}

      <div
        role="tabpanel"
        aria-labelledby={`${titleId}-tab-${effectiveSubTab}`}
        className={`lg:mt-4 ${
          effectiveSubTab === 'presets' ||
          effectiveSubTab === 'routine-rules' ||
          effectiveSubTab === 'notices'
            ? 'px-4 py-4 lg:p-0'
            : ''
        }`.trim()}
      >
        {effectiveSubTab === 'basic' && isOwner && (
          <div className="divide-y divide-[var(--ft-border)] lg:divide-y-0">
            <form ref={trackerFormRef} onSubmit={(e) => void handleSaveTracker(e)} className="space-y-3 px-4 py-4 lg:p-0">
          <div>
            <label htmlFor={`${titleId}-tracker-name`} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
              트래커 이름
            </label>
            <input
              id={`${titleId}-tracker-name`}
              type="text"
              required
              value={trackerName}
              onChange={(e) => setTrackerName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
            />
          </div>
          {tracker.category === 'babycare' && (
            <div className="min-w-0">
              <label htmlFor={`${titleId}-tracker-birth`} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
                생년월일 (선택)
              </label>
              <input
                id={`${titleId}-tracker-birth`}
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] tabular-nums"
              />
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
            >
              트래커 저장
            </button>
          </div>
        </form>

        <section className="px-4 py-4 lg:mt-6 lg:border-t lg:border-[var(--ft-border)] lg:px-0 lg:pb-0 lg:pt-4">
          <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">트래커 역할 관리</h3>
          <form onSubmit={(e) => void handleAssignMember(e)} className="mt-3 flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 basis-40">
              <label htmlFor={`${titleId}-assign-member`} className="sr-only">
                가족 구성원
              </label>
              <select
                id={`${titleId}-assign-member`}
                aria-label="가족 구성원"
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)]"
              >
                <option value="">구성원 선택</option>
                {unassignedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name} ({m.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="shrink-0">
              <label htmlFor={`${titleId}-assign-role`} className="sr-only">
                트래커 역할
              </label>
              <select
                id={`${titleId}-assign-role`}
                aria-label="트래커 역할"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as TrackerRole)}
                className="min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)]"
              >
                {TRACKER_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {TRACKER_ROLE_LABEL[role]}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={!selectedMemberId}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-2 text-xs font-semibold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
            >
              권한 부여
            </button>
          </form>

          <ul className="mt-3 divide-y divide-[var(--ft-border)] border-t border-[var(--ft-border)] lg:space-y-2 lg:divide-y-0 lg:border-t-0">
            {members.map((m) => (
              <li
                key={m.member_id}
                data-testid={`tracker-member-row-${m.member_id}`}
                className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between lg:rounded-xl lg:border lg:border-[var(--ft-border)] lg:bg-[var(--ft-bg-subtle)] lg:px-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[var(--ft-text-primary)]">{m.display_name}</p>
                  <p className="truncate ft-text-xs text-[var(--ft-text-muted)]">{m.email}</p>
                </div>
                <div className="flex shrink-0 items-center justify-end gap-2">
                  <select
                    aria-label={`${m.display_name} 역할`}
                    value={m.role}
                    onChange={(e) =>
                      void handleChangeRole(m.member_id, e.target.value as TrackerRole)
                    }
                    className="min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs text-[var(--ft-text-primary)]"
                  >
                    {TRACKER_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {TRACKER_ROLE_LABEL[role]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleRemoveMember(m.member_id)}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ft-danger-text)] hover:opacity-90"
                  >
                    제거
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
          </div>
        )}

        {effectiveSubTab === 'activities' && canManageActivities && (
          <div className="divide-y divide-[var(--ft-border)] lg:divide-y-0 lg:space-y-6">
            {showElapsedSummarySettings && (
              <div className="px-4 py-4 lg:p-0">
                <TrackerElapsedSummarySettingsSection
                  store={store}
                  tracker={tracker}
                />
              </div>
            )}
            {showSleepSettings && (
              <div className="px-4 py-4 lg:border-t lg:border-[var(--ft-border)] lg:px-0 lg:pb-0 lg:pt-5">
                <TrackerSleepSettingsSection
                  store={store}
                  tracker={tracker}
                  onError={setError}
                />
              </div>
            )}
            {isWorkoutTracker && (
              <div className="px-4 py-4 lg:p-0">
                <TrackerMuscleGroupsSection
                  store={store}
                  canEdit={canManageActivities}
                  onError={setError}
                />
              </div>
            )}
            <div
              className={
                showElapsedSummarySettings || showSleepSettings || isWorkoutTracker
                  ? 'px-4 py-4 lg:border-t lg:border-[var(--ft-border)] lg:px-0 lg:pb-0 lg:pt-5'
                  : 'px-4 py-4 lg:p-0'
              }
            >
              <ActivityManagementSection
                store={store}
                onError={setError}
              />
            </div>
          </div>
        )}

        {effectiveSubTab === 'presets' && (
          <TrackerPresetsSection
            store={store}
            activityTypes={tracker.activity_types}
            onError={setError}
          />
        )}

        {effectiveSubTab === 'routine-rules' && showRoutineRules && (
          <TrackerRoutineRulesSection
            store={store}
            activityTypes={tracker.activity_types}
            onError={setError}
          />
        )}

        {effectiveSubTab === 'workout-routines' && isWorkoutTracker && (
          <TrackerWorkoutRoutinesSection
            store={store}
            activityTypes={tracker.activity_types}
            canEdit={canManageActivities}
            onError={setError}
          />
        )}

        {effectiveSubTab === 'notices' && (
          <TrackerNoticesManager
            store={store}
            onError={setError}
          />
        )}
      </div>
    </section>
  )
}
