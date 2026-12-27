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

  it('supports theme selection, member identity/role badge, and logout without large-text switch in 화면 · 계정 tab', async () => {
    const user = userEvent.setup()
    const onChangeTheme = vi.fn()
    const onLogout = vi.fn().mockResolvedValue(undefined)

    const { rerender } = renderAppSettings({
      onChangeTheme,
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

    expect(within(view).queryByRole('switch', { name: '큰 글씨 모드' })).not.toBeInTheDocument()

    // Admin badge & identity
    rerender(
      <AppSettingsView
        member={ADMIN_MEMBER}
        themePreference="dark"
        osScheme="light"
        onChangeTheme={onChangeTheme}
        onLogout={onLogout}
      />,
    )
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

    const guideLink = within(view).getByRole('link', { name: '사용법 안내' })
    const privacyLink = within(view).getByRole('link', { name: '개인정보처리방침' })
    const termsLink = within(view).getByRole('link', { name: '서비스 약관' })
    expect(guideLink).toHaveAttribute('href', '/guide')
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

  it('renders ThemeToggle as a continuous Segmented Control with 1-col to 360px 3-col grid and no uppercase tracking-wider heading', () => {
    renderAppSettings({ themePreference: 'system', osScheme: 'light' })
    const themeGroup = screen.getByRole('group', { name: '화면 테마' })
    expect(themeGroup).toHaveClass(
      'grid-cols-1',
      'min-[360px]:grid-cols-3',
      'rounded-xl',
      'bg-[var(--ft-bg-subtle)]',
      'p-1',
    )

    const heading = themeGroup.previousElementSibling!
    expect(heading).toHaveTextContent('화면 테마')
    expect(heading).not.toHaveClass('uppercase', 'tracking-wider')

    const activeBtn = within(themeGroup).getByRole('button', { name: '시스템 (라이트)' })
    const lightBtn = within(themeGroup).getByRole('button', { name: '라이트' })
    const darkBtn = within(themeGroup).getByRole('button', { name: '다크' })

    expect(activeBtn).toHaveClass('bg-[var(--ft-bg-surface)]', 'rounded-lg', 'shadow-xs', 'ft-touch-target')
    expect(activeBtn).not.toHaveClass('border')
    for (const idleBtn of [lightBtn, darkBtn]) {
      expect(idleBtn).toHaveClass('rounded-lg', 'ft-touch-target')
      expect(idleBtn).not.toHaveClass('border', 'bg-[var(--ft-bg-surface)]', 'shadow-xs')
    }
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

  it('renders sub-tabs as natural-width Underline tabs without pill borders or flex-1', () => {
    renderAppSettings({
      member: ADMIN_MEMBER,
      initialSubTab: 'logs',
      unacknowledgedErrorCount: 9,
    })

    const tablist = screen.getByRole('tablist', { name: '앱 설정 영역' })
    const tabs = within(tablist).getAllByRole('tab')
    expect(tabs).toHaveLength(4)

    for (const tab of tabs) {
      expect(tab).toHaveClass('flex-none', 'shrink-0', 'whitespace-nowrap', 'min-h-11', 'min-w-11')
      expect(tab).not.toHaveClass('flex-1', 'rounded-full', 'border', 'shadow-xs', 'ft-touch-target')
    }

    const selectedTab = within(tablist).getByRole('tab', { name: /시스템 로그/ })
    expect(selectedTab).toHaveAttribute('aria-selected', 'true')
    expect(selectedTab).toHaveClass('text-[var(--ft-accent-text)]', 'after:border-b-2', 'after:border-[var(--ft-accent)]')
  })

  it('renders edge-to-edge divider sections below lg while keeping card frame and heading on lg+', async () => {
    const user = userEvent.setup()
    renderAppSettings({ member: ADMIN_MEMBER, initialSubTab: 'general' })

    const view = screen.getByTestId('app-settings-view')
    expect(view).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(view).toHaveClass('lg:rounded-2xl', 'lg:border', 'lg:p-6', 'lg:shadow-sm')

    const heading = within(view).getByRole('heading', { level: 1, name: '앱 설정' })
    expect(heading.parentElement).toHaveClass('max-lg:sr-only', 'border-b', 'pb-3')
    expect(heading.parentElement).not.toHaveClass('hidden')

    const displaySection = within(view).getByRole('heading', { name: '화면 표시' }).parentElement!
    expect(displaySection).not.toHaveClass('rounded-xl', 'border')
    expect(displaySection).toHaveClass('px-4', 'py-4', 'lg:rounded-xl', 'lg:border', 'lg:p-4')
    expect(displaySection.parentElement).toHaveClass('divide-y', 'lg:divide-y-0', 'lg:space-y-5')

    await user.click(within(view).getByRole('tab', { name: '앱 정보' }))
    const versionSection = within(view).getByRole('heading', { name: '버전 정보' }).closest('div.px-4')!
    expect(versionSection).not.toHaveClass('rounded-xl', 'border')
    expect(versionSection).toHaveClass('lg:rounded-xl', 'lg:border', 'lg:p-4')
  })

  it('renders API 키 / MCP 연동 section in 화면 · 계정 tab with member API key list', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input) === '/api/api-keys') {
        return new Response(
          JSON.stringify([
            {
              id: 10,
              name: 'Antigravity 맥북',
              key_prefix: 'ft_abc12345',
              created_at: '2026-12-10T09:00:00Z',
              last_used_at: '2026-12-19T14:30:00Z',
              revoked_at: null,
            },
            {
              id: 11,
              name: '구형 노트북',
              key_prefix: 'ft_old99999',
              created_at: '2026-12-01T08:00:00Z',
              last_used_at: null,
              revoked_at: '2026-12-05T10:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({}), { status: 404 })
    })

    renderAppSettings({ member: REGULAR_MEMBER, initialSubTab: 'general' })

    const view = screen.getByTestId('app-settings-view')
    expect(within(view).getByRole('heading', { name: 'API 키 / MCP 연동' })).toBeInTheDocument()

    const activeRow = await within(view).findByTestId('member-api-key-10')
    expect(within(activeRow).getByText('Antigravity 맥북')).toBeInTheDocument()
    expect(within(activeRow).getByText('ft_abc12345')).toBeInTheDocument()
    expect(within(activeRow).getByText('활성')).toBeInTheDocument()
    expect(within(activeRow).getByText(/마지막 사용:/)).toBeInTheDocument()
    expect(within(activeRow).getByText(/생성:/)).toBeInTheDocument()

    const revokedRow = within(view).getByTestId('member-api-key-11')
    expect(within(revokedRow).getByText('구형 노트북')).toBeInTheDocument()
    expect(within(revokedRow).getByText('ft_old99999')).toBeInTheDocument()
    expect(within(revokedRow).getByText('폐기됨')).toBeInTheDocument()
    expect(within(revokedRow).getByText(/마지막 사용:\s*미사용/)).toBeInTheDocument()
  })

  it('issues a new API key, shows one-time raw key and mcp_config.json snippet with copy buttons, and hides raw key on dismiss', async () => {
    const user = userEvent.setup()
    const writeTextMock = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextMock },
      configurable: true,
    })

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/api-keys' && (!init?.method || init.method === 'GET')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/api-keys' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 21,
            name: '식단 리포트',
            key_prefix: 'ft_secret_r',
            created_at: '2026-12-20T06:00:00Z',
            last_used_at: null,
            revoked_at: null,
            api_key: 'ft_secret_raw_key_123',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({}), { status: 404 })
    })

    renderAppSettings({ member: REGULAR_MEMBER, initialSubTab: 'general' })
    const view = screen.getByTestId('app-settings-view')
    expect(await within(view).findByText('발급된 API 키가 없습니다.')).toBeInTheDocument()

    await user.type(within(view).getByLabelText('용도명'), '식단 리포트')
    await user.click(within(view).getByRole('button', { name: 'API 키 발급' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/api-keys',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ name: '식단 리포트' }),
      }),
    )

    const revealPanel = await within(view).findByTestId('one-time-api-key-panel')
    expect(within(revealPanel).getByText('ft_secret_raw_key_123')).toBeInTheDocument()

    const expectedSnippet = JSON.stringify(
      {
        mcpServers: {
          'family-time': {
            url: `${window.location.origin}/mcp`,
            headers: {
              Authorization: 'Bearer ft_secret_raw_key_123',
            },
          },
        },
      },
      null,
      2,
    )
    expect(within(revealPanel).getByTestId('mcp-config-snippet')).toHaveTextContent(
      `${window.location.origin}/mcp`,
    )

    await user.click(within(revealPanel).getByRole('button', { name: '원문 키 복사' }))
    expect(writeTextMock).toHaveBeenCalledWith('ft_secret_raw_key_123')
    expect(within(revealPanel).getByRole('status')).toHaveTextContent('복사됨')

    await user.click(within(revealPanel).getByRole('button', { name: 'mcp_config.json 복사' }))
    expect(writeTextMock).toHaveBeenCalledWith(expectedSnippet)

    const newRow = within(view).getByTestId('member-api-key-21')
    expect(within(newRow).getByText('식단 리포트')).toBeInTheDocument()
    expect(within(newRow).getByText('ft_secret_r')).toBeInTheDocument()

    await user.click(within(revealPanel).getByRole('button', { name: '닫기' }))
    expect(within(view).queryByTestId('one-time-api-key-panel')).not.toBeInTheDocument()
    expect(within(view).queryByText('ft_secret_raw_key_123')).not.toBeInTheDocument()
  })

  it('revokes a member API key after confirmation and updates the list immediately', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/api-keys' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify([
            {
              id: 30,
              name: '모바일 테스트',
              key_prefix: 'ft_mob12345',
              created_at: '2026-12-15T09:00:00Z',
              last_used_at: null,
              revoked_at: null,
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/api-keys/30/revoke' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 30,
            name: '모바일 테스트',
            key_prefix: 'ft_mob12345',
            created_at: '2026-12-15T09:00:00Z',
            last_used_at: null,
            revoked_at: '2026-12-20T06:10:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({}), { status: 404 })
    })

    renderAppSettings({ member: REGULAR_MEMBER, initialSubTab: 'general' })
    const view = screen.getByTestId('app-settings-view')
    const row = await within(view).findByTestId('member-api-key-30')
    expect(within(row).getByText('활성')).toBeInTheDocument()

    await user.click(within(row).getByRole('button', { name: '폐기' }))

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/모바일 테스트/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '폐기 확인' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/api-keys/30/revoke',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )

    expect(await within(row).findByText('폐기됨')).toBeInTheDocument()
    expect(within(row).queryByRole('button', { name: '폐기' })).not.toBeInTheDocument()
  })

  it('shows all members API keys with force-revoke in 가족 계정 tab for System Admin and hides from regular Member', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/api-keys') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/admin/members') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/admin/api-keys' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify([
            {
              id: 51,
              member_id: 2,
              member_email: 'mom@family.org',
              member_display_name: '엄마',
              member_is_active: true,
              name: '엄마 식단 MCP',
              key_prefix: 'ft_mom12345',
              created_at: '2026-12-18T09:00:00Z',
              last_used_at: '2026-12-19T12:00:00Z',
              revoked_at: null,
            },
            {
              id: 52,
              member_id: 3,
              member_email: 'guest@family.org',
              member_display_name: '손님',
              member_is_active: false,
              name: '임시 키',
              key_prefix: 'ft_gst99999',
              created_at: '2026-12-10T09:00:00Z',
              last_used_at: null,
              revoked_at: '2026-12-12T09:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/admin/api-keys/51/revoke' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 51,
            member_id: 2,
            member_email: 'mom@family.org',
            member_display_name: '엄마',
            member_is_active: true,
            name: '엄마 식단 MCP',
            key_prefix: 'ft_mom12345',
            created_at: '2026-12-18T09:00:00Z',
            last_used_at: '2026-12-19T12:00:00Z',
            revoked_at: '2026-12-20T06:15:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({}), { status: 404 })
    })

    // Non-admin member cannot see admin API keys section even when initialSubTab='family'
    const { unmount } = renderAppSettings({
      member: REGULAR_MEMBER,
      initialSubTab: 'family',
    })
    expect(screen.queryByRole('heading', { name: '전체 API 키 관리' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/admin/api-keys', expect.anything())
    unmount()

    // System Admin sees all members' API keys and can force-revoke
    renderAppSettings({
      member: ADMIN_MEMBER,
      initialSubTab: 'family',
    })
    const view = screen.getByTestId('app-settings-view')
    expect(await within(view).findByRole('heading', { name: '전체 API 키 관리' })).toBeInTheDocument()

    const momRow = await within(view).findByTestId('admin-api-key-51')
    expect(within(momRow).getByText('엄마 식단 MCP')).toBeInTheDocument()
    expect(within(momRow).getByText('엄마')).toBeInTheDocument()
    expect(within(momRow).getByText('mom@family.org')).toBeInTheDocument()
    expect(within(momRow).getByText('ft_mom12345')).toBeInTheDocument()
    expect(within(momRow).getByText('활성')).toBeInTheDocument()

    const guestRow = within(view).getByTestId('admin-api-key-52')
    expect(within(guestRow).getByText('손님')).toBeInTheDocument()
    expect(within(guestRow).getByText('비활성 계정')).toBeInTheDocument()
    expect(within(guestRow).getByText('폐기됨')).toBeInTheDocument()
    expect(within(guestRow).queryByRole('button', { name: '강제 폐기' })).not.toBeInTheDocument()

    await user.click(within(momRow).getByRole('button', { name: '강제 폐기' }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: '강제 폐기' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/api-keys/51/revoke',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
    expect(await within(momRow).findByText('폐기됨')).toBeInTheDocument()
    expect(within(momRow).queryByRole('button', { name: '강제 폐기' })).not.toBeInTheDocument()
  })

  it('lists member OAuth connections with last_used_at and revokes connection in 화면 · 계정 tab', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/api-keys') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/oauth-connections' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify([
            {
              id: 71,
              client_id: 'dcr-gemini-1',
              client_name: 'Gemini App',
              registration_type: 'dcr',
              scope: 'mcp:read',
              created_at: '2026-12-18T09:00:00Z',
              last_used_at: '2026-12-20T05:30:00Z',
              revoked_at: null,
            },
            {
              id: 72,
              client_id: 'ft_app_manual',
              client_name: 'Custom Client',
              registration_type: 'pre_registered',
              scope: 'mcp:read',
              created_at: '2026-12-15T09:00:00Z',
              last_used_at: null,
              revoked_at: '2026-12-16T10:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/oauth-connections/71/revoke' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 71,
            client_id: 'dcr-gemini-1',
            client_name: 'Gemini App',
            registration_type: 'dcr',
            scope: 'mcp:read',
            created_at: '2026-12-18T09:00:00Z',
            last_used_at: '2026-12-20T05:30:00Z',
            revoked_at: '2026-12-20T06:00:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({}), { status: 404 })
    })

    renderAppSettings({ member: REGULAR_MEMBER, initialSubTab: 'general' })

    const view = screen.getByTestId('app-settings-view')
    expect(await within(view).findByRole('heading', { name: 'OAuth 연결 앱' })).toBeInTheDocument()

    const activeRow = await within(view).findByTestId('member-oauth-connection-71')
    expect(within(activeRow).getByText('Gemini App')).toBeInTheDocument()
    expect(within(activeRow).getByText('활성')).toBeInTheDocument()
    expect(within(activeRow).getByText(/마지막 사용:/)).toBeInTheDocument()
    expect(within(activeRow).queryByText(/마지막 사용: 미사용/)).not.toBeInTheDocument()

    const revokedRow = within(view).getByTestId('member-oauth-connection-72')
    expect(within(revokedRow).getByText('Custom Client')).toBeInTheDocument()
    expect(within(revokedRow).getByText('폐기됨')).toBeInTheDocument()
    expect(within(revokedRow).getByText(/마지막 사용: 미사용/)).toBeInTheDocument()
    expect(within(revokedRow).queryByRole('button', { name: '연결 해제' })).not.toBeInTheDocument()

    await user.click(within(activeRow).getByRole('button', { name: '연결 해제' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/Gemini App/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '연결 해제 확인' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/oauth-connections/71/revoke',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
    expect(await within(activeRow).findByText('폐기됨')).toBeInTheDocument()
    expect(within(activeRow).queryByRole('button', { name: '연결 해제' })).not.toBeInTheDocument()
  })

  it('manages pre-registered OAuth clients and all members OAuth connections in 가족 계정 tab for System Admin only', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/api-keys' || url === '/api/oauth-connections' || url === '/api/admin/members' || url === '/api/admin/api-keys') {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      }
      if (url === '/api/admin/oauth-clients' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify([
            {
              id: 10,
              client_id: 'ft_app_existing',
              client_name: '기존 수동 앱',
              redirect_uris: ['https://app.example.com/callback'],
              created_by_member_id: 1,
              created_at: '2026-12-18T09:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/admin/oauth-clients' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 11,
            client_id: 'ft_app_newclient',
            client_secret: 'ft_sec_onetime_secret_value',
            client_name: '사전 등록 테스트 앱',
            redirect_uris: ['https://client.example.com/cb'],
            created_by_member_id: 1,
            created_at: '2026-12-20T07:00:00Z',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/admin/oauth-clients/10' && init?.method === 'DELETE') {
        return new Response(null, { status: 204 })
      }
      if (url === '/api/admin/oauth-connections' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify([
            {
              id: 81,
              member_id: 2,
              member_email: 'mom@family.org',
              member_display_name: '엄마',
              member_is_active: true,
              client_id: 'dcr-gemini-1',
              client_name: 'Gemini 엄마',
              registration_type: 'dcr',
              scope: 'mcp:read',
              created_at: '2026-12-18T09:00:00Z',
              last_used_at: '2026-12-19T12:00:00Z',
              revoked_at: null,
            },
            {
              id: 82,
              member_id: 3,
              member_email: 'guest@family.org',
              member_display_name: '손님',
              member_is_active: false,
              client_id: 'ft_app_existing',
              client_name: '기존 수동 앱',
              registration_type: 'pre_registered',
              scope: 'mcp:read',
              created_at: '2026-12-10T09:00:00Z',
              last_used_at: null,
              revoked_at: '2026-12-12T09:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      if (url === '/api/admin/oauth-connections/81/revoke' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 81,
            member_id: 2,
            member_email: 'mom@family.org',
            member_display_name: '엄마',
            member_is_active: true,
            client_id: 'dcr-gemini-1',
            client_name: 'Gemini 엄마',
            registration_type: 'dcr',
            scope: 'mcp:read',
            created_at: '2026-12-18T09:00:00Z',
            last_used_at: '2026-12-19T12:00:00Z',
            revoked_at: '2026-12-20T07:05:00Z',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        )
      }
      return new Response(JSON.stringify({}), { status: 404 })
    })

    // Non-admin member cannot see admin OAuth sections even when initialSubTab='family'
    const { unmount } = renderAppSettings({
      member: REGULAR_MEMBER,
      initialSubTab: 'family',
    })
    expect(screen.queryByRole('heading', { name: '사전 등록 OAuth 클라이언트' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: '전체 OAuth 연결 관리' })).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalledWith('/api/admin/oauth-clients', expect.anything())
    expect(fetchMock).not.toHaveBeenCalledWith('/api/admin/oauth-connections', expect.anything())
    unmount()

    // System Admin sees both sections and can create/delete clients and force-revoke connections
    renderAppSettings({
      member: ADMIN_MEMBER,
      initialSubTab: 'family',
    })
    const view = screen.getByTestId('app-settings-view')
    expect(
      await within(view).findByRole('heading', { name: '사전 등록 OAuth 클라이언트' }),
    ).toBeInTheDocument()
    expect(
      await within(view).findByRole('heading', { name: '전체 OAuth 연결 관리' }),
    ).toBeInTheDocument()

    // Issue pre-registered OAuth client
    await user.type(within(view).getByLabelText('클라이언트 이름'), '사전 등록 테스트 앱')
    await user.type(
      within(view).getByLabelText('허용 Redirect URI'),
      'https://client.example.com/cb',
    )
    await user.click(within(view).getByRole('button', { name: '클라이언트 발급' }))

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/oauth-clients',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({
          client_name: '사전 등록 테스트 앱',
          redirect_uris: ['https://client.example.com/cb'],
        }),
      }),
    )

    const secretPanel = await within(view).findByTestId('one-time-oauth-secret-panel')
    expect(within(secretPanel).getByText('ft_app_newclient')).toBeInTheDocument()
    expect(within(secretPanel).getByText('ft_sec_onetime_secret_value')).toBeInTheDocument()
    await user.click(within(secretPanel).getByRole('button', { name: 'Secret 복사' }))
    expect(writeText).toHaveBeenCalledWith('ft_sec_onetime_secret_value')

    await user.click(within(secretPanel).getByRole('button', { name: '닫기' }))
    expect(within(view).queryByTestId('one-time-oauth-secret-panel')).not.toBeInTheDocument()

    // Delete existing pre-registered client
    const existingClientRow = await within(view).findByTestId('admin-oauth-client-10')
    expect(within(existingClientRow).getByText('기존 수동 앱')).toBeInTheDocument()
    await user.click(within(existingClientRow).getByRole('button', { name: '삭제' }))
    const deleteDialog = screen.getByRole('dialog')
    await user.click(within(deleteDialog).getByRole('button', { name: '삭제 확인' }))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/oauth-clients/10',
      expect.objectContaining({ method: 'DELETE', credentials: 'include' }),
    )
    expect(within(view).queryByTestId('admin-oauth-client-10')).not.toBeInTheDocument()

    // Force-revoke an active OAuth connection
    const momConnRow = await within(view).findByTestId('admin-oauth-connection-81')
    expect(within(momConnRow).getByText('Gemini 엄마')).toBeInTheDocument()
    expect(within(momConnRow).getByText('엄마')).toBeInTheDocument()
    expect(within(momConnRow).getByText('mom@family.org')).toBeInTheDocument()
    expect(within(momConnRow).getByText('활성')).toBeInTheDocument()

    const guestConnRow = within(view).getByTestId('admin-oauth-connection-82')
    expect(within(guestConnRow).getByText('비활성 계정')).toBeInTheDocument()
    expect(within(guestConnRow).getByText('폐기됨')).toBeInTheDocument()

    await user.click(within(momConnRow).getByRole('button', { name: '강제 해제' }))
    const revokeDialog = screen.getByRole('dialog')
    await user.click(within(revokeDialog).getByRole('button', { name: '강제 해제' }))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/admin/oauth-connections/81/revoke',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    )
    expect(await within(momConnRow).findByText('폐기됨')).toBeInTheDocument()
    expect(within(momConnRow).queryByRole('button', { name: '강제 해제' })).not.toBeInTheDocument()
  })
})
