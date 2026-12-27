interface BottomSheetErrorAlertProps {
  message: string | null
}

/**
 * Shared top-of-scroll-body error banner rendered immediately beneath a pinned bottom-sheet header.
 */
export function BottomSheetErrorAlert({ message }: BottomSheetErrorAlertProps) {
  if (!message) return null
  return (
    <p
      role="alert"
      className="mb-3 rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-danger-text)]"
    >
      {message}
    </p>
  )
}
