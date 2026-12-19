import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { TrackerSettingsView } from './components/TrackerSettingsView'
import { createToastController } from './controllers/toastController'
import { createTrackerLiveStore } from './stores/trackerLiveStore'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type {
  ActivityTypeItem,
  MemberProfile,
  SubjectWithTrackers,
  TrackerDetail,
  TrackerRole,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'dad@family.org',
  display_name: '아빠',
  is_system_admin: false,
}

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
    id: 3,
    tracker_id: null,
    category: 'babycare',
    code: 'formula',
    name: '분유',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 3,
    field_schema: null,
  },
]

function makeTransport(role: TrackerRole = 'Owner') {
  const subjects: SubjectWithTrackers[] = [
    {
      id: 10,
      name: '장현',
      birth_date: '2026-06-15',
      trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: role }],
    },
  ]
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      subject_id: 10,
      category: 'babycare',
      name: '장현 육아',
      my_role: role,
      subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: ACTIVITY_TYPES,
    },
  ]
  return createInMemoryTrackerTransport({ subjects, trackers })
}

function stubMemberFetch(role: TrackerRole) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/trackers/100/members') {
      return new Response(
        JSON.stringify([
          {
            tracker_id: 100,
            member_id: 1,
            email: 'dad@family.org',
            display_name: '아빠',
            role,
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      )
    }
    if (url === '/api/members/directory') {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    throw new Error(`Unexpected fetch in transport test: ${url}`)
  })
}

function renderShell(role: TrackerRole = 'Owner') {
  if (role === 'Owner') {
    stubMemberFetch(role)
  }
  return render(
    <TrackerShell
      member={MEMBER}
      isAdminRoute={false}
      onLogout={vi.fn(async () => {})}
      transport={makeTransport(role)}
    />,
  )
}

describe('TrackerSettingsView role-based inline sub-tabs', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders 4 sub-tabs for Owner, defaults to 기본 · 권한, and switches exclusively with click and keyboard', async () => {
    const user = userEvent.setup()
    renderShell('Owner')

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    const settingsView = await screen.findByTestId('tracker-settings-view')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const tablist = within(settingsView).getByRole('tablist', { name: '트래커 설정 영역' })
    const basicTab = within(tablist).getByRole('tab', { name: '기본 · 권한' })
    const activitiesTab = within(tablist).getByRole('tab', { name: '활동 관리' })
    const presetsTab = within(tablist).getByRole('tab', { name: '입력 프리셋' })
    const routineRulesTab = within(tablist).getByRole('tab', { name: '일과 규칙' })
    const noticesTab = within(tablist).getByRole('tab', { name: '공지' })

    expect(basicTab).toHaveAttribute('aria-selected', 'true')
    expect(activitiesTab).toHaveAttribute('aria-selected', 'false')
    expect(presetsTab).toHaveAttribute('aria-selected', 'false')
    expect(routineRulesTab).toHaveAttribute('aria-selected', 'false')
    expect(noticesTab).toHaveAttribute('aria-selected', 'false')

    // Only basic & role panel is visible initially
    expect(within(settingsView).getByLabelText('트래커 이름')).toBeInTheDocument()
    expect(within(settingsView).getByRole('heading', { name: '트래커 역할 관리' })).toBeInTheDocument()
    expect(within(settingsView).queryByLabelText('활동 유형 이름')).not.toBeInTheDocument()
    expect(within(settingsView).queryByRole('heading', { name: '빠른 입력 프리셋 관리' })).not.toBeInTheDocument()

    // Click 활동 관리
    await user.click(activitiesTab)
    expect(activitiesTab).toHaveAttribute('aria-selected', 'true')
    expect(basicTab).toHaveAttribute('aria-selected', 'false')
    expect(within(settingsView).getByLabelText('활동 유형 이름')).toBeInTheDocument()
    expect(within(settingsView).queryByLabelText('트래커 이름')).not.toBeInTheDocument()
    expect(within(settingsView).queryByRole('heading', { name: '빠른 입력 프리셋 관리' })).not.toBeInTheDocument()

    // Click 입력 프리셋
    await user.click(presetsTab)
    expect(presetsTab).toHaveAttribute('aria-selected', 'true')
    expect(activitiesTab).toHaveAttribute('aria-selected', 'false')
    await within(settingsView).findByRole('heading', { name: '빠른 입력 프리셋 관리' })
    expect(within(settingsView).queryByLabelText('트래커 이름')).not.toBeInTheDocument()
    expect(within(settingsView).queryByLabelText('활동 유형 이름')).not.toBeInTheDocument()

    // Click 일과 규칙
    await user.click(routineRulesTab)
    expect(routineRulesTab).toHaveAttribute('aria-selected', 'true')
    expect(presetsTab).toHaveAttribute('aria-selected', 'false')
    await within(settingsView).findByRole('heading', { name: '일과 규칙 관리' })

    // Keyboard navigation: Home -> 기본 · 권한, ArrowRight -> 활동 관리, End -> 공지, ArrowLeft -> 일과 규칙
    routineRulesTab.focus()
    await user.keyboard('{Home}')
    await waitFor(() => {
      expect(basicTab).toHaveFocus()
      expect(basicTab).toHaveAttribute('aria-selected', 'true')
    })
    expect(within(settingsView).getByLabelText('트래커 이름')).toBeInTheDocument()

    await user.keyboard('{ArrowRight}')
    await waitFor(() => {
      expect(activitiesTab).toHaveFocus()
      expect(activitiesTab).toHaveAttribute('aria-selected', 'true')
    })
    expect(within(settingsView).getByLabelText('활동 유형 이름')).toBeInTheDocument()

    await user.keyboard('{End}')
    await waitFor(() => {
      expect(noticesTab).toHaveFocus()
      expect(noticesTab).toHaveAttribute('aria-selected', 'true')
    })

    await user.keyboard('{ArrowLeft}')
    await waitFor(() => {
      expect(routineRulesTab).toHaveFocus()
      expect(routineRulesTab).toHaveAttribute('aria-selected', 'true')
    })
  })

  it('renders 3 sub-tabs (활동 관리, 입력 프리셋, 일과 규칙) for Editor and defaults to 입력 프리셋', async () => {
    const user = userEvent.setup()
    renderShell('Editor')

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    const settingsView = await screen.findByTestId('tracker-settings-view')
    const tablist = within(settingsView).getByRole('tablist', { name: '트래커 설정 영역' })

    expect(within(tablist).queryByRole('tab', { name: '기본 · 권한' })).not.toBeInTheDocument()

    const activitiesTab = within(tablist).getByRole('tab', { name: '활동 관리' })
    const presetsTab = within(tablist).getByRole('tab', { name: '입력 프리셋' })
    const routineRulesTab = within(tablist).getByRole('tab', { name: '일과 규칙' })

    expect(activitiesTab).toHaveAttribute('aria-selected', 'false')
    expect(presetsTab).toHaveAttribute('aria-selected', 'true')
    expect(routineRulesTab).toHaveAttribute('aria-selected', 'false')
    await within(settingsView).findByRole('heading', { name: '빠른 입력 프리셋 관리' })

    await user.click(activitiesTab)
    expect(activitiesTab).toHaveAttribute('aria-selected', 'true')
    expect(within(settingsView).getByLabelText('활동 유형 이름')).toBeInTheDocument()

    await user.click(routineRulesTab)
    expect(routineRulesTab).toHaveAttribute('aria-selected', 'true')
    await within(settingsView).findByRole('heading', { name: '일과 규칙 관리' })
  })

  it('hides 트래커 설정 navigation for Viewer and hides 활동 관리 tab inside TrackerSettingsView for Viewer', async () => {
    renderShell('Viewer')

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await within(sidebar).findByRole('button', { name: '기록' })
    expect(within(sidebar).queryByRole('button', { name: '트래커 설정' })).not.toBeInTheDocument()

    render(
      <TrackerSettingsView
        store={createTrackerLiveStore(makeTransport('Viewer'), createToastController())}
        tracker={{
          id: 100,
          subject_id: 10,
          category: 'babycare',
          name: '장현 육아',
          my_role: 'Viewer',
          subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: ACTIVITY_TYPES,
        }}
        onUpdated={async () => {}}
      />,
    )

    const settingsView = screen.getByTestId('tracker-settings-view')
    const tablist = within(settingsView).getByRole('tablist', { name: '트래커 설정 영역' })
    expect(within(tablist).queryByRole('tab', { name: '기본 · 권한' })).not.toBeInTheDocument()
    expect(within(tablist).queryByRole('tab', { name: '활동 관리' })).not.toBeInTheDocument()
  })

  it('toggles .more-start/.more-end fade classes with 4px deadzone and scrolls active tab into view', async () => {
    vi.spyOn(CSS, 'supports').mockReturnValue(false)
    stubMemberFetch('Owner')

    const resizeCallbacks: Array<() => void> = []
    class MockResizeObserver {
      constructor(cb: () => void) {
        resizeCallbacks.push(cb)
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver)

    const originalScrollIntoView = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'scrollIntoView',
    )
    const scrollIntoViewMock = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoViewMock,
    })

    try {
      const user = userEvent.setup()
    render(
      <TrackerSettingsView
        store={createTrackerLiveStore(makeTransport('Owner'), createToastController())}
        tracker={{
          id: 100,
          subject_id: 10,
          category: 'babycare',
          name: '장현 육아',
          my_role: 'Owner',
          subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: ACTIVITY_TYPES,
        }}
        initialSubTab="notices"
        onUpdated={async () => {}}
      />,
    )

    const tablist = screen.getByRole('tablist', { name: '트래커 설정 영역' })
    expect(tablist).toHaveClass('ft-subtab-scroller', 'flex-nowrap', 'overflow-x-auto')

    // Initial mount with initialSubTab="notices" scrolls the notices tab into view
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    })
    scrollIntoViewMock.mockClear()

    // Simulate mobile overflow
    Object.defineProperty(tablist, 'scrollLeft', { configurable: true, writable: true, value: 0 })
    Object.defineProperty(tablist, 'clientWidth', { configurable: true, value: 300 })
    Object.defineProperty(tablist, 'scrollWidth', { configurable: true, value: 480 })
    act(() => {
      for (const cb of resizeCallbacks) cb()
    })
    expect(tablist).not.toHaveClass('more-start')
    expect(tablist).toHaveClass('more-end')

    tablist.scrollLeft = 5
    fireEvent.scroll(tablist)
    expect(tablist).toHaveClass('more-start')
    expect(tablist).toHaveClass('more-end')

    tablist.scrollLeft = 176
    fireEvent.scroll(tablist)
    expect(tablist).toHaveClass('more-start')
    expect(tablist).not.toHaveClass('more-end')

    // Click and keyboard navigation trigger scrollIntoView
    const basicTab = within(tablist).getByRole('tab', { name: '기본 · 권한' })
    await user.click(basicTab)
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    })
    scrollIntoViewMock.mockClear()

    // Respects prefers-reduced-motion: reduce
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockImplementation((query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    )
    basicTab.focus()
    await user.keyboard('{End}')
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'auto',
    })

    // Safe guard when scrollIntoView is unavailable
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: undefined,
    })
    await user.keyboard('{Home}')
    expect(basicTab).toHaveAttribute('aria-selected', 'true')
    } finally {
      if (originalScrollIntoView) {
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScrollIntoView)
      } else {
        delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView
      }
      vi.unstubAllGlobals()
    }
  })

  it('renders sub-tabs as natural-width Pill chips without flex-1 and combines border + underline cues on selection', () => {
    stubMemberFetch('Owner')
    render(
      <TrackerSettingsView
        store={createTrackerLiveStore(makeTransport('Owner'), createToastController())}
        tracker={{
          id: 100,
          subject_id: 10,
          category: 'babycare',
          name: '장현 육아',
          my_role: 'Owner',
          subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: ACTIVITY_TYPES,
        }}
        onUpdated={async () => {}}
      />,
    )

    const tablist = screen.getByRole('tablist', { name: '트래커 설정 영역' })
    const tabs = within(tablist).getAllByRole('tab')
    expect(tabs).toHaveLength(5)

    for (const tab of tabs) {
      expect(tab).toHaveClass('flex-none', 'shrink-0', 'whitespace-nowrap', 'rounded-full')
      expect(tab).not.toHaveClass('flex-1')
    }

    const selectedTab = within(tablist).getByRole('tab', { name: '기본 · 권한' })
    expect(selectedTab).toHaveAttribute('aria-selected', 'true')
    expect(selectedTab).toHaveClass('border-[var(--ft-border-strong)]', 'after:border-b-2')
  })

  it('stacks the built-in activity color header vertically on mobile without flex-wrap + flex-1 collision', async () => {
    const user = userEvent.setup()
    renderShell('Editor')

    const settingsNavButtons = await screen.findAllByRole('button', { name: '트래커 설정' })
    await user.click(settingsNavButtons[0])
    const settingsView = await screen.findByTestId('tracker-settings-view')
    const activitiesTab = within(settingsView).getByRole('tab', { name: '활동 관리' })
    await user.click(activitiesTab)

    const heading = await within(settingsView).findByRole('heading', { name: '기본 활동 색상 설정' })
    const textColumn = heading.parentElement!
    const headerRow = textColumn.parentElement!

    expect(headerRow).toHaveClass('flex-col', 'sm:flex-row')
    expect(headerRow).not.toHaveClass('flex-wrap')
    expect(textColumn).toHaveClass('min-w-0', 'sm:flex-1')
    expect(textColumn).not.toHaveClass('flex-1')
  })
})
