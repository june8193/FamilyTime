import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Option B responsive layout shell and Tracker/Role management', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('renders desktop sidebar, center main column, right aux column, and clean header without SSE member count', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({
          id: 1,
          email: 'dad@family.org',
          display_name: '아빠',
          is_system_admin: false,
        })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') {
        return jsonResponse([
          {
            id: 100,
            category: 'babycare',
            name: '장현 육아',
            birth_date: '2026-06-15',
            my_role: 'Owner',
          },
        ])
      }
      if (url === '/api/trackers/100') {
        return jsonResponse({
          id: 100,
          category: 'babycare',
          name: '장현 육아',
          birth_date: '2026-06-15',
          my_role: 'Owner',
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: [
            { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
            { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, display_order: 2, field_schema: null },
            { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 3, field_schema: null },
          ],
        })
      }
      return jsonResponse({}, 404)
    })

    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    const mainColumn = screen.getByTestId('main-column')

    expect(screen.queryByTestId('aux-column')).not.toBeInTheDocument()

    expect(await within(sidebar).findByText('장현 육아')).toBeInTheDocument()
    expect(within(sidebar).getByText('육아')).toBeInTheDocument()
    expect(within(sidebar).getByText('소유자')).toBeInTheDocument()

    expect(await within(mainColumn).findByRole('heading', { name: '장현 육아' })).toBeInTheDocument()
    expect(within(mainColumn).getByText(/생후/)).toBeInTheDocument()
    expect(within(mainColumn).getByRole('region', { name: '경과 요약' })).toBeInTheDocument()

    // Ensure no unnecessary SSE member count text exists anywhere
    expect(screen.queryByText(/실시간 동기화/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/가족 \d+명/)).not.toBeInTheDocument()
  })

  it('hides Owner settings for Viewer and allows Owner to manage Tracker and Tracker Roles', async () => {
    let trackers = [
      { id: 100, category: 'babycare', name: '장현 육아', birth_date: '2026-06-15', my_role: 'Owner' },
      { id: 101, category: 'babycare', name: '장현 수면전용', birth_date: '2026-06-15', my_role: 'Viewer' },
    ]
    let trackerMembers = [
      { member_id: 1, email: 'dad@family.org', display_name: '아빠', role: 'Owner' },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers' && method === 'GET') return jsonResponse(trackers)
      if (url === '/api/members/directory') {
        return jsonResponse([
          { id: 1, email: 'dad@family.org', display_name: '아빠' },
          { id: 2, email: 'mom@family.org', display_name: '엄마' },
          { id: 3, email: 'aunt@family.org', display_name: '고모' },
        ])
      }
      if (url === '/api/trackers/100' && method === 'GET') {
        const t = trackers[0]
        return jsonResponse({
          ...t,
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: [],
        })
      }
      if (url === '/api/trackers/101' && method === 'GET') {
        const t = trackers[1]
        return jsonResponse({
          ...t,
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: [],
        })
      }
      if (url === '/api/trackers/100' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body)) as { name?: string; birth_date?: string | null }
        trackers = trackers.map((t) =>
          t.id === 100
            ? {
                ...t,
                name: body.name ?? t.name,
                birth_date: 'birth_date' in body ? (body.birth_date ?? '') : t.birth_date,
              }
            : t,
        )
        return jsonResponse({
          ...trackers[0],
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
        })
      }
      if (url === '/api/trackers/100/members' && method === 'GET') {
        return jsonResponse(trackerMembers)
      }
      if (url === '/api/trackers/100/members' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as { member_id: number; role: string }
        const added = {
          member_id: body.member_id,
          email: body.member_id === 2 ? 'mom@family.org' : 'aunt@family.org',
          display_name: body.member_id === 2 ? '엄마' : '고모',
          role: body.role,
        }
        trackerMembers = [...trackerMembers, added]
        return jsonResponse(added, 201)
      }
      if (url === '/api/trackers/100/members/2' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body)) as { role: string }
        trackerMembers = trackerMembers.map((m) =>
          m.member_id === 2 ? { ...m, role: body.role } : m,
        )
        return jsonResponse(trackerMembers.find((m) => m.member_id === 2))
      }
      if (url === '/api/trackers/100/members/2' && method === 'DELETE') {
        trackerMembers = trackerMembers.filter((m) => m.member_id !== 2)
        return new Response(null, { status: 204 })
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    // Switch to Viewer tracker -> Owner settings button is hidden, read-only badge visible
    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: /장현 수면전용/ }))
    expect(await within(screen.getByTestId('main-column')).findByText('읽기 전용')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '트래커 설정' })).not.toBeInTheDocument()

    // Switch back to Owner tracker -> open inline settings view & role management
    await user.click(within(sidebar).getByRole('button', { name: /장현 육아/ }))
    const settingsBtn = await within(sidebar).findByRole('button', { name: '트래커 설정' })
    await user.click(settingsBtn)
    const settingsView = await screen.findByTestId('tracker-settings-view')
    expect(settingsView).toBeInTheDocument()

    // Update tracker name
    const trackerNameInput = await screen.findByLabelText('트래커 이름')
    await user.clear(trackerNameInput)
    await user.type(trackerNameInput, '장현 육아 메인')
    await user.click(screen.getByRole('button', { name: '트래커 저장' }))
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    await waitFor(() => {
      expect(within(screen.getByTestId('main-column')).getByRole('heading', { name: '장현 육아 메인' })).toBeInTheDocument()
    })
    await user.click(within(sidebar).getByRole('button', { name: '트래커 설정' }))

    // Assign co-Owner (엄마)
    const memberSelect = await screen.findByLabelText('가족 구성원')
    await user.selectOptions(memberSelect, '2')
    const roleSelect = screen.getByLabelText('트래커 역할')
    await user.selectOptions(roleSelect, 'Owner')
    await user.click(screen.getByRole('button', { name: '권한 부여' }))
    expect(await screen.findByText('mom@family.org')).toBeInTheDocument()

    // Remove 엄마
    const momRow = screen.getByTestId('tracker-member-row-2')
    await user.click(within(momRow).getByRole('button', { name: '제거' }))
    await waitFor(() => {
      expect(screen.queryByText('mom@family.org')).not.toBeInTheDocument()
    })

    // Return to 기록 view and verify mobile tracker bottom sheet switches trackers
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    const trackerTrigger = screen.getByTestId('mobile-tracker-trigger')
    await user.click(trackerTrigger)
    const trackerSheet = await screen.findByTestId('mobile-tracker-sheet')
    await user.click(within(trackerSheet).getByRole('button', { name: /장현 수면전용/ }))
    expect(await within(screen.getByTestId('main-column')).findByText('읽기 전용')).toBeInTheDocument()
  })

  it('supports 3-state theme toggle in sidebar and drawer, cross-tab storage sync, and aria-current active tracker', async () => {
    localStorage.removeItem('familytime:color-scheme')

    const colorMeta = document.createElement('meta')
    colorMeta.setAttribute('name', 'color-scheme')
    colorMeta.setAttribute('content', 'light dark')
    document.head.appendChild(colorMeta)

    const themeColorMeta = document.createElement('meta')
    themeColorMeta.setAttribute('name', 'theme-color')
    themeColorMeta.setAttribute('content', '#FAF8F5')
    document.head.appendChild(themeColorMeta)

    let osDark = false
    const listeners = new Set<(e: MediaQueryListEvent) => void>()
    const originalMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' ? osDark : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: (_event: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.add(cb)
      },
      removeEventListener: (_event: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.delete(cb)
      },
      dispatchEvent: vi.fn(),
    }))

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') {
        return jsonResponse([
          { id: 100, category: 'babycare', name: '장현 육아', birth_date: '2026-06-15', my_role: 'Owner' },
          { id: 101, category: 'babycare', name: '장현 수면', birth_date: '2026-06-15', my_role: 'Viewer' },
        ])
      }
      if (url === '/api/trackers/100') {
        return jsonResponse({
          id: 100,
          category: 'babycare',
          name: '장현 육아',
          birth_date: '2026-06-15',
          my_role: 'Owner',
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: [],
        })
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    try {
      render(<App />)

      const sidebar = await screen.findByTestId('desktop-sidebar')
      const activeBtn = await within(sidebar).findByRole('button', { name: /장현 육아/ })
      const inactiveBtn = within(sidebar).getByRole('button', { name: /장현 수면/ })
      expect(activeBtn).toHaveAttribute('aria-current', 'true')
      expect(activeBtn.className).toContain('border-l-4')
      expect(inactiveBtn).not.toHaveAttribute('aria-current')

      // ThemeToggle and member popover are removed from sidebar and mobile header, and moved to 앱 설정 > 화면 · 계정
      expect(within(sidebar).queryByRole('group', { name: '화면 테마' })).not.toBeInTheDocument()
      expect(screen.queryByTestId('mobile-member-trigger')).not.toBeInTheDocument()

      await user.click(within(sidebar).getByRole('button', { name: /앱 설정/ }))
      const appSettingsView = await screen.findByTestId('app-settings-view')

      // System default shows current OS scheme (라이트)
      const systemBtn = within(appSettingsView).getByRole('button', { name: '시스템 (라이트)' })
      expect(systemBtn).toHaveAttribute('aria-pressed', 'true')

      // Switch to 다크
      await user.click(within(appSettingsView).getByRole('button', { name: '다크' }))
      expect(localStorage.getItem('familytime:color-scheme')).toBe('dark')
      expect(colorMeta).toHaveAttribute('content', 'dark')
      expect(themeColorMeta).toHaveAttribute('content', '#171615')

      // OS changes to dark -> stored 'dark' must NOT be deleted, and system label updates
      osDark = true
      for (const cb of listeners) {
        cb({ matches: true } as MediaQueryListEvent)
      }
      expect(await within(appSettingsView).findByRole('button', { name: '시스템 (다크)' })).toBeInTheDocument()
      expect(localStorage.getItem('familytime:color-scheme')).toBe('dark')

      // Cross-tab storage event syncs to 'light'
      localStorage.setItem('familytime:color-scheme', 'light')
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'familytime:color-scheme',
          newValue: 'light',
        }),
      )
      await waitFor(() => {
        expect(within(appSettingsView).getByRole('button', { name: '라이트' })).toHaveAttribute('aria-pressed', 'true')
        expect(colorMeta).toHaveAttribute('content', 'light')
        expect(themeColorMeta).toHaveAttribute('content', '#FAF8F5')
      })

      // Revert to 시스템 (다크) in 앱 설정
      await user.click(within(appSettingsView).getByRole('button', { name: '시스템 (다크)' }))
      expect(localStorage.getItem('familytime:color-scheme')).toBeNull()
      expect(colorMeta).toHaveAttribute('content', 'light dark')
      expect(themeColorMeta).toHaveAttribute('content', '#171615')
    } finally {
      window.matchMedia = originalMatchMedia
      colorMeta.remove()
      themeColorMeta.remove()
      localStorage.removeItem('familytime:color-scheme')
    }
  })

  it('opens mobile tracker switcher as native modal <dialog> bottom sheet with aria-controls/aria-expanded, Esc/outside-click/close-button dismiss, and tracker switching', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({
          id: 1,
          email: 'dad@family.org',
          display_name: '아빠',
          is_system_admin: false,
        })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') {
        return jsonResponse([
          { id: 100, category: 'babycare', name: '장현 육아', birth_date: '2026-06-15', my_role: 'Owner' },
          { id: 101, category: 'babycare', name: '장현 수면전용', birth_date: '2026-06-15', my_role: 'Viewer' },
        ])
      }
      if (url === '/api/trackers/100') {
        return jsonResponse({
          id: 100,
          category: 'babycare',
          name: '장현 육아',
          birth_date: '2026-06-15',
          my_role: 'Owner',
          activity_types: [],
        })
      }
      if (url.endsWith('/entries')) {
        return jsonResponse({ items: [], next_cursor: null, has_more: false })
      }
      if (url.endsWith('/entries/prefill')) {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
      }
      if (url.endsWith('/timers')) return jsonResponse([])
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const trigger = await screen.findByTestId('mobile-tracker-trigger')
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    const controlsId = trigger.getAttribute('aria-controls')
    expect(controlsId).toBeTruthy()

    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')

    const dialog = await screen.findByRole('dialog', { name: '트래커 선택' })
    expect(dialog.tagName).toBe('DIALOG')
    expect(dialog).toHaveAttribute('id', controlsId!)
    expect(dialog).not.toHaveAttribute('role')
    expect(dialog).not.toHaveAttribute('aria-modal')

    // Close via close button
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))
    await waitFor(() => {
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
    })

    // Reopen and close via Esc
    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(dialog, { key: 'Escape' })
    await waitFor(() => {
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
    })

    // Reopen and close via outside click (on dialog backdrop area)
    await user.click(trigger)
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    fireEvent.pointerDown(dialog, { clientX: -10, clientY: -10 })
    fireEvent.pointerUp(dialog, { clientX: -10, clientY: -10 })
    await waitFor(() => {
      expect(trigger).toHaveAttribute('aria-expanded', 'false')
    })
  })

  it('computes babycare age in days and months using Temporal.PlainDate', async () => {
    expect(typeof Temporal).not.toBe('undefined')
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-07-10T12:00:00'))

    try {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input)
        if (url === '/api/me') {
          return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
        }
        if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
        if (url === '/api/trackers') {
          return jsonResponse([
            { id: 100, category: 'babycare', name: '장현 육아', birth_date: '2026-06-15', my_role: 'Owner' },
          ])
        }
        if (url === '/api/trackers/100') {
          return jsonResponse({
            id: 100,
            category: 'babycare',
            name: '장현 육아',
            birth_date: '2026-06-15',
            my_role: 'Owner',
            activity_types: [],
          })
        }
        if (url.endsWith('/entries')) {
          return jsonResponse({ items: [], next_cursor: null, has_more: false })
        }
        if (url.endsWith('/timers')) return jsonResponse([])
        if (url.endsWith('/entries/prefill')) {
          return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
        }
        return jsonResponse({}, 404)
      })

      const { unmount } = render(<App />)
      expect(await within(await screen.findByTestId('main-column')).findByText('생후 25일')).toBeInTheDocument()
      expect(within(screen.getByTestId('mobile-header')).getByText('생후 25일')).toBeInTheDocument()
      unmount()

      vi.setSystemTime(new Date('2026-08-15T12:00:00'))
      render(<App />)
      expect(await within(await screen.findByTestId('main-column')).findByText('생후 2개월')).toBeInTheDocument()
      expect(within(screen.getByTestId('mobile-header')).getByText('생후 2개월')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('fetches family directory in create tracker modal, defaults roles to 미공유, and submits selected members', async () => {
    let createdTrackerPayload: Record<string, unknown> | null = null
    let trackers: Array<{
      id: number
      category: string
      name: string
      birth_date: string | null
      my_role: string
    }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers' && method === 'GET') return jsonResponse(trackers)
      if (url === '/api/members/directory') {
        return jsonResponse([
          { id: 1, email: 'dad@family.org', display_name: '아빠' },
          { id: 2, email: 'mom@family.org', display_name: '엄마' },
          { id: 3, email: 'aunt@family.org', display_name: '고모' },
        ])
      }
      if (url === '/api/trackers' && method === 'POST') {
        createdTrackerPayload = JSON.parse(String(init?.body)) as Record<string, unknown>
        trackers = [
          { id: 100, category: 'babycare', name: '장현 육아', birth_date: null, my_role: 'Owner' },
        ]
        return jsonResponse(
          { id: 100, category: 'babycare', name: '장현 육아', birth_date: null, my_role: 'Owner' },
          201,
        )
      }
      if (url === '/api/trackers/100' && method === 'GET') {
        return jsonResponse({
          id: 100,
          category: 'babycare',
          name: '장현 육아',
          birth_date: null,
          my_role: 'Owner',
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: [],
        })
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const createBtn = await screen.findByRole('button', { name: '새 트래커 만들기' })
    await user.click(createBtn)

    const dialog = await screen.findByRole('dialog', { name: '새 트래커 만들기' })
    const momSelect = await within(dialog).findByLabelText('엄마 역할')
    const auntSelect = within(dialog).getByLabelText('고모 역할')

    expect(within(dialog).queryByLabelText('아빠 역할')).not.toBeInTheDocument()
    expect(momSelect).toHaveValue('')
    expect(auntSelect).toHaveValue('')

    await user.selectOptions(momSelect, 'Editor')
    await user.type(within(dialog).getByLabelText('트래커 이름'), '장현 육아')
    await user.click(within(dialog).getByRole('button', { name: '트래커 만들기' }))

    await waitFor(() => {
      expect(createdTrackerPayload).toEqual({
        category: 'babycare',
        name: '장현 육아',
        birth_date: null,
        members: [{ member_id: 2, role: 'Editor' }],
      })
    })
  })

  it('shows sharing guidance in create modal when no other family members exist', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') return jsonResponse([])
      if (url === '/api/members/directory') {
        return jsonResponse([{ id: 1, email: 'dad@family.org', display_name: '아빠' }])
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '새 트래커 만들기' }))
    const dialog = await screen.findByRole('dialog', { name: '새 트래커 만들기' })

    expect(
      await within(dialog).findByText(/화이트리스트.*트래커 설정/),
    ).toBeInTheDocument()
  })

  it('shows Owner sharing guidance on empty tracker screen when no trackers are accessible', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({ id: 2, email: 'mom@family.org', display_name: '엄마', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') return jsonResponse([])
      return jsonResponse({}, 404)
    })

    render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    expect(
      await within(mainColumn).findByText(/소유자.*트래커 설정/),
    ).toBeInTheDocument()
  })

  it('prevents vertical wrapping on Tracker header badges/buttons (+ 공지, 읽기 전용)', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') {
        return jsonResponse([
          { id: 100, category: 'babycare', name: '아주긴트래커이름테스트', birth_date: '2026-06-15', my_role: 'Owner' },
          { id: 101, category: 'babycare', name: '읽기전용트래커', birth_date: '2026-06-15', my_role: 'Viewer' },
        ])
      }
      if (url === '/api/trackers/100') {
        return jsonResponse({
          id: 100,
          category: 'babycare',
          name: '아주긴트래커이름테스트',
          birth_date: '2026-06-15',
          my_role: 'Owner',
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: [],
        })
      }
      if (url === '/api/trackers/101') {
        return jsonResponse({
          id: 101,
          category: 'babycare',
          name: '읽기전용트래커',
          birth_date: '2026-06-15',
          my_role: 'Viewer',
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: [],
        })
      }
      if (url.endsWith('/entries')) {
        return jsonResponse({ items: [], next_cursor: null, has_more: false })
      }
      if (url.includes('/notices')) return jsonResponse([])
      return jsonResponse([], 200)
    })

    const user = userEvent.setup()
    render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    const heading = await within(mainColumn).findByRole('heading', { name: '아주긴트래커이름테스트' })
    expect(heading.parentElement).toHaveClass('min-w-0')
    expect(within(mainColumn).getByRole('button', { name: '+ 공지' })).toHaveClass('shrink-0', 'whitespace-nowrap')

    const sidebar = screen.getByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /읽기전용트래커/ }))
    const readOnlyBadge = await within(mainColumn).findByText('읽기 전용')
    expect(readOnlyBadge).toHaveClass('shrink-0', 'whitespace-nowrap')
  })

  it('constrains birth input and prevents role select/button shrink in CreateTrackerModal', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') return jsonResponse([])
      if (url === '/api/members/directory') {
        return jsonResponse([
          { id: 1, email: 'dad@family.org', display_name: '아빠' },
          { id: 2, email: 'mom@family.org', display_name: '아주긴가족구성원호칭테스트' },
        ])
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '새 트래커 만들기' }))
    const dialog = await screen.findByRole('dialog', { name: '새 트래커 만들기' })

    const birthInput = within(dialog).getByLabelText('생년월일 (선택)')
    expect(birthInput).toHaveClass('min-w-0', 'max-w-full')

    const roleSelect = await within(dialog).findByRole('combobox', {
      name: '아주긴가족구성원호칭테스트 역할',
    })
    expect(roleSelect).toHaveClass('shrink-0')
    expect(within(dialog).getByRole('button', { name: '트래커 만들기' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
  })

  it('flattens Home sections to Edge-to-Edge dividers below lg while keeping accessible heading and desktop cards', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers') {
        return jsonResponse([
          { id: 100, category: 'babycare', name: '장현 육아', birth_date: '2026-06-15', my_role: 'Owner' },
        ])
      }
      if (url === '/api/trackers/100') {
        return jsonResponse({
          id: 100,
          category: 'babycare',
          name: '장현 육아',
          birth_date: '2026-06-15',
          my_role: 'Owner',
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: [
            { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
            { id: 2, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 2, field_schema: null },
          ],
        })
      }
      if (url === '/api/trackers/100/notices') {
        return jsonResponse([
          {
            id: 1,
            tracker_id: 100,
            level: 'normal',
            content: '비타민 D 챙기기',
            created_by: 1,
            created_by_name: '아빠',
            created_at: '2026-06-15T00:00:00Z',
            updated_at: '2026-06-15T00:00:00Z',
          },
        ])
      }
      if (url === '/api/trackers/100/timers') {
        return jsonResponse([
          {
            id: 50,
            tracker_id: 100,
            activity_type_id: 1,
            activity_type_code: 'sleep',
            activity_type_name: '수면',
            started_at: '2026-06-15T09:00:00Z',
            ended_at: null,
            memo: null,
            details: {},
            created_by: 1,
            created_by_name: '아빠',
            updated_by: null,
            updated_by_name: null,
            deleted_at: null,
            deleted_by: null,
            deleted_by_name: null,
            created_at: '2026-06-15T09:00:00Z',
            updated_at: '2026-06-15T09:00:00Z',
          },
        ])
      }
      if (url === '/api/trackers/100/routine-rules') {
        return jsonResponse([
          {
            id: 7,
            tracker_id: 100,
            name: '분유 시간',
            intent: 'recommended',
            rule_type: 'elapsed_interval',
            source_activity_type_ids: [2],
            target_activity_type_ids: [],
            anchor: 'start',
            min_minutes: 90,
            max_minutes: 150,
            active_window_start: null,
            active_window_end: null,
            daily_start: null,
            daily_end: null,
            message: '수유 시간',
            is_enabled: true,
            display_order: 1,
            created_at: '2026-06-15T00:00:00Z',
            updated_at: '2026-06-15T00:00:00Z',
          },
        ])
      }
      if (url === '/api/trackers/100/entries' || url.startsWith('/api/trackers/100/entries?')) {
        const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()
        const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
        return jsonResponse({
          items: [
            {
              id: 40,
              tracker_id: 100,
              activity_type_id: 2,
              activity_type_code: 'formula',
              activity_type_name: '분유',
              started_at: threeHoursAgo,
              ended_at: twoHoursAgo,
              memo: null,
              details: {},
              created_by: 1,
              created_by_name: '아빠',
              updated_by: null,
              updated_by_name: null,
              deleted_at: null,
              deleted_by: null,
              deleted_by_name: null,
              created_at: threeHoursAgo,
              updated_at: twoHoursAgo,
            },
          ],
          next_cursor: null,
          has_more: false,
        })
      }
      if (url === '/api/trackers/100/presets') {
        return jsonResponse([])
      }
      if (url === '/api/trackers/100/entries/prefill') {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
      }
      return jsonResponse({}, 404)
    })

    render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    const heading = await within(mainColumn).findByRole('heading', { name: '장현 육아' })
    expect(heading.parentElement).toHaveClass('sr-only', 'lg:not-sr-only')

    const titleCard = screen.getByTestId('tracker-home-title-card')
    expect(titleCard).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(titleCard).toHaveClass('lg:flex', 'lg:rounded-2xl', 'lg:border', 'lg:shadow-sm')

    const homeSections = screen.getByTestId('tracker-home-sections')
    expect(homeSections).toHaveClass('divide-y', 'divide-[var(--ft-border)]', 'lg:divide-y-0', 'lg:space-y-4', 'lg:mt-4')

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    expect(noticeSection).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(noticeSection).toHaveClass('px-4', 'lg:rounded-2xl', 'lg:border', 'lg:shadow-sm')

    const elapsedBanner = screen.getByTestId('elapsed-summary-banner')
    expect(elapsedBanner).toHaveClass('px-4', 'lg:px-0')

    const routineGuide = await screen.findByTestId('routine-guide-section')
    expect(routineGuide).toHaveClass('px-4', 'lg:px-0')

    const activeTimers = await screen.findByTestId('active-timers-section')
    expect(activeTimers).toHaveClass('px-4', 'lg:px-0')

    const quickActionSection = screen.getByTestId('quick-action-bar').closest('section') as HTMLElement
    expect(quickActionSection).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(quickActionSection).toHaveClass('px-4', 'lg:rounded-2xl', 'lg:border', 'lg:shadow-sm')

    const timeline = screen.getByTestId('entries-timeline')
    expect(timeline).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(timeline).toHaveClass('px-4', 'lg:rounded-2xl', 'lg:border', 'lg:shadow-sm')
  })
})

describe('Dynamic document.title synchronization', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
    document.title = 'FamilyTime'
  })

  it('keeps FamilyTime when no trackers exist and restores on unmount', async () => {
    document.title = 'FamilyTime - 이전 제목'
    const transport = createInMemoryTrackerTransport({ trackers: [] })

    const { unmount } = render(
      <TrackerShell
        member={{
          id: 1,
          email: 'dad@family.org',
          display_name: '아빠',
          is_system_admin: false,
        }}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    expect(document.title).toBe('FamilyTime')
    expect(await screen.findByText('새 트래커를 만들어 기록을 시작하세요.')).toBeInTheDocument()
    const emptyStateHeadings = screen.getAllByRole('heading', { level: 1 })
    expect(emptyStateHeadings).toHaveLength(1)
    expect(emptyStateHeadings[0]).toHaveTextContent('FamilyTime 트래커')
    expect(document.title).toBe('FamilyTime')

    unmount()
    expect(document.title).toBe('FamilyTime')
  })

  it('syncs document.title across tracker views, app settings, tracker switching, renaming, and unmount', async () => {
    let trackers = [
      {
        id: 100,
        category: 'babycare' as const,
        name: '장현 육아',
        birth_date: '2026-06-15',
        my_role: 'Owner' as const,
        created_at: '2026-06-15T00:00:00Z',
        updated_at: '2026-06-15T00:00:00Z',
        activity_types: [],
      },
      {
        id: 101,
        category: 'workout' as const,
        name: '내 운동',
        birth_date: null,
        my_role: 'Owner' as const,
        created_at: '2026-06-15T00:00:00Z',
        updated_at: '2026-06-15T00:00:00Z',
        activity_types: [],
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (url === '/api/trackers/100/members' || url === '/api/members/directory') {
        return jsonResponse([])
      }
      if (url === '/api/trackers/100' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { name?: string }
        trackers = trackers.map((t) => (t.id === 100 ? { ...t, name: body.name ?? t.name } : t))
        return jsonResponse(trackers[0])
      }
      return jsonResponse({}, 404)
    })

    const transport = createInMemoryTrackerTransport({ trackers })
    vi.spyOn(transport, 'listTrackers').mockImplementation(async () => structuredClone(trackers))
    vi.spyOn(transport, 'getTracker').mockImplementation(async (id) => {
      const found = trackers.find((t) => t.id === id)
      if (!found) throw new Error('Not found')
      return structuredClone(found)
    })
    const user = userEvent.setup()

    const { unmount } = render(
      <TrackerShell
        member={{
          id: 1,
          email: 'dad@family.org',
          display_name: '아빠',
          is_system_admin: false,
        }}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await within(screen.getByTestId('main-column')).findByRole('heading', { name: '장현 육아' })
    expect(document.title).toBe('FamilyTime - 장현 육아')

    // Summary view keeps tracker title
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))
    expect(document.title).toBe('FamilyTime - 장현 육아')

    // Tracker settings view keeps tracker title
    await user.click(within(sidebar).getByRole('button', { name: '트래커 설정' }))
    expect(await screen.findByTestId('tracker-settings-view')).toBeInTheDocument()
    expect(document.title).toBe('FamilyTime - 장현 육아')

    // Renaming tracker updates document.title immediately
    const trackerNameInput = await screen.findByLabelText('트래커 이름')
    await user.clear(trackerNameInput)
    await user.type(trackerNameInput, '장현 육아 메인')
    await user.click(screen.getByRole('button', { name: '트래커 저장' }))
    await waitFor(() => {
      expect(document.title).toBe('FamilyTime - 장현 육아 메인')
    })

    // App settings view shows FamilyTime - 앱 설정
    await user.click(within(sidebar).getByRole('button', { name: /앱 설정/ }))
    expect(document.title).toBe('FamilyTime - 앱 설정')

    // Switching back to log view restores active tracker title
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    expect(document.title).toBe('FamilyTime - 장현 육아 메인')

    // Switching tracker updates document.title
    await user.click(within(sidebar).getByRole('button', { name: /내 운동/ }))
    await waitFor(() => {
      expect(document.title).toBe('FamilyTime - 내 운동')
    })

    // Unmount restores base title
    unmount()
    expect(document.title).toBe('FamilyTime')
  })
})
