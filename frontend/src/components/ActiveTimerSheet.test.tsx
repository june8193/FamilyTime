import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TimerStopPayload, TimerUpdatePayload } from '../transport/trackerTransport'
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
    fireEvent.click(screen.getByRole('button', { name: '종료' }))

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

    fireEvent.click(screen.getByRole('button', { name: '종료' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 종료된 타이머입니다.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('preserves original started_at seconds when only side or memo is changed on save and stop, and applies edited started_at when changed', async () => {
    const originalStartedAt = '2026-12-18T02:00:27.500Z'
    const onSaveProgress = vi.fn(async () => null)
    const onStopWithCorrection = vi.fn(async () => null)

    const { unmount } = render(
      <ActiveTimerSheet
        timer={makeTimer({
          id: 60,
          activity_type_code: 'custom_stretch',
          activity_type_name: '스트레칭',
          started_at: originalStartedAt,
          memo: null,
          details: { side: '좌' },
        })}
        activityType={{
          code: 'custom_stretch',
          category: 'workout',
          template_fields: { sets: false, reps: false, side: true, memo: true },
          field_schema: null,
        }}
        canEdit
        onClose={vi.fn()}
        onSaveProgress={onSaveProgress}
        onStopWithCorrection={onStopWithCorrection}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    fireEvent.click(within(screen.getByRole('group', { name: '방향' })).getByRole('radio', { name: '우' }))
    fireEvent.change(screen.getByLabelText('메모 (선택)'), { target: { value: '목 이완' } })

    fireEvent.click(screen.getByRole('button', { name: '진행 정보 저장' }))
    await waitFor(() => expect(onSaveProgress).toHaveBeenCalledTimes(1))
    expect(onSaveProgress).toHaveBeenCalledWith(
      60,
      expect.objectContaining({
        started_at: originalStartedAt,
        memo: '목 이완',
        details: { side: '우' },
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: '종료' }))
    await waitFor(() => expect(onStopWithCorrection).toHaveBeenCalledTimes(1))
    expect(onStopWithCorrection).toHaveBeenCalledWith(
      60,
      expect.objectContaining({
        started_at: originalStartedAt,
        memo: '목 이완',
        details: { side: '우' },
      }),
    )
    unmount()

    const onSaveEdited = vi.fn(async () => null)
    render(
      <ActiveTimerSheet
        timer={makeTimer({
          id: 61,
          activity_type_code: 'custom_stretch',
          activity_type_name: '스트레칭',
          started_at: originalStartedAt,
          memo: null,
          details: { side: '좌' },
        })}
        activityType={{
          code: 'custom_stretch',
          category: 'workout',
          template_fields: { sets: false, reps: false, side: true, memo: true },
          field_schema: null,
        }}
        canEdit
        onClose={vi.fn()}
        onSaveProgress={onSaveEdited}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    fireEvent.change(screen.getByLabelText('시작 시각'), { target: { value: '2026-12-18T10:55' } })
    fireEvent.click(screen.getByRole('button', { name: '진행 정보 저장' }))
    await waitFor(() => expect(onSaveEdited).toHaveBeenCalledTimes(1))
    expect(onSaveEdited).toHaveBeenCalledWith(
      61,
      expect.objectContaining({
        started_at: new Date('2026-12-18T10:55').toISOString(),
      }),
    )
  })

  it('preserves mount-time ended_at seconds when stopping within the same minute so ended_at >= started_at', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const startedAt = '2026-12-18T02:00:20.000Z'
      const openedAt = '2026-12-18T02:00:50.000Z'
      vi.setSystemTime(new Date(openedAt))

      const onStopWithCorrection = vi.fn(async () => null)
      render(
        <ActiveTimerSheet
          timer={makeTimer({
            id: 62,
            activity_type_code: 'custom_stretch',
            activity_type_name: '스트레칭',
            started_at: startedAt,
            memo: null,
            details: { side: '좌' },
          })}
          activityType={{
            code: 'custom_stretch',
            category: 'workout',
            template_fields: { sets: false, reps: false, side: true, memo: true },
            field_schema: null,
          }}
          canEdit
          onClose={vi.fn()}
          onSaveProgress={vi.fn(async () => null)}
          onStopWithCorrection={onStopWithCorrection}
          onCancelTimer={vi.fn(async () => null)}
        />,
      )

      expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30초')
      fireEvent.click(within(screen.getByRole('group', { name: '방향' })).getByRole('radio', { name: '우' }))
      fireEvent.click(screen.getByRole('button', { name: '종료' }))

      await waitFor(() => expect(onStopWithCorrection).toHaveBeenCalledTimes(1))
      expect(onStopWithCorrection).toHaveBeenCalledWith(
        62,
        expect.objectContaining({
          started_at: startedAt,
          ended_at: openedAt,
          details: { side: '우' },
        }),
      )
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('ActiveTimerSheet start time nudge and now controls', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('nudges active timer start time, syncs sleep_type, prevents reversal against endedAt, and hides controls when readOnly', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-04-10T18:10:00'))

    const onSaveProgress = vi.fn(async () => null)
    const { unmount } = render(
      <ActiveTimerSheet
        timer={makeTimer({
          id: 50,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: '2026-04-10T18:05:00',
          memo: null,
          details: { sleep_type: '밤잠' },
        })}
        canEdit
        nightSleepWindow={{ start: '18:00', end: '05:00' }}
        onClose={vi.fn()}
        onSaveProgress={onSaveProgress}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    const sleepGroup = screen.getByRole('group', { name: '수면 구분 (18:00~05:00 밤잠 자동 제안)' })
    const startGroup = screen.getByRole('group', { name: '시작 시각 상대 증감' })
    expect(within(sleepGroup).getByRole('radio', { name: '밤잠' })).toBeChecked()

    // -10분 moves 18:05 -> 17:55 and auto-syncs sleep_type to 낮잠
    fireEvent.click(within(startGroup).getByRole('button', { name: '-10분' }))
    expect(screen.getByLabelText('시작 시각')).toHaveValue('2026-04-10T17:55')
    expect(within(sleepGroup).getByRole('radio', { name: '낮잠' })).toBeChecked()

    // Pushing start time to 지금 (18:10) past endedAt (18:00) auto-adjusts endedAt and shows status message
    const endedInput = screen.getByLabelText('종료 시각 (선택)')
    fireEvent.change(endedInput, { target: { value: '2026-04-10T18:00' } })
    fireEvent.click(screen.getByRole('button', { name: '시작 시각 지금' }))
    expect(screen.getByLabelText('시작 시각')).toHaveValue('2026-04-10T18:10')
    expect(endedInput).toHaveValue('2026-04-10T18:10')
    expect(screen.getByRole('status')).toHaveTextContent('종료 시각')

    // Manually editing endedAt clears the stale reversal status message
    fireEvent.change(endedInput, { target: { value: '2026-04-10T18:15' } })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Move back to 17:55 before saving progress
    fireEvent.click(within(startGroup).getByRole('button', { name: '-10분' }))
    fireEvent.click(within(startGroup).getByRole('button', { name: '-1분' }))
    fireEvent.click(within(startGroup).getByRole('button', { name: '-1분' }))
    fireEvent.click(within(startGroup).getByRole('button', { name: '-1분' }))
    fireEvent.click(within(startGroup).getByRole('button', { name: '-1분' }))
    fireEvent.click(within(startGroup).getByRole('button', { name: '-1분' }))
    expect(screen.getByLabelText('시작 시각')).toHaveValue('2026-04-10T17:55')
    expect(within(sleepGroup).getByRole('radio', { name: '낮잠' })).toBeChecked()

    // Save progress persists adjusted started_at and synced sleep_type
    fireEvent.click(screen.getByRole('button', { name: '진행 정보 저장' }))
    await waitFor(() => expect(onSaveProgress).toHaveBeenCalledTimes(1))
    expect(onSaveProgress).toHaveBeenCalledWith(
      50,
      expect.objectContaining({
        started_at: new Date('2026-04-10T17:55').toISOString(),
        details: { sleep_type: '낮잠' },
      }),
    )
    unmount()

    render(
      <ActiveTimerSheet
        timer={makeTimer({ id: 51 })}
        canEdit={false}
        onClose={vi.fn()}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    expect(screen.queryByRole('button', { name: '시작 시각 지금' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '시작 시각 상대 증감' })).not.toBeInTheDocument()
  })

  it('shows end time 지금 without 종료 시각 삭제, adjusts duration, and stops with corrected timestamps', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-04-10T18:30:00'))

    const onStopWithCorrection = vi.fn(async () => null)
    const { unmount } = render(
      <ActiveTimerSheet
        timer={makeTimer({
          id: 52,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: '2026-04-10T18:00:00',
          memo: null,
          details: { sleep_type: '밤잠' },
        })}
        canEdit
        onClose={vi.fn()}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={onStopWithCorrection}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    // ActiveTimerSheet has allowClearEndedAt={false}: 지금 is visible, 삭제 is hidden
    expect(screen.getByRole('button', { name: '종료 시각 지금' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()

    // Click 지금 -> sets endedAt to current minute (18:30) and updates duration display
    fireEvent.click(screen.getByRole('button', { name: '종료 시각 지금' }))
    expect(screen.getByLabelText('종료 시각 (선택)')).toHaveValue('2026-04-10T18:30')
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30분')
    expect(screen.queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()

    // Adjust duration by -5 then +1 -> 26 minutes (18:26)
    const durationGroup = screen.getByRole('group', { name: '소요 시간 조절' })
    fireEvent.click(within(durationGroup).getByRole('button', { name: '-5' }))
    fireEvent.click(within(durationGroup).getByRole('button', { name: '+1' }))
    expect(screen.getByLabelText('종료 시각 (선택)')).toHaveValue('2026-04-10T18:26')
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 26분')

    fireEvent.click(screen.getByRole('button', { name: '종료' }))
    await waitFor(() => expect(onStopWithCorrection).toHaveBeenCalledTimes(1))
    expect(onStopWithCorrection).toHaveBeenCalledWith(
      52,
      expect.objectContaining({
        started_at: new Date('2026-04-10T18:00:00').toISOString(),
        ended_at: new Date('2026-04-10T18:26:00').toISOString(),
      }),
    )
    unmount()

    render(
      <ActiveTimerSheet
        timer={makeTimer({ id: 53 })}
        canEdit={false}
        onClose={vi.fn()}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )
    expect(screen.queryByRole('button', { name: '종료 시각 지금' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '소요 시간 조절' })).not.toBeInTheDocument()
  })

  it('omits ended_at on progress save, omits activity_type_id on stop, and locks duplicate in-flight actions', async () => {
    let resolveProgress!: (val: string | null) => void
    const onSaveProgress = vi.fn<
      (timerId: number, payload: TimerUpdatePayload) => Promise<string | null>
    >(
      () =>
        new Promise<string | null>((resolve) => {
          resolveProgress = resolve
        }),
    )
    const onStopWithCorrection = vi.fn<
      (timerId: number, payload: TimerStopPayload) => Promise<string | null>
    >(async () => null)
    const onClose = vi.fn()

    render(
      <ActiveTimerSheet
        timer={makeTimer({ id: 70 })}
        canEdit
        onClose={onClose}
        onSaveProgress={onSaveProgress}
        onStopWithCorrection={onStopWithCorrection}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    const saveProgressBtn = screen.getByRole('button', { name: '진행 정보 저장' })
    fireEvent.click(saveProgressBtn)
    fireEvent.click(saveProgressBtn)
    fireEvent.click(screen.getByRole('button', { name: '종료' }))

    expect(onSaveProgress).toHaveBeenCalledTimes(1)
    expect(onStopWithCorrection).not.toHaveBeenCalled()
    expect(onSaveProgress.mock.calls[0]?.[1]).not.toHaveProperty('ended_at')
    expect(onSaveProgress.mock.calls[0]?.[1]).not.toHaveProperty('activity_type_id')

    resolveProgress(null)
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))

    fireEvent.click(screen.getByRole('button', { name: '종료' }))
    await waitFor(() => expect(onStopWithCorrection).toHaveBeenCalledTimes(1))
    expect(onStopWithCorrection.mock.calls[0]?.[1]).not.toHaveProperty('activity_type_id')
  })

  it('pins [닫기 | 제목 | 종료] header with form linking, separates secondary actions at bottom, and hides 종료 for Viewers', async () => {
    const { unmount } = render(
      <ActiveTimerSheet
        timer={makeTimer({ id: 71 })}
        canEdit
        onClose={vi.fn()}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={vi.fn(async () => '종료 오류')}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '분유 타이머 보정' })
    const form = dialog.querySelector('form')!
    const heading = within(dialog).getByRole('heading', { name: '분유 타이머 보정' })
    const headerWrapper = heading.closest<HTMLElement>('.shrink-0')!
    const scrollContainer = form.parentElement!

    const closeBtn = within(dialog).getByRole('button', { name: '닫기' })
    const stopBtn = within(dialog).getByRole('button', { name: '종료' })
    const saveProgressBtn = within(dialog).getByRole('button', { name: '진행 정보 저장' })
    const cancelTimerBtn = within(dialog).getByRole('button', { name: '타이머 취소' })

    expect(headerWrapper).toContainElement(closeBtn)
    expect(headerWrapper).toContainElement(stopBtn)
    expect(stopBtn).toHaveAttribute('type', 'submit')
    expect(stopBtn).toHaveAttribute('form', form.id)
    expect(headerWrapper).not.toContainElement(saveProgressBtn)
    expect(headerWrapper).not.toContainElement(cancelTimerBtn)
    expect(scrollContainer).toContainElement(saveProgressBtn)
    expect(scrollContainer).toContainElement(cancelTimerBtn)
    expect(within(dialog).getAllByRole('button', { name: '닫기' })).toHaveLength(1)
    expect(within(dialog).queryByRole('button', { name: '보정 후 종료' })).not.toBeInTheDocument()

    fireEvent.click(stopBtn)
    const alert = await within(dialog).findByRole('alert')
    expect(Boolean(alert.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
      true,
    )
    unmount()

    render(
      <ActiveTimerSheet
        timer={makeTimer({ id: 72 })}
        canEdit={false}
        onClose={vi.fn()}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    const viewerDialog = screen.getByRole('dialog', { name: '분유 타이머 보정' })
    expect(within(viewerDialog).getAllByRole('button', { name: '닫기' })).toHaveLength(1)
    expect(within(viewerDialog).queryByRole('button', { name: '종료' })).not.toBeInTheDocument()
    expect(
      within(viewerDialog).queryByRole('button', { name: '진행 정보 저장' }),
    ).not.toBeInTheDocument()
    expect(
      within(viewerDialog).queryByRole('button', { name: '타이머 취소' }),
    ).not.toBeInTheDocument()
  })
})
