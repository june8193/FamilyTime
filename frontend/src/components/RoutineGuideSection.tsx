import { useId, useState, type ReactNode } from 'react'
import type { RoutineRuleItem } from '../types/tracker'
import { ROUTINE_BADGE_META } from '../utils/routineBadgeMeta'
import type {
  DismissedRoutineRuleItem,
  RoutineGuideCardModel,
  UpcomingRoutineRuleItem,
  WaitingWindowRoutineRuleItem,
} from '../utils/routineRules'
import { RoutineGuideCard } from './RoutineGuideCard'
import { EDGE_STRIP_SECTION_CLASS, ROUTINE_INLINE_ACTION_BTN_CLASS } from './layoutStyles'

const FOOTER_CHIP_BASE_CLASS =
  'shrink-0 rounded-full bg-[var(--ft-bg-muted)] px-2 py-0.5 font-semibold text-[var(--ft-text-secondary)]'

interface RoutineFooterSubsectionProps {
  title: string
  withTopDivider: boolean
  largeTextMode: boolean
  children: ReactNode
}

function RoutineFooterSubsection({
  title,
  withTopDivider,
  largeTextMode,
  children,
}: RoutineFooterSubsectionProps) {
  return (
    <div className={withTopDivider ? 'border-t border-[var(--ft-border)] pt-2' : ''}>
      <p
        className={`mb-1.5 font-semibold text-[var(--ft-text-muted)] ${
          largeTextMode ? 'text-xs' : 'text-[11px]'
        }`}
      >
        {title}
      </p>
      <ul className="space-y-2">{children}</ul>
    </div>
  )
}

interface RoutineFooterRowProps {
  rule: RoutineRuleItem
  badgeStatus: 'restricted' | 'active'
  subtitle: string | null
  largeTextMode: boolean
  muted?: boolean
  align?: 'baseline' | 'center'
  trailing: ReactNode
}

function RoutineFooterRow({
  rule,
  badgeStatus,
  subtitle,
  largeTextMode,
  muted = false,
  align = 'baseline',
  trailing,
}: RoutineFooterRowProps) {
  const intentMeta = ROUTINE_BADGE_META[badgeStatus]
  return (
    <li className={`space-y-0.5 ${largeTextMode ? 'text-sm' : 'text-xs'}`}>
      <div
        className={`flex flex-wrap justify-between gap-2 ${
          align === 'center' ? 'items-center' : 'items-baseline'
        }`}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span
            className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold ${
              largeTextMode ? 'text-[11px]' : 'text-[10px]'
            } ${intentMeta.badgeClass}`}
          >
            {intentMeta.label}
          </span>
          <span
            className={`font-semibold ${
              muted ? 'text-[var(--ft-text-secondary)]' : 'text-[var(--ft-text-primary)]'
            }`}
          >
            {rule.name}
          </span>
          {rule.message && (
            <span
              className={
                muted ? 'text-[var(--ft-text-muted)]' : 'text-[var(--ft-text-secondary)]'
              }
            >
              {rule.message}
            </span>
          )}
        </div>
        {trailing}
      </div>
      {subtitle && (
        <p
          className={`tabular-nums text-[var(--ft-text-muted)] ${
            largeTextMode ? 'text-xs' : 'text-[11px]'
          }`}
        >
          {subtitle}
        </p>
      )}
    </li>
  )
}

interface RoutineGuideSectionProps {
  triggeredCards: readonly RoutineGuideCardModel[]
  upcomingRules: readonly UpcomingRoutineRuleItem[]
  dismissedRules?: readonly DismissedRoutineRuleItem[]
  waitingWindowRules?: readonly WaitingWindowRoutineRuleItem[]
  standbyDailyGoals?: readonly RoutineRuleItem[]
  deactivatableRuleIds?: ReadonlySet<number>
  largeTextMode?: boolean
  canEdit?: boolean
  onOpenSettings?: () => void
  onQuickAddTemporaryGuide?: () => void
  onActivateDailyGoal?: (ruleId: number) => Promise<unknown> | void
  onDeactivateDailyGoal?: (ruleId: number) => Promise<unknown> | void
  onDismissRule?: (ruleId: number) => Promise<unknown> | void
  onRestoreRule?: (ruleId: number) => Promise<unknown> | void
}

export function RoutineGuideSection({
  triggeredCards,
  upcomingRules,
  dismissedRules = [],
  waitingWindowRules = [],
  standbyDailyGoals = [],
  deactivatableRuleIds,
  largeTextMode = false,
  canEdit = false,
  onOpenSettings,
  onQuickAddTemporaryGuide,
  onActivateDailyGoal,
  onDeactivateDailyGoal,
  onDismissRule,
  onRestoreRule,
}: RoutineGuideSectionProps) {
  const [upcomingExpanded, setUpcomingExpanded] = useState(false)
  const [pendingRuleIds, setPendingRuleIds] = useState<ReadonlySet<number>>(() => new Set())
  const upcomingListId = useId()

  const visibleStandbyGoals = canEdit ? standbyDailyGoals : []
  const hasFooterItems =
    upcomingRules.length > 0 || dismissedRules.length > 0 || waitingWindowRules.length > 0
  const showHeader = canEdit && (Boolean(onQuickAddTemporaryGuide) || Boolean(onOpenSettings))
  const showQuickAddHeaderOnly = canEdit && Boolean(onQuickAddTemporaryGuide)

  if (
    triggeredCards.length === 0 &&
    !hasFooterItems &&
    visibleStandbyGoals.length === 0 &&
    !showQuickAddHeaderOnly
  ) {
    return null
  }

  const runRuleAction = async (ruleId: number, action: (id: number) => Promise<unknown> | void) => {
    setPendingRuleIds((prev) => new Set(prev).add(ruleId))
    try {
      await action(ruleId)
    } finally {
      setPendingRuleIds((prev) => {
        const next = new Set(prev)
        next.delete(ruleId)
        return next
      })
    }
  }

  const soonestUpcoming = upcomingRules[0]
  const soonestIntentMeta = soonestUpcoming ? ROUTINE_BADGE_META[soonestUpcoming.badgeStatus] : null

  return (
    <section
      data-testid="routine-guide-section"
      aria-label="일과 가이드"
      aria-live="polite"
      className={`space-y-2 ${EDGE_STRIP_SECTION_CLASS}`}
    >
      {showHeader && (
        <div className="flex items-center justify-between gap-2 px-0 lg:px-1">
          <span
            className={`font-bold uppercase tracking-wider text-[var(--ft-text-muted)] ${
              largeTextMode ? 'text-xs' : 'text-[11px]'
            }`}
          >
            일과 가이드
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            {onQuickAddTemporaryGuide && (
              <button
                type="button"
                onClick={onQuickAddTemporaryGuide}
                className={`shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] px-2.5 py-1 font-semibold text-[var(--ft-accent-text)] transition hover:opacity-90 ${
                  largeTextMode ? 'text-xs' : 'text-[11px]'
                }`}
              >
                + 임시 가이드
              </button>
            )}
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className={`shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2.5 py-1 font-semibold text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] ${
                  largeTextMode ? 'text-xs' : 'text-[11px]'
                }`}
              >
                규칙 설정
              </button>
            )}
          </div>
        </div>
      )}
      {triggeredCards.length > 0 && (
        <div className="space-y-2">
          {triggeredCards.map((card) => {
            const isDailyGoal =
              card.ruleId !== null && Boolean(deactivatableRuleIds?.has(card.ruleId))
            const canDeactivate = canEdit && isDailyGoal && Boolean(onDeactivateDailyGoal)
            const canDismiss =
              canEdit && !isDailyGoal && card.ruleId !== null && Boolean(onDismissRule)
            return (
              <RoutineGuideCard
                key={card.ruleId ?? card.name}
                card={card}
                largeTextMode={largeTextMode}
                onDeactivate={
                  canDeactivate && card.ruleId !== null && onDeactivateDailyGoal
                    ? () => void runRuleAction(card.ruleId!, onDeactivateDailyGoal)
                    : undefined
                }
                deactivatePending={card.ruleId !== null && pendingRuleIds.has(card.ruleId)}
                onDismiss={
                  canDismiss && card.ruleId !== null && onDismissRule
                    ? () => void runRuleAction(card.ruleId!, onDismissRule)
                    : undefined
                }
                dismissPending={card.ruleId !== null && pendingRuleIds.has(card.ruleId)}
              />
            )
          })}
        </div>
      )}
      {visibleStandbyGoals.length > 0 && onActivateDailyGoal && (
        <div data-testid="daily-goal-standby-chips" className="flex flex-wrap gap-1.5">
          {visibleStandbyGoals.map((rule) => {
            const isPending = pendingRuleIds.has(rule.id)
            return (
              <button
                key={rule.id}
                type="button"
                disabled={isPending}
                aria-busy={isPending || undefined}
                onClick={() => void runRuleAction(rule.id, onActivateDailyGoal)}
                className={`rounded-full border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1 font-semibold text-[var(--ft-text-primary)] transition hover:border-[var(--ft-accent)] hover:bg-[var(--ft-accent-soft)] hover:text-[var(--ft-accent-text)] disabled:cursor-not-allowed disabled:opacity-60 ${
                  largeTextMode ? 'text-xs' : 'text-[11px]'
                }`}
              >
                + {rule.name}
              </button>
            )
          })}
        </div>
      )}
      {hasFooterItems && (
        <div className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-4 py-2.5 shadow-2xs">
          <button
            type="button"
            aria-expanded={upcomingExpanded}
            aria-controls={upcomingListId}
            onClick={() => setUpcomingExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              {soonestUpcoming && soonestIntentMeta ? (
                <>
                  <span
                    className={`${FOOTER_CHIP_BASE_CLASS} ${
                      largeTextMode ? 'text-xs' : 'text-[11px]'
                    }`}
                  >
                    다음 규칙
                  </span>
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold ${
                      largeTextMode ? 'text-[11px]' : 'text-[10px]'
                    } ${soonestIntentMeta.badgeClass}`}
                  >
                    {soonestIntentMeta.label}
                  </span>
                  <span
                    className={`truncate font-semibold text-[var(--ft-text-primary)] ${
                      largeTextMode ? 'text-sm' : 'text-xs'
                    }`}
                  >
                    {soonestUpcoming.rule.name}
                  </span>
                  <span
                    className={`shrink-0 font-medium tabular-nums text-[var(--ft-text-muted)] ${
                      largeTextMode ? 'text-sm' : 'text-xs'
                    }`}
                  >
                    {soonestUpcoming.targetLabel}
                  </span>
                </>
              ) : (
                <span
                  className={`${FOOTER_CHIP_BASE_CLASS} ${
                    largeTextMode ? 'text-xs' : 'text-[11px]'
                  }`}
                >
                  규칙 상태
                </span>
              )}
              {dismissedRules.length > 0 && (
                <span
                  className={`${FOOTER_CHIP_BASE_CLASS} ${
                    largeTextMode ? 'text-[11px]' : 'text-[10px]'
                  }`}
                >
                  해제 {dismissedRules.length}
                </span>
              )}
              {waitingWindowRules.length > 0 && (
                <span
                  className={`${FOOTER_CHIP_BASE_CLASS} ${
                    largeTextMode ? 'text-[11px]' : 'text-[10px]'
                  }`}
                >
                  대기 {waitingWindowRules.length}
                </span>
              )}
            </span>
            <span aria-hidden="true" className="shrink-0 text-xs text-[var(--ft-text-muted)]">
              {upcomingExpanded ? '▴' : '▾'}
            </span>
          </button>

          {upcomingExpanded && (
            <div
              id={upcomingListId}
              className="mt-2.5 space-y-3 border-t border-[var(--ft-border)] pt-2"
            >
              {upcomingRules.length > 0 && (
                <ul className="space-y-2">
                  {upcomingRules.map((item) => (
                    <RoutineFooterRow
                      key={item.rule.id}
                      rule={item.rule}
                      badgeStatus={item.badgeStatus}
                      subtitle={item.subtitle}
                      largeTextMode={largeTextMode}
                      trailing={
                        <span className="shrink-0 tabular-nums text-[var(--ft-text-muted)]">
                          {item.targetLabel}
                        </span>
                      }
                    />
                  ))}
                </ul>
              )}

              {dismissedRules.length > 0 && (
                <RoutineFooterSubsection
                  title="이번 회차 해제됨"
                  withTopDivider={upcomingRules.length > 0}
                  largeTextMode={largeTextMode}
                >
                  {dismissedRules.map((item) => {
                    const isPending = pendingRuleIds.has(item.rule.id)
                    return (
                      <RoutineFooterRow
                        key={item.rule.id}
                        rule={item.rule}
                        badgeStatus={item.badgeStatus}
                        subtitle={item.subtitle}
                        largeTextMode={largeTextMode}
                        muted
                        align="center"
                        trailing={
                          canEdit && onRestoreRule ? (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => void runRuleAction(item.rule.id, onRestoreRule)}
                              className={`${ROUTINE_INLINE_ACTION_BTN_CLASS} ${
                                largeTextMode ? 'text-xs' : 'text-[11px]'
                              }`}
                            >
                              복원
                            </button>
                          ) : null
                        }
                      />
                    )
                  })}
                </RoutineFooterSubsection>
              )}

              {waitingWindowRules.length > 0 && (
                <RoutineFooterSubsection
                  title="활성시간대 외 대기 중"
                  withTopDivider={upcomingRules.length > 0 || dismissedRules.length > 0}
                  largeTextMode={largeTextMode}
                >
                  {waitingWindowRules.map((item) => (
                    <RoutineFooterRow
                      key={item.rule.id}
                      rule={item.rule}
                      badgeStatus={item.badgeStatus}
                      subtitle={item.subtitle}
                      largeTextMode={largeTextMode}
                      muted
                      trailing={
                        <span className="shrink-0 tabular-nums text-[var(--ft-text-muted)]">
                          {item.targetLabel}
                        </span>
                      }
                    />
                  ))}
                </RoutineFooterSubsection>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
