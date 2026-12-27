import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useRevocableCollection } from '../hooks/useRevocableCollection'
import type { CreatedMemberApiKey, MemberApiKey } from '../types/apiKeys'
import { readErrorDetail } from '../utils/api'
import { buildMcpConfigSnippet, copyTextToClipboard } from '../utils/apiKeys'
import { ApiKeyListItem } from './ApiKeyListItem'
import { RevokeApiKeyDialog } from './RevokeApiKeyDialog'
import { SETTINGS_SECTION_CARD_CLASS } from './subtabStyles'

export function MemberApiKeysSection() {
  const idPrefix = useId()
  const nameInputId = `${idPrefix}-api-key-name`
  const nameErrorId = `${idPrefix}-api-key-name-error`
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)

  const {
    items: keys,
    setItems: setKeys,
    loading,
    error,
    setError,
    revokeTarget,
    setRevokeTarget,
    revoking,
    confirmRevoke,
  } = useRevocableCollection<MemberApiKey>({
    listUrl: '/api/api-keys',
    revokeUrl: (id) => `/api/api-keys/${id}/revoke`,
    fetchErrorMessage: 'API 키 목록을 불러오지 못했습니다.',
    revokeErrorMessage: 'API 키 폐기에 실패했습니다.',
  })
  const [name, setName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [revealedKey, setRevealedKey] = useState<CreatedMemberApiKey | null>(null)
  const [copyFeedback, setCopyFeedback] = useState<string>('')
  const copyTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current)
      }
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

  const handleIssueKey = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/api-keys', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      })
      if (!res.ok) {
        setError(await readErrorDetail(res, 'API 키 발급에 실패했습니다.'))
        return
      }
      const created = (await res.json()) as CreatedMemberApiKey
      const { api_key: _raw, ...metadata } = created
      setKeys((prev) => [metadata, ...prev])
      setRevealedKey(created)
      setCopyFeedback('')
      setName('')
    } catch {
      setError('API 키 발급에 실패했습니다.')
    } finally {
      setSubmitting(false)
    }
  }

  const mcpConfigSnippet = revealedKey
    ? buildMcpConfigSnippet(revealedKey.api_key, window.location.origin)
    : ''

  return (
    <div className={SETTINGS_SECTION_CARD_CLASS}>
      <div>
        <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">API 키 / MCP 연동</h3>
        <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
          Antigravity 등 MCP 클라이언트에서 사용할 개인 Bearer API 키를 관리합니다.
        </p>
      </div>

      <form ref={formRef} onSubmit={(e) => void handleIssueKey(e)} className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-0 flex-1">
          <label
            htmlFor={nameInputId}
            className="block text-xs font-medium text-[var(--ft-text-secondary)]"
          >
            용도명
          </label>
          <input
            id={nameInputId}
            type="text"
            required
            maxLength={120}
            value={name}
            data-error={nameErrorId}
            onChange={(e) => setName(e.target.value)}
            placeholder="예: Antigravity 맥북"
            className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)]"
          />
          <p id={nameErrorId} className="ft-field-error">
            용도명을 입력하세요.
          </p>
        </div>
        <button
          type="submit"
          disabled={submitting}
          className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-medium text-[var(--ft-accent-fg)] transition hover:opacity-90 disabled:opacity-50"
        >
          API 키 발급
        </button>
      </form>

      {revealedKey && (
        <div
          data-testid="one-time-api-key-panel"
          className="mt-3 rounded-xl border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] p-3.5 text-[var(--ft-text-primary)]"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[var(--ft-warn-text)]">
                새 API 키가 발급되었습니다 ({revealedKey.name})
              </p>
              <p className="mt-0.5 text-xs text-[var(--ft-text-secondary)]">
                원문 키는 지금 한 번만 표시됩니다. 닫으면 다시 확인할 수 없으니 안전한 곳에 복사하세요.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setRevealedKey(null)
                setCopyFeedback('')
              }}
              className="shrink-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              닫기
            </button>
          </div>

          <div className="mt-3 space-y-2.5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--ft-text-secondary)]">원문 API 키</span>
                <button
                  type="button"
                  onClick={() => void handleCopy(revealedKey.api_key)}
                  className="min-h-6 rounded-md border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs font-medium text-[var(--ft-text-primary)] hover:bg-[var(--ft-bg-muted)]"
                >
                  원문 키 복사
                </button>
              </div>
              <code className="mt-1 block break-all rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--ft-text-primary)]">
                {revealedKey.api_key}
              </code>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[var(--ft-text-secondary)]">
                  mcp_config.json 스니펫
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(mcpConfigSnippet)}
                  className="min-h-6 rounded-md border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs font-medium text-[var(--ft-text-primary)] hover:bg-[var(--ft-bg-muted)]"
                >
                  mcp_config.json 복사
                </button>
              </div>
              <pre
                data-testid="mcp-config-snippet"
                className="mt-1 overflow-x-auto rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-2.5 font-mono text-xs text-[var(--ft-text-primary)]"
              >
                {mcpConfigSnippet}
              </pre>
            </div>

            <p role="status" className="min-h-4 text-xs font-medium text-[var(--ft-text-secondary)]">
              {copyFeedback}
            </p>
          </div>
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
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">API 키 목록을 불러오는 중...</p>
      ) : keys.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">발급된 API 키가 없습니다.</p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--ft-border)] border-t border-[var(--ft-border)]">
          {keys.map((apiKey) => (
            <ApiKeyListItem
              key={apiKey.id}
              apiKey={apiKey}
              testId={`member-api-key-${apiKey.id}`}
              revokeLabel="폐기"
              onRevokeClick={() => setRevokeTarget(apiKey)}
              className="py-3 first:pt-3 last:pb-0"
            />
          ))}
        </ul>
      )}

      <RevokeApiKeyDialog
        open={Boolean(revokeTarget)}
        keyName={revokeTarget?.name ?? ''}
        keyPrefix={revokeTarget?.key_prefix ?? ''}
        submitting={revoking}
        onConfirm={() => void confirmRevoke()}
        onClose={() => {
          if (!revoking) setRevokeTarget(null)
        }}
      />
    </div>
  )
}
