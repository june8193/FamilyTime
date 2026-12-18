import { ROUTINE_BADGE_META } from '../utils/routineBadgeMeta'
import type { RoutineGuideCardModel } from '../utils/routineRules'

interface RoutineGuideCardProps {
  card: RoutineGuideCardModel
  largeTextMode?: boolean
  testId?: string
}

/** Shared guide card view used by both the live RoutineGuideSection and modal preview. */
export function RoutineGuideCard({
  card,
  largeTextMode = false,
  testId,
}: RoutineGuideCardProps) {
  const meta = ROUTINE_BADGE_META[card.badgeStatus]
  const resolvedTestId =
    testId ?? (card.ruleId !== null ? `routine-guide-card-${card.ruleId}` : undefined)

  return (
    <div
      data-testid={resolvedTestId}
      className={`rounded-2xl border px-4 py-3 shadow-2xs ${meta.cardContainerClass}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 font-bold ${
              largeTextMode ? 'text-xs' : 'text-[11px]'
            } ${meta.badgeClass}`}
          >
            {meta.label}
          </span>
          <span
            className={`truncate font-bold ${
              largeTextMode ? 'text-base' : 'text-sm'
            } ${meta.cardTextClass}`}
          >
            {card.name}
          </span>
        </div>
        {card.timing && (
          <span
            className={`shrink-0 font-semibold tabular-nums ${
              largeTextMode ? 'text-xs' : 'text-[11px]'
            } ${meta.cardTextClass}`}
          >
            {card.timing}
          </span>
        )}
      </div>
      {card.referenceSubtitle && (
        <p
          className={`mt-1 tabular-nums ${
            card.referenceMuted ? 'text-[var(--ft-text-muted)]' : 'text-[var(--ft-text-secondary)]'
          } ${largeTextMode ? 'text-xs' : 'text-[11px]'}`}
        >
          {card.referenceSubtitle}
        </p>
      )}
      {card.message && (
        <p
          className={`mt-1 ${
            largeTextMode ? 'text-sm' : 'text-xs'
          } text-[var(--ft-text-primary)]`}
        >
          {card.message}
        </p>
      )}
    </div>
  )
}
