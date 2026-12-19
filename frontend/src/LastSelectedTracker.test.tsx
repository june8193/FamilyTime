import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

interface MockTracker {
  id: number
  subject_id: number
  category: 'babycare' | 'diet' | 'exercise'
  name: string
  my_role: 'Owner' | 'Editor' | 'Viewer'
}

interface MockSubject {
  id: number
  name: string
  birth_date: string | null
  trackers: MockTracker[]
}

function makeTrackerDetail(tracker: MockTracker, subjectName: string) {
  return {
    ...tracker,
    subject: { id: tracker.subject_id, name: subjectName, birth_date: '2026-06-15' },
    created_at: '2026-06-15T00:00:00Z',
    updated_at: '2026-06-15T00:00:00Z',
    activity_types: [
      {
        id: 1,
        tracker_id: null,
        category: tracker.category,
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 1,
        field_schema: null,
      },
    ],
  }
}

interface MockMember {
  id: number
  email: string
  display_name: string
}

function setupMockFetch(options: {
  member: MockMember | (() => MockMember | null)
  subjects: MockSubject[] | (() => MockSubject[])
  onRequest?: (url: string, method: string, init?: RequestInit) => Response | undefined
}) {
  const requestedTrackerIds: number[] = []

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const override = options.onRequest?.(url, method, init)
    if (override) return override

    if (url === '/api/me') {
      const member = typeof options.member === 'function' ? options.member() : options.member
      return member
        ? jsonResponse({ ...member, is_system_admin: false })
        : jsonResponse({ detail: 'Unauthorized' }, 401)
    }
    if (url === '/auth/dev/personas') {
      return jsonResponse({ detail: 'Not Found' }, 404)
    }
    const subjects = typeof options.subjects === 'function' ? options.subjects() : options.subjects
    if (url === '/api/subjects' && method === 'GET') {
      return jsonResponse(subjects)
    }
    const trackerMatch = url.match(/^\/api\/trackers\/(\d+)$/)
    if (trackerMatch) {
      const trackerId = Number(trackerMatch[1])
      requestedTrackerIds.push(trackerId)
      for (const subject of subjects) {
        const found = subject.trackers.find((t) => t.id === trackerId)
        if (found) {
          return jsonResponse(makeTrackerDetail(found, subject.name))
        }
      }
      return jsonResponse({ detail: 'Not Found' }, 404)
    }
    if (url.match(/^\/api\/trackers\/\d+\/(entries|prefill|timers|routine-rules|notices|presets|activity-types)/)) {
      return jsonResponse([])
    }
    return jsonResponse({}, 404)
  })

  return { requestedTrackerIds }
}

describe('Last selected tracker persistence and fallback', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('restores saved tracker ID on mount regardless of Tracker Role (Owner, Editor, Viewer)', async () => {
    const subjects: MockSubject[] = [
      {
        id: 10,
        name: '장현',
        birth_date: '2026-06-15',
        trackers: [
          { id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' },
          { id: 101, subject_id: 10, category: 'diet', name: '장현 식단', my_role: 'Editor' },
          { id: 102, subject_id: 10, category: 'exercise', name: '장현 운동', my_role: 'Viewer' },
        ],
      },
    ]

    localStorage.setItem('familytime:last-tracker:2', '102')
    const { requestedTrackerIds } = setupMockFetch({
      member: { id: 2, email: 'mom@family.org', display_name: '엄마' },
      subjects,
    })

    render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    expect(await within(mainColumn).findByRole('heading', { name: '장현 운동' })).toBeInTheDocument()
    expect(requestedTrackerIds).toContain(102)
    expect(requestedTrackerIds).not.toContain(100)
  })

  it('persists newly selected tracker ID to localStorage and restores it on remount', async () => {
    const user = userEvent.setup()
    const subjects: MockSubject[] = [
      {
        id: 10,
        name: '장현',
        birth_date: '2026-06-15',
        trackers: [
          { id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' },
          { id: 101, subject_id: 10, category: 'diet', name: '장현 식단', my_role: 'Editor' },
        ],
      },
    ]

    setupMockFetch({
      member: { id: 1, email: 'dad@family.org', display_name: '아빠' },
      subjects,
    })

    const { unmount } = render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    expect(await within(mainColumn).findByRole('heading', { name: '장현 육아' })).toBeInTheDocument()

    const sidebar = screen.getByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /장현 식단/ }))

    expect(await within(mainColumn).findByRole('heading', { name: '장현 식단' })).toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:1')).toBe('101')

    unmount()
    render(<App />)

    const remountedMain = await screen.findByTestId('main-column')
    expect(await within(remountedMain).findByRole('heading', { name: '장현 식단' })).toBeInTheDocument()
  })

  it('updates localStorage when Member creates a new tracker and auto-switches to it', async () => {
    const user = userEvent.setup()
    const subjects: MockSubject[] = [
      {
        id: 10,
        name: '장현',
        birth_date: '2026-06-15',
        trackers: [
          { id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' },
        ],
      },
    ]

    setupMockFetch({
      member: { id: 1, email: 'dad@family.org', display_name: '아빠' },
      subjects,
      onRequest: (url, method, init) => {
        if (url === '/api/members/directory') return jsonResponse([])
        if (url === '/api/trackers' && method === 'POST') {
          const body = JSON.parse(String(init?.body ?? '{}')) as { subject_id: number; name: string }
          const created: MockTracker = {
            id: 103,
            subject_id: body.subject_id,
            category: 'babycare',
            name: body.name,
            my_role: 'Owner',
          }
          subjects[0].trackers.push(created)
          return jsonResponse(created, 201)
        }
        return undefined
      },
    })

    render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    expect(await within(mainColumn).findByRole('heading', { name: '장현 육아' })).toBeInTheDocument()

    const sidebar = screen.getByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '+ 새 트래커' }))

    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText(/트래커 이름/), '장현 새 트래커')
    await user.click(within(dialog).getByRole('button', { name: '생성' }))

    expect(await within(mainColumn).findByRole('heading', { name: '장현 새 트래커' })).toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:1')).toBe('103')
  })

  it('preserves key across logout/re-login and isolates keys between different Members', async () => {
    const user = userEvent.setup()
    let currentMember: { id: number; email: string; display_name: string } | null = {
      id: 1,
      email: 'dad@family.org',
      display_name: '아빠',
    }
    const subjectsByMember: Record<number, MockSubject[]> = {
      1: [
        {
          id: 10,
          name: '장현',
          birth_date: '2026-06-15',
          trackers: [
            { id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' },
            { id: 101, subject_id: 10, category: 'diet', name: '장현 식단', my_role: 'Owner' },
          ],
        },
      ],
      2: [
        {
          id: 20,
          name: '장준',
          birth_date: '2024-01-10',
          trackers: [
            { id: 200, subject_id: 20, category: 'babycare', name: '장준 육아', my_role: 'Owner' },
            { id: 201, subject_id: 20, category: 'exercise', name: '장준 운동', my_role: 'Editor' },
          ],
        },
      ],
    }

    setupMockFetch({
      member: () => currentMember,
      subjects: () => (currentMember ? subjectsByMember[currentMember.id] : []),
      onRequest: (url, method, init) => {
        if (url === '/auth/dev/personas') {
          return jsonResponse({
            personas: [
              { key: 'dad', email: 'dad@family.org', display_name: '아빠', role_label: '아빠', is_system_admin: false },
              { key: 'mom', email: 'mom@family.org', display_name: '엄마', role_label: '엄마', is_system_admin: false },
            ],
          })
        }
        if (url === '/auth/dev/login' && method === 'POST') {
          const body = JSON.parse(String(init?.body ?? '{}')) as { persona: string }
          currentMember =
            body.persona === 'dad'
              ? { id: 1, email: 'dad@family.org', display_name: '아빠' }
              : { id: 2, email: 'mom@family.org', display_name: '엄마' }
          return jsonResponse({ ok: true })
        }
        if (url === '/auth/logout' && method === 'POST') {
          currentMember = null
          return jsonResponse({ ok: true })
        }
        return undefined
      },
    })

    render(<App />)

    // Member 1 selects 101
    const mainColumn = await screen.findByTestId('main-column')
    expect(await within(mainColumn).findByRole('heading', { name: '장현 육아' })).toBeInTheDocument()
    await user.click(within(screen.getByTestId('desktop-sidebar')).getByRole('button', { name: /장현 식단/ }))
    expect(await within(mainColumn).findByRole('heading', { name: '장현 식단' })).toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:1')).toBe('101')

    // Logout preserves key
    await user.click(within(screen.getByTestId('desktop-sidebar')).getByRole('button', { name: '로그아웃' }))
    expect(await screen.findByRole('button', { name: /엄마/ })).toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:1')).toBe('101')

    // Member 2 logs in and selects 201 without affecting Member 1's key
    await user.click(screen.getByRole('button', { name: /엄마/ }))
    const member2Main = await screen.findByTestId('main-column')
    expect(await within(member2Main).findByRole('heading', { name: '장준 육아' })).toBeInTheDocument()
    await user.click(within(screen.getByTestId('desktop-sidebar')).getByRole('button', { name: /장준 운동/ }))
    expect(await within(member2Main).findByRole('heading', { name: '장준 운동' })).toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:2')).toBe('201')
    expect(localStorage.getItem('familytime:last-tracker:1')).toBe('101')

    // Member 1 logs back in -> 101 is restored
    await user.click(within(screen.getByTestId('desktop-sidebar')).getByRole('button', { name: '로그아웃' }))
    await user.click(await screen.findByRole('button', { name: /아빠/ }))
    const member1AgainMain = await screen.findByTestId('main-column')
    expect(await within(member1AgainMain).findByRole('heading', { name: '장현 식단' })).toBeInTheDocument()
  })

  it('falls back silently to first accessible tracker and updates localStorage when saved ID is missing or corrupt', async () => {
    const subjects: MockSubject[] = [
      {
        id: 10,
        name: '장현',
        birth_date: '2026-06-15',
        trackers: [
          { id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' },
          { id: 101, subject_id: 10, category: 'diet', name: '장현 식단', my_role: 'Editor' },
        ],
      },
    ]

    localStorage.setItem('familytime:last-tracker:1', '999')
    setupMockFetch({
      member: { id: 1, email: 'dad@family.org', display_name: '아빠' },
      subjects,
    })

    const { unmount } = render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    expect(await within(mainColumn).findByRole('heading', { name: '장현 육아' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:1')).toBe('100')

    unmount()
    localStorage.setItem('familytime:last-tracker:1', 'invalid-id')
    render(<App />)

    const secondMain = await screen.findByTestId('main-column')
    expect(await within(secondMain).findByRole('heading', { name: '장현 육아' })).toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:1')).toBe('100')
  })

  it('falls back silently to empty state and removes localStorage key when no trackers are accessible', async () => {
    localStorage.setItem('familytime:last-tracker:1', '999')
    setupMockFetch({
      member: { id: 1, email: 'dad@family.org', display_name: '아빠' },
      subjects: [],
    })

    render(<App />)

    expect(await screen.findByText('새 대상자와 트래커를 만들어 기록을 시작하세요.')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:1')).toBeNull()
  })

  it('preserves localStorage key when /api/subjects fails', async () => {
    localStorage.setItem('familytime:last-tracker:1', '101')
    setupMockFetch({
      member: { id: 1, email: 'dad@family.org', display_name: '아빠' },
      subjects: [],
      onRequest: (url) => (url === '/api/subjects' ? jsonResponse({ detail: 'Server Error' }, 500) : undefined),
    })

    render(<App />)

    expect(await screen.findByText('새 대상자와 트래커를 만들어 기록을 시작하세요.')).toBeInTheDocument()
    expect(localStorage.getItem('familytime:last-tracker:1')).toBe('101')
  })

  it('degrades gracefully when localStorage getItem, setItem, and removeItem throw errors', async () => {
    const user = userEvent.setup()
    const subjects: MockSubject[] = [
      {
        id: 10,
        name: '장현',
        birth_date: '2026-06-15',
        trackers: [
          { id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' },
          { id: 101, subject_id: 10, category: 'diet', name: '장현 식단', my_role: 'Editor' },
        ],
      },
    ]

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })

    setupMockFetch({
      member: { id: 1, email: 'dad@family.org', display_name: '아빠' },
      subjects,
    })

    const { unmount } = render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    expect(await within(mainColumn).findByRole('heading', { name: '장현 육아' })).toBeInTheDocument()

    await user.click(within(screen.getByTestId('desktop-sidebar')).getByRole('button', { name: /장현 식단/ }))
    expect(await within(mainColumn).findByRole('heading', { name: '장현 식단' })).toBeInTheDocument()

    unmount()
    setupMockFetch({
      member: { id: 1, email: 'dad@family.org', display_name: '아빠' },
      subjects: [],
    })
    render(<App />)
    expect(await screen.findByText('새 대상자와 트래커를 만들어 기록을 시작하세요.')).toBeInTheDocument()
  })
})
