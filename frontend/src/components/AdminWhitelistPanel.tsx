import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'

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

function getMemberInitial(member: AdminMember): string {
  const source = member.display_name.trim() || member.email.trim()
  return source.charAt(0).toUpperCase() || '?'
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
  const idPrefix = useId()
  const emailInputId = `${idPrefix}-email`
  const emailErrorId = `${idPrefix}-email-error`
  const nameInputId = `${idPrefix}-name`
  const nameErrorId = `${idPrefix}-name-error`
  const addFormId = `${idPrefix}-add-form`
  const addFormRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(addFormRef)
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
  const [addFormOpen, setAddFormOpen] = useState(false)
  const [openMenuId, setOpenMenuId] = useState<number | null>(null)
  const menuContainerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (openMenuId === null) return
    const handlePointerDown = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null)
      }
    }
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMenuId(null)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [openMenuId])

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
      setAddFormOpen(false)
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
    <section className="mt-6 border-t border-[var(--ft-border)] pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-[var(--ft-text-primary)]">가족 화이트리스트 관리</h2>
          <span className="text-xs text-[var(--ft-text-muted)] tabular-nums">총 {members.length}명</span>
        </div>
        <button
          type="button"
          aria-expanded={addFormOpen}
          aria-controls={addFormId}
          onClick={() => setAddFormOpen((prev) => !prev)}
          className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ft-text-primary)] transition hover:bg-[var(--ft-bg-subtle)]"
        >
          + 구성원 추가
        </button>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]">
          {error}
        </p>
      )}

      {addFormOpen && (
      <form id={addFormId} ref={addFormRef} onSubmit={(e) => void handleAddMember(e)} className="mt-4 space-y-2.5 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3.5">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div>
            <label htmlFor={emailInputId} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
              이메일
            </label>
            <input
              id={emailInputId}
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              data-error={emailErrorId}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="family@gmail.com"
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)]"
            />
            <p id={emailErrorId} className="ft-field-error">
              올바른 이메일 주소를 입력하세요.
            </p>
          </div>
          <div>
            <label htmlFor={nameInputId} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
              호칭
            </label>
            <input
              id={nameInputId}
              type="text"
              required
              value={displayName}
              data-error={nameErrorId}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="할머니"
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)]"
            />
            <p id={nameErrorId} className="ft-field-error">
              호칭을 입력하세요.
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-[var(--ft-text-secondary)]">
            <input
              type="checkbox"
              checked={isSystemAdmin}
              onChange={(e) => setIsSystemAdmin(e.target.checked)}
              className="rounded border-[var(--ft-border-strong)]"
            />
            시스템 관리자 권한
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-medium text-[var(--ft-accent-fg)] transition hover:opacity-90 disabled:opacity-50"
          >
            구성원 추가
          </button>
        </div>
      </form>
      )}

      {loading ? (
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">목록을 불러오는 중...</p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--ft-border)] border-y border-[var(--ft-border)]">
          {members.map((member) => {
            const isBusy = busyId === member.id
            const isEditing = editingId === member.id
            const isMenuOpen = openMenuId === member.id
            const menuId = `${idPrefix}-member-menu-${member.id}`
            return (
              <li
                key={member.id}
                data-testid={`member-row-${member.id}`}
                className="relative py-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <div
                      data-testid={`member-avatar-${member.id}`}
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--ft-bg-muted)] text-xs font-semibold text-[var(--ft-text-primary)]"
                    >
                      {getMemberInitial(member)}
                    </div>
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault()
                            void handleSaveName(member.id)
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            aria-label="새 호칭"
                            type="text"
                            required
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                e.preventDefault()
                                setEditingId(null)
                                setEditingName('')
                                return
                              }
                              if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) {
                                e.preventDefault()
                              }
                            }}
                            className="min-w-0 flex-1 rounded-md border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs text-[var(--ft-text-primary)]"
                          />
                          <button
                            type="submit"
                            disabled={isBusy}
                            className="shrink-0 whitespace-nowrap rounded-md bg-[var(--ft-accent)] px-2 py-1 text-xs font-medium text-[var(--ft-accent-fg)] hover:opacity-90"
                          >
                            저장
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null)
                              setEditingName('')
                            }}
                            className="shrink-0 whitespace-nowrap rounded-md border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2 py-1 text-xs text-[var(--ft-text-secondary)]"
                          >
                            취소
                          </button>
                        </form>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-[var(--ft-text-primary)]">
                            {member.display_name}
                          </span>
                          <span
                            className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 ft-text-xs font-medium ${
                              member.is_active
                                ? 'border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]'
                                : 'border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] text-[var(--ft-danger-text)]'
                            }`}
                          >
                            {member.is_active ? '활성' : '비활성'}
                          </span>
                          {member.is_system_admin && (
                            <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-2 py-0.5 ft-text-xs font-medium text-[var(--ft-warn-text)]">
                              시스템 관리자
                            </span>
                          )}
                          {member.is_initial_admin && (
                            <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--ft-border)] bg-[var(--ft-bg-muted)] px-2 py-0.5 ft-text-xs font-medium text-[var(--ft-text-secondary)]">
                              초기 관리자 (보호됨)
                            </span>
                          )}
                        </div>
                      )}
                      <p className="mt-0.5 break-all text-xs text-[var(--ft-text-muted)]">{member.email}</p>
                      <p className="mt-0.5 text-xs text-[var(--ft-text-muted)] tabular-nums">
                        활성 세션: {member.active_session_count}개
                      </p>
                    </div>
                  </div>

                  <div ref={isMenuOpen ? menuContainerRef : undefined} className="relative shrink-0">
                    <button
                      type="button"
                      aria-label={`${member.display_name} 관리 메뉴`}
                      aria-expanded={isMenuOpen}
                      aria-haspopup="menu"
                      aria-controls={isMenuOpen ? menuId : undefined}
                      onClick={() => setOpenMenuId((prev) => (prev === member.id ? null : member.id))}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] text-sm font-bold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)]"
                    >
                      ⋯
                    </button>
                    {isMenuOpen && (
                      <div
                        id={menuId}
                        role="menu"
                        aria-label={`${member.display_name} 관리 작업`}
                        className="absolute right-0 top-full z-20 mt-1 flex w-40 flex-col gap-0.5 rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] p-1 shadow-lg"
                      >
                        {[
                          {
                            action: 'edit-name',
                            label: '호칭 수정',
                            disabled: isBusy,
                            tone: 'text-[var(--ft-text-primary)] hover:bg-[var(--ft-bg-subtle)]',
                            onSelect: () => {
                              setEditingId(member.id)
                              setEditingName(member.display_name)
                            },
                          },
                          {
                            action: 'toggle-active',
                            label: member.is_active ? '비활성화' : '활성화',
                            disabled: member.is_initial_admin || isBusy,
                            tone: 'text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)]',
                            onSelect: () => void patchMember(member.id, { is_active: !member.is_active }),
                          },
                          {
                            action: 'toggle-admin',
                            label: member.is_system_admin ? '관리자 해제' : '관리자 부여',
                            disabled: member.is_initial_admin || isBusy,
                            tone: 'text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)]',
                            onSelect: () =>
                              void patchMember(member.id, { is_system_admin: !member.is_system_admin }),
                          },
                          {
                            action: 'revoke-sessions',
                            label: '세션 회수',
                            disabled: isBusy,
                            tone: 'text-[var(--ft-warn-text)] hover:bg-[var(--ft-warn-bg)]',
                            onSelect: () => void handleRevokeSessions(member.id),
                          },
                          {
                            action: 'delete-member',
                            label: '삭제',
                            disabled: member.is_initial_admin || isBusy,
                            tone: 'text-[var(--ft-danger-text)] hover:bg-[var(--ft-danger-bg)]',
                            onSelect: () => void handleDeleteMember(member.id),
                          },
                        ].map((item) => (
                          <button
                            key={item.action}
                            type="button"
                            role="menuitem"
                            data-action={item.action}
                            disabled={item.disabled}
                            onClick={() => {
                              setOpenMenuId(null)
                              item.onSelect()
                            }}
                            className={`w-full shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-left text-xs font-medium disabled:cursor-not-allowed disabled:opacity-40 ${item.tone}`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
