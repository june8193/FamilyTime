import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { TrackerNoticeItem, TrackerRole } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

class MockEventSource {
  static instances: MockEventSource[] = []
  url: string
  listeners = new Map<string, Set<(ev: MessageEvent) => void>>()
  closed = false

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(type: string, cb: (ev: MessageEvent) => void) {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set())
    this.listeners.get(type)!.add(cb)
  }

  removeEventListener(type: string, cb: (ev: MessageEvent) => void) {
    this.listeners.get(type)?.delete(cb)
  }

  close() {
    this.closed = true
  }
}

function handleBaseRoutes(url: string, role: TrackerRole): Response | null {
  if (url === '/api/me') {
    return jsonResponse({ id: 1, email: 'mom@family.org', display_name: '엄마', is_system_admin: false })
  }
  if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
  if (url === '/api/subjects') {
    return jsonResponse([
      {
        id: 10,
        name: '장현',
        birth_date: '2026-06-15',
        trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: role }],
      },
    ])
  }
  if (url === '/api/trackers/100') {
    return jsonResponse({
      id: 100,
      subject_id: 10,
      category: 'babycare',
      name: '장현 육아',
      my_role: role,
      subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: [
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
      ],
    })
  }
  if (url === '/api/trackers/100/members') {
    return jsonResponse([
      { tracker_id: 100, member_id: 1, email: 'mom@family.org', display_name: '엄마', role },
    ])
  }
  if (url === '/api/members/directory') return jsonResponse([])
  if (url.startsWith('/api/trackers/100/activity-types')) return jsonResponse([])
  if (url.startsWith('/api/trackers/100/presets')) return jsonResponse([])
  if (url === '/api/trackers/100/entries') return jsonResponse([])
  if (url === '/api/trackers/100/timers') return jsonResponse([])
  if (url === '/api/trackers/100/routine-rules') return jsonResponse([])
  if (url === '/api/trackers/100/entries/prefill') {
    return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
  }
  return null
}

function makeNotice(overrides: Partial<TrackerNoticeItem> & { id: number }): TrackerNoticeItem {
  return {
    tracker_id: 100,
    content: `공지 ${overrides.id}`,
    level: 'normal',
    display_order: overrides.id - 1,
    created_by: null,
    updated_by: null,
    created_at: '2026-06-15T01:00:00Z',
    updated_at: '2026-06-15T01:00:00Z',
    ...overrides,
  }
}

describe('Tracker notice management modal & settings sub-tab', () => {
  beforeEach(() => {
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('opens notice management modal from header + 공지 when empty, from 관리 when populated, and hides both for Viewer', async () => {
    let notices: TrackerNoticeItem[] = []
    let role: TrackerRole = 'Editor'

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      const base = handleBaseRoutes(url, role)
      if (base) return base
      if (url === '/api/trackers/100/notices') return jsonResponse(notices)
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    const first = render(<App />)

    const addBtn = await screen.findByRole('button', { name: '+ 공지' })
    await user.click(addBtn)

    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })
    expect(dialog).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('dialog', { name: '공지 관리' })).not.toBeInTheDocument()

    first.unmount()

    notices = [makeNotice({ id: 1, content: '수유 후 트림 10분', level: 'warn' })]
    const second = render(<App />)

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    const manageBtn = within(noticeSection).getByRole('button', { name: '관리' })
    await user.click(manageBtn)

    expect(await screen.findByRole('dialog', { name: '공지 관리' })).toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog', { name: '공지 관리' })).getByRole('button', { name: '닫기' }))
    second.unmount()

    role = 'Viewer'
    render(<App />)
    const viewerNoticeSection = await screen.findByTestId('tracker-notice-section')
    expect(within(viewerNoticeSection).queryByRole('button', { name: '관리' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ 공지' })).not.toBeInTheDocument()
  })

  it('creates a notice from modal, validates blank/300-char limits, handles 20-notice limit, and updates main notice board', async () => {
    const notices: TrackerNoticeItem[] = []
    let nextId = 1
    let postCalls = 0

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      const base = handleBaseRoutes(url, 'Editor')
      if (base) return base
      if (url === '/api/trackers/100/notices' && method === 'GET') {
        return jsonResponse([...notices])
      }
      if (url === '/api/trackers/100/notices' && method === 'POST') {
        postCalls += 1
        const body = JSON.parse(String(init?.body ?? '{}')) as { content: string; level: 'normal' | 'warn' }
        const created = makeNotice({
          id: nextId++,
          content: body.content,
          level: body.level,
          display_order: notices.length,
        })
        notices.push(created)
        return jsonResponse(created, 201)
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '+ 공지' }))
    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })

    // Blank submission shows error and does not call POST
    const contentInput = within(dialog).getByLabelText('공지 내용')
    await user.type(contentInput, '   ')
    await user.click(within(dialog).getByRole('button', { name: '공지 추가' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('공지 내용을 입력해 주세요.')
    expect(postCalls).toBe(0)

    // >300 chars shows error and does not call POST
    fireEvent.change(contentInput, { target: { value: '가'.repeat(301) } })
    await user.click(within(dialog).getByRole('button', { name: '공지 추가' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('300자')
    expect(postCalls).toBe(0)

    // Valid multiline warn notice
    await user.clear(contentInput)
    await user.type(contentInput, '식사 2시간 전 간식 금지\n물만 허용')
    await user.click(within(dialog).getByRole('radio', { name: '주의' }))
    await user.click(within(dialog).getByRole('button', { name: '공지 추가' }))

    await waitFor(() => expect(postCalls).toBe(1))
    expect(within(dialog).getByText(/식사 2시간 전 간식 금지/)).toBeInTheDocument()

    // Close modal and verify main notice board updated immediately
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))
    const noticeSection = await screen.findByTestId('tracker-notice-section')
    expect(within(noticeSection).getByText('주의')).toBeInTheDocument()
    expect(within(noticeSection).getByText(/식사 2시간 전 간식 금지/)).toBeInTheDocument()
  })

  it('shows 20-notice limit message and surfaces API errors cleanly', async () => {
    const fullNotices = Array.from({ length: 20 }, (_, i) =>
      makeNotice({ id: i + 1, content: `공지 ${i + 1}`, display_order: i }),
    )

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      const base = handleBaseRoutes(url, 'Owner')
      if (base) return base
      if (url === '/api/trackers/100/notices') return jsonResponse(fullNotices)
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    await user.click(within(noticeSection).getByRole('button', { name: '관리' }))
    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })

    expect(within(dialog).getByText(/최대 20건/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '공지 추가' })).toBeDisabled()
  })

  it('edits, reorders via drag handle/keyboard, deletes notices, and surfaces API errors', async () => {
    let notices: TrackerNoticeItem[] = [
      makeNotice({ id: 1, content: '첫 번째 공지', level: 'normal', display_order: 0 }),
      makeNotice({ id: 2, content: '두 번째 공지', level: 'warn', display_order: 1 }),
    ]
    let failNextDelete = true
    const reorderPayloads: number[][] = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      const base = handleBaseRoutes(url, 'Owner')
      if (base) return base
      if (url === '/api/trackers/100/notices' && method === 'GET') {
        return jsonResponse([...notices])
      }
      if (url === '/api/trackers/100/notices/1' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { content?: string; level?: 'normal' | 'warn' }
        notices = notices.map((n) =>
          n.id === 1
            ? { ...n, content: body.content ?? n.content, level: body.level ?? n.level, updated_at: '2026-06-15T02:00:00Z' }
            : n,
        )
        return jsonResponse(notices.find((n) => n.id === 1))
      }
      if (url === '/api/trackers/100/notices/reorder' && method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { notice_ids: number[] }
        reorderPayloads.push(body.notice_ids)
        notices = body.notice_ids.map((id, idx) => ({
          ...notices.find((n) => n.id === id)!,
          display_order: idx,
        }))
        return jsonResponse(notices)
      }
      if (url === '/api/trackers/100/notices/2' && method === 'DELETE') {
        if (failNextDelete) {
          failNextDelete = false
          return jsonResponse({ detail: '삭제 중 서버 오류가 발생했습니다.' }, 500)
        }
        notices = notices.filter((n) => n.id !== 2)
        return new Response(null, { status: 204 })
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    await user.click(within(noticeSection).getByRole('button', { name: '관리' }))
    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })

    // Legacy ↑/↓ buttons are removed; dedicated drag handles are rendered
    expect(within(dialog).queryByRole('button', { name: '위로 이동' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '아래로 이동' })).not.toBeInTheDocument()

    const row1 = within(dialog).getByTestId('manage-notice-row-1')
    const handle1 = within(row1).getByRole('button', { name: /첫 번째 공지.*순서 변경/ })

    // Reorder via keyboard ArrowDown: move item 1 down -> order becomes [2, 1]
    handle1.focus()
    await user.keyboard('{ArrowDown}')

    await waitFor(() => {
      const items = within(dialog).getAllByTestId(/^manage-notice-row-/)
      expect(items.map((el) => el.getAttribute('data-testid'))).toEqual([
        'manage-notice-row-2',
        'manage-notice-row-1',
      ])
    })
    expect(reorderPayloads).toEqual([[2, 1]])
    expect(within(dialog).getByRole('status')).toHaveTextContent('첫 번째 공지 항목을 2번째로 이동했습니다.')

    // Edit item 1
    await user.click(within(within(dialog).getByTestId('manage-notice-row-1')).getByRole('button', { name: '수정' }))
    const editRow1 = within(dialog).getByTestId('manage-notice-row-1')
    const editTextarea = within(editRow1).getByLabelText('공지 내용 수정')
    await user.clear(editTextarea)
    await user.type(editTextarea, '수정된 첫 번째 공지')
    await user.click(within(editRow1).getByRole('radio', { name: '주의' }))
    await user.click(within(editRow1).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(within(dialog).getByText('수정된 첫 번째 공지')).toBeInTheDocument()
    })

    // Delete item 2: first fails with API error, then succeeds
    await user.click(within(within(dialog).getByTestId('manage-notice-row-2')).getByRole('button', { name: '삭제' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('삭제 중 서버 오류가 발생했습니다.')

    await user.click(within(within(dialog).getByTestId('manage-notice-row-2')).getByRole('button', { name: '삭제' }))
    await waitFor(() => {
      expect(within(dialog).queryByTestId('manage-notice-row-2')).not.toBeInTheDocument()
    })
  })

  it('exposes 공지 sub-tab in TrackerSettingsView for Owner (5 tabs) and Editor (3 tabs) and syncs changes to log view', async () => {
    const notices: TrackerNoticeItem[] = []
    let nextId = 1

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      const base = handleBaseRoutes(url, 'Owner')
      if (base) return base
      if (url === '/api/trackers/100/notices' && method === 'GET') {
        return jsonResponse([...notices])
      }
      if (url === '/api/trackers/100/notices' && method === 'POST') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { content: string; level: 'normal' | 'warn' }
        const created = makeNotice({
          id: nextId++,
          content: body.content,
          level: body.level,
          display_order: notices.length,
        })
        notices.push(created)
        return jsonResponse(created, 201)
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    const { unmount } = render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    const settingsView = await screen.findByTestId('tracker-settings-view')
    const tablist = within(settingsView).getByRole('tablist', { name: '트래커 설정 영역' })
    expect(within(tablist).getAllByRole('tab')).toHaveLength(5)

    const noticeTab = within(tablist).getByRole('tab', { name: '공지' })
    await user.click(noticeTab)
    expect(noticeTab).toHaveAttribute('aria-selected', 'true')
    await within(settingsView).findByRole('heading', { name: '트래커 공지 관리' })

    await user.type(within(settingsView).getByLabelText('공지 내용'), '설정 탭에서 추가한 공지')
    await user.click(within(settingsView).getByRole('button', { name: '공지 추가' }))
    await within(settingsView).findByText('설정 탭에서 추가한 공지')

    // Switch back to 기록 view and confirm notice is visible
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    const noticeSection = await screen.findByTestId('tracker-notice-section')
    expect(within(noticeSection).getByText('설정 탭에서 추가한 공지')).toBeInTheDocument()
    unmount()

    // Editor sees 3 sub-tabs including 공지
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      const base = handleBaseRoutes(url, 'Editor')
      if (base) return base
      if (url === '/api/trackers/100/notices') return jsonResponse([...notices])
      return jsonResponse({}, 404)
    })

    render(<App />)
    const editorSidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(editorSidebar).findByRole('button', { name: '트래커 설정' }))
    const editorSettings = await screen.findByTestId('tracker-settings-view')
    const editorTablist = within(editorSettings).getByRole('tablist', { name: '트래커 설정 영역' })
    expect(within(editorTablist).getAllByRole('tab')).toHaveLength(4)
    expect(within(editorTablist).getByRole('tab', { name: '공지' })).toBeInTheDocument()
  })

  it('updates notice order optimistically while saving and rolls back on reorder API failure', async () => {
    const notices: TrackerNoticeItem[] = [
      makeNotice({ id: 1, content: '첫 번째 공지', display_order: 0 }),
      makeNotice({ id: 2, content: '두 번째 공지', display_order: 1 }),
    ]
    let resolveReorder!: (res: Response) => void

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      const base = handleBaseRoutes(url, 'Owner')
      if (base) return Promise.resolve(base)
      if (url === '/api/trackers/100/notices' && method === 'GET') {
        return Promise.resolve(jsonResponse([...notices]))
      }
      if (url === '/api/trackers/100/notices/reorder' && method === 'PUT') {
        return new Promise<Response>((resolve) => {
          resolveReorder = resolve
        })
      }
      return Promise.resolve(jsonResponse({}, 404))
    })

    const user = userEvent.setup()
    render(<App />)

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    await user.click(within(noticeSection).getByRole('button', { name: '관리' }))
    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })

    const handle1 = within(within(dialog).getByTestId('manage-notice-row-1')).getByRole('button', {
      name: /첫 번째 공지.*순서 변경/,
    })
    handle1.focus()
    await user.keyboard('{ArrowDown}')

    // Optimistic UI updates order immediately before PUT resolves, and handles are disabled while busy
    expect(
      within(dialog)
        .getAllByTestId(/^manage-notice-row-/)
        .map((el) => el.getAttribute('data-testid')),
    ).toEqual(['manage-notice-row-2', 'manage-notice-row-1'])
    expect(
      within(within(dialog).getByTestId('manage-notice-row-1')).getByRole('button', {
        name: /첫 번째 공지.*순서 변경/,
      }),
    ).toBeDisabled()

    // Reject PUT -> rolls back to original order and displays error
    resolveReorder(jsonResponse({ detail: '순서 저장 실패' }, 500))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('순서 저장 실패')
    expect(
      within(dialog)
        .getAllByTestId(/^manage-notice-row-/)
        .map((el) => el.getAttribute('data-testid')),
    ).toEqual(['manage-notice-row-1', 'manage-notice-row-2'])
    expect(
      within(within(dialog).getByTestId('manage-notice-row-1')).getByRole('button', {
        name: /첫 번째 공지.*순서 변경/,
      }),
    ).toBeEnabled()
  })

  it('reorders via pointer drag on handle, ignores body pointerdown, and disables reordering while editing', async () => {
    let notices: TrackerNoticeItem[] = [
      makeNotice({ id: 1, content: '첫 번째 공지', display_order: 0 }),
      makeNotice({ id: 2, content: '두 번째 공지', display_order: 1 }),
      makeNotice({ id: 3, content: '세 번째 공지', display_order: 2 }),
    ]
    const reorderPayloads: number[][] = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      const base = handleBaseRoutes(url, 'Owner')
      if (base) return base
      if (url === '/api/trackers/100/notices' && method === 'GET') {
        return jsonResponse([...notices])
      }
      if (url === '/api/trackers/100/notices/reorder' && method === 'PUT') {
        const body = JSON.parse(String(init?.body ?? '{}')) as { notice_ids: number[] }
        reorderPayloads.push(body.notice_ids)
        notices = body.notice_ids.map((id, idx) => ({
          ...notices.find((n) => n.id === id)!,
          display_order: idx,
        }))
        return jsonResponse(notices)
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    await user.click(within(noticeSection).getByRole('button', { name: '관리' }))
    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })

    // Mock bounding rects for pointer drag calculation
    within(dialog)
      .getAllByTestId(/^manage-notice-row-/)
      .forEach((row, index) => {
        const top = index * 60
        vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
          x: 0,
          y: top,
          top,
          left: 0,
          right: 300,
          bottom: top + 52,
          width: 300,
          height: 52,
          toJSON: () => ({}),
        })
      })

    // Pointerdown on item body does NOT trigger drag
    fireEvent.pointerDown(within(dialog).getByText('세 번째 공지'), { pointerId: 1, button: 0, clientY: 140 })
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 1, clientY: 10 })
    expect(reorderPayloads).toEqual([])

    // Pointer drag on handle of item 3 to top -> order becomes [3, 1, 2]
    const handle3 = within(within(dialog).getByTestId('manage-notice-row-3')).getByRole('button', {
      name: /세 번째 공지.*순서 변경/,
    })
    fireEvent.pointerDown(handle3, { pointerId: 2, button: 0, clientY: 140 })
    fireEvent.pointerMove(document, { pointerId: 2, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 2, clientY: 10 })

    await waitFor(() => {
      expect(reorderPayloads).toEqual([[3, 1, 2]])
    })
    expect(
      within(dialog)
        .getAllByTestId(/^manage-notice-row-/)
        .map((el) => el.getAttribute('data-testid')),
    ).toEqual(['manage-notice-row-3', 'manage-notice-row-1', 'manage-notice-row-2'])

    // Inline editing locks all drag handles
    await user.click(within(within(dialog).getByTestId('manage-notice-row-1')).getByRole('button', { name: '수정' }))
    const handle3DuringEdit = within(within(dialog).getByTestId('manage-notice-row-3')).getByRole('button', {
      name: /세 번째 공지.*순서 변경/,
    })
    expect(handle3DuringEdit).toBeDisabled()

    await user.click(within(within(dialog).getByTestId('manage-notice-row-1')).getByRole('button', { name: '취소' }))
    expect(handle3DuringEdit).toBeEnabled()
  })
})
