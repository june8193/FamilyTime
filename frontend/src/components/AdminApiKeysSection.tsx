import { useRevocableCollection } from '../hooks/useRevocableCollection'
import type { AdminApiKey } from '../types/apiKeys'
import { ApiKeyListItem } from './ApiKeyListItem'
import { RevokeApiKeyDialog } from './RevokeApiKeyDialog'

export function AdminApiKeysSection() {
  const {
    items: keys,
    loading,
    error,
    revokeTarget,
    setRevokeTarget,
    revoking,
    confirmRevoke,
  } = useRevocableCollection<AdminApiKey>({
    listUrl: '/api/admin/api-keys',
    revokeUrl: (id) => `/api/admin/api-keys/${id}/revoke`,
    fetchErrorMessage: '전체 API 키 목록을 불러오지 못했습니다.',
    revokeErrorMessage: 'API 키 강제 폐기에 실패했습니다.',
  })

  return (
    <section className="mt-6 border-t border-[var(--ft-border)] pt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-[var(--ft-text-primary)]">전체 API 키 관리</h2>
          <span className="text-xs text-[var(--ft-text-muted)] tabular-nums">총 {keys.length}개</span>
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
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">전체 API 키 목록을 불러오는 중...</p>
      ) : keys.length === 0 ? (
        <p className="mt-4 text-xs text-[var(--ft-text-muted)]">발급된 API 키가 없습니다.</p>
      ) : (
        <ul className="mt-4 divide-y divide-[var(--ft-border)] border-y border-[var(--ft-border)]">
          {keys.map((apiKey) => (
            <ApiKeyListItem
              key={apiKey.id}
              apiKey={apiKey}
              testId={`admin-api-key-${apiKey.id}`}
              revokeLabel="강제 폐기"
              onRevokeClick={() => setRevokeTarget(apiKey)}
              ownerMeta={
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-[var(--ft-text-secondary)]">
                  <span className="font-medium text-[var(--ft-text-primary)]">
                    {apiKey.member_display_name}
                  </span>
                  <span className="break-all text-[var(--ft-text-muted)]">
                    {apiKey.member_email}
                  </span>
                  {!apiKey.member_is_active && (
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

      <RevokeApiKeyDialog
        open={Boolean(revokeTarget)}
        keyName={revokeTarget?.name ?? ''}
        keyPrefix={revokeTarget?.key_prefix ?? ''}
        ownerLabel={
          revokeTarget
            ? `${revokeTarget.member_display_name} (${revokeTarget.member_email})`
            : undefined
        }
        confirmLabel="강제 폐기"
        submitting={revoking}
        onConfirm={() => void confirmRevoke()}
        onClose={() => {
          if (!revoking) setRevokeTarget(null)
        }}
      />
    </section>
  )
}
