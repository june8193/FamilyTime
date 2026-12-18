import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { EntryFieldPresetItem } from './types/tracker'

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
    display_order: 3,
    field_schema: null,
  },
  {
    id: 4,
    tracker_id: null,
    category: 'babycare',
    code: 'baby_food',
    name: '이유식',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 4,
    field_schema: null,
  },
  {
    id: 11,
    tracker_id: 100,
    category: 'babycare',
    code: 'custom_snack',
    name: '간식',
    source_type: 'custom',
    supports_timer: false,
    display_order: 11,
    field_schema: [
      { key: 'snack_item', label: '간식명', type: 'text', required: true },
      { key: 'kcal', label: '열량', type: 'number', unit: 'kcal', required: false },
    ],
  },
]

interface SetupFetchOptions {
  onReorder?: (body: {
    activity_type_id: number
    field_key: string
    preset_ids: number[]
  }) => Promise<Response> | Response
}

function setupFetchMock(
  initialPresets: EntryFieldPresetItem[],
  options?: SetupFetchOptions,
) {
  let entries: Array<Record<string, unknown>> = []
  let nextEntryId = 1000
  let presets = [...initialPresets]
  let nextPresetId = 200

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'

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
    if (url === '/api/trackers/100/members') return jsonResponse([])
    if (url === '/api/members/directory') return jsonResponse([])
    if (url.startsWith('/api/trackers/100/activity-types')) {
      return jsonResponse(ACTIVITY_TYPES.filter((a) => a.source_type === 'custom'))
    }
    if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(entries)
    if (url === '/api/trackers/100/entries' && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        activity_type_id: number
        started_at: string
        details: Record<string, unknown>
      }
      const at = ACTIVITY_TYPES.find((a) => a.id === body.activity_type_id) ?? ACTIVITY_TYPES[3]
      const created = {
        id: nextEntryId++,
        tracker_id: 100,
        activity_type_id: at.id,
        activity_type_code: at.code,
        activity_type_name: at.name,
        started_at: body.started_at,
        ended_at: body.started_at,
        memo: null,
        details: body.details,
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: body.started_at,
        updated_at: body.started_at,
      }
      entries = [created, ...entries]
      return jsonResponse(created, 201)
    }
    if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
    if (url.startsWith('/api/trackers/100/stats') && method === 'GET') {
      return jsonResponse({
        range: 'today',
        date: '2026-06-20',
        days: 1,
        daily_summary: { total_entries: 0, sleep_minutes: 0, formula_ml: 0 },
        by_activity_type: [],
        daily_trend: [],
      })
    }
    if (url.startsWith('/api/trackers/100/presets') && method === 'GET') {
      const parsed = new URL(url, 'http://localhost')
      const actParam = parsed.searchParams.get('activity_type_id')
      const filtered = actParam
        ? presets.filter((p) => p.activity_type_id === Number(actParam))
        : presets
      const sorted = [...filtered].sort(
        (a, b) =>
          a.activity_type_id - b.activity_type_id ||
          a.field_key.localeCompare(b.field_key) ||
          a.display_order - b.display_order ||
          a.id - b.id,
      )
      return jsonResponse(sorted)
    }
    if (url === '/api/trackers/100/presets' && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        activity_type_id: number
        field_key: string
        value: string
      }
      const sameField = presets.filter(
        (p) => p.activity_type_id === body.activity_type_id && p.field_key === body.field_key,
      )
      const created: EntryFieldPresetItem = {
        id: nextPresetId++,
        tracker_id: 100,
        activity_type_id: body.activity_type_id,
        field_key: body.field_key,
        value: body.value.trim(),
        display_order: sameField.length,
        created_by: 1,
        created_at: '2026-06-20T00:00:00Z',
        updated_at: '2026-06-20T00:00:00Z',
      }
      presets.push(created)
      return jsonResponse(created, 201)
    }
    if (url === '/api/trackers/100/presets/reorder' && method === 'PUT') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        activity_type_id: number
        field_key: string
        preset_ids: number[]
      }
      if (options?.onReorder) {
        return options.onReorder(body)
      }
      const orderMap = new Map(body.preset_ids.map((id, idx) => [id, idx]))
      presets = presets.map((p) =>
        p.activity_type_id === body.activity_type_id && p.field_key === body.field_key
          ? { ...p, display_order: orderMap.get(p.id) ?? p.display_order }
          : p,
      )
      const updated = presets
        .filter(
          (p) => p.activity_type_id === body.activity_type_id && p.field_key === body.field_key,
        )
        .sort((a, b) => a.display_order - b.display_order)
      return jsonResponse(updated)
    }
    if (url.startsWith('/api/trackers/100/presets/') && method === 'DELETE') {
      const id = Number(url.split('/').pop())
      presets = presets.filter((p) => p.id !== id)
      return new Response(null, { status: 204 })
    }
    return jsonResponse({})
  })
}

describe('TrackerSettingsView bulk preset management', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('adds, deletes, and reorders presets in inline settings sub-tab and reflects immediately in entry sheet', async () => {
    setupFetchMock([
      {
        id: 1,
        tracker_id: 100,
        activity_type_id: 4,
        field_key: 'menu',
        value: '소고기미음',
        display_order: 0,
        created_by: 1,
        created_at: '2026-06-20T00:00:00Z',
        updated_at: '2026-06-20T00:00:00Z',
      },
      {
        id: 2,
        tracker_id: 100,
        activity_type_id: 4,
        field_key: 'menu',
        value: '단호박죽',
        display_order: 1,
        created_by: 1,
        created_at: '2026-06-20T00:00:00Z',
        updated_at: '2026-06-20T00:00:00Z',
      },
      {
        id: 3,
        tracker_id: 100,
        activity_type_id: 4,
        field_key: 'menu',
        value: '쌀미음',
        display_order: 2,
        created_by: 1,
        created_at: '2026-06-20T00:00:00Z',
        updated_at: '2026-06-20T00:00:00Z',
      },
    ])

    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '입력 프리셋' }))

    const menuField = await within(settingsView).findByTestId('preset-field-4-menu')
    expect(within(menuField).getByText('소고기미음')).toBeInTheDocument()
    expect(within(menuField).getByText('단호박죽')).toBeInTheDocument()
    expect(within(menuField).getByText('쌀미음')).toBeInTheDocument()

    // Custom activity type supported fields are also displayed
    expect(within(settingsView).getByTestId('preset-field-11-snack_item')).toBeInTheDocument()
    expect(within(settingsView).getByTestId('preset-field-11-kcal')).toBeInTheDocument()

    // Delete "단호박죽"
    await user.click(within(menuField).getByRole('button', { name: '단호박죽 프리셋 삭제' }))
    await waitFor(() => {
      expect(within(menuField).queryByText('단호박죽')).not.toBeInTheDocument()
    })

    // Add "브로콜리죽"
    const addInput = within(menuField).getByLabelText('이유식 메뉴 프리셋 추가')
    await user.type(addInput, '브로콜리죽')
    await user.click(within(menuField).getByRole('button', { name: '추가' }))
    await within(menuField).findByText('브로콜리죽')

    // Old ▲/▼ buttons are removed and replaced with drag handles
    expect(within(menuField).queryByRole('button', { name: /위로 이동/ })).not.toBeInTheDocument()
    expect(within(menuField).queryByRole('button', { name: /아래로 이동/ })).not.toBeInTheDocument()

    // Move "브로콜리죽" up once (above "쌀미음") via drag handle keyboard reorder
    const broccoliHandle = within(menuField).getByRole('button', { name: /브로콜리죽.*순서 변경/ })
    broccoliHandle.focus()
    await user.keyboard('{ArrowUp}')
    await waitFor(() => {
      const items = within(menuField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value)
      expect(items).toEqual(['소고기미음', '브로콜리죽', '쌀미음'])
    })

    // Return to 기록 view, tap 이유식 for immediate entry creation, then open EntryDetailModal from timeline
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    await user.click(screen.getByRole('button', { name: '이유식' }))

    const timeline = await screen.findByTestId('entries-timeline')
    const babyFoodRow = await within(timeline).findByTestId('entry-row-1000')
    await user.click(babyFoodRow)

    const sheet = await screen.findByRole('dialog', { name: '이유식 상세' })
    const menuChips = await within(sheet).findByTestId('preset-chips-menu')
    await within(menuChips).findByRole('button', { name: '브로콜리죽' })

    const chipLabels = within(menuChips)
      .getAllByRole('button')
      .map((btn) => btn.textContent)
      .filter((txt) => txt === '소고기미음' || txt === '브로콜리죽' || txt === '쌀미음')
    expect(chipLabels).toEqual(['소고기미음', '브로콜리죽', '쌀미음'])
    expect(within(menuChips).queryByRole('button', { name: '단호박죽' })).not.toBeInTheDocument()
  })

  it('optimistically reorders, disables busy field handles, and rolls back only failing field on API error', async () => {
    let resolveReorder!: (res: Response) => void
    const reorderPayloads: Array<{ activity_type_id: number; field_key: string; preset_ids: number[] }> = []

    setupFetchMock(
      [
        {
          id: 1,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'menu',
          value: '소고기미음',
          display_order: 0,
          created_by: 1,
          created_at: '2026-06-20T00:00:00Z',
          updated_at: '2026-06-20T00:00:00Z',
        },
        {
          id: 2,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'menu',
          value: '단호박죽',
          display_order: 1,
          created_by: 1,
          created_at: '2026-06-20T00:00:00Z',
          updated_at: '2026-06-20T00:00:00Z',
        },
        {
          id: 3,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'amount_g',
          value: '120',
          display_order: 0,
          created_by: 1,
          created_at: '2026-06-20T00:00:00Z',
          updated_at: '2026-06-20T00:00:00Z',
        },
        {
          id: 4,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'amount_g',
          value: '150',
          display_order: 1,
          created_by: 1,
          created_at: '2026-06-20T00:00:00Z',
          updated_at: '2026-06-20T00:00:00Z',
        },
      ],
      {
        onReorder: (body) => {
          reorderPayloads.push(body)
          return new Promise<Response>((resolve) => {
            resolveReorder = resolve
          })
        },
      },
    )

    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '입력 프리셋' }))

    const menuField = await within(settingsView).findByTestId('preset-field-4-menu')
    const amountField = within(settingsView).getByTestId('preset-field-4-amount_g')

    const handle1 = within(menuField).getByRole('button', { name: /소고기미음.*순서 변경/ })
    handle1.focus()
    await user.keyboard('{ArrowDown}')

    // Optimistic UI updates immediately and locks only the busy field
    expect(
      within(menuField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['단호박죽', '소고기미음'])
    expect(within(menuField).getByRole('button', { name: /소고기미음.*순서 변경/ })).toBeDisabled()
    expect(within(amountField).getByRole('button', { name: /120.*순서 변경/ })).toBeEnabled()
    expect(reorderPayloads).toEqual([{ activity_type_id: 4, field_key: 'menu', preset_ids: [2, 1] }])

    // Reject PUT -> rolls back only menuField, leaves amountField intact, and shows alert
    resolveReorder(jsonResponse({ detail: '프리셋 순서 저장 실패' }, 500))

    expect(await within(settingsView).findByRole('alert')).toHaveTextContent('프리셋 순서 저장 실패')
    expect(
      within(menuField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['소고기미음', '단호박죽'])
    expect(
      within(amountField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['120', '150'])
    expect(within(menuField).getByRole('button', { name: /소고기미음.*순서 변경/ })).toBeEnabled()
  })

  it('reorders via pointer drag on handle, ignores body pointerdown, and isolates each field list', async () => {
    const reorderPayloads: Array<{ activity_type_id: number; field_key: string; preset_ids: number[] }> = []

    setupFetchMock(
      [
        {
          id: 1,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'menu',
          value: '소고기미음',
          display_order: 0,
          created_by: 1,
          created_at: '2026-06-20T00:00:00Z',
          updated_at: '2026-06-20T00:00:00Z',
        },
        {
          id: 2,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'menu',
          value: '단호박죽',
          display_order: 1,
          created_by: 1,
          created_at: '2026-06-20T00:00:00Z',
          updated_at: '2026-06-20T00:00:00Z',
        },
        {
          id: 3,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'menu',
          value: '쌀미음',
          display_order: 2,
          created_by: 1,
          created_at: '2026-06-20T00:00:00Z',
          updated_at: '2026-06-20T00:00:00Z',
        },
        {
          id: 10,
          tracker_id: 100,
          activity_type_id: 11,
          field_key: 'snack_item',
          value: '사과퓨레',
          display_order: 0,
          created_by: 1,
          created_at: '2026-06-20T00:00:00Z',
          updated_at: '2026-06-20T00:00:00Z',
        },
      ],
      {
        onReorder: (body) => {
          reorderPayloads.push(body)
          const updated = body.preset_ids.map((id, idx) => ({
            id,
            tracker_id: 100,
            activity_type_id: body.activity_type_id,
            field_key: body.field_key,
            value: id === 1 ? '소고기미음' : id === 2 ? '단호박죽' : '쌀미음',
            display_order: idx,
            created_by: 1,
            created_at: '2026-06-20T00:00:00Z',
            updated_at: '2026-06-20T00:00:00Z',
          }))
          return jsonResponse(updated)
        },
      },
    )

    const user = userEvent.setup()
    render(<App />)

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '입력 프리셋' }))

    const menuField = await within(settingsView).findByTestId('preset-field-4-menu')
    const snackField = within(settingsView).getByTestId('preset-field-11-snack_item')

    within(menuField)
      .getAllByTestId('preset-manage-item')
      .forEach((row, index) => {
        const top = index * 44
        vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
          x: 0,
          y: top,
          top,
          left: 0,
          right: 300,
          bottom: top + 36,
          width: 300,
          height: 36,
          toJSON: () => ({}),
        })
      })

    // Pointerdown on item body does NOT start drag
    fireEvent.pointerDown(within(menuField).getByText('쌀미음'), { pointerId: 1, button: 0, clientY: 100 })
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 1, clientY: 10 })
    expect(reorderPayloads).toEqual([])

    // Pointer drag on handle of "쌀미음" to top -> [3, 1, 2], other field lists remain isolated
    const riceHandle = within(menuField).getByRole('button', { name: /쌀미음.*순서 변경/ })
    fireEvent.pointerDown(riceHandle, { pointerId: 2, button: 0, clientY: 100 })
    fireEvent.pointerMove(document, { pointerId: 2, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 2, clientY: 10 })

    await waitFor(() => {
      expect(reorderPayloads).toEqual([
        { activity_type_id: 4, field_key: 'menu', preset_ids: [3, 1, 2] },
      ])
    })
    expect(
      within(menuField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['쌀미음', '소고기미음', '단호박죽'])
    expect(
      within(snackField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['사과퓨레'])
  })
})
