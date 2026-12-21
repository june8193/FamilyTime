import type { ReactNode } from 'react'
import type { MemberOAuthConnection } from '../types/oauth'
import { formatApiKeyTimestamp } from '../utils/apiKeys'
import { ApiKeyStatusBadge } from './ApiKeyStatusBadge'

interface OAuthConnectionListItemProps {
  connection: MemberOAuthConnection
  testId: string
  revokeLabel: string
  onRevokeClick: () => void
  className?: string
  ownerMeta?: ReactNode
}

export function OAuthConnectionListItem({
  connection,
  testId,
  revokeLabel,
  onRevokeClick,
  className = 'py-3.5',
  ownerMeta,
}: OAuthConnectionListItemProps) {
  const registrationLabel =
    connection.registration_type === 'pre_registered' ? '사전 등록' : '자동 등록(DCR)'

  return (
    <li data-testid={testId} className={className}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-sm font-semibold text-[var(--ft-text-primary)]">
              {connection.client_name}
            </span>
            <ApiKeyStatusBadge revokedAt={connection.revoked_at} />
            <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--ft-text-secondary)]">
              {registrationLabel}
            </span>
          </div>
          {ownerMeta}
          <p className="mt-1 font-mono text-xs text-[var(--ft-text-secondary)]">
            {connection.client_id}
            {connection.scope ? ` · ${connection.scope}` : ''}
          </p>
          <p className="mt-1 text-xs text-[var(--ft-text-muted)] tabular-nums">
            생성: {formatApiKeyTimestamp(connection.created_at)} · 마지막 사용:{' '}
            {formatApiKeyTimestamp(connection.last_used_at)}
          </p>
        </div>
        {!connection.revoked_at && (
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
