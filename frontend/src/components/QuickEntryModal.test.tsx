import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem } from '../types/tracker'
import { QuickEntryModal } from './QuickEntryModal'

const FORMULA_ACTIVITY: ActivityTypeItem = {
  id: 3,
  tracker_id: null,
  category: 'babycare',
  code: 'formula',
  name: '분유',
  source_type: 'built-in',
  supports_timer: false,
  is_active: true,
  display_order: 3,
  field_schema: null,
}

describe('QuickEntryModal accessibility', () => {
  it('exposes dynamic submit errors with role="alert"', async () => {
    const onCreateEntry = vi.fn(async () => '기록 저장에 실패했습니다.')
    const onClose = vi.fn()

    render(
      <QuickEntryModal
        activityType={FORMULA_ACTIVITY}
        onClose={onClose}
        onCreateEntry={onCreateEntry}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '기록 저장' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('기록 저장에 실패했습니다.')
    expect(onClose).not.toHaveBeenCalled()
  })
})
