import { useEffect, useRef, type FocusEvent } from 'react'

export interface UndoToastItem {
  entryId: number
  name: string
}

interface ToastRegionProps {
  statusToast: string | null
  alertToast: string | null
  undoToast: UndoToastItem | null
  onDismissStatus: () => void
  onDismissAlert: () => void
  onDismissUndo: () => void
  onUndoDelete: () => void
  onPauseUndo: () => void
  onResumeUndo: () => void
}

let polyfillRequested = false

interface ToastBannerProps {
  message: string
  variant: 'status' | 'alert'
  onDismiss: () => void
}

function ToastBanner({ message, variant, onDismiss }: ToastBannerProps) {
  const isAlert = variant === 'alert'
  return (
    <div
      className={`pointer-events-auto flex max-w-full items-center gap-3 rounded-2xl px-4 py-3 text-xs font-semibold shadow-xl ${
        isAlert
          ? 'border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] text-[var(--ft-danger-text)]'
          : 'bg-[var(--ft-text-primary)] text-[var(--ft-bg-canvas)]'
      }`}
    >
      <span className="min-w-0 flex-1 break-words">{message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className={`shrink-0 whitespace-nowrap rounded-lg border px-2 py-1 text-xs font-medium ${
          isAlert
            ? 'border-[var(--ft-danger-border)] text-[var(--ft-danger-text)] hover:opacity-80'
            : 'border-current/25 text-current hover:opacity-80'
        }`}
      >
        닫기
      </button>
    </div>
  )
}

/**
 * Top-layer `[popover="manual"]` toast region with persistent DOM live regions:
 * `role="status"` (polite) for status/undo and `role="alert"` (assertive) for errors/conflicts.
 */
export function ToastRegion({
  statusToast,
  alertToast,
  undoToast,
  onDismissStatus,
  onDismissAlert,
  onDismissUndo,
  onUndoDelete,
  onPauseUndo,
  onResumeUndo,
}: ToastRegionProps) {
  const regionRef = useRef<HTMLDivElement | null>(null)
  const hasAnyToast = Boolean(statusToast || alertToast || undoToast)

  useEffect(() => {
    if (
      !polyfillRequested &&
      typeof HTMLElement !== 'undefined' &&
      !Object.hasOwn(HTMLElement.prototype, 'popover')
    ) {
      polyfillRequested = true
      void import('@oddbird/popover-polyfill')
    }
  }, [])

  useEffect(() => {
    const region = regionRef.current
    if (!region) return

    if (hasAnyToast) {
      try {
        if (typeof region.showPopover === 'function') {
          region.showPopover()
        }
      } catch {
        // Ignore if popover is not yet upgraded or already open
      }
    } else {
      try {
        if (typeof region.hidePopover === 'function') {
          region.hidePopover()
        }
      } catch {
        // Ignore if already closed
      }
    }
  }, [hasAnyToast])

  const handleUndoBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      onResumeUndo()
    }
  }

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label="알림"
      {...({ popover: 'manual' } as Record<string, string>)}
      className="pointer-events-none fixed inset-x-0 ft-toast-bottom z-50 mx-auto w-full max-w-md flex-col items-center gap-2 border-0 bg-transparent px-4 py-0"
    >
      <div role="status" aria-live="polite" className="flex w-full flex-col items-center gap-2">
        {statusToast && (
          <ToastBanner message={statusToast} variant="status" onDismiss={onDismissStatus} />
        )}

        {undoToast && (
          <div
            onFocusCapture={onPauseUndo}
            onBlurCapture={handleUndoBlur}
            className="pointer-events-auto flex max-w-full items-center gap-3 rounded-2xl bg-[var(--ft-text-primary)] px-4 py-3 text-xs font-semibold text-[var(--ft-bg-canvas)] shadow-xl"
          >
            <span className="min-w-0 flex-1 break-words">{undoToast.name} 기록이 삭제되었습니다.</span>
            <button
              type="button"
              onClick={onUndoDelete}
              className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-2.5 py-1 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90"
            >
              실행 취소
            </button>
            <button
              type="button"
              onClick={onDismissUndo}
              className="shrink-0 whitespace-nowrap rounded-lg border border-current/25 px-2 py-1 text-xs font-medium text-current hover:opacity-80"
            >
              닫기
            </button>
          </div>
        )}
      </div>

      <div role="alert" aria-live="assertive" className="flex w-full flex-col items-center gap-2">
        {alertToast && (
          <ToastBanner message={alertToast} variant="alert" onDismiss={onDismissAlert} />
        )}
      </div>
    </div>
  )
}
