import { useHorizontalScrollFade } from '../hooks/useHorizontalScrollFade'
import type { ActivityTypeItem, QuickActionRuleBadgeStatus, TrackerRole } from '../types/tracker'
import { resolveActivityTypeColor } from '../utils/activityColor'
import { ROUTINE_BADGE_META } from '../utils/routineBadgeMeta'
import { ActivityIcon } from './ActivityIcon'
import { EDGE_CARD_SECTION_CLASS, GHOST_BTN_CLASS } from './layoutStyles'

interface QuickActionBarProps {
  activityTypes: ActivityTypeItem[]
  myRole: TrackerRole
  pendingTimerActivityTypeIds?: ReadonlySet<number>
  ruleStatusByActivityTypeId?: Record<number, QuickActionRuleBadgeStatus>
  onOpenReorder: () => void
  onSelectActivityType: (activityType: ActivityTypeItem) => void
}

export function QuickActionBar({
  activityTypes,
  myRole,
  pendingTimerActivityTypeIds,
  ruleStatusByActivityTypeId = {},
  onOpenReorder,
  onSelectActivityType,
}: QuickActionBarProps) {
  const scrollerRef = useHorizontalScrollFade(`${activityTypes.length}`)

  return (
    <section className={`${EDGE_CARD_SECTION_CLASS} py-3.5 lg:p-4`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold text-[var(--ft-text-muted)]">
          기록
        </h2>
        <div className="flex items-center gap-1.5">
          {myRole !== 'Viewer' && (
            <button
              type="button"
              onClick={onOpenReorder}
              className={GHOST_BTN_CLASS}
            >
              순서 변경
            </button>
          )}
        </div>
      </div>

      <div
        ref={scrollerRef}
        data-testid="quick-action-bar"
        className="ft-quick-scroller flex flex-nowrap gap-1.5 overflow-x-auto px-1 pb-1 pt-2"
      >
        {activityTypes.map((at) => {
          const ruleStatus = ruleStatusByActivityTypeId[at.id]
          const badge = ruleStatus ? ROUTINE_BADGE_META[ruleStatus] : null
          const colorKey = resolveActivityTypeColor(at)
          const isPendingTimer = pendingTimerActivityTypeIds?.has(at.id) ?? false
          return (
            <button
              key={at.id}
              type="button"
              data-activity-color={colorKey}
              disabled={myRole === 'Viewer' || isPendingTimer}
              aria-busy={isPendingTimer || undefined}
              onClick={() => onSelectActivityType(at)}
              className="group relative flex min-w-[60px] shrink-0 flex-col items-center gap-1.5 rounded-xl px-1.5 py-1 text-xs font-medium text-[var(--ft-text-primary)] transition hover:bg-[var(--ft-bg-subtle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span className="relative shrink-0">
                <span
                  data-testid="quick-action-icon-badge"
                  className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ft-at-bg)] text-[var(--ft-at-fg)] transition group-hover:ring-1 group-hover:ring-[var(--ft-at-bar)]"
                >
                  <ActivityIcon code={at.code} className="h-5 w-5" />
                </span>
                {badge && (
                  <span
                    data-testid="quick-action-status-badge"
                    className={`pointer-events-none absolute -right-1.5 -top-1.5 inline-flex h-[18px] items-center justify-center rounded-md px-1 ft-text-2xs font-bold leading-none ${badge.badgeClass}`}
                  >
                    {badge.label}
                  </span>
                )}
              </span>
              <span className="whitespace-nowrap">{at.name}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
