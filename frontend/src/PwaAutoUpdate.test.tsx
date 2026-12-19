import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createAppUpdateController } from './controllers/appUpdateController'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type {
  ActivityTypeItem,
  EntryItem,
  MemberProfile,
  SubjectWithTrackers,
  TrackerDetail,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
    id: 1,
    tracker_id: null,
    category: 'babycare',
    code: 'sleep',
    name: '수면',
    source_type: 'built-in',
    supports_timer: true,
    display_order: 1,
    field_schema: null,
  },
]

function makeSeed(entries: EntryItem[] = []) {
  const subjects: SubjectWithTrackers[] = [
    {
      id: 10,
      name: '장현',
      birth_date: '2026-06-15',
      trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' }],
    },
  ]
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      subject_id: 10,
      category: 'babycare',
      name: '장현 육아',
      my_role: 'Owner',
      subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: ACTIVITY_TYPES,
    },
  ]
  return { subjects, trackers, entries }
}

function makeManifestResponse(version: string, buildId: string): Response {
  return new Response(JSON.stringify({ version, buildId }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
}

function renderShell(
  transport: ReturnType<typeof createInMemoryTrackerTransport>,
  updateController: ReturnType<typeof createAppUpdateController>,
) {
  return render(
    <TrackerShell
      member={MEMBER}
      isAdminRoute={false}
      onLogout={async () => {}}
      transport={transport}
      updateController={updateController}
    />,
  )
}

describe('PWA auto-update & update banner integration', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible',
    })
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('auto-reloads on app resume even when a server-persisted Active Timer is running', async () => {
    const runningTimer: EntryItem = {
      id: 50,
      tracker_id: 100,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-19T01:00:00Z',
      ended_at: null,
      memo: null,
      details: {},
      created_by: 2,
      created_by_name: '엄마',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-19T01:00:00Z',
      updated_at: '2026-12-19T01:00:00Z',
    }
    const transport = createInMemoryTrackerTransport(makeSeed([runningTimer]))
    globalThis.fetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(makeManifestResponse('1.6.2', 'build-2'))) as unknown as typeof fetch

    const reload = vi.fn()
    const updateController = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
    })

    renderShell(transport, updateController)

    await screen.findByText('장현 육아')

    document.dispatchEvent(new Event('visibilitychange'))

    await waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1)
    })
    expect(screen.queryByRole('button', { name: '지금 업데이트' })).not.toBeInTheDocument()
  })

  it('defers auto-reload and shows new-version banner when a dialog is open on app resume, and supports update/dismiss actions', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport(makeSeed())
    globalThis.fetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(makeManifestResponse('1.7.0', 'build-2'))) as unknown as typeof fetch

    const reload = vi.fn()
    const updateController = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
    })

    renderShell(transport, updateController)

    await screen.findByText('장현 육아')

    // Open a dialog (+ 공지 modal)
    await user.click(within(screen.getByTestId('main-column')).getByRole('button', { name: '+ 공지' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    window.dispatchEvent(new Event('pageshow'))

    await waitFor(() => {
      expect(screen.getByText('새 버전(v1.7.0)이 준비되었습니다.')).toBeInTheDocument()
    })
    const banner = screen.getByTestId('pwa-update-banner')
    const messageEl = screen.getByText('새 버전(v1.7.0)이 준비되었습니다.')
    expect(banner).toHaveClass('flex-col', 'sm:flex-row')
    expect(banner).not.toHaveClass('flex-wrap')
    expect(messageEl).toHaveClass('min-w-0', 'sm:flex-1')
    expect(messageEl).not.toHaveClass('flex-1')
    expect(reload).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '지금 업데이트' }))
    expect(reload).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: '나중에' }))
    expect(screen.queryByText('새 버전(v1.7.0)이 준비되었습니다.')).not.toBeInTheDocument()
  })

  it('defers auto-reload and shows banner when an input element is focused on app resume', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    globalThis.fetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(makeManifestResponse('1.6.2', 'build-2'))) as unknown as typeof fetch

    const reload = vi.fn()
    const updateController = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
    })

    renderShell(transport, updateController)

    await screen.findByText('장현 육아')

    const input = document.createElement('input')
    document.body.appendChild(input)
    input.focus()

    document.dispatchEvent(new Event('visibilitychange'))

    await waitFor(() => {
      expect(screen.getByText('새 버전(v1.6.2)이 준비되었습니다.')).toBeInTheDocument()
    })
    expect(reload).not.toHaveBeenCalled()
    input.remove()
  })

  it('defers auto-reload and shows hotfix build banner on SSE reconnect', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    let capturedOnReconnect: (() => void) | undefined
    const origSubscribe = transport.subscribeTrackerEvents.bind(transport)
    vi.spyOn(transport, 'subscribeTrackerEvents').mockImplementation((trackerId, onEvent, options) => {
      capturedOnReconnect = options?.onReconnect
      return origSubscribe(trackerId, onEvent, options)
    })

    globalThis.fetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(makeManifestResponse('1.6.1', 'build-hotfix'))) as unknown as typeof fetch

    const reload = vi.fn()
    const updateController = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
    })

    renderShell(transport, updateController)

    await screen.findByText('장현 육아')
    expect(capturedOnReconnect).toBeTypeOf('function')

    capturedOnReconnect?.()

    await waitFor(() => {
      expect(screen.getByText('최신 빌드가 준비되었습니다.')).toBeInTheDocument()
    })
    expect(reload).not.toHaveBeenCalled()
  })

  it('falls back to update banner on repeated reload attempt within cooldown window', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    globalThis.fetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(makeManifestResponse('1.6.2', 'build-stuck'))) as unknown as typeof fetch

    const nowMs = 5_000_000
    sessionStorage.setItem(
      'familytime:auto-reload-guard',
      JSON.stringify({ buildId: 'build-stuck', timestamp: nowMs - 5_000 }),
    )

    const reload = vi.fn()
    const updateController = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-old' },
      reload,
      now: () => nowMs,
    })

    renderShell(transport, updateController)

    await screen.findByText('장현 육아')
    window.dispatchEvent(new Event('online'))

    await waitFor(() => {
      expect(screen.getByText('새 버전(v1.6.2)이 준비되었습니다.')).toBeInTheDocument()
    })
    expect(reload).not.toHaveBeenCalled()
  })

  it('supports manual update check (up-to-date, failure, update detected) and apply in 앱 설정 > 앱 정보', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport(makeSeed())
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(makeManifestResponse('1.6.1', 'build-1'))
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(makeManifestResponse('9.9.9', 'build-2'))
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const reload = vi.fn()
    const updateController = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
    })

    renderShell(transport, updateController)
    await screen.findByText('장현 육아')

    const sidebar = screen.getByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /앱 설정/ }))

    const settingsView = screen.getByTestId('app-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '앱 정보' }))

    // 1. Up-to-date
    await user.click(within(settingsView).getByRole('button', { name: '업데이트 확인' }))
    await waitFor(() => {
      expect(within(settingsView).getByText('현재 최신 버전을 사용 중입니다.')).toBeInTheDocument()
    })
    expect(fetchMock).toHaveBeenCalledWith('/version.json', { cache: 'no-store' })

    // 2. Failure
    await user.click(within(settingsView).getByRole('button', { name: '업데이트 확인' }))
    await waitFor(() => {
      expect(within(settingsView).getByText('확인 실패')).toBeInTheDocument()
    })

    // 3. New version detected -> manual apply reloads
    await user.click(within(settingsView).getByRole('button', { name: '업데이트 확인' }))
    await waitFor(() => {
      expect(within(settingsView).getByText('v9.9.9 가능')).toBeInTheDocument()
    })
    expect(reload).not.toHaveBeenCalled()

    await user.click(within(settingsView).getByRole('button', { name: '지금 업데이트' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('keeps update notification dots on desktop/mobile settings tabs and about subtab after dismissing top banner', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport(makeSeed())
    let capturedOnReconnect: (() => void) | undefined
    const origSubscribe = transport.subscribeTrackerEvents.bind(transport)
    vi.spyOn(transport, 'subscribeTrackerEvents').mockImplementation((trackerId, onEvent, options) => {
      capturedOnReconnect = options?.onReconnect
      return origSubscribe(trackerId, onEvent, options)
    })

    globalThis.fetch = vi
      .fn()
      .mockImplementation(() => Promise.resolve(makeManifestResponse('1.7.0', 'build-2'))) as unknown as typeof fetch

    const reload = vi.fn()
    const updateController = createAppUpdateController({
      currentMetadata: { version: '1.6.1', buildId: 'build-1' },
      reload,
    })

    renderShell(transport, updateController)
    await screen.findByText('장현 육아')

    const sidebar = screen.getByTestId('desktop-sidebar')
    const bottomNav = screen.getByTestId('mobile-bottom-nav')
    expect(within(sidebar).queryByTestId('update-notification-dot')).not.toBeInTheDocument()
    expect(within(bottomNav).queryByTestId('update-notification-dot')).not.toBeInTheDocument()

    capturedOnReconnect?.()

    await waitFor(() => {
      expect(screen.getByText('새 버전(v1.7.0)이 준비되었습니다.')).toBeInTheDocument()
    })

    // Dismiss top banner
    await user.click(screen.getByRole('button', { name: '나중에' }))
    expect(screen.queryByTestId('pwa-update-banner')).not.toBeInTheDocument()

    // Notification dots remain visible on both desktop sidebar and mobile bottom nav
    expect(within(sidebar).getByTestId('update-notification-dot')).toBeInTheDocument()
    expect(within(bottomNav).getByTestId('update-notification-dot')).toBeInTheDocument()

    // Navigating to 앱 설정 shows the notification dot on the 앱 정보 subtab and manual update button inside it
    await user.click(within(bottomNav).getByRole('button', { name: '앱 설정' }))
    const settingsView = screen.getByTestId('app-settings-view')
    const aboutTab = within(settingsView).getByRole('tab', { name: '앱 정보' })
    expect(within(aboutTab).getByTestId('update-notification-dot')).toBeInTheDocument()

    await user.click(aboutTab)
    await user.click(within(settingsView).getByRole('button', { name: '지금 업데이트' }))
    expect(reload).toHaveBeenCalledTimes(1)
  })
})
