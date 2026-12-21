import { useRevocableCollection } from '../hooks/useRevocableCollection'
import type { AdminOAuthConnection } from '../types/oauth'
import { OAuthConnectionListItem } from './OAuthConnectionListItem'
import { RevokeOAuthConnectionDialog } from './RevokeOAuthConnectionDialog'

export function AdminOAuthConnectionsSection() {
  const {
    items: connections,
    loading,
    error,
    revokeTarget,
    setRevokeTarget,
    revoking,
    confirmRevoke,
  } = useRevocableCollection<AdminOAuthConnection>({
    listUrl: '/api/admin/oauth-connections',
    revokeUrl: (id) => `/api/admin/oauth-connections/${id}/revoke`,
    fetchErrorMessage: '전체 OAuth 연결 목록을 불러오지 못했습니다.',
    revokeErrorMessage: 'OAuth 연결 강제 해제에 실패했습니다.',
  })

  return (
    <section className="mt-6 border-t border-[var(--ft-border)] pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-[var(--ft-text-primary)]">
            전체 OAuth 연결 관리
          </h2>
          <span className="text-xs text-[var(--ft-text-muted)] tabular-nums">
            총 {connections.length}개
          </span>
        </div>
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
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">
          전체 OAuth 연결 목록을 불러오는 중...
        </p>
      ) : connections.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">연결된 OAuth 앱이 없습니다.</p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--ft-border)] border-y border-[var(--ft-border)]">
          {connections.map((conn) => (
            <OAuthConnectionListItem
              key={conn.id}
              connection={conn}
              testId={`admin-oauth-connection-${conn.id}`}
              revokeLabel="강제 해제"
              onRevokeClick={() => setRevokeTarget(conn)}
              ownerMeta={
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ft-text-secondary)]">
                  <span className="font-medium text-[var(--ft-text-primary)]">
                    {conn.member_display_name}
                  </span>
                  <span className="break-all text-[var(--ft-text-muted)]">
                    {conn.member_email}
                  </span>
                  {!conn.member_is_active && (
                    <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--ft-danger-text)]">
                      비활성 계정
                    </span>
                  )}
                </div>
              }
            />
          ))}
        </ul>
      )}

      <RevokeOAuthConnectionDialog
        open={Boolean(revokeTarget)}
        clientName={revokeTarget?.client_name ?? ''}
        ownerLabel={
          revokeTarget
            ? `${revokeTarget.member_display_name} (${revokeTarget.member_email})`
            : undefined
        }
        confirmLabel="강제 해제"
        submitting={revoking}
        onConfirm={() => void confirmRevoke()}
        onClose={() => {
          if (!revoking) setRevokeTarget(null)
        }}
      />
    </section>
  )
}
