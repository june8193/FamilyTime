import { getOpenModalCount, subscribeOpenModals } from './openModalRegistry'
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

const TOAST_FIELD_BY_KEY = {
  status: 'statusToast',
  alert: 'alertToast',
  undo: 'undoToast',
} as const

type ToastKey = keyof typeof TOAST_FIELD_BY_KEY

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
  let pending: ToastSnapshot = {
    statusToast: null,
    alertToast: null,
    undoToast: null,
  }

  const listeners = new Set<() => void>()
  const timers: Record<ToastKey, ReturnType<typeof setTimeout> | null> = {
    status: null,
    alert: null,
    undo: null,
  }

  const appendNbspIfRepeated = (current: string | null, message: string) =>
    current === message ? `${message}\u00A0` : message

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      listener()
    }
  }

  const updateSnapshot = (patch: Partial<ToastSnapshot>) => {
    snapshot = { ...snapshot, ...patch }
    notify()
  }

  const clearTimer = (key: ToastKey) => {
    if (timers[key] !== null) {
      clearTimeout(timers[key])
      timers[key] = null
    }
  }

  const scheduleTimer = (key: ToastKey, delayMs: number, onExpire: () => void) => {
    clearTimer(key)
    timers[key] = setTimeout(() => {
      timers[key] = null
      onExpire()
    }, delayMs)
  }

  const scheduleDismiss = (key: ToastKey) => {
    const field = TOAST_FIELD_BY_KEY[key]
    const durationMs = key === 'undo' ? undoDurationMs : toastDurationMs
    scheduleTimer(key, durationMs, () => {
      updateSnapshot({ [field]: null })
    })
  }

  const flushPending = () => {
    if (getOpenModalCount() > 0) return

    const patch: Partial<ToastSnapshot> = {}
    const flushed: ToastKey[] = []

    if (pending.statusToast !== null) {
      patch.statusToast = appendNbspIfRepeated(snapshot.statusToast, pending.statusToast)
      pending.statusToast = null
      flushed.push('status')
    }
    if (pending.alertToast !== null) {
      patch.alertToast = appendNbspIfRepeated(snapshot.alertToast, pending.alertToast)
      pending.alertToast = null
      flushed.push('alert')
    }
    if (pending.undoToast !== null) {
      patch.undoToast = pending.undoToast
      pending.undoToast = null
      flushed.push('undo')
    }

    if (flushed.length === 0) return

    updateSnapshot(patch)
    for (const key of flushed) {
      scheduleDismiss(key)
    }
  }

  const unsubscribeOpenModals = subscribeOpenModals(() => {
    if (getOpenModalCount() === 0) {
      flushPending()
    }
  })

  const dismissToast = (key: ToastKey) => {
    const field = TOAST_FIELD_BY_KEY[key]
    pending[field] = null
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
      const key: ToastKey = variant === 'alert' ? 'alert' : 'status'
      const field = TOAST_FIELD_BY_KEY[key]
      if (getOpenModalCount() > 0) {
        pending[field] = message
        return
      }
      updateSnapshot({ [field]: appendNbspIfRepeated(snapshot[field], message) })
      scheduleDismiss(key)
    },

    showUndoToast(item) {
      if (getOpenModalCount() > 0) {
        pending.undoToast = item
        return
      }
      updateSnapshot({ undoToast: item })
      scheduleDismiss('undo')
    },

    dismissStatusToast() {
      dismissToast('status')
    },

    dismissAlertToast() {
      dismissToast('alert')
    },

    dismissUndoToast() {
      dismissToast('undo')
    },

    pauseUndoTimer() {
      clearTimer('undo')
    },

    resumeUndoTimer() {
      if (!snapshot.undoToast || timers.undo !== null) return
      scheduleDismiss('undo')
    },

    dispose() {
      unsubscribeOpenModals()
      clearTimer('status')
      clearTimer('alert')
      clearTimer('undo')
      pending = { statusToast: null, alertToast: null, undoToast: null }
      listeners.clear()
    },
  }
}
