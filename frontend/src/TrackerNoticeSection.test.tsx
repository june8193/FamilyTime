import { act, render, screen, waitFor, within } from '@testing-library/react'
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

  emit(type: string, data: unknown) {
    const ev = new MessageEvent(type, { data: JSON.stringify(data) })
    for (const cb of this.listeners.get(type) ?? []) {
      cb(ev)
    }
  }

  close() {
    this.closed = true
  }
}

function handleBaseRoutes(url: string, role: TrackerRole = 'Editor'): Response | null {
  if (url === '/api/me') {
    return jsonResponse({ id: 2, email: 'mom@family.org', display_name: '엄마', is_system_admin: false })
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
  if (url === '/api/trackers/100/entries') return jsonResponse([])
  if (url === '/api/trackers/100/timers') return jsonResponse([])
  if (url === '/api/trackers/100/routine-rules') return jsonResponse([])
  if (url === '/api/trackers/100/entries/prefill') {
    return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
  }
  return null
}

function mockTrackerFetch(
  getNotices: () => TrackerNoticeItem[],
  role: TrackerRole = 'Editor',
) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    const base = handleBaseRoutes(url, role)
    if (base) return base
    if (url === '/api/trackers/100/notices') return jsonResponse(getNotices())
    return jsonResponse({}, 404)
  })
}

function makeNotice(overrides: Partial<TrackerNoticeItem> = {}): TrackerNoticeItem {
  return {
    id: 1,
    tracker_id: 100,
    content: '기본 공지 내용',
    level: 'normal',
    display_order: 0,
    created_by: 1,
    updated_by: 1,
    created_at: '2026-12-18T00:00:00Z',
    updated_at: '2026-12-18T00:00:00Z',
    ...overrides,
  }
}

describe('Tracker Notice Section (Option A)', () => {
  beforeEach(() => {
    localStorage.clear()
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('renders Option A notice box directly below tracker header and above elapsed summary with badges and preserved line breaks', async () => {
    mockTrackerFetch(() => [
      makeNotice({
        id: 1,
        content: '식사 2시간 전 간식 금지\n물만 소량 허용 <b>주의</b>',
        level: 'warn',
        display_order: 0,
      }),
      makeNotice({
        id: 2,
        content: '식사량은 밥 100g, 반찬 100g 기준',
        level: 'normal',
        display_order: 1,
        created_by: 2,
        updated_by: 2,
        created_at: '2026-12-18T00:10:00Z',
        updated_at: '2026-12-18T00:10:00Z',
      }),
    ])

    render(<App />)

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    const mainColumn = screen.getByTestId('main-column')
    const trackerHeading = within(mainColumn).getByRole('heading', { name: '장현 육아' })
    const elapsedRegion = within(mainColumn).getByRole('region', { name: '경과 요약' })

    // Placement: Tracker header -> Notice Section -> Elapsed Summary Banner
    expect(
      trackerHeading.compareDocumentPosition(noticeSection) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      noticeSection.compareDocumentPosition(elapsedRegion) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    // Badges & multiline plain text (no HTML parsing)
    expect(within(noticeSection).getByText('주의')).toBeInTheDocument()
    expect(within(noticeSection).getByText('안내')).toBeInTheDocument()
    expect(
      within(noticeSection).getByText(/식사 2시간 전 간식 금지\s+물만 소량 허용 <b>주의<\/b>/),
    ).toBeInTheDocument()
    expect(within(noticeSection).getByText('식사량은 밥 100g, 반찬 100g 기준')).toBeInTheDocument()
    expect(noticeSection.querySelector('b')).toBeNull()
    expect(within(mainColumn).queryByRole('button', { name: '+ 공지' })).not.toBeInTheDocument()
  })

  it('hides notice box when 0 notices exist and shows + 공지 button in tracker header only for Owner/Editor', async () => {
    mockTrackerFetch(() => [], 'Editor')

    const { unmount } = render(<App />)

    const mainColumn = await screen.findByTestId('main-column')
    await within(mainColumn).findByRole('heading', { name: '장현 육아' })
    expect(screen.queryByTestId('tracker-notice-section')).not.toBeInTheDocument()
    expect(await within(mainColumn).findByRole('button', { name: '+ 공지' })).toBeInTheDocument()

    unmount()

    mockTrackerFetch(() => [], 'Viewer')

    render(<App />)

    const viewerMain = await screen.findByTestId('main-column')
    await within(viewerMain).findByRole('heading', { name: '장현 육아' })
    expect(within(viewerMain).getByText('읽기 전용')).toBeInTheDocument()
    expect(screen.queryByTestId('tracker-notice-section')).not.toBeInTheDocument()
    expect(within(viewerMain).queryByRole('button', { name: '+ 공지' })).not.toBeInTheDocument()
  })

  it('toggles collapse/expand with 1-line summary and persists collapsed state per tracker in localStorage', async () => {
    const user = userEvent.setup()
    let notices: TrackerNoticeItem[] = [
      makeNotice({
        id: 1,
        content: '식사 2시간 전 간식 금지\n물만 소량 허용',
        level: 'warn',
        display_order: 0,
      }),
      makeNotice({
        id: 2,
        content: '식사량은 밥 100g',
        level: 'normal',
        display_order: 1,
        created_by: 2,
        updated_by: 2,
        created_at: '2026-12-18T00:10:00Z',
        updated_at: '2026-12-18T00:10:00Z',
      }),
    ]

    mockTrackerFetch(() => notices)

    const { unmount } = render(<App />)
    const noticeSection = await screen.findByTestId('tracker-notice-section')
    const toggleBtn = within(noticeSection).getByRole('button', { name: /공지/ })

    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
    expect(within(noticeSection).getByText('식사량은 밥 100g')).toBeInTheDocument()

    // Collapse
    await user.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')
    expect(within(noticeSection).queryByText('식사량은 밥 100g')).not.toBeInTheDocument()
    expect(within(noticeSection).getByText(/식사 2시간 전 간식 금지/)).toBeInTheDocument()
    expect(within(noticeSection).getByText(/외 1건/)).toBeInTheDocument()

    // Remount persists collapsed state
    unmount()
    const { unmount: unmountSecond } = render(<App />)
    const remountedSection = await screen.findByTestId('tracker-notice-section')
    const remountedToggle = within(remountedSection).getByRole('button', { name: /공지/ })
    expect(remountedToggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(remountedSection).queryByText('식사량은 밥 100g')).not.toBeInTheDocument()

    // Expand again
    await user.click(remountedToggle)
    expect(remountedToggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(remountedSection).getByText('식사량은 밥 100g')).toBeInTheDocument()

    // Single notice collapsed state omits '외 0건'
    unmountSecond()
    notices = [notices[0]]
    render(<App />)
    const singleSection = await screen.findByTestId('tracker-notice-section')
    const singleToggle = within(singleSection).getByRole('button', { name: /공지/ })
    await user.click(singleToggle)
    expect(within(singleSection).queryByText(/외 \d+건/)).not.toBeInTheDocument()
  })

  it('refreshes notices on SSE notices_updated and auto-expands collapsed box when added or modified, but stays collapsed on delete only', async () => {
    const user = userEvent.setup()
    let notices: TrackerNoticeItem[] = [
      makeNotice({
        id: 1,
        content: '기존 공지 1',
        level: 'normal',
        display_order: 0,
      }),
      makeNotice({
        id: 2,
        content: '기존 공지 2',
        level: 'warn',
        display_order: 1,
        created_at: '2026-12-18T00:05:00Z',
        updated_at: '2026-12-18T00:05:00Z',
      }),
    ]

    mockTrackerFetch(() => notices)

    render(<App />)
    const noticeSection = await screen.findByTestId('tracker-notice-section')
    const toggleBtn = within(noticeSection).getByRole('button', { name: /공지/ })

    // Collapse the box
    await user.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')
    expect(localStorage.getItem('familytime:notice-collapsed:100')).not.toBeNull()

    // 1. Delete-only SSE event -> stays collapsed
    notices = [notices[0]]
    await act(async () => {
      MockEventSource.instances[0]?.emit('notices_updated', {
        tracker_id: 100,
        reason: 'deleted',
        notice_id: 2,
      })
    })
    await waitFor(() => {
      expect(within(noticeSection).getByText('공지 (1)')).toBeInTheDocument()
    })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')

    // 2. New notice added via SSE -> auto-expands & clears localStorage
    notices = [
      ...notices,
      makeNotice({
        id: 3,
        content: '새로 추가된 공지',
        level: 'warn',
        display_order: 1,
        created_at: '2026-12-18T01:00:00Z',
        updated_at: '2026-12-18T01:00:00Z',
      }),
    ]
    await act(async () => {
      MockEventSource.instances[0]?.emit('notices_updated', {
        tracker_id: 100,
        reason: 'created',
        notice_id: 3,
      })
    })
    await waitFor(() => {
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
    })
    expect(within(noticeSection).getByText('새로 추가된 공지')).toBeInTheDocument()
    expect(localStorage.getItem('familytime:notice-collapsed:100')).toBeNull()

    // 2b. Deleting that newly added notice afterwards keeps the box expanded
    notices = [notices[0]]
    await act(async () => {
      MockEventSource.instances[0]?.emit('notices_updated', {
        tracker_id: 100,
        reason: 'deleted',
        notice_id: 3,
      })
    })
    await waitFor(() => {
      expect(within(noticeSection).queryByText('새로 추가된 공지')).not.toBeInTheDocument()
    })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')

    // 3. Collapse again, then modify existing notice via foreground online resync -> auto-expands
    notices = [
      notices[0],
      makeNotice({
        id: 2,
        content: '기존 공지 2',
        level: 'warn',
        display_order: 1,
        created_at: '2026-12-18T00:05:00Z',
        updated_at: '2026-12-18T00:05:00Z',
      }),
    ]
    await act(async () => {
      MockEventSource.instances[0]?.emit('notices_updated', {
        tracker_id: 100,
        reason: 'created',
        notice_id: 2,
      })
    })
    await waitFor(() => {
      expect(within(noticeSection).getByText('기존 공지 2')).toBeInTheDocument()
    })
    await user.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')

    notices = [
      {
        ...notices[0],
        content: '수정된 기존 공지 1',
        updated_at: '2026-12-18T02:00:00Z',
      },
      notices[1],
    ]
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => {
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
    })
    expect(within(noticeSection).getByText('수정된 기존 공지 1')).toBeInTheDocument()
  })

  it('applies largeTextMode typography and overflow-safe wrapping for mobile viewports', async () => {
    localStorage.setItem('familytime:large-text', 'true')
    mockTrackerFetch(() => [
      makeNotice({
        id: 1,
        content: '큰글씨모드공지사항테스트텍스트',
        level: 'normal',
        display_order: 0,
      }),
    ])

    render(<App />)
    const noticeSection = await screen.findByTestId('tracker-notice-section')
    const contentEl = within(noticeSection).getByText('큰글씨모드공지사항테스트텍스트')
    expect(contentEl).toHaveClass('text-base', 'break-words', 'whitespace-pre-line')
    expect(within(noticeSection).getByText('공지 (1)')).toHaveClass('text-sm')
  })
})
