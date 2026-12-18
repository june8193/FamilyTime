import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ColorSwatchPicker } from './ColorSwatchPicker'
import { RoutineBlockStrip } from './RoutineBlockStrip'

describe('RoutineBlockStrip micro-control touch target exemption', () => {
  it('applies min-h-0 and min-w-0 on time-proportional segment buttons', () => {
    render(
      <RoutineBlockStrip
        blocks={[
          {
            kind: 'formula',
            label: '분유',
            start_minute: 360,
            end_minute: 365,
            is_point: true,
          },
          {
            kind: 'nap_sleep',
            label: '낮잠',
            start_minute: 720,
            end_minute: 840,
            is_point: false,
          },
        ]}
      />,
    )

    const buttons = screen.getAllByRole('button')
    expect(buttons).toHaveLength(2)
    for (const btn of buttons) {
      expect(btn).toHaveClass('min-h-0', 'min-w-0')
    }
  })
})

describe('ColorSwatchPicker micro-control layout and hit area', () => {
  it('keeps reset pill label single-line and expands circular swatch hit area without distorting visual circle', () => {
    const { container } = render(
      <ColorSwatchPicker
        legend="대표 색상"
        value={null}
        onChange={vi.fn()}
        resetLabel="기본값 사용"
      />,
    )

    const resetLabel = screen.getByText('기본값 사용').closest('label')
    expect(resetLabel).not.toBeNull()
    expect(resetLabel).toHaveClass('whitespace-nowrap')

    const swatchLabels = container.querySelectorAll('label[data-activity-color]')
    expect(swatchLabels).toHaveLength(15)
    for (const label of swatchLabels) {
      expect(label).toHaveClass('h-7', 'w-7', 'relative', 'after:absolute', 'after:-inset-2')
    }
  })
})
