import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EntryUpdatePayload } from '../transport/trackerTransport'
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
        entry={makeEntry()}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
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
        entry={makeEntry()}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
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
        entry={makeEntry()}
        canEdit={false}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 1시간 20분')

    rerender(
      <EntryDetailModal
        key="no-end"
        entry={makeEntry({ id: 2, ended_at: null })}
        canEdit={false}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()
  })

  it('auto-syncs sleep_type when startedAt changes unless manually overridden', () => {
    render(
      <EntryDetailModal
        entry={makeEntry({
          started_at: '2026-04-10T17:30:00',
          ended_at: '2026-04-10T18:00:00',
          details: { sleep_type: '낮잠' },
        })}
        canEdit={true}
        supportsTimer={true}
        nightSleepWindow={{ start: '18:00', end: '05:00' }}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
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
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()

    render(
      <EntryDetailModal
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
        onSave={onSave}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.queryByLabelText('종료 시각 (선택)')).not.toBeInTheDocument()
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()

    const startInput = screen.getByLabelText('시작 시각')
    fireEvent.change(startInput, { target: { value: '2026-04-10T06:30' } })
    fireEvent.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith(
      99,
      expect.objectContaining({
        ended_at: null,
        started_at: new Date('2026-04-10T06:30').toISOString(),
      }),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('keeps modal open with inline error on save failure and closes immediately on delete confirmation', async () => {
    const onSave = vi.fn(async () => '종료 시각은 시작 시각 이후여야 합니다.')
    const onDelete = vi.fn()
    const onClose = vi.fn()
    const entry = makeEntry({ id: 101 })

    render(
      <EntryDetailModal
        entry={entry}
        canEdit={true}
        supportsTimer={true}
        onClose={onClose}
        onSave={onSave}
        onDelete={onDelete}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('종료 시각은 시작 시각 이후여야 합니다.')
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '삭제' }))
    fireEvent.click(screen.getByRole('button', { name: '삭제 확인' }))

    expect(onDelete).toHaveBeenCalledWith(entry)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

function expectedLocalDateTime(iso: string): string {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

describe('EntryDetailModal history section and top summary', () => {
  it('shows only creation history line and compact top summary for an unmodified entry', () => {
    const createdAt = '2026-04-10T04:00:00.000Z'
    render(
      <EntryDetailModal
        entry={makeEntry({
          created_by: 1,
          created_by_name: '엄마',
          updated_by: null,
          updated_by_name: null,
          created_at: createdAt,
          updated_at: createdAt,
        })}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const summary = screen.getByTestId('entry-top-summary')
    expect(summary).toHaveTextContent('작성: 엄마')
    expect(summary).toHaveTextContent('수정: 알 수 없음')

    const historyRegion = screen.getByRole('region', { name: '기록 이력' })
    expect(within(historyRegion).getByText('작성')).toBeInTheDocument()
    expect(within(historyRegion).getByText(`엄마 · ${expectedLocalDateTime(createdAt)}`)).toBeInTheDocument()
    expect(within(historyRegion).queryByText('최종 수정')).not.toBeInTheDocument()
  })

  it('treats updated_by === created_by with equal timestamps as unmodified', () => {
    const timestamp = '2026-04-10T04:00:00.000Z'
    render(
      <EntryDetailModal
        entry={makeEntry({
          created_by: 1,
          created_by_name: '엄마',
          updated_by: 1,
          updated_by_name: '엄마',
          created_at: timestamp,
          updated_at: timestamp,
        })}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const historyRegion = screen.getByRole('region', { name: '기록 이력' })
    expect(within(historyRegion).getByText('작성')).toBeInTheDocument()
    expect(within(historyRegion).queryByText('최종 수정')).not.toBeInTheDocument()
  })

  it('shows both creation and last-modified lines when edited by the same member later', () => {
    const createdAt = '2026-04-10T04:00:00.000Z'
    const updatedAt = '2026-04-10T05:15:00.000Z'
    render(
      <EntryDetailModal
        entry={makeEntry({
          created_by: 1,
          created_by_name: '엄마',
          updated_by: 1,
          updated_by_name: '엄마',
          created_at: createdAt,
          updated_at: updatedAt,
        })}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const summary = screen.getByTestId('entry-top-summary')
    expect(summary).toHaveTextContent('작성: 엄마')
    expect(summary).toHaveTextContent('수정: 엄마')

    const historyRegion = screen.getByRole('region', { name: '기록 이력' })
    expect(within(historyRegion).getByText('작성')).toBeInTheDocument()
    expect(within(historyRegion).getByText(`엄마 · ${expectedLocalDateTime(createdAt)}`)).toBeInTheDocument()
    expect(within(historyRegion).getByText('최종 수정')).toBeInTheDocument()
    expect(within(historyRegion).getByText(`엄마 · ${expectedLocalDateTime(updatedAt)}`)).toBeInTheDocument()
  })

  it('shows both creation and last-modified lines when stopped or edited by another member', () => {
    const createdAt = '2026-04-10T04:00:00.000Z'
    const updatedAt = '2026-04-10T04:00:00.000Z'
    render(
      <EntryDetailModal
        entry={makeEntry({
          created_by: 1,
          created_by_name: '엄마',
          updated_by: 2,
          updated_by_name: '아빠',
          created_at: createdAt,
          updated_at: updatedAt,
        })}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const summary = screen.getByTestId('entry-top-summary')
    expect(summary).toHaveTextContent('작성: 엄마')
    expect(summary).toHaveTextContent('수정: 아빠')

    const historyRegion = screen.getByRole('region', { name: '기록 이력' })
    expect(within(historyRegion).getByText(`엄마 · ${expectedLocalDateTime(createdAt)}`)).toBeInTheDocument()
    expect(within(historyRegion).getByText('최종 수정')).toBeInTheDocument()
    expect(within(historyRegion).getByText(`아빠 · ${expectedLocalDateTime(updatedAt)}`)).toBeInTheDocument()
  })

  it('falls back to 알 수 없음 when created_by_name or updated_by_name is null', () => {
    const createdAt = '2026-04-10T04:00:00.000Z'
    const updatedAt = '2026-04-10T05:20:00.000Z'
    render(
      <EntryDetailModal
        entry={makeEntry({
          created_by: null,
          created_by_name: null,
          updated_by: 2,
          updated_by_name: null,
          created_at: createdAt,
          updated_at: updatedAt,
        })}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const historyRegion = screen.getByRole('region', { name: '기록 이력' })
    expect(within(historyRegion).getByText(`알 수 없음 · ${expectedLocalDateTime(createdAt)}`)).toBeInTheDocument()
    expect(within(historyRegion).getByText(`알 수 없음 · ${expectedLocalDateTime(updatedAt)}`)).toBeInTheDocument()
  })

  it('displays history section in read-only (Viewer) mode', () => {
    const createdAt = '2026-04-10T04:00:00.000Z'
    const updatedAt = '2026-04-10T06:00:00.000Z'
    render(
      <EntryDetailModal
        entry={makeEntry({
          created_by: 1,
          created_by_name: '엄마',
          updated_by: 2,
          updated_by_name: '아빠',
          created_at: createdAt,
          updated_at: updatedAt,
        })}
        canEdit={false}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument()
    const historyRegion = screen.getByRole('region', { name: '기록 이력' })
    expect(within(historyRegion).getByText('작성')).toBeInTheDocument()
    expect(within(historyRegion).getByText(`엄마 · ${expectedLocalDateTime(createdAt)}`)).toBeInTheDocument()
    expect(within(historyRegion).getByText('최종 수정')).toBeInTheDocument()
    expect(within(historyRegion).getByText(`아빠 · ${expectedLocalDateTime(updatedAt)}`)).toBeInTheDocument()
  })
})

describe('EntryDetailModal start time nudge and now controls', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('pushes ended_at forward to match started_at when nudge or 지금 exceeds ended_at and shows status notice', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-04-10T15:00:30'))

    const onSave = vi.fn(async () => null)
    render(
      <EntryDetailModal
        entry={makeEntry({
          started_at: '2026-04-10T14:00:00',
          ended_at: '2026-04-10T14:20:00',
          details: { sleep_type: '낮잠' },
        })}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={onSave}
        onDelete={vi.fn()}
      />,
    )

    const group = screen.getByRole('group', { name: '시작 시각 상대 증감' })
    const startedInput = screen.getByLabelText('시작 시각')
    const endedInput = screen.getByLabelText('종료 시각 (선택)')

    // +1H pushes 14:00 -> 15:00 which exceeds ended_at 14:20 -> ended_at becomes 15:00
    fireEvent.click(within(group).getByRole('button', { name: '+1H' }))
    expect(startedInput).toHaveValue('2026-04-10T15:00')
    expect(endedInput).toHaveValue('2026-04-10T15:00')
    expect(screen.getByRole('status')).toHaveTextContent('종료 시각')
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()

    // Pull back to 14:55, set ended_at to 14:58, then +10분 triggers both clamp and reversal notice
    fireEvent.change(startedInput, { target: { value: '2026-04-10T14:55' } })
    fireEvent.change(endedInput, { target: { value: '2026-04-10T14:58' } })
    fireEvent.click(within(group).getByRole('button', { name: '+10분' }))
    expect(startedInput).toHaveValue('2026-04-10T15:00')
    expect(endedInput).toHaveValue('2026-04-10T15:00')
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')
    expect(screen.getByRole('status')).toHaveTextContent('종료 시각')

    // Editing ended_at clears only the reversal notice (keeping future-clamp notice) and does not reappear on round-trip
    fireEvent.change(endedInput, { target: { value: '2026-04-10T15:10' } })
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')
    expect(screen.getByRole('status')).not.toHaveTextContent('종료 시각')
    fireEvent.change(endedInput, { target: { value: '2026-04-10T15:00' } })
    expect(screen.getByRole('status')).not.toHaveTextContent('종료 시각')

    // Pull back to 14:00, set ended_at to 14:15, then click 지금 -> both become 15:00
    fireEvent.change(startedInput, { target: { value: '2026-04-10T14:00' } })
    fireEvent.change(endedInput, { target: { value: '2026-04-10T14:15' } })
    fireEvent.click(screen.getByRole('button', { name: '시작 시각 지금' }))
    expect(startedInput).toHaveValue('2026-04-10T15:00')
    expect(endedInput).toHaveValue('2026-04-10T15:00')
    expect(screen.getByRole('status')).toHaveTextContent('종료 시각')

    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith(
      1,
      expect.objectContaining({
        started_at: new Date('2026-04-10T15:00').toISOString(),
        ended_at: new Date('2026-04-10T15:00').toISOString(),
      }),
    )
  })

  it('does not modify ended_at when ended_at is empty or when supportsTimer is false', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-10T15:00:00'))

    const { unmount } = render(
      <EntryDetailModal
        entry={makeEntry({
          id: 2,
          started_at: '2026-04-10T14:00:00',
          ended_at: null,
        })}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '시작 시각 지금' }))
    expect(screen.getByLabelText('시작 시각')).toHaveValue('2026-04-10T15:00')
    expect(screen.getByLabelText('종료 시각 (선택)')).toHaveValue('')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    unmount()

    render(
      <EntryDetailModal
        entry={makeEntry({
          id: 3,
          activity_type_code: 'diaper',
          activity_type_name: '기저귀',
          started_at: '2026-04-10T14:00:00',
          ended_at: '2026-04-10T14:10:00',
          details: { diaper_type: '소변' },
        })}
        canEdit={true}
        supportsTimer={false}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '시작 시각 지금' }))
    expect(screen.getByLabelText('시작 시각')).toHaveValue('2026-04-10T15:00')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('auto-syncs sleep_type and meal_type via nudge and 지금 buttons until manually overridden', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-04-10T19:00:00'))

    const { unmount } = render(
      <EntryDetailModal
        entry={makeEntry({
          started_at: '2026-04-10T17:55:00',
          ended_at: '2026-04-10T18:30:00',
          details: { sleep_type: '낮잠' },
        })}
        canEdit={true}
        supportsTimer={true}
        nightSleepWindow={{ start: '18:00', end: '05:00' }}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const sleepGroup = screen.getByRole('group', { name: '수면 구분 (18:00~05:00 밤잠 자동 제안)' })
    const startGroup = screen.getByRole('group', { name: '시작 시각 상대 증감' })
    expect(within(sleepGroup).getByRole('radio', { name: '낮잠' })).toBeChecked()

    // +10분 crosses 18:00 -> 밤잠
    fireEvent.click(within(startGroup).getByRole('button', { name: '+10분' }))
    expect(within(sleepGroup).getByRole('radio', { name: '밤잠' })).toBeChecked()

    // Manual override to 낮잠 prevents subsequent button auto-sync
    fireEvent.click(within(sleepGroup).getByRole('radio', { name: '낮잠' }))
    fireEvent.click(screen.getByRole('button', { name: '시작 시각 지금' }))
    expect(within(sleepGroup).getByRole('radio', { name: '낮잠' })).toBeChecked()
    unmount()

    render(
      <EntryDetailModal
        entry={makeEntry({
          id: 4,
          activity_type_code: 'meal',
          activity_type_name: '식사',
          started_at: '2026-04-10T15:55:00',
          ended_at: null,
          details: { meal_type: '점심' },
        })}
        canEdit={true}
        supportsTimer={false}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const mealGroup = screen.getByRole('group', { name: '식사 구분 (시간대별 자동 제안)' })
    const mealStartGroup = screen.getByRole('group', { name: '시작 시각 상대 증감' })
    expect(within(mealGroup).getByRole('radio', { name: '점심' })).toBeChecked()

    // +10분 crosses 16:00 -> 저녁
    fireEvent.click(within(mealStartGroup).getByRole('button', { name: '+10분' }))
    expect(within(mealGroup).getByRole('radio', { name: '저녁' })).toBeChecked()
  })

  it('hides start time nudge and 지금 buttons in Viewer (read-only) mode', () => {
    render(
      <EntryDetailModal
        entry={makeEntry()}
        canEdit={false}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: '시작 시각 지금' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '시작 시각 상대 증감' })).not.toBeInTheDocument()
  })
})

describe('EntryDetailModal timer duration stepper and end time now button', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('adjusts duration with 지금 and 삭제 coexistence, updates entry-duration-display, saves corrected ended_at, and hides controls in Viewer mode', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-04-10T15:00:00'))

    const onSave = vi.fn(async () => null)
    const { unmount } = render(
      <EntryDetailModal
        entry={makeEntry({
          id: 77,
          started_at: '2026-04-10T14:00:00',
          ended_at: '2026-04-10T14:20:00',
        })}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={onSave}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: '종료 시각 지금' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '종료 시각 삭제' })).toBeInTheDocument()
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 20분')

    // +30 from 14:20 -> 14:50 (50분)
    const durationGroup = screen.getByRole('group', { name: '소요 시간 조절' })
    fireEvent.click(within(durationGroup).getByRole('button', { name: '+30' }))
    expect(screen.getByLabelText('종료 시각 (선택)')).toHaveValue('2026-04-10T14:50')
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 50분')

    // +30 again clamps to 15:00 (1시간) with notice
    fireEvent.click(within(durationGroup).getByRole('button', { name: '+30' }))
    expect(screen.getByLabelText('종료 시각 (선택)')).toHaveValue('2026-04-10T15:00')
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 1시간')
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')

    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
    expect(onSave).toHaveBeenCalledWith(
      77,
      expect.objectContaining({
        started_at: new Date('2026-04-10T14:00:00').toISOString(),
        ended_at: new Date('2026-04-10T15:00:00').toISOString(),
      }),
    )
    unmount()

    render(
      <EntryDetailModal
        entry={makeEntry({ id: 78 })}
        canEdit={false}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: '종료 시각 지금' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '소요 시간 조절' })).not.toBeInTheDocument()
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 1시간 20분')
  })
})

describe('EntryDetailModal original timestamp seconds preservation', () => {
  it('shows exact seconds duration on open and preserves unmodified started_at and ended_at independently on save', async () => {
    const originalStart = '2026-04-10T04:00:15.000Z'
    const originalEnd = '2026-04-10T04:00:45.000Z'
    const stretchType = {
      code: 'custom_stretch',
      category: 'workout' as const,
      supports_timer: true,
      template_fields: { sets: false, reps: false, side: true, memo: true },
      field_schema: null,
    }

    const onSaveBothPreserved = vi.fn(async () => null)
    const { unmount } = render(
      <EntryDetailModal
        entry={makeEntry({
          id: 201,
          activity_type_code: 'custom_stretch',
          activity_type_name: '스트레칭',
          started_at: originalStart,
          ended_at: originalEnd,
          memo: null,
          details: { side: '좌' },
        })}
        activityType={stretchType}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={onSaveBothPreserved}
        onDelete={vi.fn()}
      />,
    )

    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30초')
    fireEvent.click(within(screen.getByRole('group', { name: '방향' })).getByRole('radio', { name: '우' }))
    fireEvent.change(screen.getByLabelText('메모 (선택)'), { target: { value: '가볍게' } })
    fireEvent.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(onSaveBothPreserved).toHaveBeenCalledTimes(1))
    expect(onSaveBothPreserved).toHaveBeenCalledWith(
      201,
      expect.objectContaining({
        started_at: originalStart,
        ended_at: originalEnd,
        memo: '가볍게',
        details: { side: '우' },
      }),
    )
    unmount()

    // Edit only startedAt -> ended_at seconds preserved, duration updates from effective times
    const onSaveStartEdited = vi.fn(async () => null)
    const shiftIsoToLocalInput = (iso: string, deltaMinutes: number) =>
      expectedLocalDateTime(
        new Date(new Date(iso).getTime() + deltaMinutes * 60_000).toISOString(),
      ).replace(' ', 'T')
    const initialMinuteInput = shiftIsoToLocalInput(originalStart, 0)
    const oneMinuteBeforeStart = shiftIsoToLocalInput(originalStart, -1)
    const twoMinutesAfterStart = shiftIsoToLocalInput(originalStart, 2)
    const { unmount: unmount2 } = render(
      <EntryDetailModal
        entry={makeEntry({
          id: 202,
          activity_type_code: 'custom_stretch',
          activity_type_name: '스트레칭',
          started_at: originalStart,
          ended_at: originalEnd,
          memo: null,
          details: { side: '좌' },
        })}
        activityType={stretchType}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={onSaveStartEdited}
        onDelete={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('시작 시각'), { target: { value: oneMinuteBeforeStart } })
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 1분 45초')
    fireEvent.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(onSaveStartEdited).toHaveBeenCalledTimes(1))
    expect(onSaveStartEdited).toHaveBeenCalledWith(
      202,
      expect.objectContaining({
        started_at: new Date(oneMinuteBeforeStart).toISOString(),
        ended_at: originalEnd,
      }),
    )
    unmount2()

    // Edit only endedAt -> started_at seconds preserved, duration updates from effective times
    const onSaveEndEdited = vi.fn(async () => null)
    const { unmount: unmount3 } = render(
      <EntryDetailModal
        entry={makeEntry({
          id: 203,
          activity_type_code: 'custom_stretch',
          activity_type_name: '스트레칭',
          started_at: originalStart,
          ended_at: originalEnd,
          memo: null,
          details: { side: '좌' },
        })}
        activityType={stretchType}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={onSaveEndEdited}
        onDelete={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('종료 시각 (선택)'), { target: { value: twoMinutesAfterStart } })
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 1분 45초')
    fireEvent.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(onSaveEndEdited).toHaveBeenCalledTimes(1))
    expect(onSaveEndEdited).toHaveBeenCalledWith(
      203,
      expect.objectContaining({
        started_at: originalStart,
        ended_at: new Date(twoMinutesAfterStart).toISOString(),
      }),
    )
    unmount3()

    // Restoring startedAt to initial minute preserves original seconds, clearing endedAt sends null
    const onSaveClearedEnd = vi.fn<
      (entryId: number, payload: EntryUpdatePayload) => Promise<string | null>
    >(async () => null)
    render(
      <EntryDetailModal
        entry={makeEntry({
          id: 204,
          activity_type_code: 'custom_stretch',
          activity_type_name: '스트레칭',
          started_at: originalStart,
          ended_at: originalEnd,
          memo: null,
          details: { side: '좌' },
        })}
        activityType={stretchType}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={onSaveClearedEnd}
        onDelete={vi.fn()}
      />,
    )

    const startInput = screen.getByLabelText('시작 시각')
    fireEvent.change(startInput, { target: { value: oneMinuteBeforeStart } })
    fireEvent.change(startInput, { target: { value: initialMinuteInput } })
    fireEvent.change(screen.getByLabelText('종료 시각 (선택)'), { target: { value: '' } })
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(onSaveClearedEnd).toHaveBeenCalledTimes(1))
    expect(onSaveClearedEnd).toHaveBeenCalledWith(
      204,
      expect.objectContaining({
        started_at: originalStart,
        ended_at: null,
      }),
    )
    expect(onSaveClearedEnd.mock.calls[0]?.[1]).not.toHaveProperty('activity_type_id')
  })

  it('locks duplicate in-flight saves synchronously and keeps delete confirm disabled while submitting', async () => {
    let resolveSave!: (val: string | null) => void
    const onSave = vi.fn<
      (entryId: number, payload: EntryUpdatePayload) => Promise<string | null>
    >(
      () =>
        new Promise<string | null>((resolve) => {
          resolveSave = resolve
        }),
    )
    const onClose = vi.fn()

    render(
      <EntryDetailModal
        entry={makeEntry({ id: 205 })}
        canEdit={true}
        supportsTimer={true}
        onClose={onClose}
        onSave={onSave}
        onDelete={vi.fn()}
      />,
    )

    const saveBtn = screen.getByRole('button', { name: '저장' })
    fireEvent.click(saveBtn)
    fireEvent.click(saveBtn)

    expect(onSave).toHaveBeenCalledTimes(1)
    expect(onSave.mock.calls[0]?.[1]).not.toHaveProperty('activity_type_id')
    await waitFor(() => expect(saveBtn).toBeDisabled())

    fireEvent.click(screen.getByRole('button', { name: '삭제' }))
    expect(screen.getByRole('button', { name: '삭제 확인' })).toBeDisabled()

    resolveSave(null)
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })
})

describe('EntryDetailModal sticky header layout and duplicate button removal', () => {
  it('renders [취소 | 제목 | 저장] in pinned header with form linking, removes duplicate 닫기, separates 삭제 above 기록 이력, and places error alert at top', async () => {
    render(
      <EntryDetailModal
        entry={makeEntry()}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => '저장 실패 테스트')}
        onDelete={vi.fn()}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '수면 상세' })
    const form = dialog.querySelector('form')!
    const heading = within(dialog).getByRole('heading', { name: '수면 상세' })
    const headerWrapper = heading.closest<HTMLElement>('.shrink-0')!
    const scrollContainer = form.parentElement!

    const cancelBtn = within(dialog).getByRole('button', { name: '취소' })
    const saveBtn = within(dialog).getByRole('button', { name: '저장' })
    expect(headerWrapper).toContainElement(cancelBtn)
    expect(headerWrapper).toContainElement(saveBtn)
    expect(scrollContainer).not.toContainElement(headerWrapper)
    expect(saveBtn).toHaveAttribute('type', 'submit')
    expect(saveBtn).toHaveAttribute('form', form.id)

    expect(within(dialog).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument()
    expect(within(dialog).getAllByRole('button', { name: '취소' })).toHaveLength(1)

    const deleteBtn = within(dialog).getByRole('button', { name: '삭제' })
    const historyRegion = within(dialog).getByRole('region', { name: '기록 이력' })
    expect(scrollContainer).toContainElement(deleteBtn)
    expect(
      Boolean(deleteBtn.compareDocumentPosition(historyRegion) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)

    fireEvent.click(saveBtn)
    const alert = await within(dialog).findByRole('alert')
    const topSummary = within(dialog).getByTestId('entry-top-summary')
    expect(
      Boolean(alert.compareDocumentPosition(topSummary) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true)
  })

  it('renders [닫기 | 제목] without 저장, 삭제, or duplicate 닫기 in Viewer mode', () => {
    render(
      <EntryDetailModal
        entry={makeEntry()}
        canEdit={false}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '수면 상세' })
    const heading = within(dialog).getByRole('heading', { name: '수면 상세' })
    const headerWrapper = heading.closest<HTMLElement>('.shrink-0')!
    const closeBtns = within(dialog).getAllByRole('button', { name: '닫기' })
    expect(closeBtns).toHaveLength(1)
    expect(headerWrapper).toContainElement(closeBtns[0]!)
    expect(within(dialog).queryByRole('button', { name: '취소' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '저장' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '삭제' })).not.toBeInTheDocument()
    expect(within(dialog).getByRole('region', { name: '기록 이력' })).toBeInTheDocument()
  })
})
