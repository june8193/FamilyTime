import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import {
  TRACKER_CATEGORIES,
  TRACKER_ROLE_LABEL,
  TRACKER_ROLES,
  type MemberDirectoryItem,
  type TrackerCategory,
  type TrackerRole,
  type TrackerSummary,
} from '../types/tracker'
import { readErrorDetail } from '../utils/api'
import { NativeDialog } from './NativeDialog'
import { TrackerCategoryBadge } from './TrackerCategoryBadge'

const CATEGORY_PLACEHOLDER: Record<TrackerCategory, string> = {
  babycare: '예: 장현 육아',
  workout: '예: 내 운동',
  diet: '예: 내 식단/수면',
  general: '예: 일상 기록',
}

interface CreateTrackerModalProps {
  currentMemberId: number
  onClose: () => void
  onCreated: (trackerId: number) => Promise<void>
}

export function CreateTrackerModal({
  currentMemberId,
  onClose,
  onCreated,
}: CreateTrackerModalProps) {
  const titleId = useId()
  const trackerNameId = `${titleId}-tracker-name`
  const birthDateId = `${titleId}-birth-date`
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)

  const [category, setCategory] = useState<TrackerCategory>('babycare')
  const [trackerName, setTrackerName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [otherMembers, setOtherMembers] = useState<MemberDirectoryItem[]>([])
  const [directoryLoaded, setDirectoryLoaded] = useState(false)
  const [memberRoles, setMemberRoles] = useState<Record<number, TrackerRole | ''>>({})
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let cancelled = false
    async function loadDirectory() {
      try {
        const res = await fetch('/api/members/directory', { credentials: 'include' })
        if (!res.ok || cancelled) return
        const items = (await res.json()) as MemberDirectoryItem[]
        if (cancelled) return
        setOtherMembers(items.filter((m) => m.id !== currentMemberId))
      } finally {
        if (!cancelled) setDirectoryLoaded(true)
      }
    }
    void loadDirectory()
    return () => {
      cancelled = true
    }
  }, [currentMemberId])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const members = otherMembers
        .filter((m) => memberRoles[m.id])
        .map((m) => ({ member_id: m.id, role: memberRoles[m.id] as TrackerRole }))

      const trRes = await fetch('/api/trackers', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          name: trackerName,
          birth_date: category === 'babycare' && birthDate ? birthDate : null,
          members,
        }),
      })
      if (!trRes.ok) {
        setError(await readErrorDetail(trRes, '트래커 생성에 실패했습니다.'))
        return
      }
      const createdTracker = (await trRes.json()) as TrackerSummary
      await onCreated(createdTracker.id)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <NativeDialog
      open={true}
      onClose={onClose}
      labelledBy={titleId}
      lightDismiss
      className="w-full max-w-md"
    >
      <div className="w-full rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-4 text-[var(--ft-text-primary)] shadow-xl sm:p-6">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--ft-border)] pb-3">
          <h2 id={titleId} className="min-w-0 truncate text-lg font-semibold text-[var(--ft-text-primary)]">
            새 트래커 만들기
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
          >
            닫기
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]">
            {error}
          </p>
        )}

        <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div>
            <span className="block text-xs font-medium text-[var(--ft-text-secondary)]">
              카테고리
            </span>
            <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {TRACKER_CATEGORIES.map((cat) => {
                const selected = category === cat
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategory(cat)}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                      selected
                        ? 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                        : 'border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
                    }`}
                  >
                    <TrackerCategoryBadge category={cat} />
                  </button>
                )
              })}
            </div>
          </div>

          <div>
            <label htmlFor={trackerNameId} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
              트래커 이름
            </label>
            <input
              id={trackerNameId}
              type="text"
              required
              placeholder={CATEGORY_PLACEHOLDER[category]}
              value={trackerName}
              onChange={(e) => setTrackerName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
            />
          </div>

          {category === 'babycare' && (
            <div>
              <label htmlFor={birthDateId} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
                생년월일 (선택)
              </label>
              <input
                id={birthDateId}
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
              />
            </div>
          )}

          {directoryLoaded && (
            <div className="space-y-2 border-t border-[var(--ft-border)] pt-3">
              <p className="text-xs font-medium text-[var(--ft-text-secondary)]">가족 구성원 공유 (선택)</p>
              {otherMembers.length > 0 ? (
                <div className="space-y-2">
                  {otherMembers.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--ft-text-primary)]">{m.display_name}</p>
                        <p className="truncate ft-text-xs text-[var(--ft-text-muted)]">{m.email}</p>
                      </div>
                      <select
                        aria-label={`${m.display_name} 역할`}
                        value={memberRoles[m.id] ?? ''}
                        onChange={(e) =>
                          setMemberRoles((prev) => ({
                            ...prev,
                            [m.id]: e.target.value as TrackerRole | '',
                          }))
                        }
                        className="shrink-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)]"
                      >
                        <option value="">미공유</option>
                        {TRACKER_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {TRACKER_ROLE_LABEL[role]}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg bg-[var(--ft-bg-subtle)] px-3 py-2 text-xs text-[var(--ft-text-muted)]">
                  공유할 다른 가족 구성원이 없습니다. 화이트리스트에 추가한 뒤 &apos;트래커 설정&apos;에서 권한을 부여할 수 있습니다.
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
            >
              트래커 만들기
            </button>
          </div>
        </form>
      </div>
    </NativeDialog>
  )
}
