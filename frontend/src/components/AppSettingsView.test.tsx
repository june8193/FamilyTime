import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MemberProfile } from '../types/tracker'
import { AppSettingsView } from './AppSettingsView'

const REGULAR_MEMBER: MemberProfile = {
  id: 2,
  email: 'mom@family.org',
  display_name: '엄마',
  is_system_admin: false,
}

const ADMIN_MEMBER: MemberProfile = {
  id: 1,
  email: 'dad@family.org',
  display_name: '아빠',
  is_system_admin: true,
}

function renderAppSettings(overrides: Partial<Parameters<typeof AppSettingsView>[0]> = {}) {
  return render(
    <AppSettingsView
      member={REGULAR_MEMBER}
      themePreference="system"
      osScheme="light"
      onChangeTheme={vi.fn()}
      largeTextMode={false}
      onToggleLargeText={vi.fn()}
      onLogout={vi.fn().mockResolvedValue(undefined)}
      {...overrides}
    />,
  )
}

describe('AppSettingsView', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders 2 subtabs for Member and 4 subtabs for System Admin with roving keyboard focus and safe fallback', async () => {
    const user = userEvent.setup()

    const { unmount } = renderAppSettings({
      member: REGULAR_MEMBER,
      initialSubTab: 'logs',
    })

    const view = screen.getByTestId('app-settings-view')
    const tablist = within(view).getByRole('tablist', { name: '앱 설정 영역' })
    const memberTabs = within(tablist).getAllByRole('tab')
    expect(memberTabs).toHaveLength(2)
    expect(within(tablist).getByRole('tab', { name: '화면 · 계정' })).toHaveAttribute('aria-selected', 'true')
    expect(within(tablist).queryByRole('tab', { name: '가족 계정' })).not.toBeInTheDocument()
    expect(within(tablist).queryByRole('tab', { name: /시스템 로그/ })).not.toBeInTheDocument()
    expect(within(tablist).getByRole('tab', { name: '앱 정보' })).toHaveAttribute('aria-selected', 'false')

    unmount()

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

    renderAppSettings({
      member: ADMIN_MEMBER,
      initialSubTab: 'family',
    })

    const adminTablist = within(screen.getByTestId('app-settings-view')).getByRole('tablist', {
      name: '앱 설정 영역',
    })
    const generalTab = within(adminTablist).getByRole('tab', { name: '화면 · 계정' })
    const familyTab = within(adminTablist).getByRole('tab', { name: '가족 계정' })
    const logsTab = within(adminTablist).getByRole('tab', { name: /시스템 로그/ })
    const aboutTab = within(adminTablist).getByRole('tab', { name: '앱 정보' })

    expect(familyTab).toHaveAttribute('aria-selected', 'true')
    expect(familyTab).toHaveAttribute('tabindex', '0')
    expect(generalTab).toHaveAttribute('tabindex', '-1')
    expect(logsTab).toHaveAttribute('tabindex', '-1')
    expect(aboutTab).toHaveAttribute('tabindex', '-1')

    familyTab.focus()
    await user.keyboard('{ArrowRight}')
    expect(logsTab).toHaveFocus()
    expect(logsTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{ArrowRight}')
    expect(aboutTab).toHaveFocus()
    expect(aboutTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{Home}')
    expect(generalTab).toHaveFocus()
    expect(generalTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{End}')
    expect(aboutTab).toHaveFocus()
    expect(aboutTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{ArrowLeft}')
    expect(logsTab).toHaveFocus()
    expect(logsTab).toHaveAttribute('aria-selected', 'true')

    await user.keyboard('{ArrowLeft}')
    expect(familyTab).toHaveFocus()
    expect(familyTab).toHaveAttribute('aria-selected', 'true')
  })

  it('supports theme selection, large-text switch, member identity/role badge, and logout in 화면 · 계정 tab', async () => {
    const user = userEvent.setup()
    const onChangeTheme = vi.fn()
    const onToggleLargeText = vi.fn()
    const onLogout = vi.fn().mockResolvedValue(undefined)

    const { rerender } = renderAppSettings({
      onChangeTheme,
      onToggleLargeText,
      onLogout,
    })

    const view = screen.getByTestId('app-settings-view')
    const themeGroup = within(view).getByRole('group', { name: '화면 테마' })
    expect(within(themeGroup).getByRole('button', { name: '시스템 (라이트)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(within(themeGroup).getByRole('button', { name: '다크' }))
    expect(onChangeTheme).toHaveBeenCalledWith('dark')

    const largeTextSwitch = within(view).getByRole('switch', { name: '큰 글씨 모드' })
    expect(largeTextSwitch).toHaveAttribute('aria-checked', 'false')
    await user.click(largeTextSwitch)
    expect(onToggleLargeText).toHaveBeenCalledTimes(1)

    rerender(
      <AppSettingsView
        member={ADMIN_MEMBER}
        themePreference="dark"
        osScheme="light"
        onChangeTheme={onChangeTheme}
        largeTextMode={true}
        onToggleLargeText={onToggleLargeText}
        onLogout={onLogout}
      />,
    )
    expect(within(view).getByRole('switch', { name: '큰 글씨 모드' })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    // Admin badge & identity
    expect(within(view).getByText('아빠')).toBeInTheDocument()
    expect(within(view).getByText('dad@family.org')).toBeInTheDocument()
    expect(within(view).getByText('시스템 관리자')).toBeInTheDocument()

    // Regular member badge & identity
    rerender(
      <AppSettingsView
        member={REGULAR_MEMBER}
        themePreference="system"
        osScheme="light"
        onChangeTheme={onChangeTheme}
        largeTextMode={false}
        onToggleLargeText={onToggleLargeText}
        onLogout={onLogout}
      />,
    )
    expect(within(view).getByText('엄마')).toBeInTheDocument()
    expect(within(view).getByText('mom@family.org')).toBeInTheDocument()
    expect(within(view).getByText('가족 구성원')).toBeInTheDocument()

    await user.click(within(view).getByRole('button', { name: '로그아웃' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('renders AdminWhitelistPanel inside 가족 계정 tab for System Admin', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input) === '/api/admin/members') {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              email: 'dad@family.org',
              display_name: '아빠',
              is_active: true,
              is_system_admin: true,
              is_initial_admin: true,
              active_session_count: 1,
              created_at: '2026-12-01T00:00:00Z',
              updated_at: '2026-12-01T00:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({}), { status: 404 })
    })

    renderAppSettings({ member: ADMIN_MEMBER })
    const view = screen.getByTestId('app-settings-view')
    await user.click(within(view).getByRole('tab', { name: '가족 계정' }))

    expect(await within(view).findByText('가족 화이트리스트 관리')).toBeInTheDocument()
    expect(await within(view).findByText('dad@family.org')).toBeInTheDocument()
  })

  it('collapses the add-member form behind a + 구성원 추가 toggle and closes it after adding a member', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/admin/members' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify([
            {
              id: 1,
              email: 'dad@family.org',
              display_name: '아빠',
              is_active: true,
              is_system_admin: true,
              is_initial_admin: true,
              active_session_count: 1,
              created_at: '2026-12-01T00:00:00Z',
              updated_at: '2026-12-01T00:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/admin/members' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 2,
            email: 'grandma@family.org',
            display_name: '할머니',
            is_active: true,
            is_system_admin: false,
            is_initial_admin: false,
            active_session_count: 0,
            created_at: '2026-12-02T00:00:00Z',
            updated_at: '2026-12-02T00:00:00Z',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({}), { status: 404 })
    })

    renderAppSettings({ member: ADMIN_MEMBER, initialSubTab: 'family' })
    const view = screen.getByTestId('app-settings-view')
    expect(await within(view).findByText('dad@family.org')).toBeInTheDocument()

    const addToggle = within(view).getByRole('button', { name: /\+\s*구성원 추가/ })
    expect(addToggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(view).queryByLabelText('이메일')).not.toBeInTheDocument()

    await user.click(addToggle)
    expect(addToggle).toHaveAttribute('aria-expanded', 'true')
    await user.type(within(view).getByLabelText('이메일'), 'grandma@family.org')
    await user.type(within(view).getByLabelText('호칭'), '할머니')
    await user.click(within(view).getByRole('button', { name: '구성원 추가' }))

    expect(await within(view).findByText('grandma@family.org')).toBeInTheDocument()
    expect(within(view).getByText('총 2명')).toBeInTheDocument()
    expect(addToggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(view).queryByLabelText('이메일')).not.toBeInTheDocument()
  })

  it('renders member rows in a flat divider list with avatar initial, non-squeezed name/badges, email, and session count', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: 1,
            email: 'dad@family.org',
            display_name: '아빠',
            is_active: true,
            is_system_admin: true,
            is_initial_admin: true,
            active_session_count: 2,
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-01T00:00:00Z',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    renderAppSettings({ member: ADMIN_MEMBER, initialSubTab: 'family' })
    const row = await screen.findByTestId('member-row-1')
    const list = row.closest('ul')
    expect(list).toHaveClass('divide-y')
    expect(row).not.toHaveClass('rounded-xl', 'border')

    const avatar = within(row).getByTestId('member-avatar-1')
    expect(avatar).toHaveTextContent('아')
    expect(avatar).toHaveAttribute('aria-hidden', 'true')

    expect(within(row).getByText('아빠')).toBeInTheDocument()
    expect(within(row).getByText('활성')).toBeInTheDocument()
    expect(within(row).getByText('시스템 관리자')).toBeInTheDocument()
    expect(within(row).getByText('초기 관리자 (보호됨)')).toBeInTheDocument()
    expect(within(row).getByText('dad@family.org')).toHaveClass('break-all')
    expect(within(row).getByText('활성 세션: 2개')).toBeInTheDocument()
  })

  it('tucks per-member management actions behind a ⋯ menu with aria-expanded, Escape/outside dismiss, and initial-admin protection', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: 1,
            email: 'dad@family.org',
            display_name: '아빠',
            is_active: true,
            is_system_admin: true,
            is_initial_admin: true,
            active_session_count: 1,
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-01T00:00:00Z',
          },
          {
            id: 2,
            email: 'aunt@family.org',
            display_name: '고모',
            is_active: true,
            is_system_admin: false,
            is_initial_admin: false,
            active_session_count: 2,
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-01T00:00:00Z',
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    renderAppSettings({ member: ADMIN_MEMBER, initialSubTab: 'family' })
    const initialAdminRow = await screen.findByTestId('member-row-1')
    const auntRow = screen.getByTestId('member-row-2')

    expect(initialAdminRow.querySelector('button[data-action="edit-name"]')).not.toBeInTheDocument()
    expect(auntRow.querySelector('button[data-action="delete-member"]')).not.toBeInTheDocument()

    const initialAdminMenuBtn = within(initialAdminRow).getByRole('button', { name: '아빠 관리 메뉴' })
    expect(initialAdminMenuBtn).toHaveAttribute('aria-expanded', 'false')

    await user.click(initialAdminMenuBtn)
    expect(initialAdminMenuBtn).toHaveAttribute('aria-expanded', 'true')
    expect(initialAdminRow.querySelector('button[data-action="edit-name"]')).toBeEnabled()
    expect(initialAdminRow.querySelector('button[data-action="revoke-sessions"]')).toBeEnabled()
    expect(initialAdminRow.querySelector('button[data-action="toggle-active"]')).toBeDisabled()
    expect(initialAdminRow.querySelector('button[data-action="toggle-admin"]')).toBeDisabled()
    expect(initialAdminRow.querySelector('button[data-action="delete-member"]')).toBeDisabled()

    await user.keyboard('{Escape}')
    expect(initialAdminMenuBtn).toHaveAttribute('aria-expanded', 'false')
    expect(initialAdminRow.querySelector('button[data-action="edit-name"]')).not.toBeInTheDocument()

    const auntMenuBtn = within(auntRow).getByRole('button', { name: '고모 관리 메뉴' })
    await user.click(auntMenuBtn)
    expect(auntMenuBtn).toHaveAttribute('aria-expanded', 'true')

    // Outside click closes menu
    fireEvent.pointerDown(document.body)
    expect(auntMenuBtn).toHaveAttribute('aria-expanded', 'false')

    // Re-open and click edit-name -> closes menu & opens inline edit form
    await user.click(auntMenuBtn)
    await user.click(auntRow.querySelector('button[data-action="edit-name"]')!)
    expect(auntMenuBtn).toHaveAttribute('aria-expanded', 'false')
    expect(within(auntRow).getByLabelText('새 호칭')).toHaveValue('고모')
  })

  it('displays version, release date, CHANGELOG accordion with latest expanded by default, and legal links in 앱 정보 tab', async () => {
    const user = userEvent.setup()
    renderAppSettings({
      member: REGULAR_MEMBER,
      metadata: {
        version: '1.2.0',
        buildId: 'test-build-1',
        releaseDate: '2026-12-17',
        changelog: [
          {
            version: '1.2.0',
            releaseDate: '2026-12-17',
            items: [
              { category: 'Added', text: '앱 설정 통합 뷰 추가' },
              { category: 'Fixed', text: '타이머 배지 정렬 수정' },
            ],
          },
          {
            version: '1.1.0',
            releaseDate: '2026-12-10',
            items: [{ category: 'Changed', text: '사이드바 레이아웃 개선' }],
          },
        ],
      },
    })

    const view = screen.getByTestId('app-settings-view')
    await user.click(within(view).getByRole('tab', { name: '앱 정보' }))

    expect(within(view).getByText('현재 버전').nextElementSibling).toHaveTextContent('v1.2.0')
    expect(within(view).getByText('릴리즈 날짜').nextElementSibling).toHaveTextContent('2026-12-17')

    const latestToggle = within(view).getByRole('button', { name: /v1\.2\.0/ })
    const olderToggle = within(view).getByRole('button', { name: /v1\.1\.0/ })
    expect(latestToggle).toHaveAttribute('aria-expanded', 'true')
    expect(olderToggle).toHaveAttribute('aria-expanded', 'false')

    // Latest items visible, older items hidden
    expect(within(view).getByText('Added')).toBeInTheDocument()
    expect(within(view).getByText('앱 설정 통합 뷰 추가')).toBeInTheDocument()
    expect(within(view).getByText('Fixed')).toBeInTheDocument()
    expect(within(view).getByText('타이머 배지 정렬 수정')).toBeInTheDocument()
    expect(within(view).queryByText('사이드바 레이아웃 개선')).not.toBeInTheDocument()

    // Expand older version and collapse latest
    await user.click(olderToggle)
    expect(olderToggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(view).getByText('Changed')).toBeInTheDocument()
    expect(within(view).getByText('사이드바 레이아웃 개선')).toBeInTheDocument()

    await user.click(latestToggle)
    expect(latestToggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(view).queryByText('앱 설정 통합 뷰 추가')).not.toBeInTheDocument()

    const privacyLink = within(view).getByRole('link', { name: '개인정보처리방침' })
    const termsLink = within(view).getByRole('link', { name: '서비스 약관' })
    expect(privacyLink).toHaveAttribute('href', '/privacy')
    expect(termsLink).toHaveAttribute('href', '/terms')
  })

  it('toggles .more-start/.more-end fade classes with 4px deadzone and scrolls active tab into view', async () => {
    vi.spyOn(CSS, 'supports').mockReturnValue(false)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )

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
    renderAppSettings({
      member: ADMIN_MEMBER,
      initialSubTab: 'about',
    })

    const tablist = screen.getByRole('tablist', { name: '앱 설정 영역' })
    expect(tablist).toHaveClass('ft-subtab-scroller', 'flex-nowrap', 'overflow-x-auto')

    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    })
    scrollIntoViewMock.mockClear()

    Object.defineProperty(tablist, 'scrollLeft', { configurable: true, writable: true, value: 0 })
    Object.defineProperty(tablist, 'clientWidth', { configurable: true, value: 280 })
    Object.defineProperty(tablist, 'scrollWidth', { configurable: true, value: 420 })
    act(() => {
      for (const cb of resizeCallbacks) cb()
    })
    expect(tablist).not.toHaveClass('more-start')
    expect(tablist).toHaveClass('more-end')

    tablist.scrollLeft = 5
    fireEvent.scroll(tablist)
    expect(tablist).toHaveClass('more-start')
    expect(tablist).toHaveClass('more-end')

    tablist.scrollLeft = 136
    fireEvent.scroll(tablist)
    expect(tablist).toHaveClass('more-start')
    expect(tablist).not.toHaveClass('more-end')

    const generalTab = within(tablist).getByRole('tab', { name: '화면 · 계정' })
    await user.click(generalTab)
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    })
    } finally {
      if (originalScrollIntoView) {
        Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', originalScrollIntoView)
      } else {
        delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView
      }
      vi.unstubAllGlobals()
    }
  })

  it('uses 1-col to 360px 3-col grid on ThemeToggle for ultra-narrow mobile viewports', () => {
    renderAppSettings()
    const themeGroup = screen.getByRole('group', { name: '화면 테마' })
    expect(themeGroup).toHaveClass('grid-cols-1', 'min-[360px]:grid-cols-3')
  })

  it('displays update status badge, manual check/apply buttons, and about subtab notification dot in 앱 정보', async () => {
    const user = userEvent.setup()
    const onCheckUpdate = vi.fn()
    const onApplyUpdate = vi.fn()

    const baseSnapshot = {
      status: 'up-to-date' as const,
      currentVersion: '1.6.1',
      currentBuildId: 'build-1',
      availableManifest: null,
      updateAvailable: false,
      bannerVisible: false,
      bannerMessage: null,
    }

    const buildSettingsElement = (updateSnapshot: typeof baseSnapshot | {
      status: 'checking' | 'error' | 'update-available' | 'up-to-date' | 'idle'
      currentVersion: string
      currentBuildId: string
      availableManifest: { version: string; buildId: string } | null
      updateAvailable: boolean
      bannerVisible: boolean
      bannerMessage: string | null
    }) => (
      <AppSettingsView
        member={REGULAR_MEMBER}
        initialSubTab="about"
        themePreference="system"
        osScheme="light"
        onChangeTheme={vi.fn()}
        largeTextMode={false}
        onToggleLargeText={vi.fn()}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        metadata={{ version: '1.6.1', buildId: 'build-1', releaseDate: '2026-12-19', changelog: [] }}
        updateSnapshot={updateSnapshot}
        onCheckUpdate={onCheckUpdate}
        onApplyUpdate={onApplyUpdate}
      />
    )

    const { rerender } = render(buildSettingsElement(baseSnapshot))

    const view = screen.getByTestId('app-settings-view')
    const aboutTab = within(view).getByRole('tab', { name: '앱 정보' })
    expect(within(aboutTab).queryByTestId('update-notification-dot')).not.toBeInTheDocument()
    expect(within(view).getByText('최신 버전')).toBeInTheDocument()
    expect(within(view).queryByRole('button', { name: '지금 업데이트' })).not.toBeInTheDocument()

    await user.click(within(view).getByRole('button', { name: '업데이트 확인' }))
    expect(onCheckUpdate).toHaveBeenCalledTimes(1)

    // Checking state
    rerender(buildSettingsElement({ ...baseSnapshot, status: 'checking' }))
    expect(within(view).getByText('확인 중...')).toBeInTheDocument()
    expect(within(view).getByRole('button', { name: '업데이트 확인' })).toBeDisabled()

    // Error state
    rerender(buildSettingsElement({ ...baseSnapshot, status: 'error' }))
    expect(within(view).getByText('확인 실패')).toBeInTheDocument()

    // Update available (new semantic version) -> shows notification dot & 지금 업데이트 button
    rerender(
      buildSettingsElement({
        ...baseSnapshot,
        status: 'update-available',
        updateAvailable: true,
        availableManifest: { version: '1.7.0', buildId: 'build-2' },
        bannerVisible: false,
        bannerMessage: '새 버전(v1.7.0)이 준비되었습니다.',
      }),
    )
    expect(within(aboutTab).getByTestId('update-notification-dot')).toBeInTheDocument()
    expect(within(view).getByText('v1.7.0 가능')).toBeInTheDocument()
    await user.click(within(view).getByRole('button', { name: '지금 업데이트' }))
    expect(onApplyUpdate).toHaveBeenCalledTimes(1)

    // Hotfix build available (same version, different buildId)
    rerender(
      buildSettingsElement({
        ...baseSnapshot,
        status: 'update-available',
        updateAvailable: true,
        availableManifest: { version: '1.6.1', buildId: 'build-hotfix' },
        bannerVisible: false,
        bannerMessage: '최신 빌드가 준비되었습니다.',
      }),
    )
    expect(within(view).getByText('최신 빌드 있음')).toBeInTheDocument()
  })

  it('renders sub-tabs as natural-width Pill chips without flex-1 and combines border + underline cues on selection', () => {
    renderAppSettings({
      member: ADMIN_MEMBER,
      initialSubTab: 'logs',
      unacknowledgedErrorCount: 9,
    })

    const tablist = screen.getByRole('tablist', { name: '앱 설정 영역' })
    const tabs = within(tablist).getAllByRole('tab')
    expect(tabs).toHaveLength(4)

    for (const tab of tabs) {
      expect(tab).toHaveClass('flex-none', 'shrink-0', 'whitespace-nowrap', 'rounded-full')
      expect(tab).not.toHaveClass('flex-1')
    }

    const selectedTab = within(tablist).getByRole('tab', { name: /시스템 로그/ })
    expect(selectedTab).toHaveAttribute('aria-selected', 'true')
    expect(selectedTab).toHaveClass('border-[var(--ft-border-strong)]', 'after:border-b-2')
  })

  it('renders edge-to-edge divider sections below lg while keeping card frame and heading on lg+', async () => {
    const user = userEvent.setup()
    renderAppSettings({ member: ADMIN_MEMBER, initialSubTab: 'general' })

    const view = screen.getByTestId('app-settings-view')
    expect(view).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(view).toHaveClass('lg:rounded-2xl', 'lg:border', 'lg:p-6', 'lg:shadow-sm')

    const heading = within(view).getByRole('heading', { name: '앱 설정' })
    expect(heading.parentElement).toHaveClass('hidden', 'lg:block')

    const displaySection = within(view).getByRole('heading', { name: '화면 표시' }).parentElement!
    expect(displaySection).not.toHaveClass('rounded-xl', 'border')
    expect(displaySection).toHaveClass('px-4', 'py-4', 'lg:rounded-xl', 'lg:border', 'lg:p-4')
    expect(displaySection.parentElement).toHaveClass('divide-y', 'lg:divide-y-0', 'lg:space-y-5')

    await user.click(within(view).getByRole('tab', { name: '앱 정보' }))
    const versionSection = within(view).getByRole('heading', { name: '버전 정보' }).closest('div.px-4')!
    expect(versionSection).not.toHaveClass('rounded-xl', 'border')
    expect(versionSection).toHaveClass('lg:rounded-xl', 'lg:border', 'lg:p-4')
  })
})
