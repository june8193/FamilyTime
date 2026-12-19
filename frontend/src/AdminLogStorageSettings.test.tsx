import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { LogSettingsResponse, UpdateLogSettingsRequest } from './types/logs'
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

interface MockSettingsOptions {
  initialSettings?: LogSettingsResponse
  putHandler?: (body: UpdateLogSettingsRequest) => Response | Promise<Response>
}

function setupAppWithLogSettings({ initialSettings, putHandler }: MockSettingsOptions = {}) {
  let currentSettings: LogSettingsResponse = initialSettings ?? {
    log_dir: '/var/log/familytime',
    active_log_dir: '/var/log/familytime',
    default_log_dir: '/app/data/logs',
    retention_days: 14,
    last_acknowledged_at: null,
    is_fallback: false,
    fallback_reason: null,
  }
  const putPayloads: UpdateLogSettingsRequest[] = []

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const method = init?.method ?? 'GET'

    if (url === '/api/me') {
      return jsonResponse(ADMIN_MEMBER)
    }
    if (url === '/api/subjects') {
      return jsonResponse([])
    }
    if (url === '/api/admin/logs/summary' && method === 'GET') {
      return jsonResponse({
        unacknowledged_error_count: 0,
        last_acknowledged_at: currentSettings.last_acknowledged_at,
        is_fallback: currentSettings.is_fallback,
        fallback_reason: currentSettings.fallback_reason,
      })
    }
    if (url === '/api/admin/logs/settings' && method === 'GET') {
      return jsonResponse(currentSettings)
    }
    if (url === '/api/admin/logs/settings' && method === 'PUT') {
      const body = JSON.parse(String(init?.body ?? '{}')) as UpdateLogSettingsRequest
      putPayloads.push(body)
      if (putHandler) {
        return putHandler(body)
      }
      currentSettings = {
        ...currentSettings,
        log_dir: body.log_dir,
        active_log_dir: body.log_dir,
        retention_days: body.retention_days,
        is_fallback: false,
        fallback_reason: null,
      }
      return jsonResponse(currentSettings)
    }
    if (url.startsWith('/api/admin/logs') && method === 'GET') {
      return jsonResponse({
        items: [],
        total: 0,
        limit: 50,
        offset: 0,
      })
    }

    return jsonResponse({}, 404)
  })

  return {
    getPutPayloads: () => putPayloads,
  }
}

async function openSystemLogsTab(user: ReturnType<typeof userEvent.setup>) {
  render(<App />)
  const sidebar = await screen.findByTestId('desktop-sidebar')
  await user.click(within(sidebar).getByRole('button', { name: /앱 설정/ }))
  await user.click(await screen.findByRole('tab', { name: /시스템 로그/ }))
}

describe('Admin Log Storage Settings UI', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.replaceState({}, '', '/')
  })

  it('displays current log_dir, retention_days, and fallback warning banner when is_fallback is true', async () => {
    const user = userEvent.setup()
    setupAppWithLogSettings({
      initialSettings: {
        log_dir: '/mnt/gdrive/familytime-logs',
        active_log_dir: '/app/data/logs',
        default_log_dir: '/app/data/logs',
        retention_days: 30,
        last_acknowledged_at: null,
        is_fallback: true,
        fallback_reason: 'PermissionError: [Errno 13] Permission denied',
      },
    })

    await openSystemLogsTab(user)

    const storageToggle = await screen.findByRole('button', { name: /보관 설정/ })
    const logDirInput = await screen.findByLabelText('로그 보관 경로')
    const retentionInput = screen.getByLabelText('최대 보관 일수')

    await waitFor(() => {
      expect(storageToggle).toHaveAttribute('aria-expanded', 'true')
      expect(logDirInput).toHaveValue('/mnt/gdrive/familytime-logs')
      expect(retentionInput).toHaveValue(30)
    })

    const fallbackBanner = screen.getByTestId('log-fallback-warning')
    expect(fallbackBanner).toHaveTextContent('/app/data/logs')
    expect(fallbackBanner).toHaveTextContent('PermissionError: [Errno 13] Permission denied')
  })

  it('collapses storage settings by default when is_fallback is false and toggles via 보관 설정 chip', async () => {
    const user = userEvent.setup()
    setupAppWithLogSettings()

    await openSystemLogsTab(user)

    const storageToggle = await screen.findByRole('button', { name: /보관 설정/ })
    await waitFor(() => {
      expect(storageToggle).toHaveAttribute('aria-expanded', 'false')
    })
    expect(screen.queryByLabelText('로그 보관 경로')).not.toBeInTheDocument()
    expect(screen.queryByTestId('log-fallback-warning')).not.toBeInTheDocument()

    await user.click(storageToggle)
    expect(storageToggle).toHaveAttribute('aria-expanded', 'true')
    const logDirInput = await screen.findByLabelText('로그 보관 경로')
    await waitFor(() => {
      expect(logDirInput).toHaveValue('/var/log/familytime')
    })

    await user.click(storageToggle)
    expect(storageToggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText('로그 보관 경로')).not.toBeInTheDocument()
  })

  it('saves updated log_dir and retention_days via PUT, reflects active path, clears fallback, and shows success feedback', async () => {
    const user = userEvent.setup()
    const spy = setupAppWithLogSettings({
      initialSettings: {
        log_dir: '/mnt/gdrive/old',
        active_log_dir: '/app/data/logs',
        default_log_dir: '/app/data/logs',
        retention_days: 14,
        last_acknowledged_at: null,
        is_fallback: true,
        fallback_reason: 'Directory missing',
      },
    })

    await openSystemLogsTab(user)

    const logDirInput = await screen.findByLabelText('로그 보관 경로')
    const retentionInput = screen.getByLabelText('최대 보관 일수')

    await waitFor(() => {
      expect(logDirInput).toHaveValue('/mnt/gdrive/old')
    })

    await user.clear(logDirInput)
    await user.type(logDirInput, '/mnt/gdrive/familytime-logs')
    await user.clear(retentionInput)
    await user.type(retentionInput, '30')

    await user.click(screen.getByRole('button', { name: '설정 저장' }))

    await waitFor(() => {
      expect(spy.getPutPayloads()).toEqual([
        { log_dir: '/mnt/gdrive/familytime-logs', retention_days: 30 },
      ])
    })

    expect(await screen.findByRole('status')).toHaveTextContent('로그 보관 설정을 저장했습니다.')
    expect(screen.queryByTestId('log-fallback-warning')).not.toBeInTheDocument()
    expect(screen.getByText('/mnt/gdrive/familytime-logs')).toBeInTheDocument()
  })

  it('shows inline error and preserves input values on 400 and 422 server validation errors', async () => {
    const user = userEvent.setup()
    let attempt = 0
    setupAppWithLogSettings({
      putHandler: () => {
        attempt += 1
        if (attempt === 1) {
          return jsonResponse(
            { detail: 'Target log directory is not writable: Permission denied' },
            400,
          )
        }
        return jsonResponse(
          { detail: [{ msg: 'Value error, log_dir must be an absolute path' }] },
          422,
        )
      },
    })

    await openSystemLogsTab(user)
    await user.click(await screen.findByRole('button', { name: /보관 설정/ }))

    const logDirInput = await screen.findByLabelText('로그 보관 경로')
    const retentionInput = screen.getByLabelText('최대 보관 일수')

    await waitFor(() => {
      expect(logDirInput).toHaveValue('/var/log/familytime')
    })

    // 1. 400 unwritable directory error
    await user.clear(logDirInput)
    await user.type(logDirInput, '/root/protected-logs')
    await user.clear(retentionInput)
    await user.type(retentionInput, '21')
    await user.click(screen.getByRole('button', { name: '설정 저장' }))

    const errorAlert = await screen.findByRole('alert')
    expect(errorAlert).toHaveTextContent('Target log directory is not writable: Permission denied')
    expect(logDirInput).toHaveValue('/root/protected-logs')
    expect(retentionInput).toHaveValue(21)

    // 2. 422 validation error (array detail)
    await user.clear(logDirInput)
    await user.type(logDirInput, 'relative/logs')
    await user.click(screen.getByRole('button', { name: '설정 저장' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Value error, log_dir must be an absolute path',
      )
    })
    expect(logDirInput).toHaveValue('relative/logs')
    expect(retentionInput).toHaveValue(21)
  })

  it('validates empty path and invalid retention_days inline without calling PUT', async () => {
    const user = userEvent.setup()
    const spy = setupAppWithLogSettings()

    await openSystemLogsTab(user)
    await user.click(await screen.findByRole('button', { name: /보관 설정/ }))

    const logDirInput = await screen.findByLabelText('로그 보관 경로')
    const retentionInput = screen.getByLabelText('최대 보관 일수')

    await waitFor(() => {
      expect(logDirInput).toHaveValue('/var/log/familytime')
    })

    // Invalid retention_days (0)
    await user.clear(retentionInput)
    await user.type(retentionInput, '0')
    await user.click(screen.getByRole('button', { name: '설정 저장' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '최대 보관 일수는 1 이상의 정수여야 합니다.',
    )
    expect(spy.getPutPayloads()).toHaveLength(0)
    expect(retentionInput).toHaveValue(0)

    // Empty log_dir
    await user.clear(logDirInput)
    await user.clear(retentionInput)
    await user.type(retentionInput, '7')
    await user.click(screen.getByRole('button', { name: '설정 저장' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('로그 보관 경로를 입력해 주세요.')
    expect(spy.getPutPayloads()).toHaveLength(0)
    expect(logDirInput).toHaveValue('')
    expect(retentionInput).toHaveValue(7)
  })
})
