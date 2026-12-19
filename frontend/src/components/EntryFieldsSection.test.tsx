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
})
