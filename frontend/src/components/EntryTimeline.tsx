import { useMemo } from 'react'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import {
  formatEntrySummary,
  formatTimeHHmm,
  formatTimelineDateHeader,
  getLocalDateKey,
} from '../utils/babycare'
import { ActivityIcon } from './ActivityIcon'

interface EntryTimelineProps {
  entries: EntryItem[]
  activityTypes?: ActivityTypeItem[]
  largeTextMode: boolean
  onSelectEntry: (entry: EntryItem) => void
}

export function EntryTimeline({
  entries,
  activityTypes,
  largeTextMode,
  onSelectEntry,
}: EntryTimelineProps) {
  const groupedDays = useMemo(() => {
    const groups: Array<{ dateKey: string; label: string; items: EntryItem[] }> = []
    const byKey = new Map<string, { dateKey: string; label: string; items: EntryItem[] }>()

    for (const entry of entries) {
      const dateKey = getLocalDateKey(entry.started_at)
      let group = byKey.get(dateKey)
      if (!group) {
        group = {
          dateKey,
          label: formatTimelineDateHeader(entry.started_at),
          items: [],
        }
        byKey.set(dateKey, group)
        groups.push(group)
      }
      group.items.push(entry)
    }
    return groups
  }, [entries])

  return (
    <section
      data-testid="entries-timeline"
      className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-4 shadow-sm"
    >
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ft-text-muted)] tabular-nums">
          타임라인 ({entries.length}건)
        </h2>
      </div>

      {groupedDays.length === 0 ? (
        <p className="py-6 text-center text-xs text-[var(--ft-text-muted)]">
          아직 기록이 없습니다. 위 기록 버튼으로 첫 기록을 남겨보세요.
        </p>
      ) : (
        <div className="space-y-5">
          {groupedDays.map((group) => (
            <div key={group.dateKey} className="ft-timeline-day-group">
              <h3 className="sticky top-0 z-10 border-b border-[var(--ft-border)] bg-[var(--ft-bg-surface)]/95 py-1.5 text-xs font-extrabold text-[var(--ft-text-secondary)] tabular-nums">
                {group.label}
              </h3>
              <ul className="mt-2 space-y-2">
                {group.items.map((entry) => {
                  const summary = formatEntrySummary(entry, activityTypes)
                  const timeText =
                    entry.ended_at && entry.ended_at !== entry.started_at
                      ? `${formatTimeHHmm(entry.started_at)} ~ ${formatTimeHHmm(entry.ended_at)}`
                      : formatTimeHHmm(entry.started_at)

                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        data-testid={`entry-row-${entry.id}`}
                        onClick={() => onSelectEntry(entry)}
                        className="flex w-full items-center justify-between gap-3 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3.5 py-2.5 text-left transition hover:border-[var(--ft-accent)] hover:bg-[var(--ft-accent-soft)]/50"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--ft-bg-surface)] text-[var(--ft-text-secondary)] shadow-xs">
                            <ActivityIcon code={entry.activity_type_code} className="h-5 w-5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`font-bold text-[var(--ft-text-primary)] ${largeTextMode ? 'text-base' : 'text-sm'}`}
                              >
                                {entry.activity_type_name}
                              </span>
                              <span className="text-xs font-medium text-[var(--ft-text-muted)] tabular-nums">{timeText}</span>
                            </div>
                            {(summary || (entry.activity_type_code !== 'memo' && entry.memo)) && (
                              <p
                                className={`truncate text-[var(--ft-text-secondary)] tabular-nums ${largeTextMode ? 'text-sm' : 'text-xs'}`}
                              >
                                {summary}
                                {summary && entry.activity_type_code !== 'memo' && entry.memo
                                  ? ` · ${entry.memo}`
                                  : entry.activity_type_code !== 'memo'
                                    ? entry.memo
                                    : ''}
                              </p>
                            )}
                          </div>
                        </div>

                        {entry.created_by_name && (
                          <span className="shrink-0 rounded-full border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2.5 py-0.5 ft-text-xs font-semibold text-[var(--ft-text-secondary)]">
                            {entry.created_by_name}
                          </span>
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
