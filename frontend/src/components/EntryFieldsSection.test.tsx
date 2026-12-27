import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EntryDraft } from '../utils/activityCatalog'
import { BenchmarkEntryFields } from './BenchmarkEntryFields'
import { EntryFieldsSection } from './EntryFieldsSection'

function makeDraft(details: EntryDraft['details'] = {}, memo = ''): EntryDraft {
  return {
    startedAt: '2026-12-18T11:00',
    endedAt: '2026-12-18T11:30',
    memo,
    details,
  }
}

describe('EntryFieldsSection schema-driven renderer', () => {
  it('renders built-in activity fields from catalog descriptors and emits detail patches', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'formula', field_schema: null }}
        supportsTimer={false}
        draft={makeDraft({ amount_ml: '160' })}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    const amountInput = screen.getByLabelText('수유량 (ml, 선택)')
    expect(amountInput).toHaveValue(160)
    fireEvent.change(amountInput, { target: { value: '180' } })
    expect(onChange).toHaveBeenCalledWith({ details: { amount_ml: '180' } })

    rerender(
      <EntryFieldsSection
        activityType={{ code: 'breastfeeding', field_schema: null }}
        supportsTimer
        draft={makeDraft({ side: '우' })}
        prefill={{ breastfeeding_last_side: '좌', formula_last_amount_ml: null }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.getByText(/직전: 좌 → 반대편\(우\) 추천/)).toBeInTheDocument()
    const sideGroup = screen.getByRole('group', { name: /수유 방향/ })
    expect(within(sideGroup).getByRole('radio', { name: '우' })).toBeChecked()
    fireEvent.click(within(sideGroup).getByRole('radio', { name: '좌' }))
    expect(onChange).toHaveBeenCalledWith({ details: { side: '좌' } })
  })

  it('renders custom field_schema fields uniformly using the same draft details map', () => {
    const onChange = vi.fn()
    render(
      <EntryFieldsSection
        activityType={{
          code: 'custom_tummy',
          field_schema: [
            { key: 'weight', label: '체중', type: 'number', required: true, unit: 'kg' },
            { key: 'head_up', label: '고개 들기', type: 'boolean', required: false },
          ],
        }}
        supportsTimer
        draft={makeDraft({ weight: '7.4', head_up: true })}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('체중 (kg) *')).toHaveValue(7.4)
    const headUpGroup = screen.getByRole('group', { name: '고개 들기' })
    expect(within(headUpGroup).getByRole('radio', { name: '예' })).toBeChecked()
    fireEvent.click(within(headUpGroup).getByRole('radio', { name: '아니오' }))
    expect(onChange).toHaveBeenCalledWith({ details: { weight: '7.4', head_up: false } })
  })

  it('hides endedAt input and duration display when supportsTimer is false even if draft has endedAt', () => {
    render(
      <EntryFieldsSection
        activityType={{ code: 'diaper', field_schema: null }}
        supportsTimer={false}
        draft={makeDraft({ diaper_type: '소변' })}
        onChange={vi.fn()}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.queryByLabelText('종료 시각 (선택)')).not.toBeInTheDocument()
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()
  })

  it('renders custom workout_sets field and supports add, duplicate, delete, and bodyweight editing', () => {
    const customSquatType = {
      code: 'squat',
      template_fields: { sets: true, reps: false, memo: true },
      field_schema: [
        { key: 'exercise_name', label: '종목명', type: 'text' as const, required: true },
        {
          key: 'body_part',
          label: '부위',
          type: 'select' as const,
          required: false,
          options: ['가슴', '등', '하체'],
        },
      ],
    }
    const onChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={customSquatType}
        supportsTimer
        draft={makeDraft({
          exercise_name: '스쿼트',
          body_part: '하체',
          sets: [{ weightKg: '80', reps: '5' }],
        })}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('종목명 *')).toHaveValue('스쿼트')
    expect(screen.getByRole('radio', { name: '하체' })).toBeChecked()
    expect(screen.getByLabelText('1세트 중량 (kg)')).toHaveValue(80)
    expect(screen.getByLabelText('1세트 횟수')).toHaveValue(5)

    // Delete button is disabled when only 1 set exists
    expect(screen.getByRole('button', { name: '1세트 삭제' })).toBeDisabled()

    // Duplicate 1st set -> emits 2 identical sets
    fireEvent.click(screen.getByRole('button', { name: '1세트 복제' }))
    expect(onChange).toHaveBeenLastCalledWith({
      details: {
        exercise_name: '스쿼트',
        body_part: '하체',
        sets: [
          { weightKg: '80', reps: '5' },
          { weightKg: '80', reps: '5' },
        ],
      },
    })

    // Rerender with 2 sets, then add a 3rd empty set, then delete 2nd set
    rerender(
      <EntryFieldsSection
        activityType={customSquatType}
        supportsTimer
        draft={makeDraft({
          exercise_name: '스쿼트',
          body_part: '하체',
          sets: [
            { weightKg: '80', reps: '5' },
            { weightKg: '', reps: '10' },
          ],
        })}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: /세트 추가/ }))
    expect(onChange).toHaveBeenLastCalledWith({
      details: {
        exercise_name: '스쿼트',
        body_part: '하체',
        sets: [
          { weightKg: '80', reps: '5' },
          { weightKg: '', reps: '10' },
          { weightKg: '', reps: '' },
        ],
      },
    })

    fireEvent.click(screen.getByRole('button', { name: '1세트 삭제' }))
    expect(onChange).toHaveBeenLastCalledWith({
      details: {
        exercise_name: '스쿼트',
        body_part: '하체',
        sets: [{ weightKg: '', reps: '10' }],
      },
    })
  })

  it('renders custom number and text fields for workout activity types', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{
          code: 'running',
          field_schema: [
            { key: 'exercise_name', label: '종목명', type: 'text', required: false },
            { key: 'distance_km', label: '거리', type: 'number', required: false, unit: 'km' },
            { key: 'calories_kcal', label: '칼로리', type: 'number', required: false, unit: 'kcal' },
          ],
        }}
        supportsTimer
        draft={makeDraft({ exercise_name: '러닝', distance_km: '5.2', calories_kcal: '320' })}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('종목명')).toHaveValue('러닝')
    expect(screen.getByLabelText('거리 (km)')).toHaveValue(5.2)
    expect(screen.getByLabelText('칼로리 (kcal)')).toHaveValue(320)

    rerender(
      <EntryFieldsSection
        activityType={{
          code: 'foam_roller',
          field_schema: [
            { key: 'exercise_name', label: '부위/종목명', type: 'text', required: false },
          ],
        }}
        supportsTimer
        draft={makeDraft({ exercise_name: '폼롤러' })}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('부위/종목명')).toHaveValue('폼롤러')
  })
})

describe('Start time relative nudge stepper and now button', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('nudges startedAt by -60/-10/-1/+1/+10/+60 minutes relative to current value and sets floorToMinute(now) on 지금', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))

    const onStartedAtChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'formula', field_schema: null }}
        supportsTimer={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T12:00' }}
        onChange={vi.fn()}
        onStartedAtChange={onStartedAtChange}
      />,
    )

    expect(screen.getByLabelText('시작 시각')).toHaveValue('2026-12-18T12:00')
    const group = screen.getByRole('group', { name: '시작 시각 상대 증감' })
    const expectedSteps: Array<[string, string]> = [
      ['-1H', '2026-12-18T11:00'],
      ['-10분', '2026-12-18T11:50'],
      ['-1분', '2026-12-18T11:59'],
      ['+1분', '2026-12-18T12:01'],
      ['+10분', '2026-12-18T12:10'],
      ['+1H', '2026-12-18T13:00'],
    ]

    for (const [label, expected] of expectedSteps) {
      fireEvent.click(within(group).getByRole('button', { name: label }))
      expect(onStartedAtChange).toHaveBeenLastCalledWith(expected)
    }

    fireEvent.click(screen.getByRole('button', { name: '시작 시각 지금' }))
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')

    // Re-render with updated value to verify cumulative behavior across button taps
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'formula', field_schema: null }}
        supportsTimer={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T11:50' }}
        onChange={vi.fn()}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    fireEvent.click(within(group).getByRole('button', { name: '-10분' }))
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T11:40')
  })

  it('renders the same start time stepper and now button on BenchmarkEntryFields with 측정 시각 label', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))

    const onStartedAtChange = vi.fn()
    render(
      <BenchmarkEntryFields
        context={{
          unit: '회',
          previousPr: 10,
          todayValue: null,
        }}
        metricValue="12"
        startedAt="2026-12-18T14:00"
        memo=""
        onMetricValueChange={vi.fn()}
        onStartedAtChange={onStartedAtChange}
        onMemoChange={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('측정 시각')).toHaveValue('2026-12-18T14:00')
    const group = screen.getByRole('group', { name: '측정 시각 상대 증감' })
    fireEvent.click(within(group).getByRole('button', { name: '-10분' }))
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T13:50')

    fireEvent.click(screen.getByRole('button', { name: '측정 시각 지금' }))
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
  })

  it('clamps + nudge clicks to floorToMinute(now) with status notice, disables + buttons at or after now, and allows native direct future input', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))

    const onStartedAtChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'formula', field_schema: null }}
        supportsTimer={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:25' }}
        onChange={vi.fn()}
        onStartedAtChange={onStartedAtChange}
      />,
    )

    const group = screen.getByRole('group', { name: '시작 시각 상대 증감' })
    const plus10 = within(group).getByRole('button', { name: '+10분' })
    expect(plus10).toBeEnabled()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Clicking +10분 from 15:25 at 15:30:45 clamps to 15:30 and shows role="status" notice
    fireEvent.click(plus10)
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')

    // Once value equals current minute (15:30), all + buttons are disabled while - buttons remain enabled
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'formula', field_schema: null }}
        supportsTimer={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:30' }}
        onChange={vi.fn()}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    for (const label of ['+1분', '+10분', '+1H']) {
      expect(within(group).getByRole('button', { name: label })).toBeDisabled()
    }
    for (const label of ['-1H', '-10분', '-1분']) {
      expect(within(group).getByRole('button', { name: label })).toBeEnabled()
    }

    // Native direct future input is still allowed unrestricted and clears the notice
    const startedInput = screen.getByLabelText('시작 시각')
    fireEvent.change(startedInput, { target: { value: '2026-12-18T17:00' } })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T17:00')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Value in future keeps + buttons disabled, while -10분 moves relative to future value
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'formula', field_schema: null }}
        supportsTimer={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T17:00' }}
        onChange={vi.fn()}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    expect(within(group).getByRole('button', { name: '+1분' })).toBeDisabled()
    fireEvent.click(within(group).getByRole('button', { name: '-10분' }))
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T16:50')

    // Re-enable + buttons once value drops below current minute after clock advances
    vi.setSystemTime(new Date('2026-12-18T15:35:00'))
    act(() => {
      vi.advanceTimersByTime(15_000)
    })
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'formula', field_schema: null }}
        supportsTimer={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:34' }}
        onChange={vi.fn()}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    expect(within(group).getByRole('button', { name: '+1분' })).toBeEnabled()
  })

  it('clamps + clicks on BenchmarkEntryFields and hides all controls when readOnly is true', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:30:00'))

    const { unmount } = render(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        readOnly
        draft={{ ...makeDraft(), startedAt: '2026-12-18T14:00' }}
        onChange={vi.fn()}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: '시작 시각 지금' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '시작 시각 상대 증감' })).not.toBeInTheDocument()
    unmount()

    const onStartedAtChange = vi.fn()
    render(
      <BenchmarkEntryFields
        context={{ unit: 'kg', previousPr: 100, todayValue: null }}
        metricValue="105"
        startedAt="2026-12-18T15:25"
        memo=""
        onMetricValueChange={vi.fn()}
        onStartedAtChange={onStartedAtChange}
        onMemoChange={vi.fn()}
      />,
    )

    const group = screen.getByRole('group', { name: '측정 시각 상대 증감' })
    fireEvent.click(within(group).getByRole('button', { name: '+1H' }))
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')
  })
})

describe('Timer end time now button and duration stepper', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders end time 지금 and 소요 시간 조절 only when supportsTimer is true, coexists with 삭제 per allowClearEndedAt, and hides all controls when readOnly', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))

    const onChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'diaper', field_schema: null }}
        supportsTimer={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T14:00', endedAt: '2026-12-18T14:30' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.queryByRole('button', { name: '종료 시각 지금' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '소요 시간 조절' })).not.toBeInTheDocument()

    // supportsTimer=true with allowClearEndedAt=true shows both 지금 and 삭제
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        allowClearEndedAt
        draft={{ ...makeDraft(), startedAt: '2026-12-18T14:00', endedAt: '2026-12-18T14:30' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    expect(screen.getByRole('button', { name: '종료 시각 지금' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '종료 시각 삭제' })).toBeInTheDocument()
    const durationGroup = screen.getByRole('group', { name: '소요 시간 조절' })
    for (const label of ['-30', '-5', '-1', '+1', '+5', '+30']) {
      expect(within(durationGroup).getByRole('button', { name: label })).toBeInTheDocument()
    }
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30분')

    // Clicking 지금 sets endedAt = max(startedAt, floorToMinute(now))
    fireEvent.click(screen.getByRole('button', { name: '종료 시각 지금' }))
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '2026-12-18T15:30' })

    // allowClearEndedAt=false hides 삭제 while keeping 지금
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        allowClearEndedAt={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T14:00', endedAt: '2026-12-18T14:30' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    expect(screen.getByRole('button', { name: '종료 시각 지금' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()

    // When startedAt is in the future, 지금 clamps to startedAt and shows status notice
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        allowClearEndedAt={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T17:00', endedAt: '' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '종료 시각 지금' }))
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '2026-12-18T17:00' })
    expect(screen.getByRole('status')).toHaveTextContent('시작 시각')

    // readOnly hides 지금, 삭제, and 소요 시간 조절 while keeping entry-duration-display
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        readOnly
        draft={{ ...makeDraft(), startedAt: '2026-12-18T14:00', endedAt: '2026-12-18T14:30' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: '종료 시각 지금' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '종료 시각 삭제' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '소요 시간 조절' })).not.toBeInTheDocument()
    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30분')
  })

  it('auto-fills empty endedAt from startedAt + delta, clamps + to floorToMinute(now), disables + when effective end >= now, and floors - at 0 minutes', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))

    const onChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:20', endedAt: '' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    const group = screen.getByRole('group', { name: '소요 시간 조절' })
    // Empty endedAt disables all - buttons while + buttons stay enabled
    for (const label of ['-30', '-5', '-1']) {
      expect(within(group).getByRole('button', { name: label })).toBeDisabled()
    }
    for (const label of ['+1', '+5', '+30']) {
      expect(within(group).getByRole('button', { name: label })).toBeEnabled()
    }

    // Auto-fill from empty endedAt: 15:20 + 5 = 15:25
    fireEvent.click(within(group).getByRole('button', { name: '+5' }))
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '2026-12-18T15:25' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Auto-fill +30 from 15:20 clamps to current minute 15:30 with role="status" notice
    fireEvent.click(within(group).getByRole('button', { name: '+30' }))
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '2026-12-18T15:30' })
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')

    // When endedAt reaches current minute 15:30, + buttons disable while - buttons enable
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:20', endedAt: '2026-12-18T15:30' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    for (const label of ['+1', '+5', '+30']) {
      expect(within(group).getByRole('button', { name: label })).toBeDisabled()
    }
    for (const label of ['-30', '-5', '-1']) {
      expect(within(group).getByRole('button', { name: label })).toBeEnabled()
    }

    // Advance time so + buttons re-enable on tick
    vi.setSystemTime(new Date('2026-12-18T15:32:00'))
    act(() => {
      vi.advanceTimersByTime(15_000)
    })
    expect(within(group).getByRole('button', { name: '+1' })).toBeEnabled()

    // Reset clock and test 0-minute lower bound floor on -30 from 10m duration
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:20', endedAt: '2026-12-18T15:23' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    fireEvent.click(within(group).getByRole('button', { name: '-30' }))
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '2026-12-18T15:20' })
    expect(screen.getByRole('status')).toHaveTextContent('0분')

    // At 0 minutes (endedAt === startedAt), - buttons are disabled and duration display is hidden
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:20', endedAt: '2026-12-18T15:20' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    for (const label of ['-30', '-5', '-1']) {
      expect(within(group).getByRole('button', { name: label })).toBeDisabled()
    }
    expect(screen.queryByTestId('entry-duration-display')).not.toBeInTheDocument()

    // Changing startedAt externally clears stale status message
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:15', endedAt: '2026-12-18T15:20' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Stepping from a manually entered future endedAt disables + and nudges - relative to future value
    const endInput = screen.getByLabelText('종료 시각 (선택)')
    fireEvent.change(endInput, { target: { value: '2026-12-18T17:00' } })
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:15', endedAt: '2026-12-18T17:00' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    expect(within(group).getByRole('button', { name: '+1' })).toBeDisabled()
    fireEvent.click(within(group).getByRole('button', { name: '-5' }))
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '2026-12-18T16:55' })

    // When endedAt is empty and startedAt is already at/after now, + buttons are disabled
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:30', endedAt: '' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    for (const label of ['+1', '+5', '+30', '-30', '-5', '-1']) {
      expect(within(group).getByRole('button', { name: label })).toBeDisabled()
    }
  })

  it('supports all 6 duration nudge steps and clears status notice on manual input or clear click', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T18:00:00'))

    const onChange = vi.fn()
    render(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T12:00', endedAt: '2026-12-18T14:00' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    const group = screen.getByRole('group', { name: '소요 시간 조절' })
    const expected: Array<[string, string]> = [
      ['-30', '2026-12-18T13:30'],
      ['-5', '2026-12-18T13:55'],
      ['-1', '2026-12-18T13:59'],
      ['+1', '2026-12-18T14:01'],
      ['+5', '2026-12-18T14:05'],
      ['+30', '2026-12-18T14:30'],
    ]
    for (const [label, expectedValue] of expected) {
      fireEvent.click(within(group).getByRole('button', { name: label }))
      expect(onChange).toHaveBeenLastCalledWith({ endedAt: expectedValue })
    }

    // Trigger status notice via future clamp, then clear via 종료 시각 삭제
    vi.setSystemTime(new Date('2026-12-18T14:10:00'))
    fireEvent.click(within(group).getByRole('button', { name: '+30' }))
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')

    fireEvent.click(screen.getByRole('button', { name: '종료 시각 삭제' }))
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '' })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    // Trigger status notice again, then clear via manual input change
    fireEvent.click(within(group).getByRole('button', { name: '+30' }))
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')
    fireEvent.change(screen.getByLabelText('종료 시각 (선택)'), { target: { value: '2026-12-18T14:05' } })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('rebases a manually inverted endedAt (< startedAt) onto startedAt when nudging + and disables + if startedAt >= now', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T16:00:00'))

    const onChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T14:00', endedAt: '2026-12-18T13:50' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )

    const group = screen.getByRole('group', { name: '소요 시간 조절' })
    // - buttons are disabled because endedAt < startedAt
    for (const label of ['-30', '-5', '-1']) {
      expect(within(group).getByRole('button', { name: label })).toBeDisabled()
    }
    // +5 rebases from startedAt (14:00 + 5 = 14:05) and shows status notice
    fireEvent.click(within(group).getByRole('button', { name: '+5' }))
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '2026-12-18T14:05' })
    expect(screen.getByRole('status')).toHaveTextContent('시작 시각')

    // When startedAt >= now while endedAt is inverted (< startedAt), + buttons are disabled
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T16:00', endedAt: '2026-12-18T15:50' }}
        onChange={onChange}
        onStartedAtChange={vi.fn()}
      />,
    )
    for (const label of ['+1', '+5', '+30', '-30', '-5', '-1']) {
      expect(within(group).getByRole('button', { name: label })).toBeDisabled()
    }
  })

  it('links aria-describedby to active status feedback, falls back from combined reversal+clamp message when endedAt changes independently, and unlinks feedback when supportsTimer turns off or readOnly turns on', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))

    const onChange = vi.fn()
    const onStartedAtChange = vi.fn()
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:25', endedAt: '2026-12-18T15:27' }}
        onChange={onChange}
        onStartedAtChange={onStartedAtChange}
      />,
    )

    const startInput = screen.getByLabelText('시작 시각')
    const endInput = screen.getByLabelText('종료 시각 (선택)')
    expect(startInput).not.toHaveAttribute('aria-describedby')
    expect(endInput).not.toHaveAttribute('aria-describedby')

    // +10분 from 15:25 at 15:30 clamps startedAt -> 15:30 and pushes endedAt 15:27 -> 15:30
    fireEvent.click(within(screen.getByRole('group', { name: '시작 시각 상대 증감' })).getByRole('button', { name: '+10분' }))
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(onChange).toHaveBeenLastCalledWith({ endedAt: '2026-12-18T15:30' })

    const startStatus = screen.getByRole('status')
    expect(startStatus).toHaveTextContent('현재 시각')
    expect(startStatus).toHaveTextContent('종료 시각')
    expect(startInput).toHaveAttribute('aria-describedby', startStatus.id)

    // Rerender with the linked adjusted pair -> keeps combined status
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:30', endedAt: '2026-12-18T15:30' }}
        onChange={onChange}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')
    expect(screen.getByRole('status')).toHaveTextContent('종료 시각')

    // Changing readOnly to true hides status and removes aria-describedby
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        readOnly
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:30', endedAt: '2026-12-18T15:30' }}
        onChange={onChange}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(startInput).not.toHaveAttribute('aria-describedby')

    // Disabling supportsTimer while readOnly=false unlinks the reversal part and keeps only clamp message
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer={false}
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:30', endedAt: '2026-12-18T15:30' }}
        onChange={onChange}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')
    expect(screen.getByRole('status')).not.toHaveTextContent('종료 시각')

    // Re-enable timer, trigger combined message again, then change endedAt independently -> falls back to clamp message
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:25', endedAt: '2026-12-18T15:27' }}
        onChange={onChange}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    fireEvent.click(within(screen.getByRole('group', { name: '시작 시각 상대 증감' })).getByRole('button', { name: '+10분' }))
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T15:30', endedAt: '2026-12-18T15:35' }}
        onChange={onChange}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    expect(screen.getByRole('status')).toHaveTextContent('현재 시각')
    expect(screen.getByRole('status')).not.toHaveTextContent('종료 시각')

    // End time status links aria-describedby on end input
    fireEvent.click(screen.getByRole('button', { name: '종료 시각 지금' }))
    const updatedEndInput = screen.getByLabelText('종료 시각 (선택)')
    // Note: startedAt is 15:30 and now is 15:30 so no clamp; push startedAt to future to trigger end status
    rerender(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={{ ...makeDraft(), startedAt: '2026-12-18T17:00', endedAt: '' }}
        onChange={onChange}
        onStartedAtChange={onStartedAtChange}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: '종료 시각 지금' }))
    const endStatus = screen.getAllByRole('status').find((el) => el.textContent?.includes('시작 시각'))
    expect(endStatus).toBeDefined()
    expect(updatedEndInput).toHaveAttribute('aria-describedby', endStatus!.id)
  })
})
