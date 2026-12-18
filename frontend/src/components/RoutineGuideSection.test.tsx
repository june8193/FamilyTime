import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { RoutineRuleItem } from '../types/tracker'
import type { RoutineGuideCardModel, UpcomingRoutineRuleItem } from '../utils/routineRules'
import { RoutineGuideSection } from './RoutineGuideSection'

function makeRule(overrides: Partial<RoutineRuleItem> = {}): RoutineRuleItem {
  return {
    id: 1,
    tracker_id: 100,
    name: '저녁 수면',
    intent: 'recommended',
    rule_type: 'daily_window',
    source_activity_type_ids: [],
    target_activity_type_ids: [1],
    anchor: null,
    min_minutes: null,
    max_minutes: null,
    active_window_start: null,
    active_window_end: null,
    daily_start: '20:00',
    daily_end: '07:00',
    message: '잠잘 시간이에요',
    is_enabled: true,
    display_order: 0,
    created_by: 2,
    updated_by: 2,
    created_at: '2026-12-18T00:00:00Z',
    updated_at: '2026-12-18T00:00:00Z',
    ...overrides,
  }
}

describe('RoutineGuideSection', () => {
  it('returns null when both triggeredCards and upcomingRules are empty', () => {
    const { container } = render(<RoutineGuideSection triggeredCards={[]} upcomingRules={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('renders triggered cards via RoutineGuideCard and expandable upcoming rules from projection', async () => {
    const triggeredCards: RoutineGuideCardModel[] = [
      {
        ruleId: 10,
        badgeStatus: 'overdue',
        name: '낮잠 깨시 초과',
        timing: '2시간 10분 경과',
        referenceSubtitle: '기준: 수면 종료 (10:30)',
        referenceMuted: false,
        message: '낮잠 재울 시간이에요',
      },
    ]
    const upcomingRules: UpcomingRoutineRuleItem[] = [
      {
        rule: makeRule({ id: 20, name: '밤잠', intent: 'recommended', message: '잠잘 시간이에요' }),
        badgeStatus: 'active',
        targetLabel: '20:00 예정',
        subtitle: '매일 20:00 ~ 07:00 · 30분 남음',
      },
    ]

    const onOpenSettings = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineGuideSection
        triggeredCards={triggeredCards}
        upcomingRules={upcomingRules}
        canEdit
        onOpenSettings={onOpenSettings}
      />,
    )

    const section = screen.getByTestId('routine-guide-section')
    expect(within(section).getByTestId('routine-guide-card-10')).toHaveTextContent('낮잠 깨시 초과')

    const toggle = within(section).getByRole('button', { name: /다음 규칙/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(section).getByText('20:00 예정')).toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(section).getByText('매일 20:00 ~ 07:00 · 30분 남음')).toBeInTheDocument()
    expect(within(section).getByText('잠잘 시간이에요')).toBeInTheDocument()

    await user.click(within(section).getByRole('button', { name: '규칙 설정' }))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })
})
