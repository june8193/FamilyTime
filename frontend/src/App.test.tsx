import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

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
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') return jsonResponse({ detail: 'Not authenticated' }, 401)
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      return jsonResponse({}, 404)
    })

    render(<App />)

    expect(await screen.findByRole('heading', { name: 'FamilyTime' })).toBeInTheDocument()
    const loginLink = screen.getByRole('link', { name: 'Google로 로그인' })
    expect(loginLink).toHaveAttribute('href', '/auth/google/login')
    expect(screen.queryByText(/Dev 로그인/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Subject|Tracker/i)).not.toBeInTheDocument()
  })

  it('renders 403 block screen when account is not whitelisted or inactive', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') return jsonResponse({ detail: 'Member is inactive' }, 403)
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      return jsonResponse({}, 404)
    })

    render(<App />)

    expect(await screen.findByText('등록되지 않은 가족 계정입니다')).toBeInTheDocument()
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
    await user.click(ownerButton)

    expect(await screen.findByText('Owner (테스트)')).toBeInTheDocument()
    expect(screen.getByText('owner@familytime.local')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '로그아웃' }))
    await waitFor(() => {
      expect(screen.getByRole('link', { name: 'Google로 로그인' })).toBeInTheDocument()
    })
  })
})
