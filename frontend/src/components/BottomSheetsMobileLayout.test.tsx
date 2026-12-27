import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EntryItem } from '../types/tracker'
import type { EntryDraft } from '../utils/activityCatalog'
import { ActiveTimerSheet } from './ActiveTimerSheet'
import { BenchmarkEntryFields } from './BenchmarkEntryFields'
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

const baseDraft: EntryDraft = {
  startedAt: '2026-12-18T11:00',
  endedAt: '2026-12-18T11:30',
  memo: '',
  details: {
    sleep_type: '낮잠',
    side: '좌',
    amount_ml: '160',
    menu: '소고기미음',
    amount_g: '120',
    diaper_type: '소변',
    medicine_name: '해열제',
    dosage: '5ml',
  },
}

describe('Bottom sheets & EntryFieldsSection mobile responsive layout', () => {
  it('stacks baby_food and medication 2-col grids to 1-col on mobile, constrains datetime-local inputs, and wraps breastfeeding badge', () => {
    const { rerender } = render(
      <EntryFieldsSection
        activityType={{ code: 'baby_food', field_schema: null }}
        supportsTimer
        draft={baseDraft}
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
        draft={baseDraft}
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
        draft={baseDraft}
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

    const quickSaveBtn = screen.getByRole('button', {
      name: /\+ "아주긴이유식메뉴이름테스트입니다" 저장/,
    })
    expect(quickSaveBtn).toHaveClass('max-w-full')
    expect(quickSaveBtn).not.toHaveClass('truncate')
    expect(quickSaveBtn.firstElementChild).toHaveClass('min-w-0', 'truncate')
    expect(screen.getByRole('button', { name: '+ 추가' })).toHaveClass('shrink-0', 'whitespace-nowrap')
    expect(screen.getByRole('button', { name: '편집' })).toHaveClass('shrink-0', 'whitespace-nowrap')
  })

  it('prevents vertical wrapping on EntryDetailModal and ActiveTimerSheet pinned header and bottom action buttons', () => {
    const { unmount } = render(
      <EntryDetailModal
        entry={makeEntry()}
        canEdit
        supportsTimer
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    const detailDialog = screen.getByRole('dialog', { name: '이유식 상세' })
    expect(within(detailDialog).getByRole('button', { name: '취소' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    expect(within(detailDialog).getByRole('button', { name: '저장' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    expect(within(detailDialog).getByRole('button', { name: '삭제' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    const detailFooter = within(detailDialog).getByRole('button', { name: '삭제' }).parentElement
    expect(detailFooter).toHaveClass('flex-wrap')

    unmount()

    render(
      <ActiveTimerSheet
        timer={makeEntry({ ended_at: null, activity_type_code: 'sleep', activity_type_name: '수면' })}
        canEdit
        onClose={vi.fn()}
        onSaveProgress={vi.fn(async () => null)}
        onStopWithCorrection={vi.fn(async () => null)}
        onCancelTimer={vi.fn(async () => null)}
      />,
    )

    const timerDialog = screen.getByRole('dialog', { name: '수면 타이머 보정' })
    for (const label of ['닫기', '종료', '타이머 취소', '진행 정보 저장']) {
      expect(within(timerDialog).getByRole('button', { name: label })).toHaveClass(
        'shrink-0',
        'whitespace-nowrap',
      )
    }
    const secondaryRow = within(timerDialog).getByRole('button', { name: '진행 정보 저장' }).parentElement
    expect(secondaryRow).toHaveClass('flex-wrap')
  })

  it('keeps custom workout set rows min-w-0 and flex-wrapped with non-wrapping action buttons for mobile', () => {
    render(
      <EntryFieldsSection
        activityType={{
          code: 'squat',
          template_fields: { sets: true, reps: false, memo: true },
          field_schema: null,
        }}
        supportsTimer
        draft={{
          ...baseDraft,
          details: {
            sets: [{ weightKg: '80', reps: '5' }],
          },
        }}
        onChange={vi.fn()}
        onStartedAtChange={vi.fn()}
      />,
    )

    const row = screen.getByTestId('workout-set-row-1')
    expect(row).toHaveClass('min-w-0')
    expect(row.firstElementChild).toHaveClass('flex-wrap', 'min-w-0')
    expect(screen.getByLabelText('1세트 중량 (kg)')).toHaveClass('min-w-0')
    expect(screen.getByLabelText('1세트 횟수')).toHaveClass('min-w-0')
    expect(screen.getByRole('button', { name: '1세트 복제' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
    expect(screen.getByRole('button', { name: '1세트 삭제' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
  })

  it('stacks start and end time sections in 1 column with responsive 6-button stepper classes on EntryFieldsSection and BenchmarkEntryFields', () => {
    const { unmount } = render(
      <EntryFieldsSection
        activityType={{ code: 'sleep', field_schema: null }}
        supportsTimer
        draft={baseDraft}
        onChange={vi.fn()}
        onStartedAtChange={vi.fn()}
      />,
    )

    const startGroup = screen.getByRole('group', { name: '시작 시각 상대 증감' })
    expect(startGroup).toHaveClass(
      'grid',
      'grid-cols-3',
      'sm:grid-cols-6',
      'sm:divide-x',
      'max-sm:[&>*:not(:nth-child(3n))]:border-r',
      'max-sm:[&>*:nth-child(n+4)]:border-t',
      'rounded-xl',
      'bg-[var(--ft-bg-subtle)]',
    )
    expect(startGroup).not.toHaveClass('border', 'gap-1.5', 'overflow-hidden', 'divide-x')
    for (const label of ['-1H', '-10분', '-1분', '+1분', '+10분', '+1H']) {
      const btn = within(startGroup).getByRole('button', { name: label })
      expect(btn).toHaveClass('min-w-0', 'whitespace-nowrap', 'tabular-nums', 'ft-touch-target', 'max-sm:min-h-11')
      expect(btn).not.toHaveClass('border')
    }
    const startNowBtn = screen.getByRole('button', { name: '시작 시각 지금' })
    expect(startNowBtn).toHaveClass('shrink-0', 'whitespace-nowrap', 'ft-touch-target', 'text-[var(--ft-accent-text)]')
    expect(startNowBtn).not.toHaveClass('border', 'bg-[var(--ft-bg-subtle)]')

    const startSection = startGroup.parentElement
    expect(startSection).toHaveClass('min-w-0')
    expect(startSection?.parentElement).toHaveClass('grid-cols-1')
    expect(startSection?.parentElement).not.toHaveClass('sm:grid-cols-2')

    const endLabel = screen.getByText('종료 시각 (선택)')
    const endNowBtn = screen.getByRole('button', { name: '종료 시각 지금' })
    const endClearBtn = screen.getByRole('button', { name: '종료 시각 삭제' })
    expect(endNowBtn).toHaveClass('shrink-0', 'whitespace-nowrap', 'ft-touch-target', 'text-[var(--ft-accent-text)]')
    expect(endNowBtn).not.toHaveClass('border', 'bg-[var(--ft-bg-subtle)]')
    expect(endClearBtn).toHaveClass('shrink-0', 'whitespace-nowrap')
    const endHeader = endLabel.closest('.flex-wrap')
    expect(endHeader).toContainElement(endNowBtn)
    expect(endHeader).toContainElement(endClearBtn)

    const durationGroup = screen.getByRole('group', { name: '소요 시간 조절' })
    expect(durationGroup).toHaveClass(
      'grid',
      'grid-cols-3',
      'sm:grid-cols-6',
      'sm:divide-x',
      'max-sm:[&>*:not(:nth-child(3n))]:border-r',
      'max-sm:[&>*:nth-child(n+4)]:border-t',
      'rounded-xl',
      'bg-[var(--ft-bg-subtle)]',
    )
    expect(durationGroup).not.toHaveClass('border', 'gap-1.5', 'overflow-hidden', 'divide-x')
    for (const label of ['-30', '-5', '-1', '+1', '+5', '+30']) {
      const btn = within(durationGroup).getByRole('button', { name: label })
      expect(btn).toHaveClass('min-w-0', 'whitespace-nowrap', 'tabular-nums', 'ft-touch-target', 'max-sm:min-h-11')
      expect(btn).not.toHaveClass('border')
    }

    unmount()

    render(
      <BenchmarkEntryFields
        context={{ unit: '회', previousPr: 20, todayValue: null }}
        metricValue="25"
        startedAt="2026-12-18T11:00"
        memo=""
        onMetricValueChange={vi.fn()}
        onStartedAtChange={vi.fn()}
        onMemoChange={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('측정 시각')).toHaveClass('min-w-0', 'max-w-full', 'tabular-nums')
    const measureGroup = screen.getByRole('group', { name: '측정 시각 상대 증감' })
    expect(measureGroup).toHaveClass('grid', 'grid-cols-3', 'sm:grid-cols-6')
    expect(screen.getByRole('button', { name: '측정 시각 지금' })).toHaveClass(
      'shrink-0',
      'whitespace-nowrap',
    )
  })
})
