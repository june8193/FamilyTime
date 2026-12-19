import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { LogEvent } from './types/logs'
import type { MemberProfile } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ADMIN_MEMBER: MemberProfile = {
  id: 1,
  email: 'dad@family.org',
  display_name: '아빠',
  is_system_admin: true,
}

const REGULAR_MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

const SAMPLE_LOGS: LogEvent[] = [
  {
    ts: '2026-12-18T00:15:30Z',
    level: 'ERROR',
    source: 'backend',
    message: 'Unhandled database error while saving entry',
    request_id: 'req-abc-123',
    error_id: 'err-001',
    member_id: 2,
    path: '/api/trackers/1/entries',
    method: 'POST',
    status_code: 500,
    duration_ms: 42.5,
    error_type: 'OperationalError',
    traceback: 'Traceback (most recent call last):\n  File "app/main.py", line 10\nOperationalError: locked',
    client_meta: null,
  },
  {
    ts: '2026-12-18T00:15:31Z',
    level: 'ERROR',
    source: 'frontend',
    message: 'HTTP 500 on POST /api/trackers/1/entries',
    request_id: 'req-abc-123',
    error_id: 'err-002',
    member_id: 2,
    path: '/api/trackers/1/entries',
    method: 'POST',
    status_code: 500,
    duration_ms: null,
    error_type: 'HttpError',
    traceback: 'Error: HTTP 500\n    at submitEntry (EntryFormSheet.tsx:88)',
    client_meta: {
      url: 'https://family.example/trackers/1',
      app_version: '1.2.0',
      platform: 'iPhone',
      is_standalone_pwa: true,
      online: true,
    },
  },
  {
    ts: '2026-12-18T00:10:00Z',
    level: 'WARNING',
    source: 'backend',
    message: 'Slow request detected',
    request_id: 'req-slow-999',
    error_id: null,
    member_id: 1,
    path: '/api/stats',
    method: 'GET',
    status_code: 200,
    duration_ms: 1450.2,
    error_type: null,
    traceback: null,
    client_meta: null,
  },
  {
    ts: '2026-12-18T00:00:00Z',
    level: 'INFO',
    source: 'ops',
    message: 'Daily SQLite backup completed',
    request_id: null,
    error_id: null,
    member_id: null,
    path: null,
    method: null,
    status_code: null,
    duration_ms: null,
    error_type: null,
    traceback: null,
    client_meta: null,
  },
]

function setupAppFetchMock({
  member,
  unacknowledgedCount = 3,
  logs = SAMPLE_LOGS,
}: {
  member: MemberProfile
  unacknowledgedCount?: number
  logs?: LogEvent[]
}) {
  let currentUnack = unacknowledgedCount
  const requestedLogUrls: string[] = []
  let ackCalled = 0

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const method = init?.method ?? 'GET'

    if (url === '/api/me') {
      return jsonResponse(member)
    }
    if (url === '/api/trackers') {
      return jsonResponse([])
    }
    if (url === '/api/admin/logs/summary' && method === 'GET') {
      if (!member.is_system_admin) {
        return jsonResponse({ detail: 'System Admin required' }, 403)
      }
      return jsonResponse({
        unacknowledged_error_count: currentUnack,
        last_acknowledged_at: null,
        is_fallback: false,
        fallback_reason: null,
      })
    }
    if (url === '/api/admin/logs/ack' && method === 'POST') {
      if (!member.is_system_admin) {
        return jsonResponse({ detail: 'System Admin required' }, 403)
      }
      ackCalled += 1
      currentUnack = 0
      return jsonResponse({
        status: 'ok',
        last_acknowledged_at: '2026-12-18T00:20:00Z',
        unacknowledged_error_count: 0,
      })
    }
    if (url === '/api/admin/logs/settings' && method === 'GET') {
      if (!member.is_system_admin) {
        return jsonResponse({ detail: 'System Admin required' }, 403)
      }
      return jsonResponse({
        log_dir: '/app/data/logs',
        active_log_dir: '/app/data/logs',
        default_log_dir: '/app/data/logs',
        retention_days: 14,
        last_acknowledged_at: null,
        is_fallback: false,
        fallback_reason: null,
      })
    }
    if (url.startsWith('/api/admin/logs') && method === 'GET') {
      if (!member.is_system_admin) {
        return jsonResponse({ detail: 'System Admin required' }, 403)
      }
      requestedLogUrls.push(url)
      const parsed = new URL(url, 'http://localhost')
      const level = parsed.searchParams.get('level')
      const source = parsed.searchParams.get('source')
      const date = parsed.searchParams.get('date')
      const requestId = parsed.searchParams.get('request_id')
      const q = parsed.searchParams.get('q')?.toLowerCase()

      const filtered = logs.filter((item) => {
        if (level && item.level !== level) return false
        if (source && item.source !== source) return false
        if (date && !item.ts.startsWith(date)) return false
        if (requestId && item.request_id !== requestId) return false
        if (q) {
          const hay = `${item.message} ${item.error_type ?? ''} ${item.path ?? ''}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
      return jsonResponse({
        items: filtered,
        total: filtered.length,
        limit: 50,
        offset: 0,
      })
    }

    return jsonResponse({}, 404)
  })

  return {
    getRequestedLogUrls: () => requestedLogUrls,
    getAckCalled: () => ackCalled,
  }
}

describe('System Logs viewer and unread error badge', () => {
  const originalClipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard')

  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
    if (originalClipboardDescriptor) {
      Object.defineProperty(navigator, 'clipboard', originalClipboardDescriptor)
    } else {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('hides 시스템 로그 tab and unread badge for non-admin Member, and exposes them with 모두 확인 reset for System Admin', async () => {
    const user = userEvent.setup()

    // 1. Regular Member: no badge, no 시스템 로그 tab
    setupAppFetchMock({ member: REGULAR_MEMBER, unacknowledgedCount: 5 })
    const { unmount } = render(<App />)

    const memberSidebar = await screen.findByTestId('desktop-sidebar')
    const memberAppSettingsBtn = within(memberSidebar).getByRole('button', { name: /앱 설정/ })
    expect(within(memberAppSettingsBtn).queryByTestId('unread-error-badge')).not.toBeInTheDocument()

    await user.click(memberAppSettingsBtn)
    const memberView = await screen.findByTestId('app-settings-view')
    const memberTablist = within(memberView).getByRole('tablist', { name: '앱 설정 영역' })
    expect(within(memberTablist).queryByRole('tab', { name: /시스템 로그/ })).not.toBeInTheDocument()

    unmount()
    vi.restoreAllMocks()

    // 2. System Admin: sees unread badge in sidebar & tab, and clears it on 모두 확인
    const logApiSpy = setupAppFetchMock({ member: ADMIN_MEMBER, unacknowledgedCount: 3 })
    render(<App />)

    const adminSidebar = await screen.findByTestId('desktop-sidebar')
    const adminAppSettingsBtn = within(adminSidebar).getByRole('button', { name: /앱 설정/ })
    const sidebarBadge = await within(adminAppSettingsBtn).findByTestId('unread-error-badge')
    expect(sidebarBadge).toHaveTextContent('3')

    await user.click(adminAppSettingsBtn)
    const adminView = await screen.findByTestId('app-settings-view')
    const adminTablist = within(adminView).getByRole('tablist', { name: '앱 설정 영역' })
    const logsTab = within(adminTablist).getByRole('tab', { name: /시스템 로그/ })
    expect(within(logsTab).getByTestId('unread-error-badge')).toHaveTextContent('3')

    await user.click(logsTab)
    expect(await screen.findByText('Unhandled database error while saving entry')).toBeInTheDocument()

    const ackButton = screen.getByRole('button', { name: '모두 확인' })
    await user.click(ackButton)

    await waitFor(() => {
      expect(logApiSpy.getAckCalled()).toBe(1)
      expect(within(adminAppSettingsBtn).queryByTestId('unread-error-badge')).not.toBeInTheDocument()
      expect(within(logsTab).queryByTestId('unread-error-badge')).not.toBeInTheDocument()
    })
  })

  it('filters logs by level, source, date, and keyword and supports refresh', async () => {
    const user = userEvent.setup()
    const logApiSpy = setupAppFetchMock({ member: ADMIN_MEMBER, unacknowledgedCount: 1 })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /앱 설정/ }))
    await user.click(await screen.findByRole('tab', { name: /시스템 로그/ }))

    expect(await screen.findByText('Unhandled database error while saving entry')).toBeInTheDocument()
    expect(screen.getByText('Slow request detected')).toBeInTheDocument()
    expect(screen.getByText('Daily SQLite backup completed')).toBeInTheDocument()

    // Filter chip bar: level, source, date, search toggle, storage settings toggle
    const chipBar = screen.getByTestId('logs-filter-chip-bar')
    expect(chipBar).toHaveClass('flex-nowrap', 'overflow-x-auto')

    const searchToggle = within(chipBar).getByRole('button', { name: /검색/ })
    expect(searchToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('키워드 검색')).not.toBeInTheDocument()

    const storageToggle = within(chipBar).getByRole('button', { name: /보관 설정/ })
    expect(storageToggle).toHaveAttribute('aria-expanded', 'false')

    // Filter by level: ERROR
    await user.selectOptions(screen.getByLabelText('로그 레벨'), 'ERROR')
    await waitFor(() => {
      expect(screen.queryByText('Slow request detected')).not.toBeInTheDocument()
      expect(screen.queryByText('Daily SQLite backup completed')).not.toBeInTheDocument()
      expect(screen.getByText('Unhandled database error while saving entry')).toBeInTheDocument()
    })

    // Filter by source: frontend
    await user.selectOptions(screen.getByLabelText('소스'), 'frontend')
    await waitFor(() => {
      expect(screen.queryByText('Unhandled database error while saving entry')).not.toBeInTheDocument()
      expect(screen.getByText('HTTP 500 on POST /api/trackers/1/entries')).toBeInTheDocument()
    })

    // Reset level & source, filter by date & keyword (after expanding search chip)
    await user.selectOptions(screen.getByLabelText('로그 레벨'), '')
    await user.selectOptions(screen.getByLabelText('소스'), '')
    await user.type(screen.getByLabelText('날짜'), '2026-12-18')

    await user.click(searchToggle)
    expect(searchToggle).toHaveAttribute('aria-expanded', 'true')
    await user.type(screen.getByLabelText('키워드 검색'), 'backup')
    await user.click(screen.getByRole('button', { name: '검색' }))

    await waitFor(() => {
      expect(screen.getByText('Daily SQLite backup completed')).toBeInTheDocument()
      expect(screen.queryByText('Slow request detected')).not.toBeInTheDocument()
    })

    const countBeforeRefresh = logApiSpy.getRequestedLogUrls().length
    await user.click(screen.getByRole('button', { name: '새로고침' }))
    await waitFor(() => {
      expect(logApiSpy.getRequestedLogUrls().length).toBeGreaterThan(countBeforeRefresh)
    })
    const lastUrl = logApiSpy.getRequestedLogUrls().at(-1) ?? ''
    expect(lastUrl).toContain('date=2026-12-18')
    expect(lastUrl).toContain('q=backup')

    // Toggle search chip closed
    await user.click(searchToggle)
    expect(searchToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('키워드 검색')).not.toBeInTheDocument()
  })

  it('expands log details with aria-expanded, copies raw JSON, and correlates by request_id', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    setupAppFetchMock({ member: ADMIN_MEMBER, unacknowledgedCount: 2 })
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /앱 설정/ }))
    await user.click(await screen.findByRole('tab', { name: /시스템 로그/ }))

    const frontendMessage = await screen.findByText('HTTP 500 on POST /api/trackers/1/entries')
    const frontendCard = frontendMessage.closest('li')
    expect(frontendCard).not.toBeNull()
    const cardScope = within(frontendCard!)

    const toggleButton = cardScope.getByRole('button', { name: '상세 보기' })
    expect(toggleButton).toHaveAttribute('aria-expanded', 'false')
    expect(cardScope.queryByText(/EntryFormSheet\.tsx:88/)).not.toBeInTheDocument()

    await user.click(toggleButton)
    expect(toggleButton).toHaveAttribute('aria-expanded', 'true')
    expect(cardScope.getByText(/EntryFormSheet\.tsx:88/)).toBeInTheDocument()
    expect(cardScope.getByText('err-002')).toBeInTheDocument()
    expect(cardScope.getByText('member_id:')).toBeInTheDocument()
    expect(cardScope.getByText('2')).toBeInTheDocument()
    expect(cardScope.getByText(/iPhone/)).toBeInTheDocument()

    await user.click(cardScope.getByRole('button', { name: '원문 복사' }))
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText.mock.calls[0][0]).toContain('"error_id": "err-002"')
    expect(cardScope.getByText('복사됨')).toBeInTheDocument()

    // Click request_id to filter correlated backend + frontend entries
    await user.click(cardScope.getByRole('button', { name: /req-abc-123/ }))
    await waitFor(() => {
      expect(screen.getByText('Unhandled database error while saving entry')).toBeInTheDocument()
      expect(screen.getByText('HTTP 500 on POST /api/trackers/1/entries')).toBeInTheDocument()
      expect(screen.queryByText('Slow request detected')).not.toBeInTheDocument()
      expect(screen.queryByText('Daily SQLite backup completed')).not.toBeInTheDocument()
    })

    // Clear request_id correlation filter
    await user.click(screen.getByRole('button', { name: '연관 필터 해제' }))
    await waitFor(() => {
      expect(screen.getByText('Slow request detected')).toBeInTheDocument()
      expect(screen.getByText('Daily SQLite backup completed')).toBeInTheDocument()
    })

    // Mobile overflow & wrapping protection
    expect(screen.getByRole('button', { name: '새로고침' })).toHaveClass('shrink-0', 'whitespace-nowrap')
    expect(screen.getByRole('button', { name: '모두 확인' })).toHaveClass('shrink-0', 'whitespace-nowrap')
    await user.click(screen.getByRole('button', { name: /보관 설정/ }))
    expect(await screen.findByRole('button', { name: '설정 저장' })).toHaveClass('shrink-0', 'whitespace-nowrap')
    const reqButtons = screen.getAllByRole('button', { name: /req-abc-123/ })
    expect(reqButtons[0]).toHaveClass('break-all', 'text-left')
  })
})
