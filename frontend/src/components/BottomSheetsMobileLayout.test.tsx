import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EntryItem } from '../types/tracker'
import { ActiveTimerSheet } from './ActiveTimerSheet'
import { EntryDetailModal } from './EntryDetailModal'
import { EntryFieldsSection } from './EntryFieldsSection'
import { FieldPresetChips } from './FieldPresetChips'

function makeEntry(overrides: Partial<EntryItem> = {}): EntryItem {
  return {
    id: 1,
    tracker_id: 100,
    activity_type_id: 1,
    activity_type_code: 'baby_food',
    activity_type_name: '이유식',
    started_at: '2026-12-18T02:00:00Z',
    ended_at: '2026-12-18T02:30:00Z',
    memo: null,
    details: { menu: '소고기미음', amount_g: 120 },
    created_by: 1,
    created_by_name: '엄마',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-18T02:00:00Z',
    updated_at: '2026-12-18T02:30:00Z',
    ...overrides,
  }
}

const baseForm = {
  startedAt: '2026-12-18T11:00',
  endedAt: '2026-12-18T11:30',
  memo: '',
  sleepType: '낮잠' as const,
  sleepManuallySet: true,
  side: '좌' as const,
  amountMl: '160',
  menu: '소고기미음',
  amountG: '120',
  diaperType: '소변' as const,
  medicineName: '해열제',
  dosage: '5ml',
  hospitalName: '',
  diagnosis: '',
  temperatureC: '',
  customDetails: {},
}

describe('Bottom sheets & EntryFieldsSection mobile responsive layout', () => {
  it('stacks baby_food and medication 2-col grids to 1-col on mobile, constrains datetime-local inputs, and wraps breastfeeding badge', () => {
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'baby_food', field_schema: null }}
        supportsTimer
        form={baseForm}
        onChange={vi.fn()}
        onStartedAtChange={vi.fn()}
      />,
    )

    const menuInput = screen.getByLabelText('메뉴 (선택)')
    expect(menuInput.parentElement?.parentElement).toHaveClass('grid-cols-1', 'sm:grid-cols-2')

    const startedAtInput = screen.getByLabelText('시작 시각')
    const endedAtInput = screen.getByLabelText('종료 시각 (선택)')
    expect(startedAtInput).toHaveClass('min-w-0', 'max-w-full')
    expect(endedAtInput).toHaveClass('min-w-0', 'max-w-full')
    expect(screen.getByRole('button', { name: '종료 시각 삭제' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )

    rerender(
      <EntryFieldsSection
        activityType={{ code: 'medication', field_schema: null }}
        supportsTimer={false}
        form={baseForm}
        onChange={vi.fn()}
        onStartedAtChange={vi.fn()}
      />,
    )
    const medInput = screen.getByLabelText('약명 (선택)')
    expect(medInput.parentElement?.parentElement).toHaveClass('grid-cols-1', 'sm:grid-cols-2')

    rerender(
      <EntryFieldsSection
        activityType={{ code: 'breastfeeding', field_schema: null }}
        supportsTimer
        form={baseForm}
        prefill={{ breastfeeding_last_side: '좌', formula_last_amount_ml: null }}
        onChange={vi.fn()}
        onStartedAtChange={vi.fn()}
      />,
    )
    const badge = screen.getByText(/직전: 좌 → 반대편\(우\) 추천/)
    expect(badge.parentElement).toHaveClass('flex-wrap')
  })

  it('truncates long inline preset quick-save chip and prevents button wrapping in FieldPresetChips', () => {
    render(
      <FieldPresetChips
        fieldKey="menu"
        mode="append"
        currentValue="아주긴이유식메뉴이름테스트입니다"
        presets={[{ id: 1, tracker_id: 100, activity_type_id: 1, field_key: 'menu', value: '미음', display_order: 0, created_by: 1, created_at: '', updated_at: '' }]}
        onApply={vi.fn()}
        onAddPreset={vi.fn(async () => ({ ok: true }))}
        onDeletePreset={vi.fn(async () => {})}
      />,
    )

    expect(screen.getByRole('button', { name: /\+ "아주긴이유식메뉴이름테스트입니다" 저장/ })).toHaveClass(
      'max-w-full',
      'truncate',
    )
    expect(screen.getByRole('button', { name: '+ 추가' })).toHaveClass('shrink-0', 'whitespace-nowrap')
    expect(screen.getByRole('button', { name: '편집' })).toHaveClass('shrink-0', 'whitespace-nowrap')
  })

  it('prevents vertical wrapping on EntryDetailModal and ActiveTimerSheet footer action buttons', () => {
    const { unmount } = render(
      <EntryDetailModal
        trackerId={100}
        entry={makeEntry()}
        canEdit
        supportsTimer
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onSoftDeleted={vi.fn(async () => {})}
      />,
    )

    const detailDialog = screen.getByRole('dialog', { name: '이유식 상세' })
    expect(within(detailDialog).getByRole('button', { name: '삭제' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    expect(within(detailDialog).getByRole('button', { name: '저장' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    const detailFooter = within(detailDialog).getByRole('button', { name: '삭제' }).parentElement
    expect(detailFooter).toHaveClass('flex-wrap')

    unmount()

    render(
      <ActiveTimerSheet
        trackerId={100}
        timer={makeEntry({ ended_at: null, activity_type_code: 'sleep', activity_type_name: '수면' })}
        canEdit
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onConflict={vi.fn()}
      />,
    )

    const timerDialog = screen.getByRole('dialog', { name: '수면 타이머 보정' })
    for (const label of ['타이머 취소', '진행 정보 저장', '보정 후 종료']) {
      expect(within(timerDialog).getByRole('button', { name: label })).toHaveClass(
        'shrink-0',
        'whitespace-nowrap',
      )
    }
    const rightGroup = within(timerDialog).getByRole('button', { name: '진행 정보 저장' }).parentElement
    expect(rightGroup).toHaveClass('flex-wrap')
  })
})
