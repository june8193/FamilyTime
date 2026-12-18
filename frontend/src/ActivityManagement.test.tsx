import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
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
  email: 'member@family.org',
  display_name: '가족',
  is_system_admin: false,
}

function makeNineBuiltInTypes(): ActivityTypeItem[] {
  return [
    { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, is_active: true, display_order: 1, color: 'indigo', subtype_colors: {}, field_schema: null },
    { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, is_active: true, display_order: 2, color: 'orange', subtype_colors: {}, field_schema: null },
    { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 3, color: 'amber', subtype_colors: {}, field_schema: null },
    { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 4, color: 'emerald', subtype_colors: {}, field_schema: null },
    { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 5, color: 'teal', subtype_colors: {}, field_schema: null },
    { id: 6, tracker_id: null, category: 'babycare', code: 'medication', name: '투약', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 6, color: 'rose', subtype_colors: {}, field_schema: null },
    { id: 7, tracker_id: null, category: 'babycare', code: 'hospital', name: '병원', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 7, color: 'red', subtype_colors: {}, field_schema: null },
    { id: 8, tracker_id: null, category: 'babycare', code: 'bath', name: '목욕', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 8, color: 'cyan', subtype_colors: {}, field_schema: null },
    { id: 9, tracker_id: null, category: 'babycare', code: 'memo', name: '메모', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 9, color: 'slate', subtype_colors: {}, field_schema: null },
  ]
}

const DEFAULT_BUILTIN_COLORS: Record<string, string> = {
  sleep: 'indigo',
  breastfeeding: 'orange',
  formula: 'amber',
  baby_food: 'emerald',
  diaper: 'teal',
  medication: 'rose',
  hospital: 'red',
  bath: 'cyan',
  memo: 'slate',
}

interface ColorPatchRecord {
  activityTypeId: number
  body: {
    color?: string | null
    subtype_colors?: Record<string, string | null> | null
  }
}

function setupMockServer(role: TrackerRole = 'Owner') {
  const builtInTypes = makeNineBuiltInTypes()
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
      created_at: '2026-12-17T00:00:00Z',
      updated_at: '2026-12-17T00:00:00Z',
      activity_types: builtInTypes,
    },
  ]
  const transport = createInMemoryTrackerTransport({ subjects, trackers })
  const colorPatchCalls: ColorPatchRecord[] = []
  let trackerFetchCount = 0

  const origGetTracker = transport.getTracker.bind(transport)
  vi.spyOn(transport, 'getTracker').mockImplementation(async (trackerId) => {
    trackerFetchCount += 1
    return origGetTracker(trackerId)
  })

  const origUpdateColors = transport.updateActivityColors.bind(transport)
  vi.spyOn(transport, 'updateActivityColors').mockImplementation(async (trackerId, activityTypeId, payload) => {
    colorPatchCalls.push({ activityTypeId, body: payload })
    await origUpdateColors(trackerId, activityTypeId, payload)
    // Restore built-in default color when reset to null (mirrors backend behavior)
    if (payload.color === null) {
      const target = (await origGetTracker(trackerId)).activity_types.find((t) => t.id === activityTypeId)
      if (target && target.code in DEFAULT_BUILTIN_COLORS) {
        await origUpdateColors(trackerId, activityTypeId, {
          color: DEFAULT_BUILTIN_COLORS[target.code],
        })
      }
    }
  })

  if (role === 'Owner') {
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

  return {
    colorPatchCalls,
    getTrackerFetchCount: () => trackerFetchCount,
    renderTracker: () =>
      render(
        <TrackerShell
          member={MEMBER}
          isAdminRoute={false}
          onLogout={vi.fn(async () => {})}
          transport={transport}
        />,
      ),
  }
}

describe('활동 관리 tab — built-in color accordion & Editor access', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('allows Editor to customize built-in representative color, reset to default, and refresh QuickActionBar', async () => {
    const server = setupMockServer('Editor')
    const user = userEvent.setup()
    server.renderTracker()

    await screen.findByTestId('quick-action-bar')
    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    const builtInSection = within(settingsView).getByRole('region', { name: '기본 활동 색상 설정' })
    const diaperSummary = within(builtInSection).getByText('기저귀').closest('summary')
    expect(diaperSummary).not.toBeNull()
    await user.click(diaperSummary!)

    const diaperDetails = diaperSummary!.closest('details')!
    const repColorGroup = within(diaperDetails).getByRole('group', { name: '대표 색상' })

    const fetchCountBefore = server.getTrackerFetchCount()
    await user.click(within(repColorGroup).getByRole('radio', { name: '노랑' }))

    await waitFor(() => {
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 5,
        body: { color: 'yellow' },
      })
      expect(server.getTrackerFetchCount()).toBeGreaterThan(fetchCountBefore)
    })

    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    expect(within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /기저귀/ })).toHaveAttribute(
      'data-activity-color',
      'yellow',
    )

    // Reset to 기본값
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsAgain = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsAgain).getByRole('tab', { name: '활동 관리' }))
    const builtInAgain = within(settingsAgain).getByRole('region', { name: '기본 활동 색상 설정' })
    const diaperSummaryAgain = within(builtInAgain).getByText('기저귀').closest('summary')!
    await user.click(diaperSummaryAgain)
    const diaperDetailsAgain = diaperSummaryAgain.closest('details')!
    const repColorGroupAgain = within(diaperDetailsAgain).getByRole('group', { name: '대표 색상' })

    await user.click(within(repColorGroupAgain).getByRole('radio', { name: '기본값' }))

    await waitFor(() => {
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 5,
        body: { color: null },
      })
    })

    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    expect(within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /기저귀/ })).toHaveAttribute(
      'data-activity-color',
      'teal',
    )
  })

  it('supports subtype color swatches and reset options for sleep, diaper, and breastfeeding', async () => {
    const server = setupMockServer('Owner')
    const user = userEvent.setup()
    server.renderTracker()

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    const builtInSection = within(settingsView).getByRole('region', { name: '기본 활동 색상 설정' })

    // 수면: 밤잠 (대표색 따름), 낮잠 (기본값)
    const sleepDetails = within(builtInSection).getByText('수면').closest('details')!
    await user.click(sleepDetails.querySelector('summary')!)
    const nightGroup = within(sleepDetails).getByRole('group', { name: '밤잠' })
    const napGroup = within(sleepDetails).getByRole('group', { name: '낮잠' })

    await user.click(within(nightGroup).getByRole('radio', { name: '바이올렛' }))
    await user.click(within(napGroup).getByRole('radio', { name: '핑크' }))

    await waitFor(() => {
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 1,
        body: { subtype_colors: { 밤잠: 'violet' } },
      })
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 1,
        body: { subtype_colors: { 낮잠: 'pink' } },
      })
    })

    await user.click(within(nightGroup).getByRole('radio', { name: '대표색 따름' }))
    await user.click(within(napGroup).getByRole('radio', { name: '기본값' }))

    await waitFor(() => {
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 1,
        body: { subtype_colors: { 밤잠: null } },
      })
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 1,
        body: { subtype_colors: { 낮잠: null } },
      })
    })

    // 기저귀: 소변, 대변, 혼합
    const diaperDetails = within(builtInSection).getByText('기저귀').closest('details')!
    await user.click(diaperDetails.querySelector('summary')!)
    await user.click(within(within(diaperDetails).getByRole('group', { name: '소변' })).getByRole('radio', { name: '노랑' }))
    await user.click(within(within(diaperDetails).getByRole('group', { name: '대변' })).getByRole('radio', { name: '브라운' }))
    await user.click(within(within(diaperDetails).getByRole('group', { name: '혼합' })).getByRole('radio', { name: '주황' }))

    await waitFor(() => {
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 5,
        body: { subtype_colors: { 소변: 'yellow' } },
      })
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 5,
        body: { subtype_colors: { 대변: 'brown' } },
      })
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 5,
        body: { subtype_colors: { 혼합: 'orange' } },
      })
    })

    // 모유수유: 좌, 우
    const bfDetails = within(builtInSection).getByText('모유수유').closest('details')!
    await user.click(bfDetails.querySelector('summary')!)
    await user.click(within(within(bfDetails).getByRole('group', { name: '좌' })).getByRole('radio', { name: '시안' }))
    await user.click(within(within(bfDetails).getByRole('group', { name: '우' })).getByRole('radio', { name: '로즈' }))

    await waitFor(() => {
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 2,
        body: { subtype_colors: { 좌: 'cyan' } },
      })
      expect(server.colorPatchCalls).toContainEqual({
        activityTypeId: 2,
        body: { subtype_colors: { 우: 'rose' } },
      })
    })
  }, 15000)

  it('supports recommended palette preset, full reset, and Editor creating custom activity with 15-color palette', async () => {
    const server = setupMockServer('Editor')
    const user = userEvent.setup()
    server.renderTracker()

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '활동 관리' }))

    const builtInSection = within(settingsView).getByRole('region', { name: '기본 활동 색상 설정' })
    await user.click(within(builtInSection).getByRole('button', { name: '추천 조합' }))

    await waitFor(() => {
      expect(server.colorPatchCalls.length).toBeGreaterThan(0)
    })

    const countAfterPreset = server.colorPatchCalls.length
    await user.click(within(builtInSection).getByRole('button', { name: '전체 초기화' }))

    await waitFor(() => {
      const resetCalls = server.colorPatchCalls.slice(countAfterPreset)
      expect(resetCalls.some((c) => c.body.color === null && c.body.subtype_colors === null)).toBe(true)
    })

    // Editor creates custom activity with 15-color palette (브라운)
    const colorGroup = within(settingsView).getByRole('group', { name: '색상' })
    await user.click(within(colorGroup).getByRole('radio', { name: '브라운' }))
    await user.type(within(settingsView).getByLabelText('활동 유형 이름'), '산책')
    await user.click(within(settingsView).getByRole('button', { name: '커스텀 활동 저장' }))

    await waitFor(() => {
      expect(within(settingsView).getByText('산책')).toBeInTheDocument()
    })
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    expect(within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /산책/ })).toHaveAttribute(
      'data-activity-color',
      'brown',
    )
  })
})
