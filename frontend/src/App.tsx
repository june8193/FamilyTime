import { useCallback, useEffect, useState } from 'react'
import { AdminWhitelistPanel } from './components/AdminWhitelistPanel'

interface MemberProfile {
  id: number
  email: string
  display_name: string
  is_system_admin: boolean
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

export function App() {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' })
  const [devPersonas, setDevPersonas] = useState<DevPersona[]>([])
  const [busyPersona, setBusyPersona] = useState<string | null>(null)

  const loadSession = useCallback(async () => {
    setAuth(await fetchAuthState())
  }, [])

  useEffect(() => {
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
  }, [])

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

  if (auth.status === 'loading') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-slate-900">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">FamilyTime</h1>
          <p className="mt-2 text-sm text-slate-500">세션을 확인하는 중...</p>
        </div>
      </main>
    )
  }

  if (auth.status === 'forbidden') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-slate-900">
        <div className="w-full max-w-sm rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">FamilyTime</h1>
          <p className="mt-3 text-sm font-medium text-rose-700">등록되지 않은 가족 계정입니다</p>
          <p className="mt-2 text-xs text-slate-500">
            가족 화이트리스트에 등록된 계정으로만 이용할 수 있습니다.
          </p>
        </div>
      </main>
    )
  }

  if (auth.status === 'unauthenticated') {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 text-slate-900">
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">FamilyTime</h1>
          <p className="mt-2 text-sm text-slate-600">
            가족 일상을 함께 기록하는 프라이빗 공간
          </p>

          <a
            href="/auth/google/login"
            className="mt-6 inline-flex w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            Google로 로그인
          </a>

          {devPersonas.length > 0 && (
            <section className="mt-6 border-t border-slate-200 pt-5 text-left">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Dev 로그인 (로컬 전용)
              </p>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {devPersonas.map((persona) => (
                  <button
                    key={persona.key}
                    type="button"
                    disabled={busyPersona !== null}
                    onClick={() => void handleDevLogin(persona.key)}
                    className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-medium text-slate-800 transition hover:bg-slate-100 disabled:opacity-50"
                  >
                    {persona.role_label}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>
    )
  }

  const { member } = auth
  const isAdminRoute = window.location.pathname.startsWith('/admin')

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-8 text-slate-900">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">FamilyTime</h1>
            <p className="mt-1 text-sm font-medium text-slate-800">{member.display_name}</p>
            <p className="text-xs text-slate-500">{member.email}</p>
          </div>
          {member.is_system_admin && (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
              System Admin
            </span>
          )}
        </div>

        {isAdminRoute && !member.is_system_admin && (
          <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-center">
            <p className="text-sm font-medium text-rose-700">접근 권한이 없습니다 (403)</p>
            <p className="mt-1 text-xs text-rose-600">
              System Admin 권한이 있는 가족 구성원만 접근할 수 있습니다.
            </p>
          </div>
        )}

        {member.is_system_admin && <AdminWhitelistPanel />}

        <div className="mt-6 flex items-center justify-end border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            로그아웃
          </button>
        </div>
      </div>
    </main>
  )
}

export default App
