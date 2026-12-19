interface UpdateNotificationDotProps {
  className?: string
}

/**
 * Subtle visual indicator dot shown on navigation and settings tabs when an app update is pending.
 */
export function UpdateNotificationDot({ className = '' }: UpdateNotificationDotProps) {
  return (
    <span
      data-testid="update-notification-dot"
      aria-hidden="true"
      className={`inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--ft-accent)] ${className}`.trim()}
    />
  )
}
