import type { ReactNode } from 'react'
import type { MemberOAuthConnection } from '../types/oauth'
import { formatApiKeyTimestamp } from '../utils/apiKeys'
import { ApiKeyStatusBadge } from './ApiKeyStatusBadge'
import {
  GHOST_DANGER_BTN_CLASS,
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
} from './layoutStyles'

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
            <span className={`${STATUS_BADGE_BASE_CLASS} ${STATUS_BADGE_TONE_CLASSES.neutral}`}>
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
            className={GHOST_DANGER_BTN_CLASS}
          >
            {revokeLabel}
          </button>
        )}
      </div>
    </li>
  )
}
