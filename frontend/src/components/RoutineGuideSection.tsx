import { useId, useState } from 'react'
import type { RoutineRuleItem } from '../types/tracker'
import { ROUTINE_BADGE_META } from '../utils/routineBadgeMeta'
import type {
  DismissedRoutineRuleItem,
  RoutineGuideCardModel,
  UpcomingRoutineRuleItem,
  WaitingWindowRoutineRuleItem,
} from '../utils/routineRules'
import { RoutineGuideCard } from './RoutineGuideCard'
import { EDGE_STRIP_SECTION_CLASS } from './layoutStyles'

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

  if (
    triggeredCards.length === 0 &&
    !hasFooterItems &&
    visibleStandbyGoals.length === 0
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
      {canEdit && onOpenSettings && (
        <div className="flex items-center justify-between gap-2 px-0 lg:px-1">
          <span
            className={`font-bold uppercase tracking-wider text-[var(--ft-text-muted)] ${
              largeTextMode ? 'text-xs' : 'text-[11px]'
            }`}
          >
            일과 가이드
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className={`shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2.5 py-1 font-semibold text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] ${
              largeTextMode ? 'text-xs' : 'text-[11px]'
            }`}
          >
            규칙 설정
          </button>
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
                    className={`shrink-0 rounded-full bg-[var(--ft-bg-muted)] px-2 py-0.5 font-semibold text-[var(--ft-text-secondary)] ${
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
                  className={`shrink-0 rounded-full bg-[var(--ft-bg-muted)] px-2 py-0.5 font-semibold text-[var(--ft-text-secondary)] ${
                    largeTextMode ? 'text-xs' : 'text-[11px]'
                  }`}
                >
                  규칙 상태
                </span>
              )}
              {dismissedRules.length > 0 && (
                <span
                  className={`shrink-0 rounded-full bg-[var(--ft-bg-muted)] px-2 py-0.5 font-semibold text-[var(--ft-text-secondary)] ${
                    largeTextMode ? 'text-[11px]' : 'text-[10px]'
                  }`}
                >
                  해제 {dismissedRules.length}
                </span>
              )}
              {waitingWindowRules.length > 0 && (
                <span
                  className={`shrink-0 rounded-full bg-[var(--ft-bg-muted)] px-2 py-0.5 font-semibold text-[var(--ft-text-secondary)] ${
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
                  {upcomingRules.map((item) => {
                    const intentMeta = ROUTINE_BADGE_META[item.badgeStatus]
                    return (
                      <li
                        key={item.rule.id}
                        className={`space-y-0.5 ${largeTextMode ? 'text-sm' : 'text-xs'}`}
                      >
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold ${
                                largeTextMode ? 'text-[11px]' : 'text-[10px]'
                              } ${intentMeta.badgeClass}`}
                            >
                              {intentMeta.label}
                            </span>
                            <span className="font-semibold text-[var(--ft-text-primary)]">
                              {item.rule.name}
                            </span>
                            {item.rule.message && (
                              <span className="text-[var(--ft-text-secondary)]">
                                {item.rule.message}
                              </span>
                            )}
                          </div>
                          <span className="shrink-0 tabular-nums text-[var(--ft-text-muted)]">
                            {item.targetLabel}
                          </span>
                        </div>
                        {item.subtitle && (
                          <p
                            className={`tabular-nums text-[var(--ft-text-muted)] ${
                              largeTextMode ? 'text-xs' : 'text-[11px]'
                            }`}
                          >
                            {item.subtitle}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}

              {dismissedRules.length > 0 && (
                <div className={upcomingRules.length > 0 ? 'border-t border-[var(--ft-border)] pt-2' : ''}>
                  <p
                    className={`mb-1.5 font-semibold text-[var(--ft-text-muted)] ${
                      largeTextMode ? 'text-xs' : 'text-[11px]'
                    }`}
                  >
                    이번 회차 해제됨
                  </p>
                  <ul className="space-y-2">
                    {dismissedRules.map((item) => {
                      const intentMeta = ROUTINE_BADGE_META[item.badgeStatus]
                      const isPending = pendingRuleIds.has(item.rule.id)
                      return (
                        <li
                          key={item.rule.id}
                          className={`space-y-0.5 ${largeTextMode ? 'text-sm' : 'text-xs'}`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold ${
                                  largeTextMode ? 'text-[11px]' : 'text-[10px]'
                                } ${intentMeta.badgeClass}`}
                              >
                                {intentMeta.label}
                              </span>
                              <span className="font-semibold text-[var(--ft-text-secondary)]">
                                {item.rule.name}
                              </span>
                              {item.rule.message && (
                                <span className="text-[var(--ft-text-muted)]">
                                  {item.rule.message}
                                </span>
                              )}
                            </div>
                            {canEdit && onRestoreRule && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => void runRuleAction(item.rule.id, onRestoreRule)}
                                className={`shrink-0 rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2 py-0.5 font-semibold text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] disabled:cursor-not-allowed disabled:opacity-60 ${
                                  largeTextMode ? 'text-xs' : 'text-[11px]'
                                }`}
                              >
                                복원
                              </button>
                            )}
                          </div>
                          {item.subtitle && (
                            <p
                              className={`tabular-nums text-[var(--ft-text-muted)] ${
                                largeTextMode ? 'text-xs' : 'text-[11px]'
                              }`}
                            >
                              {item.subtitle}
                            </p>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}

              {waitingWindowRules.length > 0 && (
                <div
                  className={
                    upcomingRules.length > 0 || dismissedRules.length > 0
                      ? 'border-t border-[var(--ft-border)] pt-2'
                      : ''
                  }
                >
                  <p
                    className={`mb-1.5 font-semibold text-[var(--ft-text-muted)] ${
                      largeTextMode ? 'text-xs' : 'text-[11px]'
                    }`}
                  >
                    활성시간대 외 대기 중
                  </p>
                  <ul className="space-y-2">
                    {waitingWindowRules.map((item) => {
                      const intentMeta = ROUTINE_BADGE_META[item.badgeStatus]
                      return (
                        <li
                          key={item.rule.id}
                          className={`space-y-0.5 ${largeTextMode ? 'text-sm' : 'text-xs'}`}
                        >
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span
                                className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold ${
                                  largeTextMode ? 'text-[11px]' : 'text-[10px]'
                                } ${intentMeta.badgeClass}`}
                              >
                                {intentMeta.label}
                              </span>
                              <span className="font-semibold text-[var(--ft-text-secondary)]">
                                {item.rule.name}
                              </span>
                              {item.rule.message && (
                                <span className="text-[var(--ft-text-muted)]">
                                  {item.rule.message}
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 tabular-nums text-[var(--ft-text-muted)]">
                              {item.targetLabel}
                            </span>
                          </div>
                          <p
                            className={`tabular-nums text-[var(--ft-text-muted)] ${
                              largeTextMode ? 'text-xs' : 'text-[11px]'
                            }`}
                          >
                            {item.subtitle}
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
