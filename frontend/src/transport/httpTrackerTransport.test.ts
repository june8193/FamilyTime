import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHttpTrackerTransport } from './httpTrackerTransport'
import { TransportError } from './trackerTransport'

describe('HttpTrackerTransport', () => {
  const originalFetch = globalThis.fetch
  const originalEventSource = globalThis.EventSource

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    globalThis.EventSource = originalEventSource
  })

  it('sends credentials include on domain queries and returns parsed JSON', async () => {
    const trackerSummaries = [
      { id: 1, category: 'babycare', name: '장현 육아', birth_date: null, my_role: 'Owner' },
    ]
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(trackerSummaries), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    globalThis.fetch = mockFetch as unknown as typeof fetch

    const transport = createHttpTrackerTransport()
    const trackers = await transport.listTrackers()

    expect(trackers).toEqual(trackerSummaries)
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/trackers',
      expect.objectContaining({ credentials: 'include' }),
    )
  })

  it('propagates TransportError with parsed detail instead of returning empty array on !res.ok', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: '공지 목록 접근 권한이 없습니다.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    globalThis.fetch = mockFetch as unknown as typeof fetch

    const transport = createHttpTrackerTransport()

    await expect(transport.listNotices(7)).rejects.toMatchObject({
      name: 'TransportError',
      status: 403,
      message: '공지 목록 접근 권한이 없습니다.',
    })
  })

  it('propagates 409 conflict detail on restoreEntry and startTimer', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: '이미 진행 중인 타이머가 있습니다.' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    globalThis.fetch = mockFetch as unknown as typeof fetch

    const transport = createHttpTrackerTransport()

    let caught: unknown
    try {
      await transport.restoreEntry(3, 99)
    } catch (err) {
      caught = err
    }

    expect(caught).toBeInstanceOf(TransportError)
    expect((caught as TransportError).status).toBe(409)
    expect((caught as TransportError).message).toBe('이미 진행 중인 타이머가 있습니다.')
  })

  it('propagates network error as TransportError', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down')) as unknown as typeof fetch

    const transport = createHttpTrackerTransport()
    await expect(transport.listEntries(1)).rejects.toThrow(TransportError)
  })

  it('subscribes to tracker SSE events and closes EventSource on unsubscribe', () => {
    const listeners = new Map<string, Set<() => void>>()
    const closeSpy = vi.fn()
    class FakeEventSource {
      url: string
      constructor(url: string) {
        this.url = url
      }
      addEventListener(type: string, cb: EventListenerOrEventListenerObject) {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add(cb as () => void)
      }
      close() {
        closeSpy()
      }
    }

    globalThis.EventSource = FakeEventSource as unknown as typeof EventSource

    const transport = createHttpTrackerTransport()
    const received: string[] = []
    const unsubscribe = transport.subscribeTrackerEvents(12, (event) => {
      received.push(event)
    })

    for (const cb of listeners.get('tracker_updated') ?? []) cb()
    for (const cb of listeners.get('routine_rules_updated') ?? []) cb()
    for (const cb of listeners.get('notices_updated') ?? []) cb()

    expect(received).toEqual(['tracker_updated', 'routine_rules_updated', 'notices_updated'])

    unsubscribe()
    expect(closeSpy).toHaveBeenCalledTimes(1)
  })

  it('invokes onReconnect only on the second and subsequent EventSource open events', () => {
    const listeners = new Map<string, Set<() => void>>()
    const removeListenerSpy = vi.fn((type: string, cb: EventListenerOrEventListenerObject) => {
      listeners.get(type)?.delete(cb as () => void)
    })
    class FakeEventSource {
      url: string
      constructor(url: string) {
        this.url = url
      }
      addEventListener(type: string, cb: EventListenerOrEventListenerObject) {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add(cb as () => void)
      }
      removeEventListener = removeListenerSpy
      close() {}
    }

    globalThis.EventSource = FakeEventSource as unknown as typeof EventSource

    const onReconnect = vi.fn()
    const transport = createHttpTrackerTransport()
    const unsubscribe = transport.subscribeTrackerEvents(12, () => {}, { onReconnect })

    const fireOpen = () => {
      for (const cb of listeners.get('open') ?? []) cb()
    }

    fireOpen()
    expect(onReconnect).not.toHaveBeenCalled()

    fireOpen()
    expect(onReconnect).toHaveBeenCalledTimes(1)

    fireOpen()
    expect(onReconnect).toHaveBeenCalledTimes(2)

    unsubscribe()
    expect(removeListenerSpy).toHaveBeenCalledWith('open', expect.any(Function))
  })

  it('generates a unique clientId per instance and sends X-Client-Id header on mutation requests', async () => {
    const mockFetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ id: 1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    globalThis.fetch = mockFetch as unknown as typeof fetch

    const transportA = createHttpTrackerTransport()
    const transportB = createHttpTrackerTransport()
    expect(transportA.clientId).toBeTruthy()
    expect(transportB.clientId).toBeTruthy()
    expect(transportA.clientId).not.toBe(transportB.clientId)

    await transportA.createEntry(1, {
      activity_type_id: 2,
      started_at: '2026-12-18T10:00:00Z',
      ended_at: null,
      memo: null,
      details: {},
    })
    await transportA.deleteEntry(1, 10)
    await transportA.restoreEntry(1, 10)
    await transportA.startTimer(1, {
      activity_type_id: 1,
      started_at: '2026-12-18T10:00:00Z',
      memo: null,
      details: {},
    })
    await transportA.stopTimer(1, 11)
    await transportA.updateTimer(1, 11, { memo: 'ok' })
    await transportA.cancelTimer(1, 11)

    expect(mockFetch).toHaveBeenCalledTimes(7)
    for (const call of mockFetch.mock.calls) {
      const init = call[1] as RequestInit
      const headers = init.headers as Record<string, string>
      expect(headers['X-Client-Id']).toBe(transportA.clientId)
    }
  })

  it('passes parsed SSE event payload (origin_client_id, reason, entry_id) to onEvent', () => {
    const listeners = new Map<string, Set<(e: Event) => void>>()
    class FakeEventSource {
      constructor(_url: string) {}
      addEventListener(type: string, cb: EventListenerOrEventListenerObject) {
        if (!listeners.has(type)) listeners.set(type, new Set())
        listeners.get(type)!.add(cb as (e: Event) => void)
      }
      close() {}
    }

    globalThis.EventSource = FakeEventSource as unknown as typeof EventSource

    const transport = createHttpTrackerTransport()
    const received: Array<{ event: string; payload: unknown }> = []
    const unsubscribe = transport.subscribeTrackerEvents(12, (event, payload) => {
      received.push({ event, payload })
    })

    for (const cb of listeners.get('tracker_updated') ?? []) {
      cb(
        new MessageEvent('tracker_updated', {
          data: JSON.stringify({
            tracker_id: 12,
            reason: 'entry_created',
            entry_id: 42,
            origin_client_id: 'other-tab',
          }),
        }),
      )
      cb(new MessageEvent('tracker_updated', { data: 'not-json' }))
    }

    expect(received).toEqual([
      {
        event: 'tracker_updated',
        payload: {
          tracker_id: 12,
          reason: 'entry_created',
          entry_id: 42,
          origin_client_id: 'other-tab',
        },
      },
      {
        event: 'tracker_updated',
        payload: undefined,
      },
    ])

    unsubscribe()
  })

  it('passes limit and cursor query params to listEntries and returns EntryPageResponse', async () => {
    const pagePayload = {
      items: [],
      next_cursor: 'cursor-2',
      has_more: true,
    }
    const mockFetch = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify(pagePayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    )
    globalThis.fetch = mockFetch as unknown as typeof fetch

    const transport = createHttpTrackerTransport()
    const first = await transport.listEntries(7)
    expect(first).toEqual(pagePayload)
    expect(mockFetch).toHaveBeenLastCalledWith(
      '/api/trackers/7/entries',
      expect.objectContaining({ credentials: 'include' }),
    )

    await transport.listEntries(7, { limit: 25, cursor: 'cursor-1' })
    expect(mockFetch).toHaveBeenLastCalledWith(
      '/api/trackers/7/entries?limit=25&cursor=cursor-1',
      expect.objectContaining({ credentials: 'include' }),
    )
  })

  it('sends PATCH /api/trackers/:id/elapsed-summary-settings with elapsed_summary_keys payload', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 200 }))
    globalThis.fetch = fetchSpy as unknown as typeof fetch

    const transport = createHttpTrackerTransport()
    await transport.updateElapsedSummarySettings(12, {
      elapsed_summary_keys: ['__meal__', 'sleep'],
    })

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/trackers/12/elapsed-summary-settings',
      expect.objectContaining({
        method: 'PATCH',
        credentials: 'include',
        body: JSON.stringify({ elapsed_summary_keys: ['__meal__', 'sleep'] }),
      }),
    )
  })
})
