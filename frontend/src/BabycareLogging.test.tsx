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

function handleCommonTrackerFetch(
  url: string,
  method: string,
  options: {
    myRole: 'Owner' | 'Editor' | 'Viewer'
    member?: { id: number; email: string; display_name: string }
    entries: Array<Record<string, unknown>>
  },
): Response | null {
  const member = options.member ?? { id: 1, email: 'dad@family.org', display_name: '아빠' }
  if (url === '/api/me') {
    return jsonResponse({ ...member, is_system_admin: false })
  }
  if (url === '/auth/dev/personas') return jsonResponse({ detail: 'Not Found' }, 404)
  if (url === '/api/subjects') {
    return jsonResponse([
      {
        id: 10,
        name: '장현',
        birth_date: '2026-06-15',
        trackers: [{ id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: options.myRole }],
      },
    ])
  }
  if (url === '/api/trackers/100') {
    return jsonResponse({
      id: 100,
      subject_id: 10,
      category: 'babycare',
      name: '장현 육아',
      my_role: options.myRole,
      subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-12-17T05:30:00Z',
      activity_types: NINE_ACTIVITY_TYPES,
    })
  }
  if (url === '/api/trackers/100/entries' && method === 'GET') return jsonResponse(options.entries)
  if (url === '/api/trackers/100/entries/prefill' && method === 'GET') {
    return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
  }
  if (url === '/api/trackers/100/timers' && method === 'GET') return jsonResponse([])
  return null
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

  it('clears ended_at in EntryDetailModal, warns about active timer transition, and surfaces 409 conflicts', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T15:00:00'))

    const patchBodies: Array<Record<string, unknown>> = []
    let returnConflict = false
    let entries: Array<Record<string, unknown>> = [
      {
        id: 21,
        tracker_id: 100,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-17T04:00:00Z',
        ended_at: '2026-12-17T05:30:00Z',
        memo: null,
        details: { sleep_type: '낮잠' },
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-17T04:00:00Z',
        updated_at: '2026-12-17T05:30:00Z',
      },
    ]

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleCommonTrackerFetch(url, method, { myRole: 'Editor', entries })
      if (base) return base
      if (url === '/api/trackers/100/entries/21' && method === 'PATCH') {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        patchBodies.push(body)
        if (returnConflict) {
          return jsonResponse(
            {
              detail: {
                code: 'ACTIVE_TIMER_CONFLICT',
                message: '이미 아빠님이 수면 타이머를 진행 중입니다',
              },
            },
            409,
          )
        }
        entries = entries.map((e) => (e.id === 21 ? { ...e, ended_at: body.ended_at } : e))
        return jsonResponse(entries[0])
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByTestId('entry-row-21'))

    const modal = screen.getByRole('dialog', { name: /기록 상세/ })
    const endedInput = within(modal).getByLabelText('종료 시각 (선택)') as HTMLInputElement
    expect(endedInput.value).not.toBe('')

    const clearBtn = within(modal).getByRole('button', { name: '종료 시각 삭제' })
    await user.click(clearBtn)

    expect(endedInput.value).toBe('')
    expect(within(modal).queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()
    expect(
      within(modal).getByText('종료 시각을 비우고 저장하면 진행 중 타이머로 전환됩니다.'),
    ).toBeInTheDocument()

    // 409 conflict keeps modal open and surfaces error message
    returnConflict = true
    await user.click(within(modal).getByRole('button', { name: '저장' }))
    expect(
      await within(modal).findByText('이미 아빠님이 수면 타이머를 진행 중입니다'),
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: /기록 상세/ })).toBeInTheDocument()

    // Successful save sends ended_at: null and closes modal
    returnConflict = false
    await user.click(within(modal).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /기록 상세/ })).not.toBeInTheDocument()
    })
    expect(patchBodies.at(-1)?.ended_at).toBeNull()
  })

  it('hides end-time clear button for Viewer and does not show transition warning in EntryFormSheet', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T15:00:00'))

    let myRole: 'Viewer' | 'Editor' = 'Viewer'
    const sleepEntry = {
      id: 31,
      tracker_id: 100,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-17T04:00:00Z',
      ended_at: '2026-12-17T05:30:00Z',
      memo: null,
      details: { sleep_type: '낮잠' },
      created_by: 1,
      created_by_name: '아빠',
      updated_by: 1,
      updated_by_name: '아빠',
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-17T04:00:00Z',
      updated_at: '2026-12-17T05:30:00Z',
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleCommonTrackerFetch(url, method, {
        myRole,
        member: { id: 3, email: 'aunt@family.org', display_name: '고모' },
        entries: [sleepEntry],
      })
      return base ?? jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { unmount } = render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByTestId('entry-row-31'))
    const viewerModal = screen.getByRole('dialog', { name: /기록 상세/ })
    expect(within(viewerModal).queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()

    unmount()
    myRole = 'Editor'
    render(<App />)

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: /수면/ }))

    const sheet = screen.getByRole('dialog', { name: /수면 기록/ })
    const endedInput = within(sheet).getByLabelText('종료 시각 (선택)') as HTMLInputElement
    expect(within(sheet).queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()

    await user.type(endedInput, '2026-12-17T16:00')
    const clearBtn = within(sheet).getByRole('button', { name: '종료 시각 삭제' })
    await user.click(clearBtn)

    expect(endedInput.value).toBe('')
    expect(
      within(sheet).queryByText('종료 시각을 비우고 저장하면 진행 중 타이머로 전환됩니다.'),
    ).not.toBeInTheDocument()
  })
})
