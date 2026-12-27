import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type {
  ActivityTypeItem,
  MemberProfile,
  TrackerDetail,
  TrackerNoticeItem,
  TrackerRole,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

const SLEEP_TYPE: ActivityTypeItem = {
  id: 1,
  tracker_id: null,
  category: 'babycare',
  code: 'sleep',
  name: '수면',
  source_type: 'built-in',
  supports_timer: true,
  display_order: 1,
  field_schema: null,
}

function makeSeed(notices: TrackerNoticeItem[], role: TrackerRole = 'Editor') {
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      category: 'babycare',
      name: '장현 육아',
      birth_date: '2026-06-15',
      my_role: role,
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: [SLEEP_TYPE],
    },
  ]
  return { trackers, notices }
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
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders Option A notice box directly below tracker header and above elapsed summary with badges and preserved line breaks', async () => {
    const transport = createInMemoryTrackerTransport(
      makeSeed([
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
      ]),
    )

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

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
    const warnBadge = within(noticeSection).getByText('주의')
    const infoBadge = within(noticeSection).getByText('안내')
    expect(warnBadge).toHaveClass('rounded-md')
    expect(warnBadge).not.toHaveClass('rounded-full', 'border')
    expect(infoBadge).toHaveClass('rounded-md')
    expect(infoBadge).not.toHaveClass('rounded-full', 'border')
    const noticeList = noticeSection.querySelector('ul')
    expect(noticeList).toHaveClass('rounded-xl', 'divide-y')
    expect(noticeList).not.toHaveClass('border')
    const warnItem = within(noticeSection).getByTestId('notice-item-1')
    expect(warnItem).not.toHaveClass('border')
    const manageBtn = within(noticeSection).getByRole('button', { name: '관리' })
    expect(manageBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(manageBtn).not.toHaveClass('border')
    expect(
      within(noticeSection).getByText(/식사 2시간 전 간식 금지\s+물만 소량 허용 <b>주의<\/b>/),
    ).toBeInTheDocument()
    expect(within(noticeSection).getByText('식사량은 밥 100g, 반찬 100g 기준')).toBeInTheDocument()
    expect(noticeSection.querySelector('b')).toBeNull()
    expect(within(mainColumn).queryByRole('button', { name: '+ 공지' })).not.toBeInTheDocument()
  })

  it('hides notice box when 0 notices exist and shows + 공지 button in tracker header only for Owner/Editor', async () => {
    const editorTransport = createInMemoryTrackerTransport(makeSeed([], 'Editor'))

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={editorTransport}
      />,
    )

    const mainColumn = await screen.findByTestId('main-column')
    await within(mainColumn).findByRole('heading', { name: '장현 육아' })
    expect(screen.queryByTestId('tracker-notice-section')).not.toBeInTheDocument()
    expect(await within(mainColumn).findByRole('button', { name: '+ 공지' })).toBeInTheDocument()

    unmount()

    const viewerTransport = createInMemoryTrackerTransport(makeSeed([], 'Viewer'))

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={viewerTransport}
      />,
    )

    const viewerMain = await screen.findByTestId('main-column')
    await within(viewerMain).findByRole('heading', { name: '장현 육아' })
    expect(within(viewerMain).getByText('읽기 전용')).toBeInTheDocument()
    expect(screen.queryByTestId('tracker-notice-section')).not.toBeInTheDocument()
    expect(within(viewerMain).queryByRole('button', { name: '+ 공지' })).not.toBeInTheDocument()
  })

  it('toggles collapse/expand with 1-line summary and persists collapsed state per tracker in localStorage', async () => {
    const user = userEvent.setup()
    const notices: TrackerNoticeItem[] = [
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

    const transport = createInMemoryTrackerTransport(makeSeed(notices))

    const { unmount } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )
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
    const { unmount: unmountSecond } = render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )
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
    const singleTransport = createInMemoryTrackerTransport(makeSeed([notices[0]]))
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={singleTransport}
      />,
    )
    const singleSection = await screen.findByTestId('tracker-notice-section')
    const singleToggle = within(singleSection).getByRole('button', { name: /공지/ })
    await user.click(singleToggle)
    expect(within(singleSection).queryByText(/외 \d+건/)).not.toBeInTheDocument()
  })

  it('refreshes notices on SSE notices_updated and auto-expands collapsed box when added or modified, but stays collapsed on delete only', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport(
      makeSeed([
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
      ]),
    )

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )
    const noticeSection = await screen.findByTestId('tracker-notice-section')
    const toggleBtn = within(noticeSection).getByRole('button', { name: /공지/ })

    // Collapse the box
    await user.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')
    expect(localStorage.getItem('familytime:notice-collapsed:100')).not.toBeNull()

    // 1. Delete-only SSE event -> stays collapsed
    await transport.deleteNotice(100, 2)
    await act(async () => {
      transport.emitEvent(100, 'notices_updated')
    })
    await waitFor(() => {
      expect(within(noticeSection).getByText('공지 (1)')).toBeInTheDocument()
    })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')

    // 2. New notice added via SSE -> auto-expands & clears localStorage
    const added = await transport.createNotice(100, { content: '새로 추가된 공지', level: 'warn' })
    await act(async () => {
      transport.emitEvent(100, 'notices_updated')
    })
    await waitFor(() => {
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
    })
    expect(within(noticeSection).getByText('새로 추가된 공지')).toBeInTheDocument()
    expect(localStorage.getItem('familytime:notice-collapsed:100')).toBeNull()

    // 2b. Deleting that newly added notice afterwards keeps the box expanded
    await transport.deleteNotice(100, added.id)
    await act(async () => {
      transport.emitEvent(100, 'notices_updated')
    })
    await waitFor(() => {
      expect(within(noticeSection).queryByText('새로 추가된 공지')).not.toBeInTheDocument()
    })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')

    // 3. Collapse again, then modify existing notice via foreground online resync -> auto-expands
    await transport.createNotice(100, { content: '기존 공지 2', level: 'warn' })
    await act(async () => {
      transport.emitEvent(100, 'notices_updated')
    })
    await waitFor(() => {
      expect(within(noticeSection).getByText('기존 공지 2')).toBeInTheDocument()
    })
    await user.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')

    await transport.updateNotice(100, 1, { content: '수정된 기존 공지 1' })
    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => {
      expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
    })
    expect(within(noticeSection).getByText('수정된 기존 공지 1')).toBeInTheDocument()
  })

  it('applies overflow-safe wrapping for mobile viewports', async () => {
    const transport = createInMemoryTrackerTransport(
      makeSeed([
        makeNotice({
          id: 1,
          content: '긴공지사항모바일줄바꿈테스트텍스트',
          level: 'normal',
          display_order: 0,
        }),
      ]),
    )

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )
    const noticeSection = await screen.findByTestId('tracker-notice-section')
    const contentEl = within(noticeSection).getByText('긴공지사항모바일줄바꿈테스트텍스트')
    expect(contentEl).toHaveClass('text-sm', 'break-words', 'whitespace-pre-line')
    expect(within(noticeSection).getByText('공지 (1)')).toHaveClass('text-xs')
  })
})
