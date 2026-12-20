import { useEffect, useMemo, useRef } from 'react'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import {
  formatEntrySummary,
  formatWorkoutVolumeLabel,
  summarizeWorkoutStrength,
} from '../utils/activityCatalog'
import {
  formatEntryTimeRange,
  formatTimeHHmm,
  formatTimelineDateHeader,
  getLocalDateKey,
} from '../utils/babycare'
import { resolveEntryColor } from '../utils/activityColor'
import { ActivityIcon } from './ActivityIcon'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

interface EntryTimelineProps {
  entries: EntryItem[]
  activityTypes?: ActivityTypeItem[]
  largeTextMode: boolean
  pendingEntryIds?: ReadonlySet<number>
  hasMore?: boolean
  loadingMore?: boolean
  loadMoreError?: string | null
  onLoadMore?: () => void
  onSelectEntry: (entry: EntryItem) => void
  onQuickCopy24h?: () => void
  onOpenCopyModal?: () => void
  copyingRoutine?: boolean
}

const MEMBER_BADGE_BASE_CLASS =
  'truncate rounded-full border border-[var(--ft-border)] py-0.5 ft-text-xs font-semibold text-[var(--ft-text-secondary)]'

function MemberBadge({
  roleLabel,
  name,
  className,
}: {
  roleLabel: '작성자' | '수정자'
  name: string
  className: string
}) {
  const label = `${roleLabel}: ${name}`
  return (
    <span
      aria-label={label}
      title={label}
      className={`${MEMBER_BADGE_BASE_CLASS} ${className}`}
    >
      {name}
    </span>
  )
}

function hasDistinctEditor(entry: EntryItem): boolean {
  if (!entry.created_by_name || !entry.updated_by_name) return false
  if (entry.created_by != null && entry.updated_by != null) {
    return entry.updated_by !== entry.created_by
  }
  return entry.updated_by_name !== entry.created_by_name
}

export function EntryTimeline({
  entries,
  activityTypes,
  largeTextMode,
  pendingEntryIds,
  hasMore = false,
  loadingMore = false,
  loadMoreError = null,
  onLoadMore,
  onSelectEntry,
  onQuickCopy24h,
  onOpenCopyModal,
  copyingRoutine = false,
}: EntryTimelineProps) {
  const sentinelRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!hasMore || loadingMore || loadMoreError || !onLoadMore) return
    const target = sentinelRef.current
    if (!target || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      (observerEntries) => {
        if (observerEntries.some((entry) => entry.isIntersecting)) {
          onLoadMore()
        }
      },
      { rootMargin: '120px 0px' },
    )
    observer.observe(target)
    return () => {
      observer.disconnect()
    }
  }, [hasMore, loadingMore, loadMoreError, onLoadMore])
  const activityTypeById = useMemo(() => {
    const map = new Map<number, ActivityTypeItem>()
    if (activityTypes) {
      for (const at of activityTypes) {
        map.set(at.id, at)
      }
    }
    return map
  }, [activityTypes])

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
      className={`${EDGE_CARD_SECTION_CLASS} py-3.5 lg:p-4`}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="shrink-0 whitespace-nowrap text-xs font-bold uppercase tracking-wider text-[var(--ft-text-muted)]">
          타임라인
        </h2>
        {onQuickCopy24h && onOpenCopyModal && (
          <div
            role="group"
            aria-label="일과 복사"
            className="inline-flex shrink-0 items-stretch overflow-hidden rounded-lg border border-[var(--ft-border)] bg-[var(--ft-accent-soft)]"
          >
            <button
              type="button"
              disabled={copyingRoutine}
              aria-busy={copyingRoutine}
              onClick={onQuickCopy24h}
              className="inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap px-2.5 py-1 ft-text-xs font-semibold text-[var(--ft-accent-text)] transition hover:opacity-90 disabled:opacity-50"
            >
              일과 복사
            </button>
            <span aria-hidden="true" className="w-px self-stretch bg-[var(--ft-border)]" />
            <button
              type="button"
              onClick={onOpenCopyModal}
              className="inline-flex min-h-7 shrink-0 items-center gap-1 whitespace-nowrap px-2 py-1 ft-text-xs font-semibold text-[var(--ft-accent-text)] transition hover:opacity-90"
            >
              <span>기간</span>
              <svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" className="h-3 w-3 shrink-0">
                <path
                  fillRule="evenodd"
                  d="M4.22 6.22a.75.75 0 0 1 1.06 0L8 8.94l2.72-2.72a.75.75 0 1 1 1.06 1.06l-3.25 3.25a.75.75 0 0 1-1.06 0L4.22 7.28a.75.75 0 0 1 0-1.06Z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          </div>
        )}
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
              <ul className="divide-y divide-[var(--ft-border)]">
                {group.items.map((entry) => {
                  const summary = formatEntrySummary(entry, activityTypes)
                  const activityType = activityTypeById.get(entry.activity_type_id)
                  const colorKey = resolveEntryColor(entry, activityType)
                  const isOngoingTimer =
                    entry.ended_at === null && Boolean(activityType?.supports_timer)
                  const timeText = isOngoingTimer
                    ? `${formatTimeHHmm(entry.started_at)} ~ 진행 중`
                    : formatEntryTimeRange(
                        entry.started_at,
                        activityType?.supports_timer === false ? null : entry.ended_at,
                      )
                  const isPending = pendingEntryIds?.has(entry.id) ?? false
                  const strengthSummary =
                    entry.activity_type_code === 'strength'
                      ? summarizeWorkoutStrength(entry.details)
                      : null

                  return (
                    <li key={entry.id}>
                      <button
                        type="button"
                        data-testid={`entry-row-${entry.id}`}
                        data-activity-color={colorKey}
                        data-pending={isPending ? 'true' : undefined}
                        disabled={isPending}
                        aria-busy={isPending || undefined}
                        onClick={() => onSelectEntry(entry)}
                        className="flex w-full items-center justify-between gap-3 px-1.5 py-3 text-left transition hover:bg-[var(--ft-bg-subtle)]/70 focus-visible:outline-2 focus-visible:outline-[var(--ft-accent)] disabled:cursor-default disabled:opacity-75"
                      >
                        <div className="flex min-w-0 items-center gap-3 self-stretch">
                          <span
                            aria-hidden="true"
                            data-testid="entry-color-bar"
                            className="w-1 shrink-0 self-stretch rounded-full bg-[var(--ft-at-bar)]"
                          />
                          <span
                            data-testid="entry-icon-badge"
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ft-at-bg)] text-[var(--ft-at-fg)]"
                          >
                            <ActivityIcon code={entry.activity_type_code} className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`font-bold text-[var(--ft-text-primary)] ${largeTextMode ? 'text-base' : 'text-sm'}`}
                              >
                                {entry.activity_type_name}
                              </span>
                              <span className="text-xs font-medium text-[var(--ft-text-muted)] tabular-nums">{timeText}</span>
                              {isOngoingTimer && (
                                <span
                                  data-testid="entry-in-progress-badge"
                                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] px-2 py-0.5 ft-text-xs font-bold text-[var(--ft-timer-text)]"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--ft-timer-btn)] motion-reduce:animate-none"
                                  />
                                  진행 중
                                </span>
                              )}
                              {isPending && (
                                <span className="shrink-0 whitespace-nowrap ft-text-xs font-medium text-[var(--ft-text-muted)]">
                                  동기화 중...
                                </span>
                              )}
                            </div>
                            {strengthSummary ? (
                              <div className="mt-0.5 space-y-0.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {strengthSummary.exerciseName && (
                                    <span
                                      className={`font-semibold text-[var(--ft-text-primary)] ${largeTextMode ? 'text-sm' : 'text-xs'}`}
                                    >
                                      {strengthSummary.exerciseName}
                                    </span>
                                  )}
                                  {strengthSummary.bodyPart && (
                                    <span
                                      data-testid="workout-body-part-badge"
                                      className="rounded-full border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-2 py-0.5 ft-text-xs font-semibold text-[var(--ft-text-secondary)]"
                                    >
                                      {strengthSummary.bodyPart}
                                    </span>
                                  )}
                                  {strengthSummary.setCount > 0 && (
                                    <span
                                      data-testid="workout-volume-summary"
                                      className="ft-text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums"
                                    >
                                      {strengthSummary.setCount}세트 ·{' '}
                                      {formatWorkoutVolumeLabel(strengthSummary, '총 ')}
                                    </span>
                                  )}
                                </div>
                                {(strengthSummary.setLabels.length > 0 || entry.memo) && (
                                  <p
                                    className={`truncate text-[var(--ft-text-muted)] tabular-nums ${largeTextMode ? 'text-sm' : 'text-xs'}`}
                                  >
                                    {strengthSummary.setLabels.join(' · ')}
                                    {strengthSummary.setLabels.length > 0 && entry.memo
                                      ? ` · ${entry.memo}`
                                      : entry.memo ?? ''}
                                  </p>
                                )}
                              </div>
                            ) : (
                              (summary || (entry.activity_type_code !== 'memo' && entry.memo)) && (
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
                              )
                            )}
                          </div>
                        </div>

                        {entry.created_by_name &&
                          (hasDistinctEditor(entry) && entry.updated_by_name ? (
                            <div
                              data-testid="entry-member-badges"
                              className="flex max-w-[45%] shrink-0 items-center gap-1"
                            >
                              <MemberBadge
                                roleLabel="작성자"
                                name={entry.created_by_name}
                                className="min-w-0 bg-[var(--ft-bg-surface)] px-2"
                              />
                              <MemberBadge
                                roleLabel="수정자"
                                name={entry.updated_by_name}
                                className="min-w-0 bg-[var(--ft-bg-subtle)] px-2"
                              />
                            </div>
                          ) : (
                            <MemberBadge
                              roleLabel="작성자"
                              name={entry.created_by_name}
                              className="max-w-[40%] shrink-0 bg-[var(--ft-bg-surface)] px-2.5"
                            />
                          ))}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
          {(hasMore || loadingMore || loadMoreError) && (
            <div className="pt-2 text-center">
              {loadingMore && (
                <p
                  data-testid="timeline-loading-more"
                  className="py-2 text-xs text-[var(--ft-text-muted)]"
                >
                  이전 기록을 불러오는 중...
                </p>
              )}
              {!loadingMore && loadMoreError && (
                <div
                  data-testid="timeline-load-more-error"
                  className="flex flex-col items-center gap-2 py-2"
                >
                  <p className="text-xs text-[var(--ft-danger)]">{loadMoreError}</p>
                  {onLoadMore && (
                    <button
                      type="button"
                      onClick={onLoadMore}
                      className="rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-text-primary)] hover:opacity-90"
                    >
                      다시 시도
                    </button>
                  )}
                </div>
              )}
              {hasMore && !loadingMore && !loadMoreError && (
                <div
                  ref={sentinelRef}
                  data-testid="timeline-load-more-sentinel"
                  aria-hidden="true"
                  className="h-4"
                />
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
