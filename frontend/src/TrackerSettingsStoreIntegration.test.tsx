import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type {
  ActivityTypeItem,
  MemberProfile,
  RoutineRuleItem,
  SubjectWithTrackers,
  TrackerDetail,
  TrackerNoticeItem,
  TrackerRole,
} from './types/tracker'

const OWNER_MEMBER: MemberProfile = {
  id: 1,
  email: 'dad@family.org',
  display_name: '아빠',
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

const FORMULA_TYPE: ActivityTypeItem = {
  id: 2,
  tracker_id: null,
  category: 'babycare',
  code: 'formula',
  name: '분유',
  source_type: 'built-in',
  supports_timer: false,
  display_order: 2,
  field_schema: null,
}

const DIAPER_TYPE: ActivityTypeItem = {
  id: 3,
  tracker_id: null,
  category: 'babycare',
  code: 'diaper',
  name: '기저귀',
  source_type: 'built-in',
  supports_timer: false,
  display_order: 3,
  field_schema: null,
}

function makeSeed(role: TrackerRole = 'Owner') {
  const subjects: SubjectWithTrackers[] = [
    {
      id: 10,
      name: '장현',
      birth_date: '2026-06-15',
      trackers: [
        { id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: role },
      ],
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
      created_at: '2026-12-18T00:00:00Z',
      updated_at: '2026-12-18T00:00:00Z',
      activity_types: [SLEEP_TYPE, FORMULA_TYPE, DIAPER_TYPE],
    },
  ]
  const routineRules: RoutineRuleItem[] = [
    {
      id: 201,
      tracker_id: 100,
      name: '기존 수유 규칙',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [2],
      target_activity_type_ids: [2],
      anchor: 'end_or_start',
      min_minutes: 180,
      max_minutes: 240,
      active_window_start: null,
      active_window_end: null,
      daily_start: null,
      daily_end: null,
      message: null,
      is_enabled: true,
      display_order: 1,
      created_by: 1,
      updated_by: null,
      created_at: '2026-12-18T00:00:00Z',
      updated_at: '2026-12-18T00:00:00Z',
    },
  ]
  const notices: TrackerNoticeItem[] = [
    {
      id: 301,
      tracker_id: 100,
      content: '비타민D 챙기기',
      level: 'normal',
      display_order: 1,
      created_by: 1,
      updated_by: null,
      created_at: '2026-12-18T00:00:00Z',
      updated_at: '2026-12-18T00:00:00Z',
    },
  ]
  return { subjects, trackers, routineRules, notices }
}

function stubMemberDirectoryFetch() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/trackers/100/members' || url === '/api/members/directory') {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    throw new Error(`Unexpected fetch in transport test: ${url}`)
  })
}

async function openTrackerSettingsTab(tabName: string, options?: { role?: TrackerRole }) {
  stubMemberDirectoryFetch()
  const transport = createInMemoryTrackerTransport(makeSeed(options?.role ?? 'Owner'))
  const user = userEvent.setup()

  render(
    <TrackerShell
      member={OWNER_MEMBER}
      isAdminRoute={false}
      onLogout={async () => {}}
      transport={transport}
    />,
  )

  const sidebar = await screen.findByTestId('desktop-sidebar')
  await screen.findByRole('heading', { name: '장현 육아' })

  await user.click(within(sidebar).getByRole('button', { name: '트래커 설정' }))
  const settingsView = await screen.findByTestId('tracker-settings-view')
  await user.click(within(settingsView).getByRole('tab', { name: tabName }))

  return { transport, user, sidebar, settingsView }
}

describe('TrackerSettingsView single-store integration via InMemoryTrackerTransport', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shares Notice state with TrackerLiveStore and updates immediately on SSE notices_updated while settings view is open', async () => {
    const { transport, settingsView } = await openTrackerSettingsTab('공지')

    expect(await within(settingsView).findByText('비타민D 챙기기')).toBeInTheDocument()

    // Simulate another family member adding a notice and emitting SSE notices_updated
    await transport.createNotice(100, { content: '외출 시 모자 착용', level: 'warn' })
    transport.emitEvent(100, 'notices_updated')

    await waitFor(() => {
      expect(within(settingsView).getByText('외출 시 모자 착용')).toBeInTheDocument()
    })
    expect(within(settingsView).getByText('2 / 20건')).toBeInTheDocument()
  })

  it('shares Routine Rules state with TrackerLiveStore and updates immediately on SSE routine_rules_updated while settings view is open', async () => {
    const { transport, settingsView } = await openTrackerSettingsTab('일과 규칙')

    expect(await within(settingsView).findByText('기존 수유 규칙')).toBeInTheDocument()

    // Simulate another family member adding a routine rule and emitting SSE routine_rules_updated
    await transport.createRoutineRule(100, {
      name: '야간 간식 제한',
      intent: 'restricted',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [2],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: null,
      active_window_end: null,
      daily_start: '21:00',
      daily_end: '06:00',
      message: null,
      is_enabled: true,
    })
    transport.emitEvent(100, 'routine_rules_updated')

    await waitFor(() => {
      expect(within(settingsView).getByText('야간 간식 제한')).toBeInTheDocument()
    })
  })

  it('updates Presets, Custom Activity Types, and Built-in Colors via transport and reflects immediately in Tracker', async () => {
    const { user, sidebar, settingsView } = await openTrackerSettingsTab('입력 프리셋')

    const presetInput = await within(settingsView).findByLabelText('분유 수유량 (ml) 프리셋 추가')
    await user.type(presetInput, '150')
    await user.click(within(presetInput.closest('form')!).getByRole('button', { name: '추가' }))
    expect(await within(settingsView).findByText('150')).toBeInTheDocument()

    // 2. Switch to 활동 관리 -> change built-in color & create custom activity type
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    // Change built-in colors via 추천 조합 (diaper becomes yellow -> 노랑)
    const diaperSummary = within(settingsView).getByText('기저귀').closest('summary')!
    await user.click(within(settingsView).getByRole('button', { name: '추천 조합' }))
    await waitFor(() => {
      expect(within(diaperSummary).getByText('노랑')).toBeInTheDocument()
    })

    // Create custom activity type
    await user.type(within(settingsView).getByLabelText('활동 유형 이름'), '체온 측정')
    await user.click(within(settingsView).getByRole('button', { name: '커스텀 활동 저장' }))
    expect(await within(settingsView).findByText('체온 측정')).toBeInTheDocument()

    // 3. Switch back to 기록 view and verify custom activity type & color are reflected in QuickActionBar
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    const quickActionBar = await screen.findByTestId('quick-action-bar')
    expect(within(quickActionBar).getByRole('button', { name: /체온 측정/ })).toBeInTheDocument()
    expect(
      within(quickActionBar).getByRole('button', { name: /기저귀/ }).getAttribute('data-activity-color'),
    ).toBe('yellow')
  })

  it('updates night sleep classification window in 활동 관리 and rejects equal start/end times', async () => {
    const { user, transport, settingsView } = await openTrackerSettingsTab('활동 관리')

    const startInput = await within(settingsView).findByLabelText('시작 시각')
    const endInput = within(settingsView).getByLabelText('종료 시각')
    expect(startInput).toHaveValue('18:00')
    expect(endInput).toHaveValue('05:00')

    // Validation: equal start and end times should show error and not update transport
    fireEvent.change(startInput, { target: { value: '18:30' } })
    fireEvent.change(endInput, { target: { value: '18:30' } })
    await user.click(within(settingsView).getByRole('button', { name: '저장' }))
    expect(within(settingsView).getByRole('alert')).toHaveTextContent(
      '시작 시각과 종료 시각은 달라야 합니다.',
    )

    // Save valid custom window 18:30 ~ 05:30
    fireEvent.change(endInput, { target: { value: '05:30' } })
    await user.click(within(settingsView).getByRole('button', { name: '저장' }))

    await waitFor(async () => {
      const updated = await transport.getTracker(100)
      expect(updated.night_sleep_start).toBe('18:30')
      expect(updated.night_sleep_end).toBe('05:30')
    })

    // Default reset restores 18:00 ~ 05:00
    await user.click(within(settingsView).getByRole('button', { name: '기본값 복원' }))
    await waitFor(async () => {
      const updated = await transport.getTracker(100)
      expect(updated.night_sleep_start).toBe('18:00')
      expect(updated.night_sleep_end).toBe('05:00')
    })
  })

  it('allows Editor role to view and update night sleep classification window and applies it to sleep timer start', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 3, 10, 18, 42, 0))
    try {
      const { user, transport, sidebar, settingsView } = await openTrackerSettingsTab('활동 관리', {
        role: 'Editor',
      })

      const startInput = await within(settingsView).findByLabelText('시작 시각')
      const endInput = within(settingsView).getByLabelText('종료 시각')
      fireEvent.change(startInput, { target: { value: '19:00' } })
      fireEvent.change(endInput, { target: { value: '05:00' } })
      await user.click(within(settingsView).getByRole('button', { name: '저장' }))

      await waitFor(async () => {
        const updated = await transport.getTracker(100)
        expect(updated.night_sleep_start).toBe('19:00')
      })

      await user.click(within(sidebar).getByRole('button', { name: '기록' }))
      const quickActionBar = await screen.findByTestId('quick-action-bar')
      await user.click(within(quickActionBar).getByRole('button', { name: /수면/ }))

      await waitFor(async () => {
        const timers = await transport.listTimers(100)
        expect(timers).toHaveLength(1)
        expect(timers[0].details).toEqual({ sleep_type: '낮잠' })
      })
    } finally {
      vi.useRealTimers()
    }
  })
})
