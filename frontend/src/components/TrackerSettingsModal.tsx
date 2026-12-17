import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import {
  TRACKER_ROLE_LABEL,
  TRACKER_ROLES,
  type MemberDirectoryItem,
  type TrackerDetail,
  type TrackerMemberItem,
  type TrackerRole,
} from '../types/tracker'
import { readErrorDetail } from '../utils/api'
import { CustomActivityTypesSection } from './CustomActivityTypesSection'
import { NativeDialog } from './NativeDialog'
import { TrackerPresetsSection } from './TrackerPresetsSection'

interface TrackerSettingsModalProps {
  tracker: TrackerDetail
  onClose: () => void
  onUpdated: () => Promise<void>
}

export function TrackerSettingsModal({
  tracker,
  onClose,
  onUpdated,
}: TrackerSettingsModalProps) {
  const titleId = useId()
  const trackerFormRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(trackerFormRef)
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
  }, [tracker.id])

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

  return (
    <NativeDialog
      open={true}
      onClose={onClose}
      labelledBy={titleId}
      lightDismiss
      className="w-full max-w-lg"
    >
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-6 text-[var(--ft-text-primary)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--ft-border)] pb-3">
          <h2 id={titleId} className="text-lg font-semibold text-[var(--ft-text-primary)]">
            트래커 설정 · 권한 관리
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
          >
            닫기
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]">
            {error}
          </p>
        )}

        <form ref={trackerFormRef} onSubmit={(e) => void handleSaveTracker(e)} className="mt-4 space-y-3">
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor={`${titleId}-subject-name`} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
                대상자 이름
              </label>
              <input
                id={`${titleId}-subject-name`}
                type="text"
                required
                value={subjectName}
                onChange={(e) => setSubjectName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
              />
            </div>
            <div>
              <label htmlFor={`${titleId}-subject-birth`} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
                생년월일 (선택)
              </label>
              <input
                id={`${titleId}-subject-birth`}
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)] tabular-nums"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              트래커 저장
            </button>
          </div>
        </form>

        <section className="mt-6 border-t border-[var(--ft-border)] pt-4">
          <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">트래커 역할 관리</h3>
          <form onSubmit={(e) => void handleAssignMember(e)} className="mt-3 flex flex-wrap gap-2">
            <div className="min-w-[160px] flex-1">
              <label htmlFor={`${titleId}-assign-member`} className="sr-only">
                가족 구성원
              </label>
              <select
                id={`${titleId}-assign-member`}
                aria-label="가족 구성원"
                value={selectedMemberId}
                onChange={(e) => setSelectedMemberId(e.target.value)}
                className="w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)]"
              >
                <option value="">구성원 선택</option>
                {unassignedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name} ({m.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${titleId}-assign-role`} className="sr-only">
                트래커 역할
              </label>
              <select
                id={`${titleId}-assign-role`}
                aria-label="트래커 역할"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as TrackerRole)}
                className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)]"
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
              className="rounded-lg bg-[var(--ft-accent)] px-3 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              권한 부여
            </button>
          </form>

          <ul className="mt-3 space-y-2">
            {members.map((m) => (
              <li
                key={m.member_id}
                data-testid={`tracker-member-row-${m.member_id}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[var(--ft-text-primary)]">{m.display_name}</p>
                  <p className="truncate ft-text-xs text-[var(--ft-text-muted)]">{m.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`${m.display_name} 역할`}
                    value={m.role}
                    onChange={(e) =>
                      void handleChangeRole(m.member_id, e.target.value as TrackerRole)
                    }
                    className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs text-[var(--ft-text-primary)]"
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
                    className="rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ft-danger-text)] hover:opacity-90"
                  >
                    제거
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <CustomActivityTypesSection
          trackerId={tracker.id}
          onUpdated={onUpdated}
          onError={setError}
        />

        <TrackerPresetsSection
          trackerId={tracker.id}
          activityTypes={tracker.activity_types}
          onError={setError}
        />
      </div>
    </NativeDialog>
  )
}
