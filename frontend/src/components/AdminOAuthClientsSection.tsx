import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import type { AdminOAuthClient, CreatedAdminOAuthClient } from '../types/oauth'
import { readErrorDetail } from '../utils/api'
import { copyTextToClipboard, formatApiKeyTimestamp } from '../utils/apiKeys'
import { NativeDialog } from './NativeDialog'

function parseRedirectUris(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

export function AdminOAuthClientsSection() {
  const idPrefix = useId()
  const nameInputId = `${idPrefix}-oauth-client-name`
  const nameErrorId = `${idPrefix}-oauth-client-name-error`
  const urisInputId = `${idPrefix}-oauth-client-uris`
  const urisErrorId = `${idPrefix}-oauth-client-uris-error`
  const deleteDialogTitleId = `${idPrefix}-delete-oauth-client-title`
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)

  const [clients, setClients] = useState<AdminOAuthClient[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [clientName, setClientName] = useState('')
  const [redirectUrisText, setRedirectUrisText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [revealedClient, setRevealedClient] = useState<CreatedAdminOAuthClient | null>(null)
  const [copyFeedback, setCopyFeedback] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<AdminOAuthClient | null>(null)
  const [deleting, setDeleting] = useState(false)
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    async function fetchClients() {
      try {
        const res = await fetch('/api/admin/oauth-clients', { credentials: 'include' })
        if (cancelled) return
        if (!res.ok) {
          setError(await readErrorDetail(res, '사전 등록 OAuth 클라이언트 목록을 불러오지 못했습니다.'))
          return
        }
        const data: unknown = await res.json()
        setClients(Array.isArray(data) ? (data as AdminOAuthClient[]) : [])
      } catch {
        if (!cancelled) {
          setError('사전 등록 OAuth 클라이언트 목록을 불러오지 못했습니다.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }
    void fetchClients()
    return () => {
      cancelled = true
    }
  }, [])

  const showCopyFeedback = (message: string) => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current)
    }
    setCopyFeedback(message)
    copyTimerRef.current = window.setTimeout(() => {
      setCopyFeedback('')
      copyTimerRef.current = null
    }, 2000)
  }

  const handleCopy = async (text: string) => {
    const ok = await copyTextToClipboard(text)
    showCopyFeedback(ok ? '복사됨' : '복사에 실패했습니다. 직접 선택해 복사해주세요.')
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault()
    const trimmedName = clientName.trim()
    const uris = parseRedirectUris(redirectUrisText)
    if (!trimmedName || uris.length === 0) return

    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/oauth-clients', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: trimmedName,
          redirect_uris: uris,
        }),
      })
      if (!res.ok) {
        setError(await readErrorDetail(res, 'OAuth 클라이언트 발급에 실패했습니다.'))
        return
      }
      const created = (await res.json()) as CreatedAdminOAuthClient
      const { client_secret: _secret, ...metadata } = created
      setClients((prev) => [metadata, ...prev])
      setRevealedClient(created)
      setCopyFeedback('')
      setClientName('')
      setRedirectUrisText('')
    } catch {
      setError('OAuth 클라이언트 발급에 실패했습니다.')
    } finally {
      setSubmitting(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const targetId = deleteTarget.id
    setDeleting(true)
    setError(null)
    try {
      const res = await fetch(`/api/admin/oauth-clients/${targetId}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (!res.ok) {
        setError(await readErrorDetail(res, 'OAuth 클라이언트 삭제에 실패했습니다.'))
        return
      }
      setClients((prev) => prev.filter((item) => item.id !== targetId))
      setDeleteTarget(null)
    } catch {
      setError('OAuth 클라이언트 삭제에 실패했습니다.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="mt-6 border-t border-[var(--ft-border)] pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-[var(--ft-text-primary)]">
            사전 등록 OAuth 클라이언트
          </h2>
          <span className="text-xs text-[var(--ft-text-muted)] tabular-nums">
            총 {clients.length}개
          </span>
        </div>
      </div>
      <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
        수동 Client ID/Secret 입력이 필요한 MCP 클라이언트를 위해 사전 등록 자격 증명을 발급합니다.
      </p>

      <form ref={formRef} onSubmit={(e) => void handleCreate(e)} className="mt-3 space-y-2.5">
        <div>
          <label
            htmlFor={nameInputId}
            className="block text-xs font-medium text-[var(--ft-text-secondary)]"
          >
            클라이언트 이름
          </label>
          <input
            id={nameInputId}
            type="text"
            required
            maxLength={120}
            value={clientName}
            data-error={nameErrorId}
            onChange={(e) => setClientName(e.target.value)}
            placeholder="예: 수동 연동 MCP 클라이언트"
            className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)]"
          />
          <p id={nameErrorId} className="ft-field-error">
            클라이언트 이름을 입력하세요.
          </p>
        </div>

        <div>
          <label
            htmlFor={urisInputId}
            className="block text-xs font-medium text-[var(--ft-text-secondary)]"
          >
            허용 Redirect URI
          </label>
          <textarea
            id={urisInputId}
            required
            rows={2}
            value={redirectUrisText}
            data-error={urisErrorId}
            onChange={(e) => setRedirectUrisText(e.target.value)}
            placeholder="https://example.com/oauth/callback (줄바꿈 또는 쉼표로 구분)"
            className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--ft-text-primary)]"
          />
          <p id={urisErrorId} className="ft-field-error">
            허용 Redirect URI를 입력하세요.
          </p>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-medium text-[var(--ft-accent-fg)] transition hover:opacity-90 disabled:opacity-50"
        >
          클라이언트 발급
        </button>
      </form>

      {revealedClient && (
        <div
          data-testid="one-time-oauth-secret-panel"
          className="mt-3 rounded-xl border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] p-3.5 text-[var(--ft-text-primary)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--ft-warn-text)]">
                새 OAuth 클라이언트가 발급되었습니다 ({revealedClient.client_name})
              </p>
              <p className="mt-0.5 text-xs text-[var(--ft-text-secondary)]">
                Client Secret은 지금 한 번만 표시됩니다. 닫으면 다시 확인할 수 없으니 안전한 곳에 복사하세요.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRevealedClient(null)
                setCopyFeedback('')
              }}
              className="shrink-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              닫기
            </button>
          </div>

          <div className="mt-2.5 space-y-2">
            {[
              {
                label: 'Client ID',
                value: revealedClient.client_id,
                copyLabel: 'Client ID 복사',
              },
              {
                label: 'Client Secret',
                value: revealedClient.client_secret,
                copyLabel: 'Secret 복사',
              },
            ].map((cred) => (
              <div
                key={cred.label}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <span className="block ft-text-xs text-[var(--ft-text-muted)]">{cred.label}</span>
                  <code className="block break-all font-mono text-xs text-[var(--ft-text-primary)]">
                    {cred.value}
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(cred.value)}
                  className="shrink-0 rounded-md border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2 py-1 ft-text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
                >
                  {cred.copyLabel}
                </button>
              </div>
            ))}
          </div>

          {copyFeedback && (
            <p aria-live="polite" className="mt-2 ft-text-xs font-medium text-[var(--ft-text-secondary)]">
              {copyFeedback}
            </p>
          )}
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]"
        >
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">
          사전 등록 OAuth 클라이언트 목록을 불러오는 중...
        </p>
      ) : clients.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">
          사전 등록된 OAuth 클라이언트가 없습니다.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--ft-border)] border-y border-[var(--ft-border)]">
          {clients.map((client) => (
            <li key={client.id} data-testid={`admin-oauth-client-${client.id}`} className="py-3.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <span className="text-sm font-semibold text-[var(--ft-text-primary)]">
                    {client.client_name}
                  </span>
                  <p className="mt-1 font-mono text-xs text-[var(--ft-text-secondary)]">
                    {client.client_id}
                  </p>
                  <p className="mt-1 break-all font-mono ft-text-xs text-[var(--ft-text-muted)]">
                    {client.redirect_uris.join(', ')}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ft-text-muted)] tabular-nums">
                    생성: {formatApiKeyTimestamp(client.created_at)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(client)}
                  className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ft-danger-text)] transition hover:opacity-90"
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <NativeDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
        labelledBy={deleteDialogTitleId}
        lightDismiss={!deleting}
        className="w-full max-w-sm"
      >
        <div className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-xl">
          <h3 id={deleteDialogTitleId} className="text-sm font-semibold text-[var(--ft-text-primary)]">
            사전 등록 클라이언트를 삭제할까요?
          </h3>
          <p className="mt-2 text-xs text-[var(--ft-text-secondary)]">
            <strong className="font-semibold text-[var(--ft-text-primary)]">
              {deleteTarget?.client_name}
            </strong>{' '}
            클라이언트를 삭제하면 기존 연결된 토큰도 함께 폐기됩니다.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
              className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => void confirmDelete()}
              className="rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-danger-text)] hover:opacity-90 disabled:opacity-50"
            >
              삭제 확인
            </button>
          </div>
        </div>
      </NativeDialog>
    </section>
  )
}
