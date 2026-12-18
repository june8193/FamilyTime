import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import * as appMetadataModule from './utils/appMetadata'

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  })
}

function dispatchUnhandledRejection(reason: unknown): void {
  const rejectionEvent = new Event('unhandledrejection') as Event & { reason: unknown }
  Object.defineProperty(rejectionEvent, 'reason', { value: reason })
  window.dispatchEvent(rejectionEvent)
}

interface MockAppFetchOptions {
  onMe?: () => Response | Promise<Response>
  onDevPersonas?: () => Response | Promise<Response>
  onClientError?: (body: Record<string, unknown>, init?: RequestInit) => Response | Promise<Response>
}

function mockAppFetch(options: MockAppFetchOptions = {}) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    if (url === '/api/me') {
      return options.onMe ? options.onMe() : jsonResponse({ detail: 'Not authenticated' }, 401)
    }
    if (url === '/auth/dev/personas') {
      return options.onDevPersonas ? options.onDevPersonas() : jsonResponse({ detail: 'Not Found' }, 404)
    }
    if (url === '/api/client-errors' && init?.method === 'POST' && options.onClientError) {
      const parsed = JSON.parse(String(init.body)) as Record<string, unknown>
      return options.onClientError(parsed, init)
    }
    return jsonResponse({}, 404)
  })
}

describe('PWA ErrorBoundary, global error collection, and offline queue', () => {
  const originalLocationDescriptor = Object.getOwnPropertyDescriptor(window, 'location')
  const originalSendBeaconDescriptor = Object.getOwnPropertyDescriptor(navigator, 'sendBeacon')

  beforeEach(() => {
    localStorage.clear()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    localStorage.clear()
    if (originalLocationDescriptor) {
      Object.defineProperty(window, 'location', originalLocationDescriptor)
    }
    if (originalSendBeaconDescriptor) {
      Object.defineProperty(navigator, 'sendBeacon', originalSendBeaconDescriptor)
    } else {
      delete (navigator as unknown as Record<string, unknown>).sendBeacon
    }
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('catches fatal render errors in ErrorBoundary, renders recovery screen with error_id and reload button, and reports to /api/client-errors', async () => {
    const reportedPayloads: Array<{ body: Record<string, unknown>; keepalive?: boolean }> = []

    mockAppFetch({
      onClientError: (body, init) => {
        reportedPayloads.push({ body, keepalive: init?.keepalive })
        return jsonResponse({ status: 'accepted', error_id: 'err-server' }, 202)
      },
    })

    vi.spyOn(appMetadataModule, 'formatAppVersionLabel').mockImplementation(() => {
      throw new Error('Fatal render boom')
    })

    render(<App />)

    expect(await screen.findByRole('heading', { name: /문제가 발생했습니다|오류가 발생했습니다/ })).toBeInTheDocument()
    const reloadBtn = screen.getByRole('button', { name: /새로고침/ })
    expect(reloadBtn).toBeInTheDocument()

    await waitFor(() => {
      expect(reportedPayloads).toHaveLength(1)
    })

    const [{ body, keepalive }] = reportedPayloads
    expect(keepalive).toBe(true)
    expect(typeof body.error_id).toBe('string')
    expect((body.error_id as string).length).toBeGreaterThan(0)
    expect(body.message).toBe('Fatal render boom')
    expect(body.error_type).toBe('Error')
    expect(typeof body.traceback).toBe('string')
    expect(screen.getByText(new RegExp(String(body.error_id)))).toBeInTheDocument()

    const reloadSpy = vi.fn()
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, reload: reloadSpy },
    })
    await userEvent.click(reloadBtn)
    expect(reloadSpy).toHaveBeenCalledTimes(1)
  })

  it('collects window error and unhandledrejection events and throttles duplicate errors', async () => {
    const reportedPayloads: Array<Record<string, unknown>> = []

    mockAppFetch({
      onClientError: (body) => {
        reportedPayloads.push(body)
        return jsonResponse({ status: 'accepted', error_id: 'err-server' }, 202)
      },
    })

    render(<App />)
    await screen.findByRole('link', { name: 'Google로 로그인' })

    const err = new Error('Uncaught boom')
    window.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught boom', error: err }))
    window.dispatchEvent(new ErrorEvent('error', { message: 'Uncaught boom', error: err }))
    dispatchUnhandledRejection(new TypeError('Async rejection boom'))

    await waitFor(() => {
      expect(reportedPayloads).toHaveLength(2)
    })

    expect(reportedPayloads[0]).toMatchObject({
      message: 'Uncaught boom',
      error_type: 'Error',
    })
    expect(reportedPayloads[1]).toMatchObject({
      message: 'Async rejection boom',
      error_type: 'TypeError',
    })
  })

  it('captures API 5xx responses with X-Request-ID and network failures without infinite recursion on /api/client-errors', async () => {
    const reportedPayloads: Array<Record<string, unknown>> = []

    mockAppFetch({
      onMe: () =>
        jsonResponse({ detail: 'Internal Server Error' }, 500, { 'X-Request-ID': 'req-5xx-999' }),
      onDevPersonas: () => {
        throw new TypeError('Failed to fetch')
      },
      onClientError: (body) => {
        reportedPayloads.push(body)
        return jsonResponse({ detail: 'Log ingestion unavailable' }, 503)
      },
    })

    render(<App />)

    await waitFor(() => {
      expect(reportedPayloads).toHaveLength(2)
    })

    const api5xxReport = reportedPayloads.find((p) => p.request_id === 'req-5xx-999')
    expect(api5xxReport).toBeDefined()
    expect(api5xxReport).toMatchObject({
      error_type: 'ApiError',
      request_id: 'req-5xx-999',
    })
    expect(String(api5xxReport?.message)).toContain('500')

    const networkReport = reportedPayloads.find((p) => p.error_type === 'NetworkError')
    expect(networkReport).toBeDefined()
    expect(String(networkReport?.message)).toContain('Failed to fetch')

    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(reportedPayloads).toHaveLength(2)
  })

  it('queues up to 20 errors FIFO in localStorage when offline and flushes on online event', async () => {
    const reportedPayloads: Array<Record<string, unknown>> = []
    let isOnline = false
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => isOnline)

    mockAppFetch({
      onClientError: (body) => {
        reportedPayloads.push(body)
        return jsonResponse({ status: 'accepted', error_id: 'err-ok' }, 202)
      },
    })

    render(<App />)
    await screen.findByRole('link', { name: 'Google로 로그인' })

    for (let i = 1; i <= 25; i += 1) {
      dispatchUnhandledRejection(new Error(`Offline error ${i}`))
    }

    expect(reportedPayloads).toHaveLength(0)

    isOnline = true
    window.dispatchEvent(new Event('online'))

    await waitFor(() => {
      expect(reportedPayloads).toHaveLength(20)
    })

    expect(reportedPayloads[0].message).toBe('Offline error 6')
    expect(reportedPayloads[19].message).toBe('Offline error 25')

    const remainingKeys = Object.keys(localStorage).filter((k) => k.includes('error'))
    for (const key of remainingKeys) {
      expect(JSON.parse(localStorage.getItem(key) ?? '[]')).toHaveLength(0)
    }
  })

  it('queues failed /api/client-errors reports and flushes them on app re-entry', async () => {
    const reportedPayloads: Array<Record<string, unknown>> = []
    let shouldFailIngestion = true

    mockAppFetch({
      onClientError: (body) => {
        if (shouldFailIngestion) {
          return jsonResponse({ detail: 'Temporary outage' }, 503)
        }
        reportedPayloads.push(body)
        return jsonResponse({ status: 'accepted', error_id: 'err-ok' }, 202)
      },
    })

    const { unmount } = render(<App />)
    await screen.findByRole('link', { name: 'Google로 로그인' })

    dispatchUnhandledRejection(new Error('Persisted failure'))

    await waitFor(() => {
      const hasStored = Object.keys(localStorage).some((k) =>
        (localStorage.getItem(k) ?? '').includes('Persisted failure'),
      )
      expect(hasStored).toBe(true)
    })
    unmount()

    shouldFailIngestion = false
    render(<App />)

    await waitFor(() => {
      expect(reportedPayloads).toHaveLength(1)
    })
    expect(reportedPayloads[0].message).toBe('Persisted failure')
  })

  it('uses navigator.sendBeacon on pagehide when supported to flush queued errors and includes client_meta', async () => {
    let isOnline = false
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => isOnline)

    const sendBeaconMock = vi.fn().mockReturnValue(true)
    Object.defineProperty(navigator, 'sendBeacon', {
      configurable: true,
      value: sendBeaconMock,
    })

    mockAppFetch()

    render(<App />)
    await screen.findByRole('link', { name: 'Google로 로그인' })

    dispatchUnhandledRejection(new Error('Unload queued error'))

    isOnline = true
    window.dispatchEvent(new Event('pagehide'))

    expect(sendBeaconMock).toHaveBeenCalledTimes(1)
    const [endpoint, blob] = sendBeaconMock.mock.calls[0] as [string, Blob]
    expect(endpoint).toBe('/api/client-errors')
    const sentPayload = JSON.parse(await blob.text()) as {
      message: string
      client_meta: { app_version?: string; is_standalone_pwa?: boolean; url?: string }
    }
    expect(sentPayload.message).toBe('Unload queued error')
    expect(sentPayload.client_meta.app_version).toBeTruthy()
    expect(typeof sentPayload.client_meta.is_standalone_pwa).toBe('boolean')
  })
})
