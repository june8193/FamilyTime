import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { ActivityTypeItem, EntryItem } from './types/tracker'
import { getFallbackColorForCode } from './utils/activityColor'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const NINE_ACTIVITY_TYPES: ActivityTypeItem[] = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, is_active: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, is_active: true, display_order: 2, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 3, field_schema: null },
  { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 4, field_schema: null },
  { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 5, field_schema: null },
  { id: 6, tracker_id: null, category: 'babycare', code: 'medication', name: '투약', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 6, field_schema: null },
  { id: 7, tracker_id: null, category: 'babycare', code: 'hospital', name: '병원', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 7, field_schema: null },
  { id: 8, tracker_id: null, category: 'babycare', code: 'bath', name: '목욕', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 8, field_schema: null },
  { id: 9, tracker_id: null, category: 'babycare', code: 'memo', name: '메모', source_type: 'built-in', supports_timer: false, is_active: true, display_order: 9, field_schema: null },
]

describe('Custom Activity Types, dynamic field_schema form, and banner/timer integration', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('allows Owner to create custom Activity Type and reflects it in quick actions and elapsed banner', async () => {
    const customTypes: ActivityTypeItem[] = []
    const entries: EntryItem[] = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString()
        const method = init?.method ?? 'GET'

        if (url === '/api/me') {
          return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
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
            created_at: '2026-12-17T00:00:00Z',
            updated_at: '2026-12-17T00:00:00Z',
            activity_types: [...NINE_ACTIVITY_TYPES, ...customTypes.filter((t) => t.is_active)],
          })
        }
        if (url === '/api/trackers/100/activity-types?include_inactive=true') {
          return jsonResponse([...NINE_ACTIVITY_TYPES, ...customTypes])
        }
        if (url === '/api/trackers/100/activity-types' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            name: string
            supports_timer: boolean
            field_schema: ActivityTypeItem['field_schema']
          }
          const created: ActivityTypeItem = {
            id: 100 + customTypes.length + 1,
            tracker_id: 100,
            category: 'babycare',
            code: `custom_${customTypes.length + 1}`,
            name: body.name,
            source_type: 'custom',
            supports_timer: body.supports_timer,
            is_active: true,
            display_order: 10 + customTypes.length,
            field_schema: body.field_schema,
          }
          customTypes.push(created)
          return jsonResponse(created, 201)
        }
        if (url === '/api/trackers/100/members') return jsonResponse([])
        if (url === '/api/members/directory') return jsonResponse([])
        if (url === '/api/trackers/100/entries') return jsonResponse(entries)
        if (url === '/api/trackers/100/entries/prefill') {
          return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
        }
        if (url === '/api/trackers/100/timers') return jsonResponse([])

        return jsonResponse({ detail: `Unhandled ${method} ${url}` }, 404)
      }),
    )

    const user = userEvent.setup()
    render(<App />)

    await screen.findByTestId('quick-action-bar')
    expect(screen.getByRole('heading', { name: '기록' })).toBeInTheDocument()
    expect(screen.queryByText(/빠른 기록/)).not.toBeInTheDocument()

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '커스텀 활동' }))

    // Create custom Activity Type
    const atNameInput = within(settingsView).getByLabelText('활동 유형 이름')
    expect(atNameInput.id).not.toBe('custom-at-name')
    await user.type(atNameInput, '체온 측정')
    await user.click(within(settingsView).getByLabelText('타이머 지원'))
    await user.click(within(settingsView).getByRole('button', { name: '+ 필드 추가' }))
    await user.click(within(settingsView).getByRole('button', { name: '+ 필드 추가' }))
    await user.click(within(settingsView).getByRole('button', { name: '+ 필드 추가' }))

    await user.type(within(settingsView).getByLabelText('필드 1 이름'), '체온')
    await user.type(within(settingsView).getByLabelText('필드 2 이름'), '삭제될필드')
    const thirdInput = within(settingsView).getByLabelText('필드 3 이름') as HTMLInputElement
    await user.type(thirdInput, '유지될필드')

    // Delete middle (2nd) field and verify 3rd field's DOM node & value are preserved
    const deleteButtons = within(settingsView).getAllByRole('button', { name: '삭제' })
    await user.click(deleteButtons[1])
    expect(within(settingsView).getByLabelText('필드 2 이름')).toBe(thirdInput)
    expect(thirdInput).toHaveValue('유지될필드')
    // Clean up extra field so only 1st field remains for submission
    const remainingDeleteButtons = within(settingsView).getAllByRole('button', { name: '삭제' })
    await user.click(remainingDeleteButtons[1])

    await user.selectOptions(within(settingsView).getByLabelText('필드 1 타입'), 'number')
    await user.type(within(settingsView).getByLabelText('필드 1 단위'), '℃')
    await user.click(within(settingsView).getByLabelText('필드 1 필수'))

    await user.click(within(settingsView).getByRole('button', { name: '커스텀 활동 저장' }))

    await waitFor(() => {
      expect(within(settingsView).getByText('체온 측정')).toBeInTheDocument()
    })

    await user.click(within(sidebar).getByRole('button', { name: '기록' }))

    // Reflected immediately in QuickActionBar
    const quickBar = screen.getByTestId('quick-action-bar')
    const customQuickBtn = within(quickBar).getByRole('button', { name: /체온 측정/ })
    expect(customQuickBtn).toBeInTheDocument()
    const customSvg = customQuickBtn.querySelector('svg')
    expect(customSvg).not.toBeNull()
    expect(customSvg).toHaveAttribute('stroke', 'currentColor')
    expect(customSvg).toHaveAttribute('stroke-width', '1.75')
    expect(customQuickBtn.textContent).not.toContain('📌')

    // Reflected immediately in ElapsedSummaryBanner config modal
    await user.click(screen.getByRole('button', { name: '경과 요약 항목 설정' }))
    const bannerDialog = await screen.findByRole('dialog', { name: '경과 요약 항목 설정' })
    expect(within(bannerDialog).getByLabelText('마지막 체온 측정')).toBeInTheDocument()
  })

  it('renders dynamic 4-type form in bottom sheet, starts/overdue-corrects custom timer, and formats timeline summary', async () => {
    const customActivity: ActivityTypeItem = {
      id: 101,
      tracker_id: 100,
      category: 'babycare',
      code: 'custom_tummy',
      name: '터미타임',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      display_order: 10,
      field_schema: [
        { key: 'weight', label: '체중', type: 'number', required: true, unit: 'kg' },
        { key: 'note', label: '관찰', type: 'text', required: false },
        {
          key: 'mood',
          label: '기분',
          type: 'select',
          required: true,
          options: ['좋음', '보통'],
          display_mode: 'chip',
        },
        { key: 'head_up', label: '고개 들기', type: 'boolean', required: true },
      ],
    }

    const fiveHoursAgo = new Date(Date.now() - 5 * 3_600_000).toISOString()
    const entries: EntryItem[] = [
      {
        id: 201,
        tracker_id: 100,
        activity_type_id: 101,
        activity_type_code: 'custom_tummy',
        activity_type_name: '터미타임',
        started_at: '2026-12-17T01:00:00Z',
        ended_at: '2026-12-17T01:10:00Z',
        memo: null,
        details: { weight: 7.2, mood: '좋음', head_up: true },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-17T01:00:00Z',
        updated_at: '2026-12-17T01:00:00Z',
      },
    ]
    const timers: EntryItem[] = [
      {
        id: 202,
        tracker_id: 100,
        activity_type_id: 101,
        activity_type_code: 'custom_tummy',
        activity_type_name: '터미타임',
        started_at: fiveHoursAgo,
        ended_at: null,
        memo: null,
        details: { weight: 7.3, mood: '보통', head_up: false },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: fiveHoursAgo,
        updated_at: fiveHoursAgo,
      },
    ]

    let patchedDetails: Record<string, unknown> | null = null
    let startedTimerDetails: Record<string, unknown> | null = null

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString()
        const method = init?.method ?? 'GET'

        if (url === '/api/me') {
          return jsonResponse({ id: 2, email: 'mom@family.org', display_name: '엄마', is_system_admin: false })
        }
        if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
        if (url === '/api/subjects') {
          return jsonResponse([
            {
              id: 10,
              name: '장현',
              birth_date: '2026-06-15',
              trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Editor' }],
            },
          ])
        }
        if (url === '/api/trackers/100') {
          return jsonResponse({
            id: 100,
            subject_id: 10,
            category: 'babycare',
            name: '장현 육아',
            my_role: 'Editor',
            subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
            created_at: '2026-12-17T00:00:00Z',
            updated_at: '2026-12-17T00:00:00Z',
            activity_types: [...NINE_ACTIVITY_TYPES, customActivity],
          })
        }
        if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
        if (url === '/api/trackers/100/entries/201' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body)) as { details: Record<string, unknown> }
          patchedDetails = body.details
          return jsonResponse({ ...entries[0], details: body.details }, 200)
        }
        if (url === '/api/trackers/100/timers/start' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as { details: Record<string, unknown> }
          startedTimerDetails = body.details
          return jsonResponse({ ...timers[0], id: 203, details: body.details }, 201)
        }
        if (url === '/api/trackers/100/entries/prefill') {
          return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
        }
        if (url === '/api/trackers/100/timers') return jsonResponse(timers)

        return jsonResponse({ detail: `Unhandled ${method} ${url}` }, 404)
      }),
    )

    const user = userEvent.setup()
    render(<App />)

    // Overdue 4h warning for custom timer
    const timerCard = await screen.findByTestId('active-timer-202')
    expect(timerCard).toHaveAttribute('data-overdue', 'true')
    expect(within(timerCard).getByText('종료를 잊으셨나요?')).toBeInTheDocument()

    // Tapping [종료] on overdue custom timer opens correction sheet with custom fields
    await user.click(within(timerCard).getByRole('button', { name: '종료' }))
    const correctionDialog = await screen.findByRole('dialog', { name: '터미타임 타이머 보정' })
    expect(within(correctionDialog).getByLabelText(/체중/)).toHaveValue(7.3)
    await user.click(within(correctionDialog).getByRole('button', { name: '닫기' }))

    // Timeline formats custom entry details
    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText(/7\.2kg/)).toBeInTheDocument()

    // Re-clicking active custom timer in quick-action-bar opens ActiveTimerSheet
    await user.click(within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /터미타임/ }))
    const reclickSheet = await screen.findByRole('dialog', { name: '터미타임 타이머 보정' })
    await user.click(within(reclickSheet).getByRole('button', { name: '닫기' }))

    // When no timer is running, tapping custom timer starts it immediately with details: {}
    timers.length = 0
    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await waitFor(() => {
      expect(screen.queryByTestId('active-timer-202')).not.toBeInTheDocument()
    })
    await user.click(within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /터미타임/ }))
    await waitFor(() => {
      expect(startedTimerDetails).toEqual({})
    })

    // Open custom Activity Type detail modal from timeline and submit 4 dynamic field types
    await user.click(within(timeline).getByTestId('entry-row-201'))
    const sheet = await screen.findByRole('dialog', { name: '터미타임 상세' })
    const weightInput = within(sheet).getByLabelText(/체중/)
    await user.clear(weightInput)
    await user.type(weightInput, '7.5')
    await user.type(within(sheet).getByLabelText(/관찰/), '활발함')
    const moodGroup = within(sheet).getByRole('group', { name: /기분/ })
    await user.click(within(moodGroup).getByRole('radio', { name: '좋음' }))
    const headUpGroup = within(sheet).getByRole('group', { name: /고개 들기/ })
    await user.click(within(headUpGroup).getByRole('radio', { name: '예' }))
    await user.click(within(sheet).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(patchedDetails).toEqual({
        weight: 7.5,
        note: '활발함',
        mood: '좋음',
        head_up: true,
      })
    })
  })

  it('allows Owner to select, edit, and reset custom Activity Type color and reflects it in QuickActionBar and EntryTimeline', async () => {
    const customTypes: ActivityTypeItem[] = []
    const entries: EntryItem[] = []
    const postPayloads: Array<Record<string, unknown>> = []
    const patchPayloads: Array<Record<string, unknown>> = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString()
        const method = init?.method ?? 'GET'

        if (url === '/api/me') {
          return jsonResponse({ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false })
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
            created_at: '2026-12-17T00:00:00Z',
            updated_at: '2026-12-17T00:00:00Z',
            activity_types: [...NINE_ACTIVITY_TYPES, ...customTypes.filter((t) => t.is_active)],
          })
        }
        if (url === '/api/trackers/100/activity-types?include_inactive=true') {
          return jsonResponse([...NINE_ACTIVITY_TYPES, ...customTypes])
        }
        if (url === '/api/trackers/100/activity-types' && method === 'POST') {
          const body = JSON.parse(String(init?.body)) as {
            name: string
            supports_timer: boolean
            color?: string | null
            field_schema: ActivityTypeItem['field_schema']
          }
          postPayloads.push(body)
          const created: ActivityTypeItem = {
            id: 101,
            tracker_id: 100,
            category: 'babycare',
            code: 'custom_1',
            name: body.name,
            source_type: 'custom',
            supports_timer: body.supports_timer,
            is_active: true,
            display_order: 10,
            color: body.color ?? null,
            field_schema: body.field_schema,
          }
          customTypes.push(created)
          return jsonResponse(created, 201)
        }
        if (url === '/api/trackers/100/entries' && method === 'POST') {
          const entry: EntryItem = {
            id: 301,
            tracker_id: 100,
            activity_type_id: 101,
            activity_type_code: 'custom_1',
            activity_type_name: '체온 측정',
            started_at: '2026-12-17T09:00:00Z',
            ended_at: '2026-12-17T09:00:00Z',
            memo: null,
            details: {},
            created_by: 1,
            created_by_name: '아빠',
            updated_by: null,
            updated_by_name: null,
            deleted_at: null,
            deleted_by: null,
            deleted_by_name: null,
            created_at: '2026-12-17T09:00:00Z',
            updated_at: '2026-12-17T09:00:00Z',
          }
          entries.push(entry)
          return jsonResponse(entry, 201)
        }
        if (url === '/api/trackers/100/activity-types/101' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body)) as Record<string, unknown>
          patchPayloads.push(body)
          const target = customTypes[0]
          if ('color' in body) {
            target.color = (body.color as string | null) ?? null
          }
          return jsonResponse(target)
        }
        if (url === '/api/trackers/100/members') return jsonResponse([])
        if (url === '/api/members/directory') return jsonResponse([])
        if (url === '/api/trackers/100/entries') return jsonResponse(entries)
        if (url === '/api/trackers/100/entries/prefill') {
          return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
        }
        if (url === '/api/trackers/100/timers') return jsonResponse([])

        return jsonResponse({ detail: `Unhandled ${method} ${url}` }, 404)
      }),
    )

    const user = userEvent.setup()
    render(<App />)

    await screen.findByTestId('quick-action-bar')
    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '커스텀 활동' }))

    // Default color option is 자동, select 로즈 (rose)
    const colorGroup = within(settingsView).getByRole('group', { name: '색상' })
    expect(within(colorGroup).getByRole('radio', { name: '자동' })).toBeChecked()
    await user.click(within(colorGroup).getByRole('radio', { name: '로즈' }))

    await user.type(within(settingsView).getByLabelText('활동 유형 이름'), '체온 측정')
    await user.click(within(settingsView).getByRole('button', { name: '커스텀 활동 저장' }))

    await waitFor(() => {
      expect(postPayloads).toHaveLength(1)
      expect(postPayloads[0]?.color).toBe('rose')
    })

    // Custom list item displays rose color dot
    const listItem = within(settingsView).getByText('체온 측정').closest('li')
    expect(listItem).not.toBeNull()
    expect(listItem?.querySelector('[data-activity-color="rose"]')).not.toBeNull()

    // QuickActionBar and EntryTimeline reflect rose
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    const quickBtn = within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /체온 측정/ })
    expect(quickBtn).toHaveAttribute('data-activity-color', 'rose')
    await user.click(quickBtn)
    const timelineRow = await within(screen.getByTestId('entries-timeline')).findByTestId('entry-row-301')
    expect(timelineRow).toHaveAttribute('data-activity-color', 'rose')

    // Edit and reset to 자동 (null)
    await user.click(within(sidebar).getByRole('button', { name: '트래커 설정' }))
    const settingsAgain = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsAgain).getByRole('tab', { name: '커스텀 활동' }))
    await user.click(within(settingsAgain).getByRole('button', { name: '수정' }))

    const editColorGroup = within(settingsAgain).getByRole('group', { name: '색상' })
    expect(within(editColorGroup).getByRole('radio', { name: '로즈' })).toBeChecked()
    await user.click(within(editColorGroup).getByRole('radio', { name: '자동' }))
    await user.click(within(settingsAgain).getByRole('button', { name: '커스텀 활동 수정' }))

    await waitFor(() => {
      expect(patchPayloads).toHaveLength(1)
      expect(patchPayloads[0]?.color).toBeNull()
    })

    const expectedFallback = getFallbackColorForCode('custom_1')
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    expect(within(screen.getByTestId('quick-action-bar')).getByRole('button', { name: /체온 측정/ })).toHaveAttribute(
      'data-activity-color',
      expectedFallback,
    )
    expect(within(screen.getByTestId('entries-timeline')).getByTestId('entry-row-301')).toHaveAttribute(
      'data-activity-color',
      expectedFallback,
    )
  })
})
