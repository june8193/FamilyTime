import type { ReactNode } from 'react'
import type { MemberApiKey } from '../types/apiKeys'
import { formatApiKeyTimestamp } from '../utils/apiKeys'
import { ApiKeyStatusBadge } from './ApiKeyStatusBadge'

interface ApiKeyListItemProps {
  apiKey: MemberApiKey
  testId: string
  revokeLabel: string
  onRevokeClick: () => void
  className?: string
  ownerMeta?: ReactNode
}

export function ApiKeyListItem({
  apiKey,
  testId,
  revokeLabel,
  onRevokeClick,
  className = 'py-3.5',
  ownerMeta,
}: ApiKeyListItemProps) {
  return (
    <li data-testid={testId} className={className}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-[var(--ft-text-primary)]">
              {apiKey.name}
            </span>
            <ApiKeyStatusBadge revokedAt={apiKey.revoked_at} />
          </div>
          {ownerMeta}
          <p className="mt-1 font-mono text-xs text-[var(--ft-text-secondary)]">
            {apiKey.key_prefix}
          </p>
          <p className="mt-1 text-xs text-[var(--ft-text-muted)] tabular-nums">
            생성: {formatApiKeyTimestamp(apiKey.created_at)} · 마지막 사용:{' '}
            {formatApiKeyTimestamp(apiKey.last_used_at)}
          </p>
        </div>
        {!apiKey.revoked_at && (
          <button
            type="button"
            onClick={onRevokeClick}
            className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ft-danger-text)] transition hover:opacity-90"
          >
            {revokeLabel}
          </button>
        )}
      </div>
    </li>
  )
}
