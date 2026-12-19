import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { ActivityTypeItem, EntryItem } from './types/tracker'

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
    entries: ReadonlyArray<EntryItem | Record<string, unknown>>
    activityTypes?: ReadonlyArray<ActivityTypeItem | Record<string, unknown>>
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
      activity_types: options.activityTypes ?? NINE_ACTIVITY_TYPES,
    })
  }
  if (url === '/api/trackers/100/entries' && method === 'GET') {
    return jsonResponse({ items: options.entries, next_cursor: null, has_more: false })
  }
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

function expectNativeDialog(dialog: HTMLElement) {
  expect(dialog.tagName).toBe('DIALOG')
  expect(dialog).not.toHaveAttribute('role')
  expect(dialog).not.toHaveAttribute('aria-modal')
  expect(dialog).toHaveAttribute('aria-labelledby')
  expect(dialog).toHaveAttribute('closedby', 'any')
}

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
    const startedTimers: Array<{ activity_type_id: number; details: Record<string, unknown>; memo: string | null }> = []
    let entries: Array<Record<string, unknown>> = []
    let activeTimers: Array<Record<string, unknown>> = []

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
        return jsonResponse({ items: entries, next_cursor: null, has_more: false })
      }
      if (url === '/api/trackers/100/timers' && method === 'GET') {
        return jsonResponse(activeTimers)
      }
      if (url === '/api/trackers/100/timers/start' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as {
          activity_type_id: number
          started_at: string
          memo: string | null
          details: Record<string, unknown>
        }
        startedTimers.push({
          activity_type_id: body.activity_type_id,
          details: body.details,
          memo: body.memo,
        })
        const at = NINE_ACTIVITY_TYPES.find((a) => a.id === body.activity_type_id)!
        const created = {
          id: 500 + startedTimers.length,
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
        activeTimers = [created, ...activeTimers]
        entries = [created, ...entries]
        return jsonResponse(created, 201)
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
      if (url.startsWith('/api/trackers/100/entries/') && method === 'PATCH') {
        const id = Number(url.split('/').pop())
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        entries = entries.map((e) => (e.id === id ? { ...e, ...body } : e))
        return jsonResponse(entries.find((e) => e.id === id))
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    let quickBar = await screen.findByTestId('quick-action-bar')
    expect(quickBar.className).toContain('overflow-x-auto')
    expect(quickBar.className).toContain('flex-nowrap')

    // All built-in activities use monochrome 1.75px line SVGs (no emojis)
    for (const label of ['수면', '모유', '분유', '이유식', '기저귀', '약', '병원', '목욕', '메모']) {
      const btn = within(quickBar).getByRole('button', { name: new RegExp(label) })
      const svg = btn.querySelector('svg')
      expect(svg).not.toBeNull()
      expect(svg).toHaveAttribute('stroke', 'currentColor')
      expect(svg).toHaveAttribute('stroke-width', '1.75')
      expect(btn.textContent).not.toMatch(/🌙|🤱|🍼|🥣|💊|🏥|🛁|📝|📌|🧷|📎/)
    }

    // Large text toggle is removed from QuickActionBar; toggling it in 앱 설정 > 화면 · 계정 still scales 기록/timer/timeline
    expect(screen.queryByRole('button', { name: /큰 글씨/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /순서 변경/ })).toBeInTheDocument()

    const sidebar = screen.getByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: /앱 설정/ }))
    const largeTextSwitch = await screen.findByRole('switch', { name: '큰 글씨 모드' })
    await user.click(largeTextSwitch)
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))

    const trackerContent = screen.getByTestId('tracker-content')
    expect(trackerContent).toHaveAttribute('data-large-text', 'true')
    expect(document.querySelector('[class*="min-h-dvh"]')).not.toBeNull()
    expect(document.querySelector('[class*="text-[10px]"]')).toBeNull()
    expect(document.querySelector('[class*="text-[11px]"]')).toBeNull()

    quickBar = screen.getByTestId('quick-action-bar')
    expect(within(quickBar).getByRole('button', { name: /분유/ }).className).toContain('text-sm')

    // Reorder quick actions: move 분유 up via drag handle keyboard shortcut (immediately saved) and close
    await user.click(screen.getByRole('button', { name: /순서 변경/ }))
    const reorderModal = screen.getByRole('dialog', { name: /기록 순서 변경/ })
    const formulaRow = within(reorderModal).getByTestId('reorder-item-formula')
    const formulaHandle = within(formulaRow).getByRole('button', { name: /분유.*순서 변경/ })
    formulaHandle.focus()
    await user.keyboard('{ArrowUp}')
    await user.click(within(reorderModal).getByRole('button', { name: /닫기/ }))

    const buttonsAfterReorder = within(quickBar).getAllByRole('button').map((b) => b.textContent)
    expect(buttonsAfterReorder[1]).toContain('분유')

    // Sleep at 21:30 immediately starts Active Timer with night sleep_type ('밤잠') and no modal/toast
    await user.click(within(quickBar).getByRole('button', { name: /수면/ }))
    await waitFor(() => {
      expect(startedTimers).toContainEqual({
        activity_type_id: 1,
        details: { sleep_type: '밤잠' },
        memo: null,
      })
    })
    expect(screen.queryByRole('dialog', { name: /수면 기록/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Breastfeeding remembers last side (좌) and immediately starts Active Timer with opposite side (우)
    await user.click(within(quickBar).getByRole('button', { name: /모유수유/ }))
    await waitFor(() => {
      expect(startedTimers).toContainEqual({
        activity_type_id: 2,
        details: { side: '우' },
        memo: null,
      })
    })
    expect(screen.queryByRole('dialog', { name: /모유수유 기록/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Formula (non-timer) creates an Entry immediately with details: {} and no modal or status toast
    await user.click(within(quickBar).getByRole('button', { name: /분유/ }))
    await waitFor(() => {
      expect(createdPayloads).toContainEqual({ activity_type_id: 3, details: {} })
    })
    expect(screen.queryByRole('dialog', { name: /분유 기록/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Clicking the newly created formula entry on timeline opens EntryDetailModal;
    // out-of-range value syncs aria-invalid="true" + aria-describedby
    const timeline = await screen.findByTestId('entries-timeline')
    const formulaTimelineRow = within(timeline).getByText('분유').closest('li')!
    await user.click(within(formulaTimelineRow).getByRole('button'))
    const formulaDetail = screen.getByRole('dialog', { name: /분유 상세/ })
    const formulaInput = within(formulaDetail).getByLabelText(/수유량/)
    expect(formulaInput).toHaveValue(null)
    expect(formulaInput).toHaveAttribute('inputmode', 'numeric')
    expect(formulaInput).toHaveAttribute('aria-invalid', 'false')
    expect(formulaInput).not.toHaveAttribute('aria-describedby')

    // Out-of-range value and blurring triggers aria-invalid="true" + aria-describedby
    await user.type(formulaInput, '0')
    await user.tab()
    expect(formulaInput).toHaveAttribute('aria-invalid', 'true')
    const errorId = formulaInput.getAttribute('aria-describedby')
    expect(errorId).toBeTruthy()
    expect(document.getElementById(errorId!)).toHaveTextContent(/수유량을 입력/)

    // Fixing the value clears aria-invalid and aria-describedby
    await user.clear(formulaInput)
    await user.type(formulaInput, '160')
    expect(formulaInput).toHaveAttribute('aria-invalid', 'false')
    expect(formulaInput).not.toHaveAttribute('aria-describedby')

    expect(within(formulaDetail).getByLabelText(/메모/)).toHaveClass('ft-textarea-autosize')
    await user.click(within(formulaDetail).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /분유 상세/ })).not.toBeInTheDocument()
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
        return jsonResponse({
          items: entries.filter((e) => e.deleted_at === null),
          next_cursor: null,
          has_more: false,
        })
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
    expect(within(timeline).getByRole('heading', { name: '타임라인' })).toBeInTheDocument()
    expect(within(timeline).queryByText(/타임라인 \(/)).not.toBeInTheDocument()
    expect(timeline.querySelectorAll('.ft-timeline-day-group')).toHaveLength(2)
    expect(timeline.querySelector('ul')?.className).toContain('divide-y')
    const entryRow11 = within(timeline).getByTestId('entry-row-11')
    expect(entryRow11.className).not.toContain('border')
    expect(within(timeline).getByText('2026-12-17 (목)')).toBeInTheDocument()
    expect(within(timeline).getByText('2026-12-16 (수)')).toBeInTheDocument()
    expect(within(timeline).queryByText(/^(오늘|어제|내일)$/)).not.toBeInTheDocument()
    expect(within(timeline).getByText('할머니')).toBeInTheDocument()
    expect(within(timeline).getByText('150ml')).toBeInTheDocument()

    // Open detail/edit modal for formula entry
    await user.click(within(timeline).getByTestId('entry-row-11'))
    const detailModal = screen.getByRole('dialog', { name: /분유 상세/ })
    expectNativeDialog(detailModal)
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

    // Open again and soft-delete via nested native <dialog> confirmation with safe-cancel autofocus
    await user.click(within(timeline).getByTestId('entry-row-11'))
    const detailModal2 = screen.getByRole('dialog', { name: /분유 상세/ })
    await user.click(within(detailModal2).getByRole('button', { name: '삭제' }))

    const confirmModal = screen.getByRole('dialog', { name: /기록을 삭제할까요\?/ })
    expectNativeDialog(confirmModal)
    expect(within(confirmModal).getByRole('button', { name: '취소' })).toHaveFocus()

    // Pressing Escape closes only the nested confirm dialog, keeping detail modal open
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: /기록을 삭제할까요\?/ })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: /분유 상세/ })).toBeInTheDocument()

    // Backdrop light-dismiss on nested confirm dialog closes ONLY confirm dialog, not outer detail modal
    await user.click(within(detailModal2).getByRole('button', { name: '삭제' }))
    const confirmModalBackdrop = screen.getByRole('dialog', { name: /기록을 삭제할까요\?/ })
    const detailRectSpy = vi.spyOn(detailModal2, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 400,
      top: 100,
      bottom: 400,
      width: 300,
      height: 300,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    })
    const confirmRectSpy = vi.spyOn(confirmModalBackdrop, 'getBoundingClientRect').mockReturnValue({
      left: 150,
      right: 350,
      top: 150,
      bottom: 350,
      width: 200,
      height: 200,
      x: 150,
      y: 150,
      toJSON: () => ({}),
    })
    fireEvent.pointerDown(confirmModalBackdrop, { clientX: 50, clientY: 50 })
    fireEvent.pointerUp(confirmModalBackdrop, { clientX: 50, clientY: 50 })
    detailRectSpy.mockRestore()
    confirmRectSpy.mockRestore()
    expect(screen.queryByRole('dialog', { name: /기록을 삭제할까요\?/ })).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: /분유 상세/ })).toBeInTheDocument()

    // Re-open nested confirm dialog and confirm deletion
    await user.click(within(detailModal2).getByRole('button', { name: '삭제' }))
    const confirmModal2 = screen.getByRole('dialog', { name: /기록을 삭제할까요\?/ })
    await user.click(within(confirmModal2).getByRole('button', { name: '삭제 확인' }))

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

  it('applies horizontal scroll fade affordance and scrollLeft/ResizeObserver fallback to QuickActionBar', async () => {
    const resizeCallbacks: Array<() => void> = []
    const disconnectSpy = vi.fn()

    class MockResizeObserver {
      constructor(cb: () => void) {
        resizeCallbacks.push(cb)
      }
      observe() {}
      disconnect() {
        disconnectSpy()
      }
    }

    vi.stubGlobal('ResizeObserver', MockResizeObserver)
    const supportsSpy = vi.spyOn(CSS, 'supports').mockReturnValue(false)

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString()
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
          created_at: '2026-12-17T00:00:00Z',
          updated_at: '2026-12-17T00:00:00Z',
          activity_types: NINE_ACTIVITY_TYPES,
        })
      }
      if (url === '/api/trackers/100/entries') return jsonResponse([])
      if (url === '/api/trackers/100/entries/prefill') {
        return jsonResponse({ breastfeeding_last_side: null, formula_last_amount_ml: null })
      }
      if (url === '/api/trackers/100/timers') return jsonResponse([])
      return jsonResponse({ detail: 'Not Found' }, 404)
    })

    const { unmount } = render(<App />)
    const quickBar = await screen.findByTestId('quick-action-bar')
    expect(quickBar).toHaveClass('ft-quick-scroller')

    Object.defineProperty(quickBar, 'scrollLeft', { configurable: true, writable: true, value: 0 })
    Object.defineProperty(quickBar, 'clientWidth', { configurable: true, value: 320 })
    Object.defineProperty(quickBar, 'scrollWidth', { configurable: true, value: 640 })

    act(() => {
      for (const cb of resizeCallbacks) cb()
    })
    expect(quickBar).not.toHaveClass('more-start')
    expect(quickBar).toHaveClass('more-end')

    quickBar.scrollLeft = 24
    fireEvent.scroll(quickBar)
    expect(quickBar).toHaveClass('more-start')
    expect(quickBar).toHaveClass('more-end')

    quickBar.scrollLeft = 320
    fireEvent.scroll(quickBar)
    expect(quickBar).toHaveClass('more-start')
    expect(quickBar).not.toHaveClass('more-end')

    quickBar.scrollLeft = 0
    fireEvent.scroll(quickBar)
    expect(quickBar).not.toHaveClass('more-start')
    expect(quickBar).toHaveClass('more-end')

    unmount()
    expect(disconnectSpy).toHaveBeenCalled()
    supportsSpy.mockRestore()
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

    const modal = screen.getByRole('dialog', { name: /수면 상세/ })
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
    expect(screen.getByRole('dialog', { name: /수면 상세/ })).toBeInTheDocument()

    // Successful save sends ended_at: null and closes modal
    returnConflict = false
    await user.click(within(modal).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /수면 상세/ })).not.toBeInTheDocument()
    })
    expect(patchBodies.at(-1)?.ended_at).toBeNull()
  })

  it('hides end-time clear button for Viewer in EntryDetailModal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T15:00:00'))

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
        myRole: 'Viewer',
        member: { id: 3, email: 'aunt@family.org', display_name: '고모' },
        entries: [sleepEntry],
      })
      return base ?? jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    await user.click(within(timeline).getByTestId('entry-row-31'))
    const viewerModal = screen.getByRole('dialog', { name: /수면 상세/ })
    expect(within(viewerModal).queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()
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
        return jsonResponse({ items: entries, next_cursor: null, has_more: false })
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
      if (url.startsWith('/api/trackers/100/entries/') && method === 'PATCH') {
        const id = Number(url.split('/').pop())
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        entries = entries.map((e) => (e.id === id ? { ...e, ...body } : e))
        return jsonResponse(entries.find((e) => e.id === id))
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

    // Formula, baby_food, medication, hospital, memo: 1-tap immediate creation with details: {}
    for (const [label, activityTypeId] of [
      ['분유', 3],
      ['이유식', 4],
      ['투약', 6],
      ['병원', 7],
      ['메모', 9],
    ] as const) {
      await user.click(within(quickBar).getByRole('button', { name: new RegExp(label) }))
      await waitFor(() => {
        expect(createdPayloads).toContainEqual({ activity_type_id: activityTypeId, details: {} })
      })
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    }

    // Diaper: 1-tap immediate creation with default diaper_type: '소변'
    await user.click(within(quickBar).getByRole('button', { name: /기저귀/ }))
    await waitFor(() => {
      expect(createdPayloads).toContainEqual({ activity_type_id: 5, details: { diaper_type: '소변' } })
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Re-open the empty-amount formula entry -> input must be empty, not 160
    const createdFormulaId = entries.find((e) => e.activity_type_code === 'formula')!.id
    await user.click(within(timeline).getByTestId(`entry-row-${createdFormulaId}`))
    const detailModal = screen.getByRole('dialog', { name: /분유 상세/ })
    expect(within(detailModal).getByLabelText(/수유량/)).toHaveValue(null)
    await user.click(within(detailModal).getAllByRole('button', { name: '닫기' })[0])
  })

  it('prevents duplicate quick-action submissions while in-flight, alerts on failure, and allows partial detail edits without required blocking', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T15:00:00'))

    const customActivity: ActivityTypeItem = {
      id: 99,
      tracker_id: 100,
      category: 'babycare',
      code: 'custom_check',
      name: '체크',
      source_type: 'custom',
      supports_timer: false,
      field_schema: [
        { key: 'weight', label: '체중', type: 'number', required: true, unit: 'kg' },
        { key: 'note', label: '비고', type: 'text', required: true },
        { key: 'mood', label: '기분', type: 'select', required: true, options: ['좋음', '보통'], display_mode: 'dropdown' },
        { key: 'ok', label: '정상', type: 'boolean', required: true },
      ],
      display_order: 10,
      is_active: true,
    }

    let entries: EntryItem[] = [
      {
        id: 70,
        tracker_id: 100,
        activity_type_id: 9,
        activity_type_code: 'memo',
        activity_type_name: '메모',
        started_at: new Date('2026-12-17T11:00:00').toISOString(),
        ended_at: new Date('2026-12-17T11:00:00').toISOString(),
        memo: null,
        details: {},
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
        id: 71,
        tracker_id: 100,
        activity_type_id: 99,
        activity_type_code: 'custom_check',
        activity_type_name: '체크',
        started_at: new Date('2026-12-17T12:00:00').toISOString(),
        ended_at: new Date('2026-12-17T12:00:00').toISOString(),
        memo: null,
        details: {},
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

    let resolvePendingPost: ((res: Response) => void) | null = null
    let postCallCount = 0
    let failNextPost = false
    const patchCalls: Array<{ id: number; body: Record<string, unknown> }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleCommonTrackerFetch(url, method, {
        myRole: 'Editor',
        entries,
        activityTypes: [...NINE_ACTIVITY_TYPES, customActivity],
      })
      if (base) return base

      if (url === '/api/trackers/100/entries' && method === 'POST') {
        postCallCount += 1
        if (failNextPost) {
          return jsonResponse({ detail: '서버 오류로 기록하지 못했습니다.' }, 500)
        }
        return new Promise<Response>((resolve) => {
          resolvePendingPost = (res) => resolve(res)
        })
      }
      if (url.startsWith('/api/trackers/100/entries/') && method === 'PATCH') {
        const id = Number(url.split('/').pop())
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        patchCalls.push({ id, body })
        entries = entries.map((e) => (e.id === id ? { ...e, ...body } : e))
        return jsonResponse(entries.find((e) => e.id === id))
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<App />)

    const quickBar = await screen.findByTestId('quick-action-bar')
    const bathBtn = within(quickBar).getByRole('button', { name: /목욕/ })

    // Non-timer quick action stays enabled for consecutive clicks while pending row is protected
    await user.click(bathBtn)
    expect(bathBtn).not.toBeDisabled()
    expect(postCallCount).toBe(1)
    const timelineDuringPost = screen.getByTestId('entries-timeline')
    const pendingRow = timelineDuringPost.querySelector('[data-pending="true"]')
    expect(pendingRow).not.toBeNull()
    expect(pendingRow).toBeDisabled()

    resolvePendingPost!(
      jsonResponse(
        {
          id: 72,
          tracker_id: 100,
          activity_type_id: 8,
          activity_type_code: 'bath',
          activity_type_name: '목욕',
          started_at: '2026-12-17T06:00:00Z',
          ended_at: '2026-12-17T06:00:00Z',
          memo: null,
          details: {},
          created_by: 1,
          created_by_name: '아빠',
          updated_by: 1,
          updated_by_name: '아빠',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: '2026-12-17T06:00:00Z',
          updated_at: '2026-12-17T06:00:00Z',
        },
        201,
      ),
    )

    await waitFor(() => {
      expect(within(screen.getByTestId('entries-timeline')).getByTestId('entry-row-72')).not.toBeDisabled()
    })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Failure shows alert toast
    failNextPost = true
    await user.click(bathBtn)
    expect(await screen.findByRole('alert')).toHaveTextContent('서버 오류로 기록하지 못했습니다.')

    // Partial edit in EntryDetailModal for empty memo & custom required fields succeeds without HTML required blocking
    const timeline = screen.getByTestId('entries-timeline')
    await user.click(within(timeline).getByTestId('entry-row-70'))
    const memoModal = screen.getByRole('dialog', { name: /메모 상세/ })
    expect(within(memoModal).getByLabelText(/메모 내용/)).not.toHaveAttribute('required')
    await user.click(within(memoModal).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /메모 상세/ })).not.toBeInTheDocument()
    })
    expect(patchCalls.some((c) => c.id === 70)).toBe(true)

    await user.click(within(timeline).getByTestId('entry-row-71'))
    const customModal = screen.getByRole('dialog', { name: /체크 상세/ })
    expect(within(customModal).getByLabelText(/체중/)).not.toHaveAttribute('required')
    expect(within(customModal).getByLabelText(/비고/)).not.toHaveAttribute('required')
    expect(within(customModal).getByLabelText(/기분/)).not.toHaveAttribute('required')
    await user.click(within(customModal).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /체크 상세/ })).not.toBeInTheDocument()
    })
    expect(patchCalls.some((c) => c.id === 71)).toBe(true)
  })

  it('logs bath as 물목욕 on 1-tap, preserves legacy 목욕 완료 display, and switches to 거품목욕 in edit modal', async () => {
    let entries: Array<{ id: number } & Record<string, unknown>> = [
      {
        id: 80,
        tracker_id: 100,
        activity_type_id: 8,
        activity_type_code: 'bath',
        activity_type_name: '목욕',
        started_at: new Date('2026-12-17T09:00:00').toISOString(),
        ended_at: new Date('2026-12-17T09:00:00').toISOString(),
        memo: null,
        details: {},
        created_by: 1,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '아빠',
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: new Date('2026-12-17T09:00:00').toISOString(),
        updated_at: new Date('2026-12-17T09:00:00').toISOString(),
      },
    ]

    const postPayloads: Array<Record<string, unknown>> = []
    const patchPayloads: Array<{ id: number; body: Record<string, unknown> }> = []

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      const method = init?.method ?? 'GET'
      const base = handleCommonTrackerFetch(url, method, {
        myRole: 'Editor',
        entries,
      })
      if (base) return base

      if (url === '/api/trackers/100/entries' && method === 'POST') {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        postPayloads.push(body)
        const created = {
          id: 81,
          tracker_id: 100,
          activity_type_id: 8,
          activity_type_code: 'bath',
          activity_type_name: '목욕',
          started_at: String(body.started_at),
          ended_at: String(body.started_at),
          memo: (body.memo as string | null) ?? null,
          details: (body.details as Record<string, unknown>) ?? {},
          created_by: 1,
          created_by_name: '아빠',
          updated_by: 1,
          updated_by_name: '아빠',
          deleted_at: null,
          deleted_by: null,
          deleted_by_name: null,
          created_at: String(body.started_at),
          updated_at: String(body.started_at),
        }
        entries = [created, ...entries]
        return jsonResponse(created, 201)
      }

      if (url.startsWith('/api/trackers/100/entries/') && method === 'PATCH') {
        const id = Number(url.split('/').pop())
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>
        patchPayloads.push({ id, body })
        entries = entries.map((e) => (e.id === id ? { ...e, ...body } : e))
        return jsonResponse(entries.find((e) => e.id === id))
      }

      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(<App />)

    const timeline = await screen.findByTestId('entries-timeline')
    expect(within(timeline).getByTestId('entry-row-80')).toHaveTextContent('목욕 완료')

    // 1-tap bath quick action -> defaults to 물목욕
    const quickBar = screen.getByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: /목욕/ }))
    await waitFor(() => {
      expect(postPayloads).toHaveLength(1)
    })
    expect(postPayloads[0].details).toEqual({ bath_type: '물목욕' })
    expect(await within(timeline).findByTestId('entry-row-81')).toHaveTextContent('물목욕')

    // Edit newly created bath entry -> switch to 거품목욕
    await user.click(within(timeline).getByTestId('entry-row-81'))
    const bathModal = screen.getByRole('dialog', { name: /목욕 상세/ })
    expect(within(bathModal).getByRole('radio', { name: '물목욕' })).toBeChecked()
    await user.click(within(bathModal).getByRole('radio', { name: '거품목욕' }))
    await user.click(within(bathModal).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: /목욕 상세/ })).not.toBeInTheDocument()
    })
    expect(patchPayloads.some((p) => p.id === 81)).toBe(true)
    expect(patchPayloads.find((p) => p.id === 81)?.body.details).toEqual({ bath_type: '거품목욕' })
    expect(within(timeline).getByTestId('entry-row-81')).toHaveTextContent('거품목욕')

    // Opening legacy empty-details bath entry pre-selects 물목욕 in edit modal
    await user.click(within(timeline).getByTestId('entry-row-80'))
    const legacyModal = screen.getByRole('dialog', { name: /목욕 상세/ })
    expect(within(legacyModal).getByRole('radio', { name: '물목욕' })).toBeChecked()
  })
})
