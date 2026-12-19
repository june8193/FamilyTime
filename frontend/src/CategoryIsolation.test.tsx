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
      code: 'sleep', // Even if a custom/other code matched 'sleep', category gate must block babycare sleep window
      name: '근력 운동',
      source_type: 'built-in',
      supports_timer: true,
      display_order: 1,
      field_schema: null,
    },
  ],
}

describe('Category isolation for settings and babycare elapsed banner', () => {
  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('renders ElapsedSummaryBanner only for babycare trackers and hides it for workout trackers', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [BABY_TRACKER, WORKOUT_TRACKER],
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
    expect(await within(mainColumn).findByRole('region', { name: '경과 요약' })).toBeInTheDocument()

    const sidebar = screen.getByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /내 운동/ }))

    await waitFor(() => {
      expect(within(mainColumn).getByRole('heading', { name: '내 운동' })).toBeInTheDocument()
    })
    expect(within(mainColumn).queryByRole('region', { name: '경과 요약' })).not.toBeInTheDocument()
  })

  it('isolates birth_date and night sleep settings to babycare trackers and saves via PATCH /api/trackers/{id}', async () => {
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
      if ((url === '/api/trackers/100' || url === '/api/trackers/200') && method === 'PATCH') {
        const id = url.endsWith('/100') ? 100 : 200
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
  })
})
