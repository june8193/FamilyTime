import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

describe('Legal pages (/privacy and /terms)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    window.history.pushState({}, '', '/')
  })

  it('renders /privacy immediately without calling fetch', () => {
    window.history.pushState({}, '', '/privacy')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: '개인정보처리방침' })).toBeInTheDocument()
    expect(screen.getAllByText(/Google OAuth/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/이메일/).length).toBeGreaterThan(0)
    expect(screen.getByText(/화이트리스트/)).toBeInTheDocument()
    expect(screen.getByText(/자체 호스팅/)).toBeInTheDocument()

    expect(screen.getByRole('link', { name: /앱으로 돌아가기/ })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: '서비스 약관' })).toHaveAttribute('href', '/terms')
    expect(document.title).toBe('FamilyTime - 개인정보처리방침')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('renders /privacy/ with trailing slash', () => {
    window.history.pushState({}, '', '/privacy/')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: '개인정보처리방침' })).toBeInTheDocument()
    expect(document.title).toBe('FamilyTime - 개인정보처리방침')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('renders /terms and /terms/ immediately without calling fetch', () => {
    window.history.pushState({}, '', '/terms')
    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const { unmount } = render(<App />)

    expect(screen.getByRole('heading', { level: 1, name: '서비스 약관' })).toBeInTheDocument()
    expect(screen.getByText(/화이트리스트/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /앱으로 돌아가기/ })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: '개인정보처리방침' })).toHaveAttribute('href', '/privacy')
    expect(document.title).toBe('FamilyTime - 이용약관')
    expect(fetchSpy).not.toHaveBeenCalled()

    unmount()
    expect(document.title).toBe('FamilyTime')

    window.history.pushState({}, '', '/terms/')
    render(<App />)
    expect(screen.getByRole('heading', { level: 1, name: '서비스 약관' })).toBeInTheDocument()
    expect(document.title).toBe('FamilyTime - 이용약관')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('renders links to /privacy and /terms on the unauthenticated login screen', async () => {
    window.history.pushState({}, '', '/')
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/me') {
        return new Response(JSON.stringify({ detail: 'Not authenticated' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      return new Response(JSON.stringify({ detail: 'Not Found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    render(<App />)

    expect(await screen.findByRole('link', { name: 'Google로 로그인' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '개인정보처리방침' })).toHaveAttribute('href', '/privacy')
    expect(screen.getByRole('link', { name: '서비스 약관' })).toHaveAttribute('href', '/terms')
  })
})
