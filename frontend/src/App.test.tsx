import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { AdminMember } from './components/AdminWhitelistPanel'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('FamilyTime auth shell', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders Google login screen when unauthenticated and hides dev switcher on 404', async () => {
    document.title = 'FamilyTime - 이전 제목'
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') return jsonResponse({ detail: 'Not authenticated' }, 401)
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      return jsonResponse({}, 404)
    })

    render(<App />)

    expect(document.title).toBe('FamilyTime')
    expect(await screen.findByRole('heading', { name: 'FamilyTime' })).toBeInTheDocument()
    expect(document.title).toBe('FamilyTime')
    const main = screen.getByRole('main')
    expect(main).toHaveClass('min-h-dvh')
    const loginLink = screen.getByRole('link', { name: 'Google로 로그인' })
    expect(loginLink).toHaveAttribute('href', '/auth/google/login')
    expect(screen.queryByText(/Dev 로그인/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Subject|Tracker/i)).not.toBeInTheDocument()

    const footer = screen.getByRole('contentinfo')
    expect(within(footer).getByRole('link', { name: '사용법 안내' })).toHaveAttribute('href', '/guide')
    expect(within(footer).getByRole('link', { name: '개인정보처리방침' })).toHaveAttribute('href', '/privacy')
    expect(within(footer).getByRole('link', { name: '서비스 약관' })).toHaveAttribute('href', '/terms')
    expect(within(footer).getByText(/^v\d+\.\d+\.\d+ · \d{4}-\d{2}-\d{2}$/)).toBeInTheDocument()
  })

  it('renders 403 block screen when account is not whitelisted or inactive', async () => {
    document.title = 'FamilyTime - 이전 제목'
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') return jsonResponse({ detail: 'Member is inactive' }, 403)
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      return jsonResponse({}, 404)
    })

    render(<App />)

    expect(await screen.findByText('등록되지 않은 가족 계정입니다')).toBeInTheDocument()
    expect(document.title).toBe('FamilyTime')
    expect(screen.queryByRole('link', { name: 'Google로 로그인' })).not.toBeInTheDocument()
  })

  it('supports one-click dev role login and logout when dev bypass is enabled', async () => {
    let currentMember: {
      id: number
      email: string
      display_name: string
      is_system_admin: boolean
    } | null = null

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/me') {
        return currentMember
          ? jsonResponse(currentMember, 200)
          : jsonResponse({ detail: 'Not authenticated' }, 401)
      }
      if (url === '/auth/dev/personas') {
        return jsonResponse({
          personas: [
            {
              key: 'owner',
              email: 'owner@familytime.local',
              display_name: 'Owner (테스트)',
              role_label: 'Owner',
              is_system_admin: true,
            },
            {
              key: 'editor',
              email: 'editor@familytime.local',
              display_name: 'Editor (테스트)',
              role_label: 'Editor',
              is_system_admin: false,
            },
          ],
        })
      }
      if (url === '/auth/dev/login' && init?.method === 'POST') {
        currentMember = {
          id: 1,
          email: 'owner@familytime.local',
          display_name: 'Owner (테스트)',
          is_system_admin: true,
        }
        return jsonResponse(currentMember, 200)
      }
      if (url === '/auth/logout' && init?.method === 'POST') {
        currentMember = null
        return jsonResponse({ status: 'ok' }, 200)
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const ownerButton = await screen.findByRole('button', { name: 'Owner' })
    expect(ownerButton.parentElement).toHaveClass('grid-cols-1', 'min-[360px]:grid-cols-3')
    await user.click(ownerButton)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    expect(await within(sidebar).findByText('Owner (테스트)')).toBeInTheDocument()
    expect(within(sidebar).getByText('owner@familytime.local')).toBeInTheDocument()

    await user.click(within(sidebar).getByRole('button', { name: '로그아웃' }))
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Google로 로그인' })).toBeInTheDocument()
    })
  })

  it('blocks non-admin Member from /admin with 403 and hides whitelist management', async () => {
    window.history.pushState({}, '', '/admin')
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return jsonResponse({
          id: 2,
          email: 'aunt@family.org',
          display_name: '고모',
          is_system_admin: false,
        })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      return jsonResponse({}, 404)
    })

    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    expect(await within(sidebar).findByText('고모')).toBeInTheDocument()
    expect(screen.getByText(/접근 권한이 없습니다.*403/)).toBeInTheDocument()
    expect(screen.queryByText('가족 화이트리스트 관리')).not.toBeInTheDocument()
    window.history.pushState({}, '', '/')
  })

  it('supports System Admin whitelist CRUD, session revocation, and initial admin protection', async () => {
    let members: AdminMember[] = [
      {
        id: 1,
        email: 'root@family.org',
        display_name: '초기 관리자',
        is_active: true,
        is_system_admin: true,
        is_initial_admin: true,
        active_session_count: 1,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
      {
        id: 2,
        email: 'aunt@family.org',
        display_name: '고모',
        is_active: true,
        is_system_admin: false,
        is_initial_admin: false,
        active_session_count: 2,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (url === '/api/me') {
        return jsonResponse({
          id: 1,
          email: 'root@family.org',
          display_name: '초기 관리자',
          is_system_admin: true,
        })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/admin/members' && method === 'GET') {
        return jsonResponse(members)
      }
      if (url === '/api/admin/members' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          email: string
          display_name: string
          is_system_admin: boolean
        }
        const created: AdminMember = {
          id: 3,
          email: body.email.trim().toLowerCase(),
          display_name: body.display_name.trim(),
          is_active: true,
          is_system_admin: body.is_system_admin,
          is_initial_admin: false,
          active_session_count: 0,
          created_at: '2026-01-02T00:00:00Z',
          updated_at: '2026-01-02T00:00:00Z',
        }
        members = [...members, created]
        return jsonResponse(created, 201)
      }
      const patchMatch = url.match(/^\/api\/admin\/members\/(\d+)$/)
      if (patchMatch && method === 'PATCH') {
        const id = Number(patchMatch[1])
        const body = JSON.parse(String(init?.body)) as Partial<AdminMember>
        members = members.map((m) => (m.id === id ? { ...m, ...body } : m))
        const updated = members.find((m) => m.id === id)
        return jsonResponse(updated)
      }
      const revokeMatch = url.match(/^\/api\/admin\/members\/(\d+)\/revoke-sessions$/)
      if (revokeMatch && method === 'POST') {
        const id = Number(revokeMatch[1])
        const target = members.find((m) => m.id === id)
        const revokedCount = target?.active_session_count ?? 0
        members = members.map((m) => (m.id === id ? { ...m, active_session_count: 0 } : m))
        return jsonResponse({ status: 'ok', revoked_count: revokedCount })
      }
      if (patchMatch && method === 'DELETE') {
        const id = Number(patchMatch[1])
        members = members.filter((m) => m.id !== id)
        return new Response(null, { status: 204 })
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: /앱 설정/ }))
    const appSettingsView = await screen.findByTestId('app-settings-view')
    await user.click(within(appSettingsView).getByRole('tab', { name: '가족 계정' }))

    expect(await screen.findByText('가족 화이트리스트 관리')).toBeInTheDocument()
    expect(await screen.findByText('초기 관리자 (보호됨)')).toBeInTheDocument()
    expect(screen.getByText('aunt@family.org')).toBeInTheDocument()

    // Initial admin buttons are protected (disabled) inside ⋯ menu
    const rootRow = screen.getByTestId('member-row-1')
    await user.click(within(rootRow).getByRole('button', { name: '초기 관리자 관리 메뉴' }))
    expect(rootRow.querySelector('button[data-action="toggle-active"]')).toBeDisabled()
    expect(rootRow.querySelector('button[data-action="toggle-admin"]')).toBeDisabled()
    expect(rootRow.querySelector('button[data-action="delete-member"]')).toBeDisabled()

    // Add a new Member via + 구성원 추가 toggle
    await user.click(screen.getByRole('button', { name: '+ 구성원 추가' }))
    const emailInput = screen.getByLabelText('이메일')
    expect(emailInput).toHaveAttribute('autocomplete', 'email')
    expect(emailInput).toHaveAttribute('autocorrect', 'off')
    expect(emailInput).toHaveAttribute('autocapitalize', 'none')
    expect(emailInput).toHaveAttribute('spellcheck', 'false')
    await user.type(emailInput, 'grandma@family.org')
    await user.type(screen.getByLabelText('호칭'), '할머니')
    await user.click(screen.getByRole('button', { name: '구성원 추가' }))

    expect(await screen.findByText('grandma@family.org')).toBeInTheDocument()
    expect(screen.getByText('할머니')).toBeInTheDocument()

    // Edit display_name of aunt: Esc cancels, IME composing Enter does not submit, normal Enter submits
    const auntRow = screen.getByTestId('member-row-2')
    await user.click(within(auntRow).getByRole('button', { name: '고모 관리 메뉴' }))
    await user.click(auntRow.querySelector('button[data-action="edit-name"]')!)
    const escInput = screen.getByLabelText('새 호칭')
    await user.clear(escInput)
    await user.type(escInput, '임시호칭{Escape}')
    expect(screen.queryByLabelText('새 호칭')).not.toBeInTheDocument()
    expect(screen.getByText('고모')).toBeInTheDocument()

    await user.click(within(auntRow).getByRole('button', { name: '고모 관리 메뉴' }))
    expect(auntRow.querySelector('button[data-action="toggle-active"]')).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    await user.click(auntRow.querySelector('button[data-action="edit-name"]')!)
    const nameInput = screen.getByLabelText('새 호칭')
    expect(nameInput).toHaveClass('min-w-0', 'flex-1')
    expect(within(nameInput.closest('form')!).getByRole('button', { name: '저장' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    expect(within(nameInput.closest('form')!).getByRole('button', { name: '취소' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    expect(screen.getByText('aunt@family.org')).toHaveClass('break-all')
    expect(nameInput.closest('form')).not.toBeNull()
    await user.clear(nameInput)
    await user.type(nameInput, '큰고모')

    // Korean IME composing Enter (isComposing: true or keyCode: 229) must NOT submit
    const composingEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
      isComposing: true,
    })
    nameInput.dispatchEvent(composingEnter)
    expect(screen.getByLabelText('새 호칭')).toBeInTheDocument()

    const safariImeEnter = new KeyboardEvent('keydown', {
      key: 'Enter',
      keyCode: 229,
      bubbles: true,
      cancelable: true,
    })
    nameInput.dispatchEvent(safariImeEnter)
    expect(screen.getByLabelText('새 호칭')).toBeInTheDocument()

    // Normal Enter submits the <form>
    await user.keyboard('{Enter}')
    expect(await screen.findByText('큰고모')).toBeInTheDocument()

    // Toggle active status and admin privilege on aunt
    await user.click(within(screen.getByTestId('member-row-2')).getByRole('button', { name: '큰고모 관리 메뉴' }))
    await user.click(screen.getByTestId('member-row-2').querySelector('button[data-action="toggle-active"]')!)
    expect(await screen.findByText('비활성')).toBeInTheDocument()

    await user.click(within(screen.getByTestId('member-row-2')).getByRole('button', { name: '큰고모 관리 메뉴' }))
    await user.click(screen.getByTestId('member-row-2').querySelector('button[data-action="toggle-admin"]')!)
    await user.click(within(screen.getByTestId('member-row-2')).getByRole('button', { name: '큰고모 관리 메뉴' }))
    expect(await screen.findByTestId('member-row-2')).toHaveTextContent('관리자 해제')

    // Revoke sessions for aunt (menu already open)
    await user.click(screen.getByTestId('member-row-2').querySelector('button[data-action="revoke-sessions"]')!)
    await waitFor(() => {
      expect(screen.getByTestId('member-row-2')).toHaveTextContent('활성 세션: 0')
    })

    // Delete grandma
    await user.click(within(screen.getByTestId('member-row-3')).getByRole('button', { name: '할머니 관리 메뉴' }))
    await user.click(screen.getByTestId('member-row-3').querySelector('button[data-action="delete-member"]')!)
    await waitFor(() => {
      expect(screen.queryByText('grandma@family.org')).not.toBeInTheDocument()
    })
  })
})
