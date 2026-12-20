import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EntryDraft } from '../utils/activityCatalog'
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
