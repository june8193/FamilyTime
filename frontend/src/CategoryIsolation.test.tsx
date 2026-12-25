import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type { TrackerDetail } from './types/tracker'
import { TrackerShell } from './components/TrackerShell'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const BABY_TRACKER: TrackerDetail = {
  id: 100,
  category: 'babycare',
  name: '장현 육아',
  birth_date: '2026-06-15',
  my_role: 'Owner',
  night_sleep_start: '19:00',
  night_sleep_end: '06:00',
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
}

const WORKOUT_TRACKER: TrackerDetail = {
  id: 200,
  category: 'workout',
  name: '내 운동',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  activity_types: [
    {
      id: 20,
      tracker_id: null,
      category: 'workout',
      code: 'strength',
      name: '근력 운동',
      source_type: 'built-in',
      supports_timer: true,
      display_order: 1,
      field_schema: null,
    },
    {
      id: 21,
      tracker_id: null,
      category: 'workout',
      code: 'cardio',
      name: '유산소',
      source_type: 'built-in',
      supports_timer: true,
      display_order: 2,
      field_schema: null,
    },
  ],
}

const DIET_TRACKER: TrackerDetail = {
  id: 400,
  category: 'diet',
  name: '내 식단',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  activity_types: [
    {
      id: 40,
      tracker_id: null,
      category: 'diet',
      code: 'meal',
      name: '식사',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 1,
      field_schema: null,
    },
    {
      id: 41,
      tracker_id: null,
      category: 'diet',
      code: 'snack',
      name: '간식',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 2,
      field_schema: null,
    },
    {
      id: 43,
      tracker_id: null,
      category: 'diet',
      code: 'alcohol',
      name: '음주',
      source_type: 'built-in',
      supports_timer: false,
      display_order: 3,
      field_schema: null,
    },
    {
      id: 44,
      tracker_id: null,
      category: 'diet',
      code: 'sleep',
      name: '수면',
      source_type: 'built-in',
      supports_timer: true,
      display_order: 4,
      field_schema: null,
    },
  ],
}

const GENERAL_EMPTY_TRACKER: TrackerDetail = {
  id: 300,
  category: 'general',
  name: '빈 일반',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  activity_types: [],
}

const GENERAL_ACTIVE_TRACKER: TrackerDetail = {
  id: 301,
  category: 'general',
  name: '일상 기록',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  activity_types: [
    {
      id: 31,
      tracker_id: 301,
      category: 'general',
      code: 'custom_water',
      name: '물 마시기',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      display_order: 1,
      field_schema: null,
    },
    {
      id: 32,
      tracker_id: 301,
      category: 'general',
      code: 'custom_read',
      name: '독서',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      display_order: 2,
      field_schema: null,
    },
    {
      id: 33,
      tracker_id: 301,
      category: 'general',
      code: 'custom_clean',
      name: '청소',
      source_type: 'custom',
      supports_timer: false,
      is_active: true,
      display_order: 3,
      field_schema: null,
    },
  ],
}

describe('Category isolation for settings and category-specific elapsed banner', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('renders category-specific ElapsedSummaryBanner for babycare, workout, and general (hidden when 0 active types)', async () => {
    const recentIso = new Date(Date.now() - 10 * 60_000).toISOString()
    const transport = createInMemoryTrackerTransport({
      trackers: [BABY_TRACKER, WORKOUT_TRACKER, DIET_TRACKER, GENERAL_EMPTY_TRACKER, GENERAL_ACTIVE_TRACKER],
      entries: [
        {
          id: 2001,
          tracker_id: 200,
          activity_type_id: 20,
          activity_type_code: 'strength',
          activity_type_name: '근력 운동',
          started_at: recentIso,
          ended_at: recentIso,
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '아빠',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: recentIso,
          updated_at: recentIso,
        },
        {
          id: 3001,
          tracker_id: 301,
          activity_type_id: 32,
          activity_type_code: 'custom_read',
          activity_type_name: '독서',
          started_at: recentIso,
          ended_at: null,
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '아빠',
          updated_by: null,
          updated_by_name: null,
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: recentIso,
          updated_at: recentIso,
        },
      ],
    })
    const user = userEvent.setup()

    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const mainColumn = await screen.findByTestId('main-column')
    const babyBanner = await within(mainColumn).findByRole('region', { name: '경과 요약' })
    expect(within(babyBanner).getByText('마지막 식사')).toBeInTheDocument()

    // Workout tracker: ElapsedSummaryBanner is hidden on workout home
    const sidebar = screen.getByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /내 운동/ }))

    await waitFor(() => {
      expect(within(mainColumn).getByRole('heading', { name: '내 운동' })).toBeInTheDocument()
    })
    expect(within(mainColumn).queryByRole('region', { name: '경과 요약' })).not.toBeInTheDocument()
    expect(within(mainColumn).getByTestId('workout-today-section')).toBeInTheDocument()

    // General tracker with 0 active activity types: banner is automatically hidden
    await user.click(within(sidebar).getByRole('button', { name: /빈 일반/ }))
    await waitFor(() => {
      expect(within(mainColumn).getByRole('heading', { name: '빈 일반' })).toBeInTheDocument()
    })
    expect(within(mainColumn).queryByRole('region', { name: '경과 요약' })).not.toBeInTheDocument()

    // General tracker with >=1 active activity types: shows 마지막 기록 + up to 2 display_order items, no 마지막 식사
    await user.click(within(sidebar).getByRole('button', { name: /일상 기록/ }))
    await waitFor(() => {
      expect(within(mainColumn).getByRole('heading', { name: '일상 기록' })).toBeInTheDocument()
    })
    const generalBanner = await within(mainColumn).findByRole('region', { name: '경과 요약' })
    expect(within(generalBanner).getByText('마지막 기록')).toBeInTheDocument()
    expect(within(generalBanner).getByText('마지막 물 마시기')).toBeInTheDocument()
    expect(within(generalBanner).getByText('마지막 독서')).toBeInTheDocument()
    expect(within(generalBanner).queryByText('마지막 청소')).not.toBeInTheDocument()
    expect(within(generalBanner).queryByText('마지막 식사')).not.toBeInTheDocument()
    expect(within(generalBanner).getAllByText('진행 중').length).toBeGreaterThanOrEqual(2)

    await user.click(within(generalBanner).getByRole('button', { name: '경과 요약 항목 설정' }))
    const generalDialog = await screen.findByRole('dialog', { name: '경과 요약 항목 설정' })
    expect(within(generalDialog).getByLabelText('마지막 기록')).toBeInTheDocument()
    expect(within(generalDialog).queryByLabelText('마지막 식사')).not.toBeInTheDocument()
    await user.click(within(generalDialog).getByRole('button', { name: '취소' }))

    // Diet tracker: ElapsedSummaryBanner is hidden on diet home, DietTodaySummaryBar is shown
    await user.click(within(sidebar).getByRole('button', { name: /내 식단/ }))
    await waitFor(() => {
      expect(within(mainColumn).getByRole('heading', { name: '내 식단' })).toBeInTheDocument()
    })
    expect(within(mainColumn).queryByRole('region', { name: '경과 요약' })).not.toBeInTheDocument()
    expect(within(mainColumn).getByTestId('diet-today-summary-bar')).toBeInTheDocument()
  })

  it('isolates birth_date to babycare and shows night sleep settings for babycare and diet with sleep', async () => {
    const patchPayloads: Array<{ url: string; body: unknown }> = []
    let trackersState = [
      {
        id: 100,
        category: 'babycare',
        name: '장현 육아',
        birth_date: '2026-06-15',
        my_role: 'Owner',
      },
      {
        id: 200,
        category: 'workout',
        name: '내 운동',
        birth_date: null,
        my_role: 'Owner',
      },
      {
        id: 400,
        category: 'diet',
        name: '내 식단',
        birth_date: null,
        my_role: 'Owner',
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      if (url === '/api/me') {
        return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
      }
      if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
      if (url === '/api/trackers' && method === 'GET') return jsonResponse(trackersState)
      if (url === '/api/trackers/100' && method === 'GET') {
        const s = trackersState.find((t) => t.id === 100)!
        return jsonResponse({ ...BABY_TRACKER, ...s })
      }
      if (url === '/api/trackers/200' && method === 'GET') {
        const s = trackersState.find((t) => t.id === 200)!
        return jsonResponse({ ...WORKOUT_TRACKER, ...s })
      }
      if (url === '/api/trackers/400' && method === 'GET') {
        const s = trackersState.find((t) => t.id === 400)!
        return jsonResponse({ ...DIET_TRACKER, ...s })
      }
      if ((url === '/api/trackers/100' || url === '/api/trackers/200' || url === '/api/trackers/400') && method === 'PATCH') {
        const id = url.endsWith('/100') ? 100 : url.endsWith('/200') ? 200 : 400
        const body = JSON.parse(String(init?.body)) as { name?: string; birth_date?: string | null }
        patchPayloads.push({ url, body })
        trackersState = trackersState.map((t) =>
          t.id === id
            ? {
                ...t,
                name: body.name ?? t.name,
                birth_date: 'birth_date' in body ? (body.birth_date ?? null) : t.birth_date,
              }
            : t,
        )
        return jsonResponse(trackersState.find((t) => t.id === id))
      }
      if (url.endsWith('/members') || url === '/api/members/directory') return jsonResponse([])
      if (url.endsWith('/timers') || url.endsWith('/presets') || url.endsWith('/routine-rules') || url.endsWith('/notices')) {
        return jsonResponse([])
      }
      if (url.endsWith('/entries')) return jsonResponse({ items: [], next_cursor: null, has_more: false })
      if (url.endsWith('/entries/prefill')) {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    // Babycare: birth_date input visible and saved via PATCH /api/trackers/100
    const birthInput = await screen.findByLabelText('생년월일 (선택)')
    expect(birthInput).toHaveValue('2026-06-15')
    await user.clear(birthInput)
    await user.type(birthInput, '2026-07-01')
    await user.click(screen.getByRole('button', { name: '트래커 저장' }))

    await waitFor(() => {
      expect(patchPayloads).toContainEqual({
        url: '/api/trackers/100',
        body: { name: '장현 육아', birth_date: '2026-07-01' },
      })
    })

    // Babycare: 활동 관리 has night sleep window
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))
    expect(await screen.findByText('밤잠 기준 시간대')).toBeInTheDocument()

    // Switch to workout tracker -> birth_date & night sleep settings hidden
    await user.click(within(sidebar).getByRole('button', { name: /내 운동/ }))
    await user.click(await screen.findByRole('tab', { name: '기본 · 권한' }))

    expect(screen.queryByLabelText('생년월일 (선택)')).not.toBeInTheDocument()
    const nameInput = screen.getByLabelText('트래커 이름')
    await user.clear(nameInput)
    await user.type(nameInput, '웨이트')
    await user.click(screen.getByRole('button', { name: '트래커 저장' }))

    await waitFor(() => {
      expect(patchPayloads).toContainEqual({
        url: '/api/trackers/200',
        body: { name: '웨이트' },
      })
    })

    await user.click(screen.getByRole('tab', { name: '활동 관리' }))
    expect(screen.queryByText('밤잠 기준 시간대')).not.toBeInTheDocument()

    // Switch to diet tracker -> birth_date hidden, night sleep settings shown when sleep activity exists
    await user.click(within(sidebar).getByRole('button', { name: /내 식단/ }))
    await user.click(await screen.findByRole('tab', { name: '기본 · 권한' }))
    expect(screen.queryByLabelText('생년월일 (선택)')).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))
    expect(await screen.findByText('밤잠 기준 시간대')).toBeInTheDocument()
  })

  it('shows routine-rules sub-tab for diet while keeping elapsed summary settings hidden, and hides both for workout', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [
        {
          id: 100,
          category: 'babycare',
          name: '장현 육아',
          birth_date: '2026-06-15',
          my_role: 'Owner',
          created_at: '2026-12-18T00:00:00Z',
          updated_at: '2026-12-18T00:00:00Z',
          activity_types: [
            {
              id: 1,
              tracker_id: null,
              category: 'babycare',
              code: 'formula',
              name: '분유',
              source_type: 'built-in',
              supports_timer: false,
              is_active: true,
              display_order: 1,
              field_schema: null,
            },
          ],
        },
        {
          id: 300,
          category: 'general',
          name: '일상 기록',
          birth_date: null,
          my_role: 'Owner',
          created_at: '2026-12-18T00:00:00Z',
          updated_at: '2026-12-18T00:00:00Z',
          activity_types: [
            {
              id: 2,
              tracker_id: 300,
              category: 'general',
              code: 'reading',
              name: '독서',
              source_type: 'custom',
              supports_timer: true,
              is_active: true,
              display_order: 1,
              field_schema: null,
            },
          ],
        },
        DIET_TRACKER,
        WORKOUT_TRACKER,
      ],
    })
    const user = userEvent.setup()

    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))

    // Babycare: 일과 규칙 sub-tab and 경과 요약 배너 settings visible
    expect(await screen.findByRole('tab', { name: '일과 규칙' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))
    expect(await screen.findByText('경과 요약 배너')).toBeInTheDocument()

    // General: 일과 규칙 sub-tab and 경과 요약 배너 settings visible
    await user.click(within(sidebar).getByRole('button', { name: /일상 기록/ }))
    expect(await screen.findByRole('tab', { name: '일과 규칙' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))
    expect(await screen.findByText('경과 요약 배너')).toBeInTheDocument()

    // Diet: 일과 규칙 sub-tab visible, 경과 요약 배너 settings hidden, 밤잠 기준 시간대 kept
    await user.click(within(sidebar).getByRole('button', { name: /내 식단/ }))
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: '활동 관리' })).toBeInTheDocument()
    })
    expect(screen.getByRole('tab', { name: '일과 규칙' })).toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))
    expect(screen.queryByText('경과 요약 배너')).not.toBeInTheDocument()
    expect(await screen.findByText('밤잠 기준 시간대')).toBeInTheDocument()

    // Workout: both 일과 규칙 sub-tab and 경과 요약 배너 settings hidden
    await user.click(within(sidebar).getByRole('button', { name: /내 운동/ }))
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: '운동 루틴' })).toBeInTheDocument()
    })
    expect(screen.queryByRole('tab', { name: '일과 규칙' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))
    expect(screen.queryByText('경과 요약 배너')).not.toBeInTheDocument()
  })
})
