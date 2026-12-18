import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { EntryFieldPresetItem, EntryItem } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const ACTIVITY_TYPES = [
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
      { key: 'kcal', label: '열량', type: 'number', required: false },
    ],
  },
]

function setupFetchMock({
  role,
  initialPresets,
  entries = [],
}: {
  role: 'Owner' | 'Editor' | 'Viewer'
  initialPresets: EntryFieldPresetItem[]
  entries?: EntryItem[]
}) {
  let presets = [...initialPresets]
  let nextPresetId = 100

  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'

    if (url === '/api/me') {
      return jsonResponse({ id: 1, email: 'user@family.org', display_name: '가족', is_system_admin: false })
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
    if (url === '/api/trackers/100/entries' && method === 'GET') {
      return jsonResponse(entries)
    }
    if (url === '/api/trackers/100/entries' && method === 'POST') {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        activity_type_id: number
        started_at: string
        details: Record<string, unknown>
      }
      const at = ACTIVITY_TYPES.find((a) => a.id === body.activity_type_id) ?? ACTIVITY_TYPES[1]
      const created: EntryItem = {
        id: 900 + entries.length,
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
    if (url === '/api/trackers/100/timers' && method === 'GET') {
      return jsonResponse(entries.filter((e) => e.ended_at === null))
    }
    if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
      return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: 160 })
    }
    if (url.startsWith('/api/trackers/100/presets') && method === 'GET') {
      const parsed = new URL(url, 'http://localhost')
      const atId = parsed.searchParams.get('activity_type_id')
      const filtered = atId ? presets.filter((p) => p.activity_type_id === Number(atId)) : presets
      return jsonResponse(filtered)
    }
    if (url === '/api/trackers/100/presets' && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as {
        activity_type_id: number
        field_key: string
        value: string
      }
      const created: EntryFieldPresetItem = {
        id: nextPresetId++,
        tracker_id: 100,
        activity_type_id: body.activity_type_id,
        field_key: body.field_key,
        value: body.value.trim(),
        display_order: presets.filter(
          (p) => p.activity_type_id === body.activity_type_id && p.field_key === body.field_key,
        ).length,
        created_by: 1,
        created_at: '2026-12-17T00:00:00Z',
        updated_at: '2026-12-17T00:00:00Z',
      }
      presets = [...presets, created]
      return jsonResponse(created, 201)
    }
    if (url.startsWith('/api/trackers/100/presets/') && method === 'DELETE') {
      const id = Number(url.split('/').pop())
      presets = presets.filter((p) => p.id !== id)
      return new Response(null, { status: 204 })
    }
    return jsonResponse({}, 404)
  })
}

describe('Inline field preset chips (Variant A)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('supports append toggle on text fields, replace on numeric fields, inline save/add, and edit-toggle delete', async () => {
    setupFetchMock({
      role: 'Editor',
      initialPresets: [
        {
          id: 1,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'menu',
          value: '고구마',
          display_order: 0,
          created_by: 1,
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
        },
        {
          id: 2,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'menu',
          value: '치즈',
          display_order: 1,
          created_by: 1,
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
        },
        {
          id: 3,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'amount_g',
          value: '80',
          display_order: 0,
          created_by: 1,
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
        },
        {
          id: 4,
          tracker_id: 100,
          activity_type_id: 4,
          field_key: 'amount_g',
          value: '120',
          display_order: 1,
          created_by: 1,
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
        },
      ],
    })

    const user = userEvent.setup()
    render(<App />)

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: '이유식' }))

    const timeline = await screen.findByTestId('entries-timeline')
    const babyFoodRow = await within(timeline).findByTestId('entry-row-900')
    await user.click(babyFoodRow)

    const dialog = await screen.findByRole('dialog', { name: '이유식 상세' })
    const menuInput = within(dialog).getByLabelText('메뉴 (선택)') as HTMLInputElement
    const amountInput = within(dialog).getByLabelText('양 (g, 선택)') as HTMLInputElement

    // Append mode: tap 고구마 -> 치즈 -> 고구마 (toggle off)
    await user.click(await within(dialog).findByRole('button', { name: '고구마' }))
    expect(menuInput.value).toBe('고구마')

    await user.click(within(dialog).getByRole('button', { name: '치즈' }))
    expect(menuInput.value).toBe('고구마, 치즈')

    await user.click(within(dialog).getByRole('button', { name: '고구마' }))
    expect(menuInput.value).toBe('치즈')

    // Replace mode: tap 80 -> 120
    await user.click(within(dialog).getByRole('button', { name: '80' }))
    expect(amountInput.value).toBe('80')
    await user.click(within(dialog).getByRole('button', { name: '120' }))
    expect(amountInput.value).toBe('120')

    // Quick save typed value: type 바나나 -> click + "바나나" 저장
    await user.clear(menuInput)
    await user.type(menuInput, '바나나')
    const saveTypedBtn = await within(dialog).findByRole('button', { name: '+ "바나나" 저장' })
    await user.click(saveTypedBtn)
    await waitFor(() => {
      expect(within(dialog).getByRole('button', { name: '바나나' })).toBeInTheDocument()
    })

    // Inline + 추가 on memo field
    const memoPresetSection = within(dialog).getByTestId('preset-chips-memo')
    await user.click(within(memoPresetSection).getByRole('button', { name: '+ 추가' }))
    const inlineInput = within(memoPresetSection).getByPlaceholderText('새 프리셋 입력')
    await user.type(inlineInput, '잘 먹음')
    await user.click(within(memoPresetSection).getByRole('button', { name: '확인' }))
    await waitFor(() => {
      expect(within(memoPresetSection).getByRole('button', { name: '잘 먹음' })).toBeInTheDocument()
    })

    // Variant A edit toggle: × delete button only appears after clicking 편집
    const menuPresetSection = within(dialog).getByTestId('preset-chips-menu')
    expect(within(menuPresetSection).queryByRole('button', { name: '바나나 프리셋 삭제' })).not.toBeInTheDocument()
    await user.click(within(menuPresetSection).getByRole('button', { name: '편집' }))
    const deleteBtn = within(menuPresetSection).getByRole('button', { name: '바나나 프리셋 삭제' })
    await user.click(deleteBtn)
    await waitFor(() => {
      expect(within(menuPresetSection).queryByRole('button', { name: '바나나' })).not.toBeInTheDocument()
    })
    await user.click(within(menuPresetSection).getByRole('button', { name: '완료' }))
    expect(within(menuPresetSection).queryByRole('button', { name: '고구마 프리셋 삭제' })).not.toBeInTheDocument()
  })

  it('renders presets in EntryDetailModal and ActiveTimerSheet for Editor, and hides them for Viewer', async () => {
    const entries: EntryItem[] = [
      {
        id: 50,
        tracker_id: 100,
        activity_type_id: 11,
        activity_type_code: 'custom_snack',
        activity_type_name: '간식',
        started_at: '2026-12-17T10:00:00Z',
        ended_at: '2026-12-17T10:15:00Z',
        memo: null,
        details: { snack_item: '요거트' },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-17T10:00:00Z',
        updated_at: '2026-12-17T10:00:00Z',
      },
      {
        id: 51,
        tracker_id: 100,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-17T12:00:00Z',
        ended_at: null,
        memo: null,
        details: { sleep_type: '낮잠' },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-17T12:00:00Z',
        updated_at: '2026-12-17T12:00:00Z',
      },
    ]
    const initialPresets: EntryFieldPresetItem[] = [
      {
        id: 10,
        tracker_id: 100,
        activity_type_id: 11,
        field_key: 'snack_item',
        value: '사과',
        display_order: 0,
        created_by: 1,
        created_at: '2026-12-17T00:00:00Z',
        updated_at: '2026-12-17T00:00:00Z',
      },
      {
        id: 11,
        tracker_id: 100,
        activity_type_id: 11,
        field_key: 'kcal',
        value: '90',
        display_order: 0,
        created_by: 1,
        created_at: '2026-12-17T00:00:00Z',
        updated_at: '2026-12-17T00:00:00Z',
      },
      {
        id: 12,
        tracker_id: 100,
        activity_type_id: 1,
        field_key: 'memo',
        value: '깊은 잠',
        display_order: 0,
        created_by: 1,
        created_at: '2026-12-17T00:00:00Z',
        updated_at: '2026-12-17T00:00:00Z',
      },
    ]

    // First verify Editor sees presets in EntryDetailModal and ActiveTimerSheet
    setupFetchMock({ role: 'Editor', initialPresets, entries })
    const user = userEvent.setup()
    const { unmount } = render(<App />)

    // Open EntryDetailModal for custom_snack
    await user.click(await screen.findByText(/요거트/))
    const detailDialog = await screen.findByRole('dialog', { name: '간식 상세' })
    await user.click(await within(detailDialog).findByRole('button', { name: '사과' }))
    expect((within(detailDialog).getByLabelText('간식명 *') as HTMLInputElement).value).toBe('요거트, 사과')
    await user.click(within(detailDialog).getByRole('button', { name: '90' }))
    expect((within(detailDialog).getByLabelText('열량') as HTMLInputElement).value).toBe('90')
    await user.click(within(detailDialog).getAllByRole('button', { name: '닫기' })[0])

    // Open ActiveTimerSheet for sleep
    const timerBanner = await screen.findByTestId('active-timers-section')
    await user.click(within(timerBanner).getByRole('button', { name: /수면/ }))
    const timerDialog = await screen.findByRole('dialog', { name: '수면 타이머 보정' })
    await user.click(await within(timerDialog).findByRole('button', { name: '깊은 잠' }))
    expect((within(timerDialog).getByLabelText('메모 (선택)') as HTMLTextAreaElement).value).toBe('깊은 잠')
    unmount()

    // Now verify Viewer sees no preset UI in EntryDetailModal
    vi.restoreAllMocks()
    setupFetchMock({ role: 'Viewer', initialPresets, entries })
    render(<App />)
    await user.click(await screen.findByText(/요거트/))
    const viewerDialog = await screen.findByRole('dialog', { name: '간식 상세' })
    expect(within(viewerDialog).queryByTestId('preset-chips-snack_item')).not.toBeInTheDocument()
    expect(within(viewerDialog).queryByRole('button', { name: '+ 추가' })).not.toBeInTheDocument()
  })
})
