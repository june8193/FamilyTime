import { useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { appMetadata } from 'virtual:app-metadata'
import { ErrorBoundary } from './components/ErrorBoundary'
import { LegalPage, type LegalPageVariant } from './components/LegalPage'
import { TrackerShell } from './components/TrackerShell'
import { useDocumentTitle } from './hooks/useDocumentTitle'
import type { MemberProfile } from './types/tracker'
import { formatAppVersionLabel } from './utils/appMetadata'
import { installClientErrorReporter } from './utils/clientErrorReporter'

function getLegalRoute(pathname: string): LegalPageVariant | null {
  const normalized = pathname.replace(/\/+$/, '')
  if (normalized === '/privacy') return 'privacy'
  if (normalized === '/terms') return 'terms'
  return null
}

interface DevPersona {
  key: string
  email: string
  display_name: string
  role_label: string
  is_system_admin: boolean
}

type AuthState =
  | { status: 'loading' }
  | { status: 'unauthenticated' }
  | { status: 'forbidden' }
  | { status: 'authenticated'; member: MemberProfile }

function parseMeResponse(meRes: Response, member: MemberProfile | null): AuthState {
  if (meRes.ok && member) {
    return { status: 'authenticated', member }
  }
  if (meRes.status === 403) {
    return { status: 'forbidden' }
  }
  return { status: 'unauthenticated' }
}

async function fetchAuthState(): Promise<AuthState> {
  try {
    const meRes = await fetch('/api/me', { credentials: 'include' })
    const member = meRes.ok ? ((await meRes.json()) as MemberProfile) : null
    return parseMeResponse(meRes, member)
  } catch {
    return { status: 'unauthenticated' }
  }
}

function AppContent() {
  const legalRoute = getLegalRoute(window.location.pathname)
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' })
  const [devPersonas, setDevPersonas] = useState<DevPersona[]>([])
  const [busyPersona, setBusyPersona] = useState<string | null>(null)

  useDocumentTitle(null, legalRoute === null && auth.status !== 'authenticated')

  const loadSession = useCallback(async () => {
    setAuth(await fetchAuthState())
  }, [])

  useEffect(() => {
    if (legalRoute !== null) return
    let cancelled = false

    async function init() {
      const [nextAuth, devRes] = await Promise.all([
        fetchAuthState(),
        fetch('/auth/dev/personas', { credentials: 'include' }).catch(() => null),
      ])
      if (cancelled) return

      if (devRes?.ok) {
        const devData = (await devRes.json()) as { personas?: DevPersona[] }
        setDevPersonas(devData.personas ?? [])
      } else {
        setDevPersonas([])
      }
      setAuth(nextAuth)
    }

    void init()
    return () => {
      cancelled = true
    }
  }, [legalRoute])

  const handleDevLogin = async (personaKey: string) => {
    setBusyPersona(personaKey)
    try {
      const res = await fetch('/auth/dev/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ persona: personaKey }),
      })
      if (res.ok) {
        await loadSession()
      }
    } finally {
      setBusyPersona(null)
    }
  }

  const handleLogout = async () => {
    await fetch('/auth/logout', { method: 'POST', credentials: 'include' })
    setAuth({ status: 'unauthenticated' })
  }

  if (legalRoute !== null) {
    return <LegalPage variant={legalRoute} />
  }

  if (auth.status === 'loading') {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--ft-bg-canvas)] px-4 text-[var(--ft-text-primary)]">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-8 text-center shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ft-text-primary)]">FamilyTime</h1>
          <p className="mt-2 text-sm text-[var(--ft-text-muted)]">세션을 확인하는 중...</p>
        </div>
      </main>
    )
  }

  if (auth.status === 'forbidden') {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--ft-bg-canvas)] px-4 text-[var(--ft-text-primary)]">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--ft-danger-border)] bg-[var(--ft-bg-surface)] p-8 text-center shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ft-text-primary)]">FamilyTime</h1>
          <p className="mt-3 text-sm font-medium text-[var(--ft-danger-text)]">등록되지 않은 가족 계정입니다</p>
          <p className="mt-2 text-xs text-[var(--ft-text-muted)]">
            가족 화이트리스트에 등록된 계정으로만 이용할 수 있습니다.
          </p>
        </div>
      </main>
    )
  }

  if (auth.status === 'unauthenticated') {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-[var(--ft-bg-canvas)] px-4 text-[var(--ft-text-primary)]">
        <div className="w-full max-w-sm rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-8 text-center shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--ft-text-primary)]">FamilyTime</h1>
          <p className="mt-2 text-sm text-[var(--ft-text-secondary)]">
            가족 일상을 함께 기록하는 프라이빗 공간
          </p>

          <a
            href="/auth/google/login"
            className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-[var(--ft-accent)] px-4 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
          >
            Google로 로그인
          </a>

          {devPersonas.length > 0 && (
            <section className="mt-6 border-t border-[var(--ft-border)] pt-5 text-left">
              <p className="text-xs font-medium uppercase tracking-wider text-[var(--ft-text-muted)]">
                Dev 로그인 (로컬 전용)
              </p>
              <div className="mt-2.5 grid grid-cols-1 gap-2 min-[360px]:grid-cols-3">
                {devPersonas.map((persona) => (
                  <button
                    key={persona.key}
                    type="button"
                    disabled={busyPersona !== null}
                    onClick={() => void handleDevLogin(persona.key)}
                    className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2.5 py-2 text-xs font-medium text-[var(--ft-text-primary)] transition hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
                  >
                    {persona.role_label}
                  </button>
                ))}
              </div>
            </section>
          )}

          <footer className="mt-6 flex flex-col items-center gap-2 border-t border-[var(--ft-border)] pt-4 text-xs text-[var(--ft-text-muted)]">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
              <a href="/guide" className="transition hover:text-[var(--ft-text-primary)]">
                사용법 안내
              </a>
              <span aria-hidden="true" className="text-[var(--ft-border-strong)]">
                ·
              </span>
              <a href="/privacy" className="transition hover:text-[var(--ft-text-primary)]">
                개인정보처리방침
              </a>
              <span aria-hidden="true" className="text-[var(--ft-border-strong)]">
                ·
              </span>
              <a href="/terms" className="transition hover:text-[var(--ft-text-primary)]">
                서비스 약관
              </a>
            </div>
            <p className="text-[11px] tabular-nums text-[var(--ft-text-muted)]">
              {formatAppVersionLabel(appMetadata)}
            </p>
          </footer>
        </div>
      </main>
    )
  }

  const { member } = auth
  const isAdminRoute = window.location.pathname.startsWith('/admin')

  return (
    <TrackerShell
      member={member}
      isAdminRoute={isAdminRoute}
      onLogout={handleLogout}
    />
  )
}

export function App() {
  useLayoutEffect(() => {
    return installClientErrorReporter()
  }, [])

  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  )
}

export default App
