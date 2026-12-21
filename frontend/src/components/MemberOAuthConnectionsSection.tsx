import { useRevocableCollection } from '../hooks/useRevocableCollection'
import type { MemberOAuthConnection } from '../types/oauth'
import { OAuthConnectionListItem } from './OAuthConnectionListItem'
import { RevokeOAuthConnectionDialog } from './RevokeOAuthConnectionDialog'
import { SETTINGS_SECTION_CARD_CLASS } from './subtabStyles'

export function MemberOAuthConnectionsSection() {
  const {
    items: connections,
    loading,
    error,
    revokeTarget,
    setRevokeTarget,
    revoking,
    confirmRevoke,
  } = useRevocableCollection<MemberOAuthConnection>({
    listUrl: '/api/oauth-connections',
    revokeUrl: (id) => `/api/oauth-connections/${id}/revoke`,
    fetchErrorMessage: 'OAuth 연결 목록을 불러오지 못했습니다.',
    revokeErrorMessage: 'OAuth 연결 해제에 실패했습니다.',
  })

  return (
    <div className={SETTINGS_SECTION_CARD_CLASS}>
      <div>
        <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">OAuth 연결 앱</h3>
        <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
          Gemini 등 OAuth 2.1로 승인한 외부 MCP 앱의 연결 상태를 확인하고 해제할 수 있습니다.
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-3 rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]"
        >
          {error}
        </p>
      )}

      {loading ? (
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">OAuth 연결 목록을 불러오는 중...</p>
      ) : connections.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">연결된 OAuth 앱이 없습니다.</p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--ft-border)] border-t border-[var(--ft-border)]">
          {connections.map((conn) => (
            <OAuthConnectionListItem
              key={conn.id}
              connection={conn}
              testId={`member-oauth-connection-${conn.id}`}
              revokeLabel="연결 해제"
              onRevokeClick={() => setRevokeTarget(conn)}
              className="py-3"
            />
          ))}
        </ul>
      )}

      <RevokeOAuthConnectionDialog
        open={Boolean(revokeTarget)}
        clientName={revokeTarget?.client_name ?? ''}
        submitting={revoking}
        onConfirm={() => void confirmRevoke()}
        onClose={() => {
          if (!revoking) setRevokeTarget(null)
        }}
      />
    </div>
  )
}
