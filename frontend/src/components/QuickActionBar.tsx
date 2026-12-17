import { useEffect, useRef } from 'react'
import type { ActivityTypeItem, TrackerRole } from '../types/tracker'
import { ActivityIcon } from './ActivityIcon'

interface QuickActionBarProps {
  activityTypes: ActivityTypeItem[]
  myRole: TrackerRole
  largeTextMode: boolean
  onToggleLargeText: () => void
  onOpenReorder: () => void
  onSelectActivityType: (activityType: ActivityTypeItem) => void
}

export function QuickActionBar({
  activityTypes,
  myRole,
  largeTextMode,
  onToggleLargeText,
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
    if (supportsScrollTimeline || typeof IntersectionObserver === 'undefined') {
      return
    }

    const first = scroller.firstElementChild
    const last = scroller.lastElementChild
    if (!first || !last) return

    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries) {
          if (target === first) {
            scroller.classList.toggle('more-start', intersectionRatio < 1)
          }
          if (target === last) {
            scroller.classList.toggle('more-end', intersectionRatio < 1)
          }
        }
      },
      { root: scroller, threshold: 1, rootMargin: '1px' },
    )

    observer.observe(first)
    if (last !== first) {
      observer.observe(last)
    }

    return () => {
      observer.disconnect()
    }
  }, [activityTypes])

  return (
    <section className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ft-text-muted)]">
          빠른 기록 ({activityTypes.length}종)
        </h2>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={largeTextMode}
            onClick={onToggleLargeText}
            className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
              largeTextMode
                ? 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                : 'border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
            }`}
          >
            큰 글씨
          </button>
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
        className="ft-quick-scroller flex flex-nowrap gap-2 overflow-x-auto pb-1"
      >
        {activityTypes.map((at) => (
          <button
            key={at.id}
            type="button"
            disabled={myRole === 'Viewer'}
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
