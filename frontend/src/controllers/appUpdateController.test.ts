import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppUpdateController, isDefaultUserBusy } from './appUpdateController'

function makeManifestResponse(version: string, buildId: string): Response {
  return new Response(JSON.stringify({ version, buildId }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('AppUpdateController', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    vi.restoreAllMocks()
    sessionStorage.clear()
    document.body.innerHTML = ''
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
  })

  it('fetches /version.json with cache no-store on visibilitychange and auto-reloads when not busy', async () => {
    const fetchMock = vi.fn().mockResolvedValue(makeManifestResponse('1.6.2', 'build-new'))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const reload = vi.fn()
    const controller = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-old' },
      reload,
      isBusy: () => false,
    })
    const disconnect = controller.connect()

    document.dispatchEvent(new Event('visibilitychange'))

    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1)
    })
    expect(fetchMock).toHaveBeenCalledWith('/version.json', { cache: 'no-store' })

    disconnect()
    controller.dispose()
  })

  it('deduplicates concurrent pageshow, online, and visibilitychange triggers into one in-flight request', async () => {
    let resolveFetch!: (res: Response) => void
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const reload = vi.fn()
    const controller = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
      isBusy: () => false,
    })
    const disconnect = controller.connect()

    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('pageshow'))
    window.dispatchEvent(new Event('online'))

    expect(fetchMock).toHaveBeenCalledTimes(1)

    resolveFetch(makeManifestResponse('1.6.1', 'build-1'))
    await vi.waitFor(() => {
      expect(controller.getSnapshot().status).toBe('up-to-date')
    })
    expect(reload).not.toHaveBeenCalled()

    disconnect()
    controller.dispose()
  })

  it('detects hotfix redeployment when version is identical but buildId changed and formats build banner message', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      makeManifestResponse('1.6.1', 'build-hotfix'),
    ) as unknown as typeof fetch

    const reload = vi.fn()
    const controller = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
      isBusy: () => true,
    })
    const disconnect = controller.connect()

    window.dispatchEvent(new Event('online'))

    await vi.waitFor(() => {
      expect(controller.getSnapshot().updateAvailable).toBe(true)
    })

    expect(reload).not.toHaveBeenCalled()
    expect(controller.getSnapshot().bannerVisible).toBe(true)
    expect(controller.getSnapshot().bannerMessage).toBe('최신 빌드가 준비되었습니다.')

    disconnect()
    controller.dispose()
  })

  it('formats new-version banner message when semantic version changed and keeps updateAvailable after dismiss', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      makeManifestResponse('1.7.0', 'build-2'),
    ) as unknown as typeof fetch

    const reload = vi.fn()
    const controller = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
    })

    controller.handleSseReconnect()

    await vi.waitFor(() => {
      expect(controller.getSnapshot().bannerVisible).toBe(true)
    })

    expect(reload).not.toHaveBeenCalled()
    expect(controller.getSnapshot().bannerMessage).toBe('새 버전(v1.7.0)이 준비되었습니다.')

    controller.dismissBanner()
    expect(controller.getSnapshot().bannerVisible).toBe(false)
    expect(controller.getSnapshot().updateAvailable).toBe(true)

    controller.dispose()
  })

  it('guards against infinite reload loops via sessionStorage cooldown and falls back to banner', async () => {
    globalThis.fetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(makeManifestResponse('1.6.2', 'build-stuck'))) as unknown as typeof fetch

    let currentTime = 1_000_000
    const reload = vi.fn()
    const controller1 = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-old' },
      reload,
      isBusy: () => false,
      now: () => currentTime,
      cooldownMs: 60_000,
    })
    const disconnect1 = controller1.connect()
    window.dispatchEvent(new Event('pageshow'))

    await vi.waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1)
    })
    disconnect1()
    controller1.dispose()

    // Simulate page reloaded with still-old bundle within 60s cooldown
    currentTime += 10_000
    const controller2 = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-old' },
      reload,
      isBusy: () => false,
      now: () => currentTime,
      cooldownMs: 60_000,
    })
    const disconnect2 = controller2.connect()
    window.dispatchEvent(new Event('pageshow'))

    await vi.waitFor(() => {
      expect(controller2.getSnapshot().bannerVisible).toBe(true)
    })
    expect(reload).toHaveBeenCalledTimes(1)
    expect(controller2.getSnapshot().bannerMessage).toBe('새 버전(v1.6.2)이 준비되었습니다.')

    // Manual applyUpdate still reloads even during cooldown
    controller2.applyUpdate()
    expect(reload).toHaveBeenCalledTimes(2)

    disconnect2()
    controller2.dispose()
  })

  it('silently ignores network errors on automatic checks', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch

    const reload = vi.fn()
    const controller = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
    })
    const disconnect = controller.connect()

    window.dispatchEvent(new Event('online'))

    await vi.waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    })
    expect(controller.getSnapshot().status).toBe('idle')
    expect(reload).not.toHaveBeenCalled()

    disconnect()
    controller.dispose()
  })

  it('supports manual checkForUpdate: transitions through checking to up-to-date, update-available (without auto-reload), and error', async () => {
    let resolveFetch!: (res: Response) => void
    const fetchMock = vi.fn().mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve
        }),
    )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const reload = vi.fn()
    const controller = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
      isBusy: () => false,
    })

    const firstCheck = controller.checkForUpdate()
    expect(controller.getSnapshot().status).toBe('checking')
    expect(fetchMock).toHaveBeenCalledWith('/version.json', { cache: 'no-store' })

    resolveFetch(makeManifestResponse('1.6.1', 'build-1'))
    await firstCheck
    expect(controller.getSnapshot().status).toBe('up-to-date')
    expect(controller.getSnapshot().updateAvailable).toBe(false)

    // Manual check detects new version without auto-reloading even when not busy
    fetchMock.mockResolvedValueOnce(makeManifestResponse('1.6.2', 'build-2'))
    await controller.checkForUpdate()
    expect(controller.getSnapshot().status).toBe('update-available')
    expect(controller.getSnapshot().updateAvailable).toBe(true)
    expect(controller.getSnapshot().availableManifest).toEqual({
      version: '1.6.2',
      buildId: 'build-2',
    })
    expect(reload).not.toHaveBeenCalled()

    // Manual check failure sets error status while preserving updateAvailable
    fetchMock.mockRejectedValueOnce(new Error('network error'))
    await controller.checkForUpdate()
    expect(controller.getSnapshot().status).toBe('error')
    expect(controller.getSnapshot().updateAvailable).toBe(true)

    controller.dispose()
  })

  it('detects open dialogs and focused editable elements in isDefaultUserBusy', () => {
    expect(isDefaultUserBusy()).toBe(false)

    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()
    expect(isDefaultUserBusy()).toBe(true)
    input.blur()
    expect(isDefaultUserBusy()).toBe(false)

    const editable = document.createElement('div')
    editable.setAttribute('contenteditable', 'true')
    editable.tabIndex = 0
    document.body.appendChild(editable)
    editable.focus()
    expect(isDefaultUserBusy()).toBe(true)
    editable.blur()

    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.appendChild(dialog)
    expect(isDefaultUserBusy()).toBe(true)
    dialog.removeAttribute('open')
    expect(isDefaultUserBusy()).toBe(false)

    const roleDialog = document.createElement('div')
    roleDialog.setAttribute('role', 'dialog')
    document.body.appendChild(roleDialog)
    expect(isDefaultUserBusy()).toBe(true)
  })
})
