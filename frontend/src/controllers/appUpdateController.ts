import { appMetadata } from 'virtual:app-metadata'
import type { AppMetadata, VersionManifest } from '../utils/appMetadata'

export type AppUpdateStatus = 'idle' | 'checking' | 'up-to-date' | 'update-available' | 'error'

export type UpdateCheckTrigger = 'resume' | 'sse-reconnect' | 'manual'

export interface AppUpdateSnapshot {
  status: AppUpdateStatus
  currentVersion: string
  currentBuildId: string
  availableManifest: VersionManifest | null
  updateAvailable: boolean
  bannerVisible: boolean
  bannerMessage: string | null
}

export interface AppUpdateController {
  getSnapshot(): AppUpdateSnapshot
  subscribe(listener: () => void): () => void
  connect(): () => void
  handleSseReconnect(): void
  checkForUpdate(): Promise<void>
  applyUpdate(): void
  dismissBanner(): void
  dispose(): void
}

export interface AppUpdateControllerOptions {
  currentMetadata?: Pick<AppMetadata, 'version' | 'buildId'>
  fetchManifest?: () => Promise<VersionManifest>
  isBusy?: () => boolean
  reload?: () => void
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
  now?: () => number
  cooldownMs?: number
}

const AUTO_RELOAD_GUARD_KEY = 'familytime:auto-reload-guard'
const DEFAULT_COOLDOWN_MS = 60_000

/**
 * Returns true when the member is actively editing a form control or viewing an open modal/dialog.
 * Server-persisted Active Timers do not block automatic updates.
 */
export function isDefaultUserBusy(): boolean {
  if (typeof document === 'undefined') return false
  if (document.querySelector('dialog[open], [role="dialog"]') !== null) {
    return true
  }
  const active = document.activeElement
  if (!active) return false
  const tagName = active.tagName
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true
  }
  if (active instanceof HTMLElement && active.isContentEditable) {
    return true
  }
  if (
    typeof active.getAttribute === 'function' &&
    active.getAttribute('contenteditable') !== null &&
    active.getAttribute('contenteditable') !== 'false'
  ) {
    return true
  }
  return false
}

async function fetchVersionManifest(): Promise<VersionManifest> {
  const res = await fetch('/version.json', { cache: 'no-store' })
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`)
  }
  const data = (await res.json()) as Partial<VersionManifest>
  if (
    !data ||
    typeof data.version !== 'string' ||
    !data.version.trim() ||
    typeof data.buildId !== 'string' ||
    !data.buildId.trim()
  ) {
    throw new Error('Invalid version manifest')
  }
  return { version: data.version.trim(), buildId: data.buildId.trim() }
}

export function formatUpdateAvailableMessage(
  currentVersion: string,
  manifest: VersionManifest,
): string {
  return manifest.version !== currentVersion
    ? `새 버전(v${manifest.version})이 준비되었습니다.`
    : '최신 빌드가 준비되었습니다.'
}

function getDefaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

function hasReloadCooldown(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  buildId: string,
  nowMs: number,
  cooldownMs: number,
): boolean {
  if (!storage) return false
  try {
    const raw = storage.getItem(AUTO_RELOAD_GUARD_KEY)
    if (!raw) return false
    const parsed = JSON.parse(raw) as { buildId?: unknown; timestamp?: unknown }
    return (
      parsed.buildId === buildId &&
      typeof parsed.timestamp === 'number' &&
      nowMs - parsed.timestamp < cooldownMs
    )
  } catch {
    return false
  }
}

function recordReloadAttempt(
  storage: Pick<Storage, 'getItem' | 'setItem'> | null,
  buildId: string,
  nowMs: number,
): void {
  if (!storage) return
  try {
    storage.setItem(AUTO_RELOAD_GUARD_KEY, JSON.stringify({ buildId, timestamp: nowMs }))
  } catch {
    // Ignore storage errors (e.g., private browsing quota)
  }
}

/**
 * Coordinates PWA update detection on app resume and SSE reconnect,
 * safe automatic reload when idle, and manual banner fallback.
 */
export function createAppUpdateController(
  options: AppUpdateControllerOptions = {},
): AppUpdateController {
  const current = options.currentMetadata ?? appMetadata
  const fetchManifest = options.fetchManifest ?? fetchVersionManifest
  const isBusy = options.isBusy ?? isDefaultUserBusy
  const reload = options.reload ?? (() => window.location.reload())
  const storage = options.storage !== undefined ? options.storage : getDefaultStorage()
  const now = options.now ?? (() => Date.now())
  const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS

  let snapshot: AppUpdateSnapshot = {
    status: 'idle',
    currentVersion: current.version,
    currentBuildId: current.buildId,
    availableManifest: null,
    updateAvailable: false,
    bannerVisible: false,
    bannerMessage: null,
  }

  const listeners = new Set<() => void>()
  let inFlightCheck: Promise<void> | null = null
  let manualCheckRequested = false
  let disposed = false

  const notify = () => {
    for (const listener of Array.from(listeners)) {
      listener()
    }
  }

  const updateSnapshot = (patch: Partial<AppUpdateSnapshot>) => {
    snapshot = { ...snapshot, ...patch }
    notify()
  }

  const runCheck = (trigger: UpdateCheckTrigger): Promise<void> => {
    if (disposed) return Promise.resolve()
    if (trigger === 'manual') {
      manualCheckRequested = true
      if (snapshot.status !== 'checking') {
        updateSnapshot({ status: 'checking' })
      }
    }
    if (inFlightCheck) return inFlightCheck

    inFlightCheck = (async () => {
      try {
        const manifest = await fetchManifest()
        if (disposed) return

        const isNewDeployment =
          manifest.buildId !== current.buildId || manifest.version !== current.version

        if (!isNewDeployment) {
          updateSnapshot({
            status: 'up-to-date',
            availableManifest: null,
            updateAvailable: false,
            bannerVisible: false,
            bannerMessage: null,
          })
          return
        }

        const bannerMessage = formatUpdateAvailableMessage(current.version, manifest)
        const shouldAutoReload =
          trigger === 'resume' &&
          !manualCheckRequested &&
          !isBusy() &&
          !hasReloadCooldown(storage, manifest.buildId, now(), cooldownMs)

        if (shouldAutoReload) {
          recordReloadAttempt(storage, manifest.buildId, now())
          reload()
          return
        }

        updateSnapshot({
          status: 'update-available',
          availableManifest: manifest,
          updateAvailable: true,
          bannerVisible: true,
          bannerMessage,
        })
      } catch {
        // Automatic update checks fail silently; manual checks surface an error state.
        if (!disposed && manualCheckRequested) {
          updateSnapshot({ status: 'error' })
        }
      } finally {
        inFlightCheck = null
        manualCheckRequested = false
      }
    })()

    return inFlightCheck
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    connect() {
      const handleVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          void runCheck('resume')
        }
      }
      const handlePageShow = () => {
        void runCheck('resume')
      }
      const handleOnline = () => {
        void runCheck('resume')
      }

      document.addEventListener('visibilitychange', handleVisibilityChange)
      window.addEventListener('pageshow', handlePageShow)
      window.addEventListener('online', handleOnline)

      return () => {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
        window.removeEventListener('pageshow', handlePageShow)
        window.removeEventListener('online', handleOnline)
      }
    },

    handleSseReconnect() {
      void runCheck('sse-reconnect')
    },

    checkForUpdate() {
      return runCheck('manual')
    },

    applyUpdate() {
      reload()
    },

    dismissBanner() {
      if (snapshot.bannerVisible) {
        updateSnapshot({ bannerVisible: false })
      }
    },

    dispose() {
      disposed = true
      listeners.clear()
    },
  }
}
