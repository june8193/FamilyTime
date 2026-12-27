import { useMemo } from 'react'
import type { ActivityTypeItem, EntryItem, TrackerRole } from '../types/tracker'
import {
  ACTIVE_TIMERS_SECTION_TEST_ID,
  getActiveTimerTestId,
} from '../utils/activeTimerFocus'
import { useVisibilityNow } from '../hooks/useVisibilityNow'
import { formatEntrySummary, isTimerOverdue } from '../utils/activityCatalog'
import { resolveEntryColor } from '../utils/activityColor'
import { formatTimeHHmm, formatTimerElapsed } from '../utils/babycare'
import { ActivityIcon } from './ActivityIcon'
import { EDGE_STRIP_SECTION_CLASS } from './layoutStyles'

interface ActiveTimerBannerProps {
  timers: EntryItem[]
  activityTypes?: ActivityTypeItem[]
  myRole: TrackerRole
  pendingEntryIds?: ReadonlySet<number>
  onStopTimer: (timer: EntryItem) => Promise<void>
  onSelectTimer: (timer: EntryItem) => void
}

export function ActiveTimerBanner({
  timers,
  activityTypes,
  myRole,
  pendingEntryIds,
  onStopTimer,
  onSelectTimer,
}: ActiveTimerBannerProps) {
  const nowMs = useVisibilityNow(1000, timers.length > 0)
  const activityTypeById = useMemo(() => {
    const map = new Map<number, ActivityTypeItem>()
    if (activityTypes) {
      for (const at of activityTypes) {
        map.set(at.id, at)
      }
    }
    return map
  }, [activityTypes])

  if (timers.length === 0) return null

  return (
    <section
      data-testid={ACTIVE_TIMERS_SECTION_TEST_ID}
      aria-label="진행 중 타이머"
      className={`space-y-2 ${EDGE_STRIP_SECTION_CLASS}`}
    >
      {timers.map((timer) => {
        const overdue = isTimerOverdue(timer, nowMs)
        const elapsed = formatTimerElapsed(timer.started_at, nowMs)
        const summary = formatEntrySummary(timer, activityTypes)
        const colorKey = resolveEntryColor(timer, activityTypeById.get(timer.activity_type_id))
        const isPending = pendingEntryIds?.has(timer.id) ?? false

        return (
          <div
            key={timer.id}
            data-testid={getActiveTimerTestId(timer.id)}
            data-overdue={overdue ? 'true' : 'false'}
            data-pending={isPending ? 'true' : undefined}
            data-activity-color={overdue ? undefined : colorKey}
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-sm transition ${
              overdue
                ? 'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]'
                : 'border-[var(--ft-at-border)] bg-[var(--ft-at-bg)] text-[var(--ft-at-fg)]'
            } ${isPending ? 'opacity-80' : ''}`}
          >
            <button
              type="button"
              disabled={isPending}
              aria-busy={isPending || undefined}
              onClick={() => onSelectTimer(timer)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-default"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ft-bg-surface)] shadow-xs">
                <ActivityIcon code={timer.activity_type_code} className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-extrabold">
                    {timer.activity_type_name}
                  </span>
                  {summary && (
                    <span className="rounded-full bg-[var(--ft-bg-surface)]/80 px-2 py-0.5 ft-text-xs font-semibold text-[var(--ft-text-primary)]">
                      {summary}
                    </span>
                  )}
                  <span className="font-mono text-xs font-bold tabular-nums">{elapsed}</span>
                  {isPending && (
                    <span className="shrink-0 whitespace-nowrap ft-text-xs font-semibold opacity-75">
                      동기화 중...
                    </span>
                  )}
                  {overdue && (
                    <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--ft-warn-border)] bg-[var(--ft-bg-surface)]/70 px-2 py-0.5 ft-text-xs font-bold text-[var(--ft-warn-text)]">
                      종료를 잊으셨나요?
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs opacity-80 tabular-nums">
                  {formatTimeHHmm(timer.started_at)} 시작
                  {timer.created_by_name ? ` · ${timer.created_by_name}` : ''}
                </p>
              </div>
            </button>

            {myRole !== 'Viewer' && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  if (overdue) {
                    onSelectTimer(timer)
                  } else {
                    void onStopTimer(timer)
                  }
                }}
                className={`shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 ${
                  overdue
                    ? 'bg-[var(--ft-accent)] text-[var(--ft-accent-fg)]'
                    : 'bg-[var(--ft-at-fg)] text-[var(--ft-at-bg)]'
                }`}
              >
                종료
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}
