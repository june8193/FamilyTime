import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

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

function setupMockFetch() {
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
          trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' }],
        },
      ])
    }
    if (url === '/api/trackers/100') {
      return jsonResponse({
        id: 100,
        subject_id: 10,
        category: 'babycare',
        name: '장현 육아',
        my_role: 'Owner',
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
          role: 'Owner',
        },
      ])
    }
    if (url === '/api/members/directory') return jsonResponse([])
    if (url.startsWith('/api/trackers/100/activity-types')) return jsonResponse(ACTIVITY_TYPES)
    if (url.startsWith('/api/trackers/100/presets')) return jsonResponse([])
    if (url === '/api/trackers/100/entries') return jsonResponse([])
    if (url === '/api/trackers/100/timers') return jsonResponse([])
    if (url === '/api/trackers/100/entries/prefill') {
      return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
    }
    return jsonResponse({}, 404)
  })
}

describe('TrackerSettingsView inline 3-sub-segment tabs', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders inline without modal overlay, defaults to 기본 · 권한, and switches exclusively between 3 sub-segments with click and keyboard', async () => {
    setupMockFetch()
    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    const settingsView = await screen.findByTestId('tracker-settings-view')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const tablist = within(settingsView).getByRole('tablist', { name: '트래커 설정 영역' })
    const basicTab = within(tablist).getByRole('tab', { name: '기본 · 권한' })
    const customTab = within(tablist).getByRole('tab', { name: '커스텀 활동' })
    const presetsTab = within(tablist).getByRole('tab', { name: '입력 프리셋' })

    expect(basicTab).toHaveAttribute('aria-selected', 'true')
    expect(customTab).toHaveAttribute('aria-selected', 'false')
    expect(presetsTab).toHaveAttribute('aria-selected', 'false')

    // Only basic & role panel is visible initially
    expect(within(settingsView).getByLabelText('트래커 이름')).toBeInTheDocument()
    expect(within(settingsView).getByRole('heading', { name: '트래커 역할 관리' })).toBeInTheDocument()
    expect(within(settingsView).queryByLabelText('활동 유형 이름')).not.toBeInTheDocument()
    expect(within(settingsView).queryByRole('heading', { name: '빠른 입력 프리셋 관리' })).not.toBeInTheDocument()

    // Click 커스텀 활동
    await user.click(customTab)
    expect(customTab).toHaveAttribute('aria-selected', 'true')
    expect(basicTab).toHaveAttribute('aria-selected', 'false')
    expect(within(settingsView).getByLabelText('활동 유형 이름')).toBeInTheDocument()
    expect(within(settingsView).queryByLabelText('트래커 이름')).not.toBeInTheDocument()
    expect(within(settingsView).queryByRole('heading', { name: '빠른 입력 프리셋 관리' })).not.toBeInTheDocument()

    // Click 입력 프리셋
    await user.click(presetsTab)
    expect(presetsTab).toHaveAttribute('aria-selected', 'true')
    expect(customTab).toHaveAttribute('aria-selected', 'false')
    await within(settingsView).findByRole('heading', { name: '빠른 입력 프리셋 관리' })
    expect(within(settingsView).queryByLabelText('트래커 이름')).not.toBeInTheDocument()
    expect(within(settingsView).queryByLabelText('활동 유형 이름')).not.toBeInTheDocument()

    // Keyboard navigation: Home -> 기본 · 권한, ArrowRight -> 커스텀 활동, ArrowRight -> 입력 프리셋, ArrowLeft -> 커스텀 활동
    presetsTab.focus()
    await user.keyboard('{Home}')
    await waitFor(() => {
      expect(basicTab).toHaveFocus()
      expect(basicTab).toHaveAttribute('aria-selected', 'true')
    })
    expect(within(settingsView).getByLabelText('트래커 이름')).toBeInTheDocument()

    await user.keyboard('{ArrowRight}')
    await waitFor(() => {
      expect(customTab).toHaveFocus()
      expect(customTab).toHaveAttribute('aria-selected', 'true')
    })
    expect(within(settingsView).getByLabelText('활동 유형 이름')).toBeInTheDocument()

    await user.keyboard('{End}')
    await waitFor(() => {
      expect(presetsTab).toHaveFocus()
      expect(presetsTab).toHaveAttribute('aria-selected', 'true')
    })

    await user.keyboard('{ArrowLeft}')
    await waitFor(() => {
      expect(customTab).toHaveFocus()
      expect(customTab).toHaveAttribute('aria-selected', 'true')
    })
  })
})
