import { useMemo, useState, type ReactNode } from 'react'
import type { ActivityStatsRef, CalendarMode } from '../types/stats'
import type { ActivityTypeItem } from '../types/tracker'
import { type ActivityColorKey, buildActivityColorResolver } from '../utils/activityColor'
import { getLocalDateKey } from '../utils/localDateKey'
import {
  extractDayOfMonth,
  getIsoWeekdayMonFirst,
  resolveDefaultSelectedDate,
  WEEKDAY_LABELS,
} from '../utils/stats'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

const STATS_SECTION_CLASS = `${EDGE_CARD_SECTION_CLASS} py-4 lg:p-4`

export interface CalendarDisplayEntry extends Omit<ActivityStatsRef, 'activity_type_id'> {
  id: number | string
  activity_type_id?: number
  memo?: string | null
}

interface StatsCalendarPanelProps<
  TDay extends { date: string },
  TEntry extends CalendarDisplayEntry,
> {
  title: string
  headerRight: ReactNode
  calendarTestId: string
  entriesTestId: string
  daily: readonly TDay[]
  calendarMode: CalendarMode
  isActiveDay: (day: TDay) => boolean
  getDayAriaLabel: (day: TDay) => string
  renderDayIndicators: (
    day: TDay,
    resolveColorKey: (item: ActivityStatsRef) => ActivityColorKey,
  ) => ReactNode
  getEntriesTitle: (selectedDate: string) => string
  getEntriesCountLabel: (selectedDay: TDay | null) => string
  getDayEntries: (selectedDay: TDay | null) => readonly TEntry[]
  emptyMessage: string
  activityTypes?: ActivityTypeItem[]
  formatTimeLabel: (entry: TEntry) => string
  formatDetailSummary: (entry: TEntry) => string | null
}

export function StatsCalendarPanel<
  TDay extends { date: string },
  TEntry extends CalendarDisplayEntry,
>({
  title,
  headerRight,
  calendarTestId,
  entriesTestId,
  daily,
  calendarMode,
  isActiveDay,
  getDayAriaLabel,
  renderDayIndicators,
  getEntriesTitle,
  getEntriesCountLabel,
  getDayEntries,
  emptyMessage,
  activityTypes,
  formatTimeLabel,
  formatDetailSummary,
}: StatsCalendarPanelProps<TDay, TEntry>) {
  const [selectedDateOverride, setSelectedDateOverride] = useState<string | null>(null)
  const todayStr = getLocalDateKey()

  const selectedDate = useMemo(() => {
    if (selectedDateOverride && daily.some((d) => d.date === selectedDateOverride)) {
      return selectedDateOverride
    }
    return resolveDefaultSelectedDate(daily, isActiveDay)
  }, [selectedDateOverride, daily, isActiveDay])

  const selectedDay = useMemo(
    () => daily.find((d) => d.date === selectedDate) ?? null,
    [daily, selectedDate],
  )

  const entries = getDayEntries(selectedDay)

  const resolveColorKey = useMemo(
    () => buildActivityColorResolver(activityTypes),
    [activityTypes],
  )

  const leadingEmptyDays = useMemo(() => {
    if (calendarMode !== 'month' || daily.length === 0) return 0
    return getIsoWeekdayMonFirst(daily[0].date)
  }, [calendarMode, daily])

  return (
    <>
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">{title}</h3>
          {headerRight}
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAY_LABELS.map((label) => (
            <span
              key={label}
              className="py-1 ft-text-2xs font-semibold text-[var(--ft-text-muted)]"
            >
              {label}
            </span>
          ))}
        </div>

        <div data-testid={calendarTestId} className="mt-1 grid grid-cols-7 gap-1">
          {Array.from({ length: leadingEmptyDays }, (_, idx) => (
            <div key={`empty-${idx}`} aria-hidden="true" className="h-14 rounded-xl" />
          ))}

          {daily.map((day) => {
            const isSelected = day.date === selectedDate
            const isToday = day.date === todayStr
            const active = isActiveDay(day)
            const dayNum = extractDayOfMonth(day.date)

            return (
              <button
                key={day.date}
                type="button"
                aria-label={getDayAriaLabel(day)}
                aria-pressed={isSelected}
                onClick={() => setSelectedDateOverride(day.date)}
                className={`flex h-14 flex-col items-center justify-between rounded-xl border px-1 py-1.5 transition ${
                  isSelected
                    ? 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                    : active
                      ? 'border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] text-[var(--ft-text-primary)] hover:border-[var(--ft-border-strong)]'
                      : 'border-transparent bg-transparent text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-subtle)]'
                }`}
              >
                <span
                  className={`text-xs tabular-nums ${
                    isToday ? 'font-extrabold underline decoration-[var(--ft-accent)]' : 'font-semibold'
                  }`}
                >
                  {dayNum}
                </span>

                {active ? renderDayIndicators(day, resolveColorKey) : <span aria-hidden="true" className="h-2" />}
              </button>
            )
          })}
        </div>
      </div>

      <div className={STATS_SECTION_CLASS} data-testid={entriesTestId}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)] tabular-nums">
            {getEntriesTitle(selectedDate)}
          </h3>
          <span className="ft-text-xs font-medium text-[var(--ft-text-muted)] tabular-nums">
            {getEntriesCountLabel(selectedDay)}
          </span>
        </div>

        {entries.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-4 text-center text-xs text-[var(--ft-text-muted)]">
            {emptyMessage}
          </p>
        ) : (
          <ul className="space-y-2">
            {entries.map((entry) => {
              const colorKey = resolveColorKey(entry)
              const detailText = formatDetailSummary(entry)
              return (
                <li
                  key={entry.id}
                  className="flex items-start gap-2.5 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2.5"
                >
                  <span
                    data-activity-color={colorKey}
                    aria-hidden="true"
                    className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--ft-at-bar)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--ft-text-primary)]">
                        {entry.name}
                      </span>
                      <span className="ft-text-xs text-[var(--ft-text-muted)] tabular-nums">
                        {formatTimeLabel(entry)}
                      </span>
                    </div>
                    {detailText && (
                      <p className="mt-0.5 text-xs text-[var(--ft-text-secondary)]">
                        {detailText}
                      </p>
                    )}
                    {entry.memo && (
                      <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">{entry.memo}</p>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </>
  )
}
