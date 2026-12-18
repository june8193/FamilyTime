import { useEffect, useRef } from 'react'
import type { ActivityTypeItem, TrackerRole } from '../types/tracker'
import { ActivityIcon } from './ActivityIcon'

interface QuickActionBarProps {
  activityTypes: ActivityTypeItem[]
  myRole: TrackerRole
  largeTextMode: boolean
  submitting?: boolean
  onOpenReorder: () => void
  onSelectActivityType: (activityType: ActivityTypeItem) => void
}

const SCROLL_FADE_DEADZONE_PX = 4

export function QuickActionBar({
  activityTypes,
  myRole,
  largeTextMode,
  submitting = false,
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
        {activityTypes.map((at) => (
          <button
            key={at.id}
            type="button"
            disabled={myRole === 'Viewer' || submitting}
            onClick={() => onSelectActivityType(at)}
            className={`flex shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3.5 py-2.5 font-semibold text-[var(--ft-text-primary)] transition hover:border-[var(--ft-accent)] hover:bg-[var(--ft-accent-soft)] disabled:cursor-not-allowed disabled:opacity-60 ${
              largeTextMode ? 'min-w-[82px] text-sm' : 'min-w-[70px] text-xs'
            }`}
          >
            <span className="text-[var(--ft-text-secondary)]">
              <ActivityIcon code={at.code} className={largeTextMode ? 'h-6 w-6' : 'h-5 w-5'} />
            </span>
            <span className="whitespace-nowrap">{at.name}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
