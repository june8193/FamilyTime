import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { TrackerSettingsView } from './components/TrackerSettingsView'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ACTIVITY_TYPES = [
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

function setupMockFetch(role: 'Owner' | 'Editor' | 'Viewer' = 'Owner') {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/me') {
      return jsonResponse({
        id: 1,
        email: 'dad@family.org',
        display_name: '아빠',
        is_system_admin: false,
      })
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
        activity_types: ACTIVITY_TYPES,
      })
    }
    if (url === '/api/trackers/100/members') {
      return jsonResponse([
        {
          tracker_id: 100,
          member_id: 1,
          email: 'dad@family.org',
          display_name: '아빠',
          role,
        },
      ])
    }
    if (url === '/api/members/directory') return jsonResponse([])
    if (url.startsWith('/api/trackers/100/activity-types')) return jsonResponse(ACTIVITY_TYPES)
    if (url.startsWith('/api/trackers/100/presets')) return jsonResponse([])
    if (url.startsWith('/api/trackers/100/routine-rules')) return jsonResponse([])
    if (url.startsWith('/api/trackers/100/notices')) return jsonResponse([])
    if (url === '/api/trackers/100/entries') return jsonResponse([])
    if (url === '/api/trackers/100/timers') return jsonResponse([])
    if (url === '/api/trackers/100/entries/prefill') {
      return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
    }
    return jsonResponse({}, 404)
  })
}

describe('TrackerSettingsView role-based inline sub-tabs', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders 4 sub-tabs for Owner, defaults to 기본 · 권한, and switches exclusively with click and keyboard', async () => {
    setupMockFetch('Owner')
    const user = userEvent.setup()
    render(<App />)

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
    setupMockFetch('Editor')
    const user = userEvent.setup()
    render(<App />)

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
    setupMockFetch('Viewer')
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await within(sidebar).findByRole('button', { name: '기록' })
    expect(within(sidebar).queryByRole('button', { name: '트래커 설정' })).not.toBeInTheDocument()

    render(
      <TrackerSettingsView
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
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => jsonResponse([]))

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
})
