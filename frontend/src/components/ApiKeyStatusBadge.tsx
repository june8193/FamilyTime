interface ApiKeyStatusBadgeProps {
  revokedAt: string | null
}

export function ApiKeyStatusBadge({ revokedAt }: ApiKeyStatusBadgeProps) {
  const isRevoked = Boolean(revokedAt)
  return (
    <span
      className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        isRevoked
          ? 'border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] text-[var(--ft-danger-text)]'
          : 'border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]'
      }`}
    >
      {isRevoked ? '폐기됨' : '활성'}
    </span>
  )
}
