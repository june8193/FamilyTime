import { appMetadata } from 'virtual:app-metadata'

export interface ClientErrorMeta {
  url?: string
  app_version?: string
  platform?: string
  is_standalone_pwa?: boolean
  online?: boolean
}

export interface ClientErrorPayload {
  error_id: string
  message: string
  error_type?: string
  traceback?: string
  request_id?: string
  client_meta?: ClientErrorMeta
}

const CLIENT_ERROR_ENDPOINT = '/api/client-errors'
const QUEUE_STORAGE_KEY = 'familytime_client_error_queue'
const MAX_QUEUED_ERRORS = 20
const THROTTLE_WINDOW_MS = 60_000

const recentErrorTimestamps = new Map<string, number>()
let activeRawFetch: typeof fetch | null = null
let isFlushingQueue = false

function extractFetchUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.toString()
  return input.url
}

function isClientErrorEndpoint(url: string): boolean {
  if (url === CLIENT_ERROR_ENDPOINT || url.startsWith(`${CLIENT_ERROR_ENDPOINT}?`)) {
    return true
  }
  try {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost'
    return new URL(url, origin).pathname === CLIENT_ERROR_ENDPOINT
  } catch {
    return url.includes(CLIENT_ERROR_ENDPOINT)
  }
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

function extractErrorDetails(reason: unknown, fallbackMessage: string): {
  message: string
  errorType: string
  traceback?: string
} {
  if (reason instanceof Error) {
    return {
      message: reason.message || fallbackMessage,
      errorType: reason.name || 'Error',
      traceback: reason.stack || undefined,
    }
  }
  if (typeof reason === 'string' && reason.trim()) {
    return {
      message: reason,
      errorType: 'Error',
    }
  }
  return {
    message: fallbackMessage,
    errorType: 'Error',
  }
}

function shouldThrottleError(errorType: string | undefined, message: string): boolean {
  const now = Date.now()
  const key = `${errorType ?? 'Error'}:${message}`
  const lastSeen = recentErrorTimestamps.get(key)
  if (lastSeen !== undefined && now - lastSeen < THROTTLE_WINDOW_MS) {
    return true
  }
  recentErrorTimestamps.set(key, now)
  if (recentErrorTimestamps.size > 100) {
    for (const [entryKey, ts] of recentErrorTimestamps) {
      if (now - ts >= THROTTLE_WINDOW_MS) {
        recentErrorTimestamps.delete(entryKey)
      }
    }
  }
  return false
}

export function createShortErrorId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `err-${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`
  }
  return `err-${Math.random().toString(16).slice(2, 10)}`
}

function detectStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  if (nav.standalone === true) return true
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia('(display-mode: standalone)').matches
  }
  return false
}

export function collectClientMeta(): ClientErrorMeta {
  const url =
    typeof window !== 'undefined'
      ? `${window.location.pathname}${window.location.search}`
      : undefined
  const platform = typeof navigator !== 'undefined' ? navigator.platform || undefined : undefined
  const online = typeof navigator !== 'undefined' ? navigator.onLine : undefined

  return {
    url,
    app_version: appMetadata.version,
    platform,
    is_standalone_pwa: detectStandalonePwa(),
    online,
  }
}

function readQueuedErrors(): ClientErrorPayload[] {
  if (typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(QUEUE_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is ClientErrorPayload =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as ClientErrorPayload).message === 'string',
    )
  } catch {
    return []
  }
}

function writeQueuedErrors(items: ClientErrorPayload[]): void {
  if (typeof localStorage === 'undefined') return
  try {
    if (items.length === 0) {
      localStorage.removeItem(QUEUE_STORAGE_KEY)
      return
    }
    localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify(items.slice(-MAX_QUEUED_ERRORS)))
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

function enqueueError(payload: ClientErrorPayload): void {
  const current = readQueuedErrors()
  current.push(payload)
  writeQueuedErrors(current.slice(-MAX_QUEUED_ERRORS))
}

type SendResult = 'sent' | 'retryable_failure' | 'permanent_failure'

async function sendPayload(payload: ClientErrorPayload): Promise<SendResult> {
  const sendFetch = activeRawFetch ?? (typeof fetch === 'function' ? fetch : null)
  if (!sendFetch) return 'retryable_failure'

  try {
    const res = await sendFetch(CLIENT_ERROR_ENDPOINT, {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (res.ok) return 'sent'
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
      return 'permanent_failure'
    }
    return 'retryable_failure'
  } catch {
    return 'retryable_failure'
  }
}

export async function flushErrorQueue(): Promise<void> {
  if (isFlushingQueue) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return

  const queue = readQueuedErrors()
  if (queue.length === 0) return

  isFlushingQueue = true
  try {
    const remaining = [...queue]
    while (remaining.length > 0) {
      const next = remaining[0]
      const result = await sendPayload(next)
      if (result === 'retryable_failure') {
        break
      }
      remaining.shift()
      writeQueuedErrors(remaining)
    }
  } finally {
    isFlushingQueue = false
  }
}

function flushErrorQueueOnPageHide(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return

  const queue = readQueuedErrors()
  if (queue.length === 0) return

  if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    const remaining: ClientErrorPayload[] = []
    for (const item of queue) {
      const blob = new Blob([JSON.stringify(item)], { type: 'application/json' })
      const accepted = navigator.sendBeacon(CLIENT_ERROR_ENDPOINT, blob)
      if (!accepted) {
        remaining.push(item)
      }
    }
    writeQueuedErrors(remaining)
    return
  }

  void flushErrorQueue()
}

export function reportClientError(
  input: Omit<ClientErrorPayload, 'error_id' | 'client_meta'> & {
    error_id?: string
    client_meta?: ClientErrorMeta
  },
): string {
  const errorId = input.error_id ?? createShortErrorId()
  const message = input.message.trim() || 'Unknown client error'
  if (shouldThrottleError(input.error_type, message)) {
    return errorId
  }
  const payload: ClientErrorPayload = {
    error_id: errorId,
    message,
    error_type: input.error_type,
    traceback: input.traceback,
    request_id: input.request_id,
    client_meta: input.client_meta ?? collectClientMeta(),
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    enqueueError(payload)
    return errorId
  }

  void sendPayload(payload).then((result) => {
    if (result === 'retryable_failure') {
      enqueueError(payload)
    }
  })

  return errorId
}

export function installClientErrorReporter(): () => void {
  if (typeof window === 'undefined') {
    return () => {}
  }

  const handleWindowError = (event: ErrorEvent): void => {
    const details = extractErrorDetails(
      event.error,
      event.message || 'Uncaught window error',
    )
    const locationTrace =
      !details.traceback && event.filename
        ? `${event.filename}:${event.lineno}:${event.colno}`
        : details.traceback

    reportClientError({
      message: details.message,
      error_type: details.errorType,
      traceback: locationTrace,
    })
  }

  const handleUnhandledRejection = (event: PromiseRejectionEvent): void => {
    const details = extractErrorDetails(
      event.reason,
      'Unhandled promise rejection',
    )
    reportClientError({
      message: details.message,
      error_type: details.errorType,
      traceback: details.traceback,
    })
  }

  const handleOnline = (): void => {
    void flushErrorQueue()
  }
  const handlePageHide = (): void => {
    flushErrorQueueOnPageHide()
  }

  window.addEventListener('error', handleWindowError)
  window.addEventListener('unhandledrejection', handleUnhandledRejection)
  window.addEventListener('online', handleOnline)
  window.addEventListener('pagehide', handlePageHide)

  const originalFetch = typeof globalThis.fetch === 'function' ? globalThis.fetch : null
  if (originalFetch) {
    activeRawFetch = originalFetch
    globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = extractFetchUrl(input)
      if (isClientErrorEndpoint(url)) {
        return originalFetch(input, init)
      }

      const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase()

      try {
        const response = await originalFetch(input, init)
        if (response.status >= 500) {
          const requestId = response.headers.get('X-Request-ID') || undefined
          reportClientError({
            message: `HTTP ${response.status} on ${method} ${url}`,
            error_type: 'ApiError',
            request_id: requestId,
          })
        }
        return response
      } catch (error) {
        if (!isAbortError(error)) {
          const details = extractErrorDetails(error, `Network failure on ${url}`)
          reportClientError({
            message: `${method} ${url}: ${details.message}`,
            error_type: 'NetworkError',
            traceback: details.traceback,
          })
        }
        throw error
      }
    }
  }

  void flushErrorQueue()

  return () => {
    window.removeEventListener('error', handleWindowError)
    window.removeEventListener('unhandledrejection', handleUnhandledRejection)
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('pagehide', handlePageHide)
    if (originalFetch) {
      globalThis.fetch = originalFetch
    }
    activeRawFetch = null
    recentErrorTimestamps.clear()
  }
}
