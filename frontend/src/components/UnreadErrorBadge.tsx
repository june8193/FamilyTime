export interface UnreadErrorBadgeProps {
  count: number
  className?: string
}

export function UnreadErrorBadge({ count, className = '' }: UnreadErrorBadgeProps) {
  if (count <= 0) return null
  return (
    <span
      data-testid="unread-error-badge"
      aria-label={`미확인 오류 ${count}건`}
      className={`inline-flex min-w-4 items-center justify-center rounded-full border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-1.5 py-0.5 ft-text-2xs font-bold tabular-nums leading-none text-[var(--ft-danger-text)] ${className}`.trim()}
    >
      {count}
    </span>
  )
}
