import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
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
import { BuiltInActivityColorsSection } from './BuiltInActivityColorsSection'
import { CustomActivityTypesSection } from './CustomActivityTypesSection'
import { TrackerNoticesManager } from './TrackerNoticesManager'
import { TrackerPresetsSection } from './TrackerPresetsSection'
import { TrackerRoutineRulesSection } from './TrackerRoutineRulesSection'
import { TrackerSleepSettingsSection } from './TrackerSleepSettingsSection'

export type TrackerSettingsSubTab = 'basic' | 'activities' | 'presets' | 'routine-rules' | 'notices'

const SETTINGS_SUB_TABS: readonly { id: TrackerSettingsSubTab; label: string }[] = [
  { id: 'basic', label: '기본 · 권한' },
  { id: 'activities', label: '활동 관리' },
  { id: 'presets', label: '입력 프리셋' },
  { id: 'routine-rules', label: '일과 규칙' },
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
  const hasSleepActivity = tracker.activity_types.some((a) => a.code === 'sleep')
  const visibleSubTabs = SETTINGS_SUB_TABS.filter((tab) => {
    if (tab.id === 'basic') return isOwner
    if (tab.id === 'activities') return canManageActivities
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
  const [subjectName, setSubjectName] = useState(tracker.subject.name)
  const [birthDate, setBirthDate] = useState(tracker.subject.birth_date ?? '')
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
        body: JSON.stringify({ name: trackerName }),
      })
      if (!trRes.ok) {
        setError(await readErrorDetail(trRes, '트래커 설정을 저장하지 못했습니다.'))
        return
      }
      const subRes = await fetch(`/api/subjects/${tracker.subject.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: subjectName,
          birth_date: birthDate ? birthDate : null,
        }),
      })
      if (!subRes.ok) {
        setError(await readErrorDetail(subRes, 'Subject 정보를 저장하지 못했습니다.'))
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
      className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-3 text-[var(--ft-text-primary)] shadow-sm sm:p-6"
    >
      <div className="border-b border-[var(--ft-border)] pb-3">
        <h2 id={titleId} className="text-lg font-semibold text-[var(--ft-text-primary)]">
          트래커 설정
        </h2>
      </div>

      <div
        ref={tablistRef}
        role="tablist"
        aria-label="트래커 설정 영역"
        className="ft-subtab-scroller mt-4 flex flex-nowrap gap-1 overflow-x-auto rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-1"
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
              className={`relative flex-1 shrink-0 whitespace-nowrap rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                isSelected
                  ? "border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] text-[var(--ft-accent-text)] after:absolute after:inset-x-3 after:bottom-0 after:border-b-2 after:border-[var(--ft-accent)] after:content-['']"
                  : 'border-transparent text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]">
          {error}
        </p>
      )}

      <div
        role="tabpanel"
        aria-labelledby={`${titleId}-tab-${effectiveSubTab}`}
        className="mt-4"
      >
        {effectiveSubTab === 'basic' && isOwner && (
          <>
            <form ref={trackerFormRef} onSubmit={(e) => void handleSaveTracker(e)} className="space-y-3">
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0">
              <label htmlFor={`${titleId}-subject-name`} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
                대상자 이름
              </label>
              <input
                id={`${titleId}-subject-name`}
                type="text"
                required
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="mt-1 w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
              />
            </div>
            <div className="min-w-0">
              <label htmlFor={`${titleId}-subject-birth`} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
                생년월일 (선택)
              </label>
              <input
                id={`${titleId}-subject-birth`}
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              트래커 저장
            </button>
          </div>
        </form>

        <section className="mt-6 border-t border-[var(--ft-border)] pt-4">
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
              className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              권한 부여
            </button>
          </form>

          <ul className="mt-3 space-y-2">
            {members.map((m) => (
              <li
                key={m.member_id}
                data-testid={`tracker-member-row-${m.member_id}`}
                className="flex flex-col gap-2 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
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
          </>
        )}

        {effectiveSubTab === 'activities' && canManageActivities && (
          <div className="space-y-6">
            {hasSleepActivity && (
              <TrackerSleepSettingsSection
                store={store}
                tracker={tracker}
                onError={setError}
              />
            )}
            <div className={hasSleepActivity ? 'border-t border-[var(--ft-border)] pt-5' : undefined}>
              <BuiltInActivityColorsSection
                store={store}
                activityTypes={tracker.activity_types}
                onError={setError}
              />
            </div>
            <div className="border-t border-[var(--ft-border)] pt-5">
              <CustomActivityTypesSection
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

        {effectiveSubTab === 'routine-rules' && (
          <TrackerRoutineRulesSection
            store={store}
            activityTypes={tracker.activity_types}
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
