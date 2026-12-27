interface UpdateBannerProps {
  message: string
  onUpdate: () => void
  onDismiss: () => void
}

/**
 * Non-intrusive top update banner shown when automatic reload is deferred
 * (e.g., open dialog, active input, SSE reconnect, or reload cooldown fallback).
 */
export function UpdateBanner({ message, onUpdate, onDismiss }: UpdateBannerProps) {
  return (
    <section
      role="status"
      aria-live="polite"
      data-testid="pwa-update-banner"
      className="mb-4 flex flex-col gap-3 rounded-2xl border border-[var(--ft-accent)]/30 bg-[var(--ft-accent-soft)] px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="min-w-0 text-xs font-semibold text-[var(--ft-accent-text)] sm:flex-1 sm:text-sm">
        {message}
      </p>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          onClick={onUpdate}
          className="whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-bold text-[var(--ft-accent-fg)] transition hover:opacity-90"
        >
          지금 업데이트
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="whitespace-nowrap rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-subtle)]"
        >
          나중에
        </button>
      </div>
    </section>
  )
}
