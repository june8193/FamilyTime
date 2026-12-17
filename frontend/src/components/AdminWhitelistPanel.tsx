import { useEffect, useState, type FormEvent } from 'react'

export interface AdminMember {
  id: number
  email: string
  display_name: string
  is_active: boolean
  is_system_admin: boolean
  is_initial_admin: boolean
  active_session_count: number
  created_at: string
  updated_at: string
}

async function readErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { detail?: unknown }
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return data.detail
    }
  } catch {
    // ignore JSON parse errors
  }
  return fallback
}

export function AdminWhitelistPanel() {
  const [members, setMembers] = useState<AdminMember[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [isSystemAdmin, setIsSystemAdmin] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editingName, setEditingName] = useState('')

  useEffect(() => {
    let cancelled = false

    async function fetchMembers() {
      try {
        const res = await fetch('/api/admin/members', { credentials: 'include' })
        if (cancelled) return
        if (!res.ok) {
          setError(await readErrorDetail(res, '화이트리스트를 불러오지 못했습니다.'))
          return
        }
        setMembers((await res.json()) as AdminMember[])
      } catch {
        if (!cancelled) {
          setError('화이트리스트를 불러오지 못했습니다.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void fetchMembers()
    return () => {
      cancelled = true
    }
  }, [])

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/members', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          display_name: displayName,
          is_system_admin: isSystemAdmin,
        }),
      })
      if (!res.ok) {
        setError(await readErrorDetail(res, '구성원 추가에 실패했습니다.'))
        return
      }
      const created = (await res.json()) as AdminMember
      setMembers((prev) => [...prev, created])
      setEmail('')
      setDisplayName('')
      setIsSystemAdmin(false)
    } finally {
      setSubmitting(false)
    }
  }

  const runMemberAction = async (
    memberId: number,
    errorFallback: string,
    request: () => Promise<Response>,
    onSuccess: (res: Response) => Promise<void> | void,
  ): Promise<boolean> => {
    setBusyId(memberId)
    setError(null)
    try {
      const res = await request()
      if (!res.ok) {
        setError(await readErrorDetail(res, errorFallback))
        return false
      }
      await onSuccess(res)
      return true
    } finally {
      setBusyId(null)
    }
  }

  const patchMember = async (
    memberId: number,
    payload: { display_name?: string; is_active?: boolean; is_system_admin?: boolean },
  ): Promise<boolean> =>
    runMemberAction(
      memberId,
      '구성원 수정에 실패했습니다.',
      () =>
        fetch(`/api/admin/members/${memberId}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      async (res) => {
        const updated = (await res.json()) as AdminMember
        setMembers((prev) => prev.map((m) => (m.id === memberId ? updated : m)))
      },
    )

  const handleSaveName = async (memberId: number) => {
    const ok = await patchMember(memberId, { display_name: editingName })
    if (ok) {
      setEditingId(null)
      setEditingName('')
    }
  }

  const handleRevokeSessions = (memberId: number) =>
    runMemberAction(
      memberId,
      '세션 회수에 실패했습니다.',
      () =>
        fetch(`/api/admin/members/${memberId}/revoke-sessions`, {
          method: 'POST',
          credentials: 'include',
        }),
      () => {
        setMembers((prev) =>
          prev.map((m) => (m.id === memberId ? { ...m, active_session_count: 0 } : m)),
        )
      },
    )

  const handleDeleteMember = (memberId: number) =>
    runMemberAction(
      memberId,
      '구성원 삭제에 실패했습니다.',
      () =>
        fetch(`/api/admin/members/${memberId}`, {
          method: 'DELETE',
          credentials: 'include',
        }),
      () => {
        setMembers((prev) => prev.filter((m) => m.id !== memberId))
      },
    )

  return (
    <section className="mt-6 border-t border-slate-200 pt-6">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">가족 화이트리스트 관리</h2>
        <span className="text-xs text-slate-500">총 {members.length}명</span>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}

      <form onSubmit={(e) => void handleAddMember(e)} className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-3.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor="new-member-email" className="block text-xs font-medium text-slate-700">
              이메일
            </label>
            <input
              id="new-member-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="family@gmail.com"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="new-member-name" className="block text-xs font-medium text-slate-700">
              호칭
            </label>
            <input
              id="new-member-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="할머니"
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900"
            />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={isSystemAdmin}
              onChange={(e) => setIsSystemAdmin(e.target.checked)}
              className="rounded border-slate-300"
            />
            System Admin 권한
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            구성원 추가
          </button>
        </div>
      </form>

      {loading ? (
        <p className="mt-4 text-xs text-slate-500">목록을 불러오는 중...</p>
      ) : (
        <ul className="mt-4 space-y-2.5">
          {members.map((member) => {
            const isBusy = busyId === member.id
            const isEditing = editingId === member.id
            return (
              <li
                key={member.id}
                data-testid={`member-row-${member.id}`}
                className="rounded-xl border border-slate-200 p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    {isEditing ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          aria-label="새 호칭"
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-900"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveName(member.id)}
                          className="rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white"
                        >
                          저장
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-medium text-slate-900">
                          {member.display_name}
                        </span>
                        <button
                          type="button"
                          data-action="edit-name"
                          disabled={isBusy}
                          onClick={() => {
                            setEditingId(member.id)
                            setEditingName(member.display_name)
                          }}
                          className="text-xs text-slate-500 underline hover:text-slate-800"
                        >
                          호칭 수정
                        </button>
                      </div>
                    )}
                    <p className="text-xs text-slate-500">{member.email}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      활성 세션: {member.active_session_count}개
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        member.is_active
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {member.is_active ? '활성' : '비활성'}
                    </span>
                    {member.is_system_admin && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                        System Admin
                      </span>
                    )}
                    {member.is_initial_admin && (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-medium text-slate-700">
                        초기 관리자 (보호됨)
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-action="toggle-active"
                    disabled={member.is_initial_admin || isBusy}
                    onClick={() =>
                      void patchMember(member.id, { is_active: !member.is_active })
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {member.is_active ? '비활성화' : '활성화'}
                  </button>
                  <button
                    type="button"
                    data-action="toggle-admin"
                    disabled={member.is_initial_admin || isBusy}
                    onClick={() =>
                      void patchMember(member.id, { is_system_admin: !member.is_system_admin })
                    }
                    className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {member.is_system_admin ? '관리자 해제' : '관리자 부여'}
                  </button>
                  <button
                    type="button"
                    data-action="revoke-sessions"
                    disabled={isBusy}
                    onClick={() => void handleRevokeSessions(member.id)}
                    className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-40"
                  >
                    세션 회수
                  </button>
                  <button
                    type="button"
                    data-action="delete-member"
                    disabled={member.is_initial_admin || isBusy}
                    onClick={() => void handleDeleteMember(member.id)}
                    className="rounded-lg border border-rose-300 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    삭제
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
