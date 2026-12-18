import { useEffect, useRef } from 'react'
import type { ActivityTypeItem, QuickActionRuleBadgeStatus, TrackerRole } from '../types/tracker'
import { resolveActivityTypeColor } from '../utils/activityColor'
import { ROUTINE_BADGE_META } from '../utils/routineBadgeMeta'
import { ActivityIcon } from './ActivityIcon'

interface QuickActionBarProps {
  activityTypes: ActivityTypeItem[]
  myRole: TrackerRole
  largeTextMode: boolean
  submitting?: boolean
  ruleStatusByActivityTypeId?: Record<number, QuickActionRuleBadgeStatus>
  onOpenReorder: () => void
  onSelectActivityType: (activityType: ActivityTypeItem) => void
}

const SCROLL_FADE_DEADZONE_PX = 4

export function QuickActionBar({
  activityTypes,
  myRole,
  largeTextMode,
  submitting = false,
  ruleStatusByActivityTypeId = {},
  onOpenReorder,
  onSelectActivityType,
}: QuickActionBarProps) {
  const scrollerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const supportsScrollTimeline =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('animation-timeline', 'scroll()')
    if (supportsScrollTimeline) {
      scroller.classList.remove('more-start', 'more-end')
      return
    }

    const updateFadeClasses = () => {
      const { scrollLeft, clientWidth, scrollWidth } = scroller
      scroller.classList.toggle('more-start', scrollLeft > SCROLL_FADE_DEADZONE_PX)
      scroller.classList.toggle(
        'more-end',
        scrollLeft + clientWidth < scrollWidth - SCROLL_FADE_DEADZONE_PX,
      )
    }

    updateFadeClasses()
    scroller.addEventListener('scroll', updateFadeClasses, { passive: true })

    let resizeObserver: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateFadeClasses)
      resizeObserver.observe(scroller)
    } else {
      window.addEventListener('resize', updateFadeClasses)
    }

    return () => {
      scroller.removeEventListener('scroll', updateFadeClasses)
      if (resizeObserver) {
        resizeObserver.disconnect()
      } else {
        window.removeEventListener('resize', updateFadeClasses)
      }
    }
  }, [activityTypes, largeTextMode])

  return (
    <section className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ft-text-muted)]">
          기록
        </h2>
        <div className="flex items-center gap-1.5">
          {myRole !== 'Viewer' && (
            <button
              type="button"
              onClick={onOpenReorder}
              className="rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              순서 변경
            </button>
          )}
        </div>
      </div>

      <div
        ref={scrollerRef}
        data-testid="quick-action-bar"
        className="ft-quick-scroller flex flex-nowrap gap-2 overflow-x-auto px-1 pb-1 pt-0.5"
      >
        {activityTypes.map((at) => {
          const ruleStatus = ruleStatusByActivityTypeId[at.id]
          const badge = ruleStatus ? ROUTINE_BADGE_META[ruleStatus] : null
          const colorKey = resolveActivityTypeColor(at)
          return (
            <button
              key={at.id}
              type="button"
              data-activity-color={colorKey}
              disabled={myRole === 'Viewer' || submitting}
              onClick={() => onSelectActivityType(at)}
              className={`relative flex shrink-0 flex-col items-center justify-center gap-1.5 rounded-2xl border px-3.5 py-2.5 font-semibold text-[var(--ft-text-primary)] transition hover:border-[var(--ft-at-bar)] hover:bg-[var(--ft-at-bg)] disabled:cursor-not-allowed disabled:opacity-60 ${
                badge
                  ? badge.buttonClass
                  : 'border-[var(--ft-border)] bg-[var(--ft-bg-subtle)]'
              } ${largeTextMode ? 'min-w-[82px] text-sm' : 'min-w-[70px] text-xs'}`}
            >
              {badge && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold leading-none ${badge.badgeClass}`}
                >
                  {badge.label}
                </span>
              )}
              <span
                data-testid="quick-action-icon-badge"
                className={`flex items-center justify-center rounded-full bg-[var(--ft-at-bg)] text-[var(--ft-at-fg)] ${
                  largeTextMode ? 'h-9 w-9' : 'h-8 w-8'
                }`}
              >
                <ActivityIcon code={at.code} className={largeTextMode ? 'h-5 w-5' : 'h-4 w-4'} />
              </span>
              <span className="whitespace-nowrap">{at.name}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
