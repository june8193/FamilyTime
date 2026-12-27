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
    const onQuickAddTemporaryGuide = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineGuideSection
        triggeredCards={triggeredCards}
        upcomingRules={upcomingRules}
        canEdit
        onQuickAddTemporaryGuide={onQuickAddTemporaryGuide}
        onOpenSettings={onOpenSettings}
      />,
    )

    const section = screen.getByTestId('routine-guide-section')
    expect(within(section).getByTestId('routine-guide-card-10')).toHaveTextContent('낮잠 깨시 초과')

    const headerLabel = within(section).getByText('일과 가이드')
    expect(headerLabel).not.toHaveClass('uppercase', 'tracking-wider')

    const quickAddBtn = within(section).getByRole('button', { name: '+ 임시 가이드' })
    expect(quickAddBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(quickAddBtn).not.toHaveClass('border')

    const settingsBtn = within(section).getByRole('button', { name: '규칙 설정' })
    expect(settingsBtn).toHaveClass('ft-touch-target', 'rounded-lg')
    expect(settingsBtn).not.toHaveClass('border')

    const toggle = within(section).getByRole('button', { name: /다음 규칙/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle.parentElement).not.toHaveClass('border', 'shadow-2xs')
    expect(within(section).getByText('20:00 예정')).toBeInTheDocument()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(within(section).getByText('매일 20:00 ~ 07:00 · 30분 남음')).toBeInTheDocument()
    expect(within(section).getByText('잠잘 시간이에요')).toBeInTheDocument()

    await user.click(quickAddBtn)
    expect(onQuickAddTemporaryGuide).toHaveBeenCalledTimes(1)

    await user.click(settingsBtn)
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('renders standby daily_goal activation chips and card 오늘 해제 action only when canEdit is true', async () => {
    const standbyRule = makeRule({
      id: 30,
      name: '푸시업 GTG',
      rule_type: 'daily_goal',
      source_activity_type_ids: [1],
      target_activity_type_ids: [],
      target_count: 6,
      target_unit: 'sets',
      activated_date: null,
    })
    const activeCard: RoutineGuideCardModel = {
      ruleId: 31,
      badgeStatus: 'active',
      name: '풀업 훈련',
      timing: '2 / 5세트 · 3세트 남음',
      referenceSubtitle: '기준: 근력 운동 (풀업) · 하루 5세트 목표',
      referenceMuted: false,
      message: null,
    }
    const onActivateDailyGoal = vi.fn(async () => {})
    const onDeactivateDailyGoal = vi.fn(async () => {})
    const user = userEvent.setup()

    const { rerender } = render(
      <RoutineGuideSection
        triggeredCards={[activeCard]}
        upcomingRules={[]}
        standbyDailyGoals={[standbyRule]}
        deactivatableRuleIds={new Set([31])}
        canEdit
        onActivateDailyGoal={onActivateDailyGoal}
        onDeactivateDailyGoal={onDeactivateDailyGoal}
      />,
    )

    const activateChip = screen.getByRole('button', { name: '+ 푸시업 GTG' })
    expect(activateChip).toHaveClass('ft-touch-target', 'h-[30px]', 'rounded-lg')
    expect(activateChip).not.toHaveClass('rounded-full', 'border')
    await user.click(activateChip)
    expect(onActivateDailyGoal).toHaveBeenCalledWith(30)

    const deactivateBtn = screen.getByRole('button', { name: '오늘 해제' })
    await user.click(deactivateBtn)
    expect(onDeactivateDailyGoal).toHaveBeenCalledWith(31)

    // Viewer mode (canEdit=false) hides chips and 오늘 해제 button
    rerender(
      <RoutineGuideSection
        triggeredCards={[activeCard]}
        upcomingRules={[]}
        standbyDailyGoals={[standbyRule]}
        deactivatableRuleIds={new Set([31])}
        canEdit={false}
        onActivateDailyGoal={onActivateDailyGoal}
        onDeactivateDailyGoal={onDeactivateDailyGoal}
      />,
    )
    expect(screen.queryByRole('button', { name: '+ 푸시업 GTG' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '오늘 해제' })).not.toBeInTheDocument()
    expect(screen.getByTestId('routine-guide-card-31')).toBeInTheDocument()
  })
})
