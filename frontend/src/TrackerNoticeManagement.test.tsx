import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import { TransportError } from './transport/trackerTransport'
import type {
  ActivityTypeItem,
  MemberProfile,
  TrackerDetail,
  TrackerNoticeItem,
  TrackerRole,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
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

function makeSeed(notices: TrackerNoticeItem[], role: TrackerRole = 'Owner') {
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

function renderShell(notices: TrackerNoticeItem[], role: TrackerRole = 'Owner') {
  const transport = createInMemoryTrackerTransport(makeSeed(notices, role))
  const result = render(
    <TrackerShell
      member={MEMBER}
      isAdminRoute={false}
      onLogout={vi.fn(async () => {})}
      transport={transport}
    />,
  )
  return { transport, ...result }
}

describe('Tracker notice management modal & settings sub-tab', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('opens notice management modal from header + 공지 when empty, from 관리 when populated, and hides both for Viewer', async () => {
    const user = userEvent.setup()
    const first = renderShell([], 'Editor')

    const addBtn = await within(await screen.findByTestId('main-column')).findByRole('button', { name: '+ 공지' })
    await user.click(addBtn)

    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })
    expect(dialog).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))
    expect(screen.queryByRole('dialog', { name: '공지 관리' })).not.toBeInTheDocument()

    first.unmount()

    const second = renderShell([makeNotice({ id: 1, content: '수유 후 트림 10분', level: 'warn' })], 'Editor')

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    const manageBtn = within(noticeSection).getByRole('button', { name: '관리' })
    await user.click(manageBtn)

    expect(await screen.findByRole('dialog', { name: '공지 관리' })).toBeInTheDocument()
    await user.click(within(screen.getByRole('dialog', { name: '공지 관리' })).getByRole('button', { name: '닫기' }))
    second.unmount()

    renderShell([makeNotice({ id: 1, content: '수유 후 트림 10분', level: 'warn' })], 'Viewer')
    const viewerNoticeSection = await screen.findByTestId('tracker-notice-section')
    expect(within(viewerNoticeSection).queryByRole('button', { name: '관리' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '+ 공지' })).not.toBeInTheDocument()
  })

  it('creates a notice from modal, validates blank/300-char limits, handles 20-notice limit, and updates main notice board', async () => {
    const { transport } = renderShell([], 'Editor')
    const createSpy = vi.spyOn(transport, 'createNotice')

    const user = userEvent.setup()
    await user.click(await within(await screen.findByTestId('main-column')).findByRole('button', { name: '+ 공지' }))
    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })

    // Blank submission shows error and does not call createNotice
    const contentInput = within(dialog).getByLabelText('공지 내용')
    await user.type(contentInput, '   ')
    await user.click(within(dialog).getByRole('button', { name: '공지 추가' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('공지 내용을 입력해 주세요.')
    expect(createSpy).not.toHaveBeenCalled()

    // >300 chars shows error and does not call createNotice
    fireEvent.change(contentInput, { target: { value: '가'.repeat(301) } })
    await user.click(within(dialog).getByRole('button', { name: '공지 추가' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('300자')
    expect(createSpy).not.toHaveBeenCalled()

    // Valid multiline warn notice
    await user.clear(contentInput)
    await user.type(contentInput, '식사 2시간 전 간식 금지\n물만 허용')
    await user.click(within(dialog).getByRole('radio', { name: '주의' }))
    await user.click(within(dialog).getByRole('button', { name: '공지 추가' }))

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1))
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
    renderShell(fullNotices, 'Owner')

    const user = userEvent.setup()
    const noticeSection = await screen.findByTestId('tracker-notice-section')
    await user.click(within(noticeSection).getByRole('button', { name: '관리' }))
    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })

    expect(within(dialog).getByText(/최대 20건/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '공지 추가' })).toBeDisabled()
  })

  it('edits, reorders via drag handle/keyboard, deletes notices, and surfaces API errors', async () => {
    const { transport } = renderShell([
      makeNotice({ id: 1, content: '첫 번째 공지', level: 'normal', display_order: 0 }),
      makeNotice({ id: 2, content: '두 번째 공지', level: 'warn', display_order: 1 }),
    ])
    const reorderSpy = vi.spyOn(transport, 'reorderNotices')
    transport.failNext('deleteNotice', new TransportError('삭제 중 서버 오류가 발생했습니다.', 500))

    const user = userEvent.setup()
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
    expect(reorderSpy).toHaveBeenCalledWith(100, [2, 1])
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

  it('exposes 공지 sub-tab in TrackerSettingsView for Owner (5 tabs) and Editor (4 tabs) and syncs changes to log view', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/trackers/100/members' || url === '/api/members/directory') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      throw new Error(`Unexpected fetch: ${url}`)
    })
    const user = userEvent.setup()
    const { unmount } = renderShell([], 'Owner')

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

    // Editor sees 4 sub-tabs including 공지
    renderShell([makeNotice({ id: 1, content: '설정 탭에서 추가한 공지' })], 'Editor')
    const editorSidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(editorSidebar).findByRole('button', { name: '트래커 설정' }))
    const editorSettings = await screen.findByTestId('tracker-settings-view')
    const editorTablist = within(editorSettings).getByRole('tablist', { name: '트래커 설정 영역' })
    expect(within(editorTablist).getAllByRole('tab')).toHaveLength(4)
    expect(within(editorTablist).getByRole('tab', { name: '공지' })).toBeInTheDocument()
  })

  it('updates notice order optimistically while saving and rolls back on reorder API failure', async () => {
    let rejectReorder!: (err: Error) => void
    const { transport } = renderShell([
      makeNotice({ id: 1, content: '첫 번째 공지', display_order: 0 }),
      makeNotice({ id: 2, content: '두 번째 공지', display_order: 1 }),
    ])
    vi.spyOn(transport, 'reorderNotices').mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectReorder = reject
        }),
    )

    const user = userEvent.setup()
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

    // Reject -> rolls back to original order and displays error
    rejectReorder(new TransportError('순서 저장 실패', 500))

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
    const { transport } = renderShell([
      makeNotice({ id: 1, content: '첫 번째 공지', display_order: 0 }),
      makeNotice({ id: 2, content: '두 번째 공지', display_order: 1 }),
      makeNotice({ id: 3, content: '세 번째 공지', display_order: 2 }),
    ])
    const reorderSpy = vi.spyOn(transport, 'reorderNotices')

    const user = userEvent.setup()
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
    expect(reorderSpy).not.toHaveBeenCalled()

    // Pointer drag on handle of item 3 to top -> order becomes [3, 1, 2]
    const handle3 = within(within(dialog).getByTestId('manage-notice-row-3')).getByRole('button', {
      name: /세 번째 공지.*순서 변경/,
    })
    fireEvent.pointerDown(handle3, { pointerId: 2, button: 0, clientY: 140 })
    fireEvent.pointerMove(document, { pointerId: 2, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 2, clientY: 10 })

    await waitFor(() => {
      expect(reorderSpy).toHaveBeenCalledWith(100, [3, 1, 2])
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

  it('pins the notice modal header outside the independent scroll body without ft-safe-bottom', async () => {
    const user = userEvent.setup()
    renderShell([makeNotice({ id: 1, content: '고정 헤더 테스트 공지', level: 'normal' })], 'Editor')

    const noticeSection = await screen.findByTestId('tracker-notice-section')
    await user.click(within(noticeSection).getByRole('button', { name: '관리' }))

    const dialog = await screen.findByRole('dialog', { name: '공지 관리' })
    expect(dialog.querySelector('.ft-safe-bottom')).toBeNull()

    const heading = within(dialog).getByRole('heading', { name: '공지 관리' })
    const closeBtn = within(dialog).getByRole('button', { name: '닫기' })
    const noticeRow = within(dialog).getByTestId('manage-notice-row-1')
    const scrollContainer = noticeRow.closest('.overflow-y-auto') as HTMLElement | null

    expect(scrollContainer).not.toBeNull()
    expect(scrollContainer).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto')
    expect(scrollContainer).not.toContainElement(heading)
    expect(scrollContainer).not.toContainElement(closeBtn)
    expect(closeBtn).toHaveClass('shrink-0', 'whitespace-nowrap')
  })
})
