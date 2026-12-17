import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { EntryItem } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const NINE_ACTIVITY_TYPES = [
  { id: 1, tracker_id: null, category: 'babycare', code: 'sleep', name: '수면', source_type: 'built-in', supports_timer: true, display_order: 1, field_schema: null },
  { id: 2, tracker_id: null, category: 'babycare', code: 'breastfeeding', name: '모유수유', source_type: 'built-in', supports_timer: true, display_order: 2, field_schema: null },
  { id: 3, tracker_id: null, category: 'babycare', code: 'formula', name: '분유', source_type: 'built-in', supports_timer: false, display_order: 3, field_schema: null },
  { id: 4, tracker_id: null, category: 'babycare', code: 'baby_food', name: '이유식', source_type: 'built-in', supports_timer: false, display_order: 4, field_schema: null },
  { id: 5, tracker_id: null, category: 'babycare', code: 'diaper', name: '기저귀', source_type: 'built-in', supports_timer: false, display_order: 5, field_schema: null },
  { id: 6, tracker_id: null, category: 'babycare', code: 'medication', name: '투약', source_type: 'built-in', supports_timer: false, display_order: 6, field_schema: null },
  { id: 7, tracker_id: null, category: 'babycare', code: 'hospital', name: '병원', source_type: 'built-in', supports_timer: false, display_order: 7, field_schema: null },
  { id: 8, tracker_id: null, category: 'babycare', code: 'bath', name: '목욕', source_type: 'built-in', supports_timer: false, display_order: 8, field_schema: null },
  { id: 9, tracker_id: null, category: 'babycare', code: 'memo', name: '메모', source_type: 'built-in', supports_timer: false, display_order: 9, field_schema: null },
]

describe('Babycare quick actions, prefill bottom sheet, timeline, and soft delete', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('supports single-row quick actions with diaper SVG, reorder save, large-text toggle, and 1-tap prefill save', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T21:30:00'))

    const createdPayloads: Array<{ activity_type_id: number; details: Record<string, unknown> }> = []
    let entries: Array<Record<string, unknown>> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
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
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: NINE_ACTIVITY_TYPES,
        })
      }
      if (url === '/api/trackers/100/entries' && method === 'GET') {
        return jsonResponse(entries)
      }
      if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
        return jsonResponse({ breastfeeding_last_side: '좌', formula_last_amount_ml: 160 })
      }
      if (url === '/api/trackers/100/entries' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          activity_type_id: number
          started_at: string
          details: Record<string, unknown>
          memo?: string | null
        }
        createdPayloads.push({ activity_type_id: body.activity_type_id, details: body.details })
        const at = NINE_ACTIVITY_TYPES.find((a) => a.id === body.activity_type_id)!
        const created = {
          id: entries.length + 1,
          tracker_id: 100,
          activity_type_id: at.id,
          activity_type_code: at.code,
          activity_type_name: at.name,
          started_at: body.started_at,
          ended_at: null,
          memo: body.memo ?? null,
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
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const quickBar = await screen.findByTestId('quick-action-bar')
    expect(quickBar.className).toContain('overflow-x-auto')
    expect(quickBar.className).toContain('flex-nowrap')

    // Diaper uses custom SVG icon (not pin/clip emoji)
    const diaperBtn = within(quickBar).getByRole('button', { name: /기저귀/ })
    expect(diaperBtn.querySelector('svg')).not.toBeNull()
    expect(diaperBtn.textContent).not.toMatch(/🧷|📎/)

    // Large text mode toggle
    const largeTextBtn = screen.getByRole('button', { name: /큰 글씨/ })
    await user.click(largeTextBtn)
    expect(screen.getByTestId('tracker-content')).toHaveAttribute('data-large-text', 'true')

    // Reorder quick actions: move 분유 up and save
    await user.click(screen.getByRole('button', { name: /순서 변경/ }))
    const reorderModal = screen.getByRole('dialog', { name: /퀵액션 순서 변경/ })
    const formulaRow = within(reorderModal).getByTestId('reorder-item-formula')
    await user.click(within(formulaRow).getByRole('button', { name: /위로/ }))
    await user.click(within(reorderModal).getByRole('button', { name: /저장/ }))

    const buttonsAfterReorder = within(quickBar).getAllByRole('button').map((b) => b.textContent)
    expect(buttonsAfterReorder[1]).toContain('분유')

    // Sleep at 21:30 auto-suggests 밤잠 and allows 1-tap toggle to 낮잠
    await user.click(within(quickBar).getByRole('button', { name: /수면/ }))
    const sleepSheet = screen.getByRole('dialog', { name: /수면 기록/ })
    expect(within(sleepSheet).getByRole('button', { name: '밤잠' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(sleepSheet).getByRole('button', { name: '낮잠' }))
    expect(within(sleepSheet).getByRole('button', { name: '낮잠' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(sleepSheet).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(createdPayloads).toContainEqual({ activity_type_id: 1, details: { sleep_type: '낮잠' } })
    })

    // Breastfeeding remembers last side (좌) and recommends opposite side (우)
    await user.click(within(quickBar).getByRole('button', { name: /모유수유/ }))
    const bfSheet = screen.getByRole('dialog', { name: /모유수유 기록/ })
    expect(within(bfSheet).getByText(/반대편.*우/)).toBeInTheDocument()
    expect(within(bfSheet).getByRole('button', { name: '우' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(bfSheet).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(createdPayloads).toContainEqual({ activity_type_id: 2, details: { side: '우' } })
    })

    // Formula prefills 160ml for 1-tap save
    await user.click(within(quickBar).getByRole('button', { name: /분유/ }))
    const formulaSheet = screen.getByRole('dialog', { name: /분유 기록/ })
    expect(within(formulaSheet).getByLabelText(/수유량/)).toHaveValue(160)
    await user.click(within(formulaSheet).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(createdPayloads).toContainEqual({ activity_type_id: 3, details: { amount_ml: 160 } })
    })
  })

  it('renders continuous YYYY-MM-DD (요일) timeline, detail/edit LWW, and Soft Delete with 5s undo toast', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T15:00:00'))

    let entries: EntryItem[] = [
      {
        id: 11,
        tracker_id: 100,
        activity_type_id: 3,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: new Date('2026-12-17T10:30:00').toISOString(),
        ended_at: null,
        memo: null,
        details: { amount_ml: 150 },
        created_by: 2,
        created_by_name: '할머니',
        updated_by: 2,
        updated_by_name: '할머니',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T10:30:00').toISOString(),
        updated_at: new Date('2026-12-17T10:30:00').toISOString(),
      },
      {
        id: 10,
        tracker_id: 100,
        activity_type_id: 5,
        activity_type_code: 'diaper',
        activity_type_name: '기저귀',
        started_at: new Date('2026-12-16T22:15:00').toISOString(),
        ended_at: null,
        memo: null,
        details: { diaper_type: '소변' },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-16T22:15:00').toISOString(),
        updated_at: new Date('2026-12-16T22:15:00').toISOString(),
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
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
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: NINE_ACTIVITY_TYPES,
        })
      }
      if (url === '/api/trackers/100/entries' && method === 'GET') {
        return jsonResponse(entries.filter((e) => e.deleted_at === null))
      }
      if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: 150 })
      }
      if (url === '/api/trackers/100/entries/11' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body)) as {
          details?: Record<string, unknown>
          memo?: string | null
        }
        entries = entries.map((e) =>
          e.id === 11
            ? {
                ...e,
                details: body.details ?? e.details,
                memo: body.memo ?? e.memo,
                updated_by: 1,
                updated_by_name: '아빠',
              }
            : e,
        )
        return jsonResponse(entries.find((e) => e.id === 11))
      }
      if (url === '/api/trackers/100/entries/11' && method === 'DELETE') {
        entries = entries.map((e) =>
          e.id === 11 ? { ...e, deleted_at: new Date().toISOString(), deleted_by: 1 } : e,
        )
        return jsonResponse(entries.find((e) => e.id === 11))
      }
      if (url === '/api/trackers/100/entries/11/restore' && method === 'POST') {
        entries = entries.map((e) =>
          e.id === 11 ? { ...e, deleted_at: null, deleted_by: null } : e,
        )
        return jsonResponse(entries.find((e) => e.id === 11))
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    expect(within(timeline).getByText('2026-12-17 (목)')).toBeInTheDocument()
    expect(within(timeline).getByText('2026-12-16 (수)')).toBeInTheDocument()
    expect(within(timeline).queryByText(/^(오늘|어제|내일)$/)).not.toBeInTheDocument()
    expect(within(timeline).getByText('할머니')).toBeInTheDocument()
    expect(within(timeline).getByText('150ml')).toBeInTheDocument()

    // Open detail/edit modal for formula entry
    await user.click(within(timeline).getByTestId('entry-row-11'))
    const detailModal = screen.getByRole('dialog', { name: /기록 상세/ })
    expect(within(detailModal).getByText(/작성.*할머니/)).toBeInTheDocument()
    expect(within(detailModal).getByText(/수정.*할머니/)).toBeInTheDocument()

    // Update amount to 180ml (LWW)
    const amountInput = within(detailModal).getByLabelText(/수유량/)
    await user.clear(amountInput)
    await user.type(amountInput, '180')
    await user.click(within(detailModal).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(within(timeline).getByText('180ml')).toBeInTheDocument()
    })

    // Open again and soft-delete via confirmation modal, then restore via 5s undo toast
    await user.click(within(timeline).getByTestId('entry-row-11'))
    const detailModal2 = screen.getByRole('dialog', { name: /기록 상세/ })
    await user.click(within(detailModal2).getByRole('button', { name: '삭제' }))

    const confirmModal = screen.getByRole('dialog', { name: /삭제 확인/ })
    await user.click(within(confirmModal).getByRole('button', { name: '삭제 확인' }))

    await waitFor(() => {
      expect(within(timeline).queryByTestId('entry-row-11')).not.toBeInTheDocument()
    })

    const undoToast = await screen.findByRole('status')
    expect(undoToast).toHaveTextContent(/삭제되었습니다/)
    await user.click(within(undoToast).getByRole('button', { name: '실행 취소' }))

    await waitFor(() => {
      expect(within(timeline).getByTestId('entry-row-11')).toBeInTheDocument()
    })
  })

  it('allows saving formula, baby_food, medication, and hospital with empty optional fields and formats partial summaries cleanly', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T15:00:00'))

    const createdPayloads: Array<{ activity_type_id: number; details: Record<string, unknown> }> = []
    let entries: EntryItem[] = [
      {
        id: 21,
        tracker_id: 100,
        activity_type_id: 6,
        activity_type_code: 'medication',
        activity_type_name: '투약',
        started_at: new Date('2026-12-17T11:00:00').toISOString(),
        ended_at: null,
        memo: null,
        details: { temperature_c: 38.2 },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T11:00:00').toISOString(),
        updated_at: new Date('2026-12-17T11:00:00').toISOString(),
      },
      {
        id: 22,
        tracker_id: 100,
        activity_type_id: 7,
        activity_type_code: 'hospital',
        activity_type_name: '병원',
        started_at: new Date('2026-12-17T12:00:00').toISOString(),
        ended_at: null,
        memo: null,
        details: { diagnosis: '감기' },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T12:00:00').toISOString(),
        updated_at: new Date('2026-12-17T12:00:00').toISOString(),
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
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
          created_at: '2026-06-15T00:00:00Z',
          updated_at: '2026-06-15T00:00:00Z',
          activity_types: NINE_ACTIVITY_TYPES,
        })
      }
      if (url === '/api/trackers/100/entries' && method === 'GET') {
        return jsonResponse(entries)
      }
      if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: 160 })
      }
      if (url === '/api/trackers/100/entries' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          activity_type_id: number
          started_at: string
          details: Record<string, unknown>
          memo?: string | null
        }
        createdPayloads.push({ activity_type_id: body.activity_type_id, details: body.details })
        const at = NINE_ACTIVITY_TYPES.find((a) => a.id === body.activity_type_id)!
        const created: EntryItem = {
          id: entries.length + 30,
          tracker_id: 100,
          activity_type_id: at.id,
          activity_type_code: at.code,
          activity_type_name: at.name,
          started_at: body.started_at,
          ended_at: null,
          memo: body.memo ?? null,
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
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    // Partial medication & hospital summaries should not start with a leading '· '
    expect(within(timeline).getByTestId('entry-row-21')).toHaveTextContent('38.2℃')
    expect(within(timeline).getByTestId('entry-row-21').textContent).not.toMatch(/·\s*38\.2℃/)
    expect(within(timeline).getByTestId('entry-row-22')).toHaveTextContent('감기')
    expect(within(timeline).getByTestId('entry-row-22').textContent).not.toMatch(/·\s*감기/)

    const quickBar = screen.getByTestId('quick-action-bar')

    // Formula: clear prefilled 160 and save -> details: {}
    await user.click(within(quickBar).getByRole('button', { name: /분유/ }))
    const formulaSheet = screen.getByRole('dialog', { name: /분유 기록/ })
    const formulaInput = within(formulaSheet).getByLabelText(/수유량/)
    expect(formulaInput).toHaveValue(160)
    await user.clear(formulaInput)
    await user.click(within(formulaSheet).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(createdPayloads).toContainEqual({ activity_type_id: 3, details: {} })
    })

    // Re-open the empty-amount formula entry -> input must be empty, not 160
    const createdFormulaId = entries.find((e) => e.activity_type_code === 'formula')!.id
    await user.click(within(timeline).getByTestId(`entry-row-${createdFormulaId}`))
    const detailModal = screen.getByRole('dialog', { name: /기록 상세/ })
    expect(within(detailModal).getByLabelText(/수유량/)).toHaveValue(null)
    await user.click(within(detailModal).getAllByRole('button', { name: '닫기' })[0])

    // Baby food, medication, hospital: save with all detail inputs empty -> details: {}
    for (const [label, activityTypeId] of [
      ['이유식', 4],
      ['투약', 6],
      ['병원', 7],
    ] as const) {
      await user.click(within(quickBar).getByRole('button', { name: new RegExp(label) }))
      const sheet = screen.getByRole('dialog', { name: new RegExp(`${label} 기록`) })
      await user.click(within(sheet).getByRole('button', { name: '저장' }))
      await waitFor(() => {
        expect(createdPayloads).toContainEqual({ activity_type_id: activityTypeId, details: {} })
      })
    }
  })
})
