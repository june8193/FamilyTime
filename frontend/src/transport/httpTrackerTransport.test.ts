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
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: 1, name: '장현', birth_date: null, trackers: [] }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    globalThis.fetch = mockFetch as unknown as typeof fetch

    const transport = createHttpTrackerTransport()
    const subjects = await transport.listSubjects()

    expect(subjects).toEqual([{ id: 1, name: '장현', birth_date: null, trackers: [] }])
    expect(mockFetch).toHaveBeenCalledWith(
      '/api/subjects',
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
})
