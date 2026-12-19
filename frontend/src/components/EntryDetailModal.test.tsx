import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EntryItem } from '../types/tracker'
import { EntryDetailModal } from './EntryDetailModal'

function makeEntry(overrides: Partial<EntryItem> = {}): EntryItem {
  return {
    id: 1,
    tracker_id: 1,
    activity_type_id: 1,
    activity_type_code: 'sleep',
    activity_type_name: '수면',
    started_at: '2026-04-10T13:00:00',
    ended_at: '2026-04-10T14:20:00',
    memo: null,
    details: { sleep_type: '낮잠' },
    created_by: 1,
    created_by_name: '엄마',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-04-10T13:00:00',
    updated_at: '2026-04-10T14:20:00',
    ...overrides,
  }
}

describe('EntryDetailModal duration display', () => {
  it('displays duration for a completed entry and updates live when endedAt changes', () => {
    render(
      <EntryDetailModal
        trackerId={1}
        entry={makeEntry()}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onSoftDeleted={vi.fn(async () => {})}
      />,
    )

    const durationEl = screen.getByTestId('entry-duration-display')
    expect(durationEl).toHaveTextContent('소요 시간: 1시간 20분')

    const endInput = screen.getByLabelText('종료 시각 (선택)')
    fireEvent.change(endInput, { target: { value: '2026-04-10T15:00' } })
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 2시간')

    fireEvent.change(endInput, { target: { value: '' } })
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()
  })

  it('hides duration when endedAt is earlier than or equal to startedAt', () => {
    render(
      <EntryDetailModal
        trackerId={1}
        entry={makeEntry()}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onSoftDeleted={vi.fn(async () => {})}
      />,
    )

    const endInput = screen.getByLabelText('종료 시각 (선택)')
    fireEvent.change(endInput, { target: { value: '2026-04-10T12:30' } })
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()

    fireEvent.change(endInput, { target: { value: '2026-04-10T13:00' } })
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()
  })

  it('displays duration in read-only mode when completed and hides when ended_at is null', () => {
    const { rerender } = render(
      <EntryDetailModal
        trackerId={1}
        entry={makeEntry()}
        canEdit={false}
        supportsTimer={true}
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onSoftDeleted={vi.fn(async () => {})}
      />,
    )

    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 1시간 20분')

    rerender(
      <EntryDetailModal
        key="no-end"
        trackerId={1}
        entry={makeEntry({ id: 2, ended_at: null })}
        canEdit={false}
        supportsTimer={true}
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onSoftDeleted={vi.fn(async () => {})}
      />,
    )

    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()
  })

  it('auto-syncs sleep_type when startedAt changes unless manually overridden', () => {
    render(
      <EntryDetailModal
        trackerId={1}
        entry={makeEntry({
          started_at: '2026-04-10T17:30:00',
          ended_at: '2026-04-10T18:00:00',
          details: { sleep_type: '낮잠' },
        })}
        canEdit={true}
        supportsTimer={true}
        nightSleepWindow={{ start: '18:00', end: '05:00' }}
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onSoftDeleted={vi.fn(async () => {})}
      />,
    )

    const sleepGroup = screen.getByRole('group', { name: '수면 구분 (18:00~05:00 밤잠 자동 제안)' })
    const napRadio = within(sleepGroup).getByRole('radio', { name: '낮잠' })
    const nightRadio = within(sleepGroup).getByRole('radio', { name: '밤잠' })
    expect(napRadio).toBeChecked()

    const startedInput = screen.getByLabelText('시작 시각')
    fireEvent.change(startedInput, { target: { value: '2026-04-10T18:42' } })
    expect(nightRadio).toBeChecked()

    // Manual override
    fireEvent.click(napRadio)
    expect(napRadio).toBeChecked()
    fireEvent.change(startedInput, { target: { value: '2026-04-10T21:00' } })
    expect(napRadio).toBeChecked()
  })
})

describe('EntryDetailModal non-timer entries (supportsTimer=false)', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('hides duration display even when legacy entry has ended_at !== started_at and sends ended_at: null on start time edit', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const onUpdated = vi.fn(async () => {})
    const onClose = vi.fn()

    render(
      <EntryDetailModal
        trackerId={1}
        entry={makeEntry({
          id: 99,
          activity_type_code: 'diaper',
          activity_type_name: '기저귀',
          started_at: '2026-04-10T09:00:00',
          ended_at: '2026-04-10T11:30:00',
          details: { diaper_type: '소변' },
        })}
        canEdit={true}
        supportsTimer={false}
        onClose={onClose}
        onUpdated={onUpdated}
        onSoftDeleted={vi.fn(async () => {})}
      />,
    )

    expect(screen.queryByLabelText('종료 시각 (선택)')).not.toBeInTheDocument()
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()

    const startInput = screen.getByLabelText('시작 시각')
    fireEvent.change(startInput, { target: { value: '2026-04-10T06:30' } })
    fireEvent.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/trackers/1/entries/99')
    expect(init.method).toBe('PATCH')
    const sentBody = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(sentBody.ended_at).toBeNull()
    expect(sentBody.started_at).toBe(new Date('2026-04-10T06:30').toISOString())
  })
})
