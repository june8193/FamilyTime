import type { UndoToastItem } from '../components/ToastRegion'

export type ToastVariant = 'status' | 'alert'

export interface ToastSnapshot {
  statusToast: string | null
  alertToast: string | null
  undoToast: UndoToastItem | null
}

export interface ToastController {
  getSnapshot(): ToastSnapshot
  subscribe(listener: () => void): () => void
  showToast(message: string, variant?: ToastVariant): void
  showUndoToast(item: UndoToastItem): void
  dismissStatusToast(): void
  dismissAlertToast(): void
  dismissUndoToast(): void
  pauseUndoTimer(): void
  resumeUndoTimer(): void
  dispose(): void
}

const DEFAULT_TOAST_DURATION_MS = 4500
const DEFAULT_UNDO_DURATION_MS = 5000

/**
 * Standalone toast state and undo-timer controller decoupled from Tracker data synchronization.
 */
export function createToastController(options?: {
  toastDurationMs?: number
  undoDurationMs?: number
}): ToastController {
  const toastDurationMs = options?.toastDurationMs ?? DEFAULT_TOAST_DURATION_MS
  const undoDurationMs = options?.undoDurationMs ?? DEFAULT_UNDO_DURATION_MS

  let snapshot: ToastSnapshot = {
    statusToast: null,
    alertToast: null,
    undoToast: null,
  }

  const listeners = new Set<() => void>()
  const timers: Record<'status' | 'alert' | 'undo', ReturnType<typeof setTimeout> | null> = {
    status: null,
    alert: null,
    undo: null,
  }

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      listener()
    }
  }

  const updateSnapshot = (patch: Partial<ToastSnapshot>) => {
    snapshot = { ...snapshot, ...patch }
    notify()
  }

  const clearTimer = (key: keyof typeof timers) => {
    if (timers[key] !== null) {
      clearTimeout(timers[key])
      timers[key] = null
    }
  }

  const scheduleTimer = (key: keyof typeof timers, delayMs: number, onExpire: () => void) => {
    clearTimer(key)
    timers[key] = setTimeout(() => {
      timers[key] = null
      onExpire()
    }, delayMs)
  }

  const dismissToast = (key: keyof typeof timers, field: keyof ToastSnapshot) => {
    clearTimer(key)
    if (snapshot[field] !== null) {
      updateSnapshot({ [field]: null })
    }
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    showToast(message, variant = 'status') {
      const key = variant === 'alert' ? 'alert' : 'status'
      const field = variant === 'alert' ? 'alertToast' : 'statusToast'
      const nextMessage = snapshot[field] === message ? `${message}\u00A0` : message
      updateSnapshot({ [field]: nextMessage })
      scheduleTimer(key, toastDurationMs, () => {
        updateSnapshot({ [field]: null })
      })
    },

    showUndoToast(item) {
      updateSnapshot({ undoToast: item })
      scheduleTimer('undo', undoDurationMs, () => {
        updateSnapshot({ undoToast: null })
      })
    },

    dismissStatusToast() {
      dismissToast('status', 'statusToast')
    },

    dismissAlertToast() {
      dismissToast('alert', 'alertToast')
    },

    dismissUndoToast() {
      dismissToast('undo', 'undoToast')
    },

    pauseUndoTimer() {
      clearTimer('undo')
    },

    resumeUndoTimer() {
      if (!snapshot.undoToast || timers.undo !== null) return
      scheduleTimer('undo', undoDurationMs, () => {
        updateSnapshot({ undoToast: null })
      })
    },

    dispose() {
      clearTimer('status')
      clearTimer('alert')
      clearTimer('undo')
      listeners.clear()
    },
  }
}
