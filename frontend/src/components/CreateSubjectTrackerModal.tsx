import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import type {
  MemberDirectoryItem,
  SubjectWithTrackers,
  TrackerRole,
  TrackerSummary,
} from '../types/tracker'
import { readErrorDetail } from '../utils/api'
import { NativeDialog } from './NativeDialog'

interface CreateSubjectTrackerModalProps {
  subjects: SubjectWithTrackers[]
  currentMemberId: number
  onClose: () => void
  onCreated: (trackerId: number) => Promise<void>
}

export function CreateSubjectTrackerModal({
  subjects,
  currentMemberId,
  onClose,
  onCreated,
}: CreateSubjectTrackerModalProps) {
  const titleId = useId()
  const existingSubjectId = `${titleId}-existing-subject`
  const newSubjectNameId = `${titleId}-new-subject-name`
  const newSubjectBirthId = `${titleId}-new-subject-birth`
  const newTrackerNameId = `${titleId}-new-tracker-name`
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)
  const ownedSubjects = subjects.filter((s) => s.trackers.some((t) => t.my_role === 'Owner'))
  const [subjectMode, setSubjectMode] = useState<'new' | 'existing'>(
    ownedSubjects.length > 0 ? 'existing' : 'new',
  )
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    ownedSubjects[0] ? String(ownedSubjects[0].id) : '',
  )
  const [subjectName, setSubjectName] = useState('')
  const [birthDate, setBirthDate] = useState('')
  const [trackerName, setTrackerName] = useState('')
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
      let subjectId = Number(selectedSubjectId)
      if (subjectMode === 'new' || !subjectId) {
        const subRes = await fetch('/api/subjects', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: subjectName,
            birth_date: birthDate ? birthDate : null,
          }),
        })
        if (!subRes.ok) {
          setError(await readErrorDetail(subRes, 'Subject 생성에 실패했습니다.'))
          return
        }
        const createdSubject = (await subRes.json()) as { id: number }
        subjectId = createdSubject.id
      }

      const members = otherMembers
        .filter((m) => memberRoles[m.id])
        .map((m) => ({ member_id: m.id, role: memberRoles[m.id] as TrackerRole }))

      const trRes = await fetch('/api/trackers', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject_id: subjectId,
          category: 'babycare',
          name: trackerName,
          members,
        }),
      })
      if (!trRes.ok) {
        setError(await readErrorDetail(trRes, 'Tracker 생성에 실패했습니다.'))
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
      <div className="w-full rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-6 text-[var(--ft-text-primary)] shadow-xl">
        <div className="flex items-center justify-between border-b border-[var(--ft-border)] pb-3">
          <h2 id={titleId} className="text-lg font-semibold text-[var(--ft-text-primary)]">
            새 Subject / Tracker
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
          <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        )}

        <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          {ownedSubjects.length > 0 && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSubjectMode('existing')}
                className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  subjectMode === 'existing'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-300 text-slate-600'
                }`}
              >
                기존 Subject 선택
              </button>
              <button
                type="button"
                onClick={() => setSubjectMode('new')}
                className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  subjectMode === 'new'
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-300 text-slate-600'
                }`}
              >
                새 Subject 만들기
              </button>
            </div>
          )}

          {subjectMode === 'existing' && ownedSubjects.length > 0 ? (
            <div>
              <label htmlFor={existingSubjectId} className="block text-xs font-medium text-slate-700">
                Subject
              </label>
              <select
                id={existingSubjectId}
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ownedSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor={newSubjectNameId} className="block text-xs font-medium text-slate-700">
                  Subject 이름
                </label>
                <input
                  id={newSubjectNameId}
                  type="text"
                  required
                  placeholder="예: 장현"
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor={newSubjectBirthId} className="block text-xs font-medium text-slate-700">
                  생년월일 (선택)
                </label>
                <input
                  id={newSubjectBirthId}
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor={newTrackerNameId} className="block text-xs font-medium text-slate-700">
              트래커 이름
            </label>
            <input
              id={newTrackerNameId}
              type="text"
              required
              placeholder="예: 장현 육아"
              value={trackerName}
              onChange={(e) => setTrackerName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          {directoryLoaded && (
            <div className="space-y-2 border-t border-slate-100 pt-3">
              <p className="text-xs font-medium text-slate-700">가족 구성원 공유 (선택)</p>
              {otherMembers.length > 0 ? (
                <div className="space-y-2">
                  {otherMembers.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-800">{m.display_name}</p>
                        <p className="truncate text-[11px] text-slate-500">{m.email}</p>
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
                        className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                      >
                        <option value="">미공유</option>
                        <option value="Viewer">Viewer</option>
                        <option value="Editor">Editor</option>
                        <option value="Owner">Owner</option>
                      </select>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
                  공유할 다른 가족 구성원이 없습니다. 화이트리스트에 추가한 뒤 &apos;트래커 설정&apos;에서 권한을 부여할 수 있습니다.
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              생성
            </button>
          </div>
        </form>
      </div>
    </NativeDialog>
  )
}
