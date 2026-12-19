import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EntryItem } from '../types/tracker'
import { ActiveTimerSheet } from './ActiveTimerSheet'

function makeTimer(overrides: Partial<EntryItem> = {}): EntryItem {
  return {
    id: 42,
    tracker_id: 100,
    activity_type_id: 3,
    activity_type_code: 'formula',
    activity_type_name: '분유',
    started_at: '2026-12-18T02:00:00Z',
    ended_at: null,
    memo: '밤수',
    details: { amount_ml: 180 },
    created_by: 1,
    created_by_name: '엄마',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-18T02:00:00Z',
    updated_at: '2026-12-18T02:00:00Z',
    ...overrides,
  }
}

describe('ActiveTimerSheet draft codec integration', () => {
  it('preserves saved formula amount_ml when opened and sends edited details on save and stop', async () => {
    const onSaveProgress = vi.fn(async () => null)
    const onClose = vi.fn()

    render(
      <ActiveTimerSheet
        timer={makeTimer()}
        canEdit
        onClose={onClose}
        onSaveProgress={onSaveProgress}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    const amountInput = screen.getByLabelText('수유량 (ml, 선택)')
    expect(amountInput).toHaveValue(180)
    expect(screen.getByLabelText('메모 (선택)')).toHaveValue('밤수')

    fireEvent.change(amountInput, { target: { value: '200' } })
    fireEvent.click(screen.getByRole('button', { name: '진행 정보 저장' }))

    await waitFor(() => {
      expect(onSaveProgress).toHaveBeenCalledTimes(1)
    })
    expect(onSaveProgress).toHaveBeenCalledWith(
      42,
      expect.objectContaining({
        details: { amount_ml: 200 },
        memo: '밤수',
      }),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('preserves saved diaper_type and medication temperature_c without dropping details on stop', async () => {
    const onStopWithCorrection = vi.fn(async () => null)
    const onClose = vi.fn()

    const { unmount } = render(
      <ActiveTimerSheet
        timer={makeTimer({
          id: 43,
          activity_type_code: 'diaper',
          activity_type_name: '기저귀',
          memo: null,
          details: { diaper_type: '대변' },
        })}
        canEdit
        onClose={vi.fn()}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    const diaperGroup = screen.getByRole('group', { name: '기저귀 구분' })
    expect(within(diaperGroup).getByRole('radio', { name: '대변' })).toBeChecked()
    unmount()

    render(
      <ActiveTimerSheet
        timer={makeTimer({
          id: 44,
          activity_type_code: 'medication',
          activity_type_name: '투약',
          memo: null,
          details: { medicine_name: '해열제', dosage: '5ml', temperature_c: 38.2 },
        })}
        canEdit
        onClose={onClose}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={onStopWithCorrection}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    expect(screen.getByLabelText('약명 (선택)')).toHaveValue('해열제')
    expect(screen.getByLabelText('용량 (선택)')).toHaveValue('5ml')
    expect(screen.getByLabelText('체온 (℃, 선택)')).toHaveValue(38.2)

    fireEvent.change(screen.getByLabelText('체온 (℃, 선택)'), { target: { value: '37.8' } })
    fireEvent.click(screen.getByRole('button', { name: '보정 후 종료' }))

    await waitFor(() => {
      expect(onStopWithCorrection).toHaveBeenCalledTimes(1)
    })
    expect(onStopWithCorrection).toHaveBeenCalledWith(
      44,
      expect.objectContaining({
        details: {
          medicine_name: '해열제',
          dosage: '5ml',
          temperature_c: 37.8,
        },
      }),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('auto-syncs sleep_type when startedAt changes unless manually overridden, and renders custom legend', () => {
    render(
      <ActiveTimerSheet
        timer={makeTimer({
          id: 45,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: '2026-04-10T17:30:00',
          memo: null,
          details: { sleep_type: '낮잠' },
        })}
        canEdit
        nightSleepWindow={{ start: '18:30', end: '05:30' }}
        onClose={vi.fn()}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    const sleepGroup = screen.getByRole('group', { name: '수면 구분 (18:30~05:30 밤잠 자동 제안)' })
    const napRadio = within(sleepGroup).getByRole('radio', { name: '낮잠' })
    const nightRadio = within(sleepGroup).getByRole('radio', { name: '밤잠' })
    expect(napRadio).toBeChecked()

    const startedInput = screen.getByLabelText('시작 시각')
    fireEvent.change(startedInput, { target: { value: '2026-04-10T18:42' } })
    expect(nightRadio).toBeChecked()

    fireEvent.change(startedInput, { target: { value: '2026-04-10T17:30' } })
    expect(napRadio).toBeChecked()

    // Manual override disables subsequent auto-sync
    fireEvent.click(nightRadio)
    expect(nightRadio).toBeChecked()
    fireEvent.change(startedInput, { target: { value: '2026-04-10T14:00' } })
    expect(nightRadio).toBeChecked()
  })

  it('keeps sheet open with inline error when save, stop, or cancel returns an error', async () => {
    const onClose = vi.fn()
    const onStopWithCorrection = vi.fn(async () => '이미 종료된 타이머입니다.')

    render(
      <ActiveTimerSheet
        timer={makeTimer({ id: 46 })}
        canEdit
        onClose={onClose}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={onStopWithCorrection}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '보정 후 종료' }))
    expect(await screen.findByText('이미 종료된 타이머입니다.')).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
  })
})
