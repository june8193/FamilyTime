import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { RoutineGuideCardModel } from '../utils/routineRules'
import { RoutineGuideCard } from './RoutineGuideCard'

describe('RoutineGuideCard', () => {
  it('renders badge, name, timing, referenceSubtitle, and message for a triggered rule card', () => {
    const card: RoutineGuideCardModel = {
      ruleId: 7,
      badgeStatus: 'active',
      name: '권장 식사',
      timing: '3시간 10분 경과',
      referenceSubtitle: '기준: 분유 (09:00)',
      referenceMuted: false,
      message: '수유할 시간이에요',
    }

    render(<RoutineGuideCard card={card} />)

    const cardEl = screen.getByTestId('routine-guide-card-7')
    expect(cardEl).toHaveTextContent('권장')
    expect(cardEl).toHaveTextContent('권장 식사')
    expect(cardEl).toHaveTextContent('3시간 10분 경과')
    expect(cardEl).toHaveTextContent('기준: 분유 (09:00)')
    expect(cardEl).toHaveTextContent('수유할 시간이에요')
    expect(cardEl).toHaveClass('border-l-[3px]')
    expect(cardEl).not.toHaveClass('border', 'shadow-2xs')
    const badge = screen.getByText('권장')
    expect(badge).toHaveClass('rounded-md')
    expect(badge).not.toHaveClass('rounded-full', 'border')
    expect(screen.getByText('기준: 분유 (09:00)')).toHaveClass('text-[var(--ft-text-secondary)]')
  })

  it('supports muted reference subtitle, custom testId, and omitted optional fields', () => {
    const card: RoutineGuideCardModel = {
      ruleId: null,
      badgeStatus: 'restricted',
      name: '야간 간식 제한',
      timing: null,
      referenceSubtitle: '기준 활동을 선택하면 기준 시각이 표시됩니다',
      referenceMuted: true,
      message: null,
    }

    render(<RoutineGuideCard card={card} testId="routine-rule-preview" />)

    const cardEl = screen.getByTestId('routine-rule-preview')
    expect(cardEl).toHaveTextContent('제한')
    expect(cardEl).toHaveTextContent('야간 간식 제한')
    expect(screen.getByText('기준 활동을 선택하면 기준 시각이 표시됩니다')).toHaveClass(
      'text-[var(--ft-text-muted)]',
    )
  })
})
