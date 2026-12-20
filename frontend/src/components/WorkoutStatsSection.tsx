import { useMemo, useState } from 'react'
import type {
  WorkoutDailyItem,
  WorkoutDayEntryItem,
  WorkoutStatsPayload,
} from '../types/stats'
import type { ActivityTypeItem } from '../types/tracker'
import { type ActivityColorKey, resolveActivityTypeColor } from '../utils/activityColor'
import {
  formatMinutesAsDuration,
  getIsoWeekdayMonFirst,
  getLocalDateString,
} from '../utils/stats'
import { EDGE_CARD_SECTION_CLASS, EDGE_STRIP_SECTION_CLASS } from './layoutStyles'

const STATS_SECTION_CLASS = `${EDGE_CARD_SECTION_CLASS} py-4 lg:p-4`
const KPI_TILE_CLASS =
  'min-w-0 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3.5 lg:bg-[var(--ft-bg-surface)] lg:shadow-sm'
const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const

function formatBenchmarkNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100
  return rounded.toLocaleString('ko-KR', { maximumFractionDigits: 2 })
}

function formatBenchmarkValue(value: number, unit: string): string {
  return `${formatBenchmarkNumber(value)}${unit}`
}

function formatBenchmarkDelta(delta: number | null, unit: string): string | null {
  if (delta === null) return null
  const rounded = Math.round(delta * 100) / 100
  if (rounded > 0) return `+${formatBenchmarkNumber(rounded)}${unit}`
  if (rounded < 0) return `${formatBenchmarkNumber(rounded)}${unit}`
  return `0${unit}`
}

function extractClockHhMm(isoTimestamp: string): string {
  const match = /T(\d{2}:\d{2})/.exec(isoTimestamp)
  return match ? match[1] : isoTimestamp
}

function extractDayOfMonth(isoDate: string): number {
  const [, , dayPart] = isoDate.split('-')
  return Number(dayPart)
}

function formatEntryTimeLabel(entry: WorkoutDayEntryItem): string {
  const start = extractClockHhMm(entry.started_at)
  const end = extractClockHhMm(entry.ended_at)
  if (entry.duration_minutes > 0 && end && end !== start) {
    return `${start} ~ ${end} (${formatMinutesAsDuration(entry.duration_minutes)})`
  }
  return start
}

const KNOWN_SUMMARY_DETAIL_KEYS = new Set([
  'exercise_name',
  'body_part',
  'sets',
  'reps',
  'distance_km',
  'calories_kcal',
  'is_benchmark',
  'metric_value',
  'unit',
])

function formatBenchmarkSummary(entry: WorkoutDayEntryItem): string | null {
  const { details } = entry
  if (details.is_benchmark !== true && entry.code !== 'benchmark') return null
  const val = details.metric_value
  if (typeof val !== 'number') return null
  const unit = typeof details.unit === 'string' ? details.unit : ''
  const ex = typeof details.exercise_name === 'string' ? details.exercise_name.trim() : ''
  const formatted = formatBenchmarkValue(val, unit)
  return ex ? `${ex} ${formatted}` : formatted
}

function formatEntryDetailSummary(entry: WorkoutDayEntryItem): string | null {
  const benchmarkText = formatBenchmarkSummary(entry)
  if (benchmarkText !== null) return benchmarkText

  const { details } = entry
  const parts: string[] = []
  if (typeof details.exercise_name === 'string' && details.exercise_name.trim()) {
    parts.push(details.exercise_name.trim())
  }
  if (Array.isArray(details.sets) && details.sets.length > 0) {
    parts.push(`${details.sets.length}세트`)
  } else if (typeof details.reps === 'number' && details.reps > 0) {
    parts.push(`${details.reps}회`)
  }
  if (typeof details.distance_km === 'number' && details.distance_km > 0) {
    parts.push(`${details.distance_km}km`)
  }
  if (typeof details.calories_kcal === 'number' && details.calories_kcal > 0) {
    parts.push(`${details.calories_kcal}kcal`)
  }
  for (const [key, val] of Object.entries(details)) {
    if (KNOWN_SUMMARY_DETAIL_KEYS.has(key) || val === null || val === undefined || val === '') {
      continue
    }
    parts.push(typeof val === 'boolean' ? (val ? key : '') : String(val))
  }
  const filtered = parts.filter(Boolean)
  return filtered.length > 0 ? filtered.join(' · ') : null
}

function getActivityColorKey(
  item: { activity_type_id: number; code: string; color?: string | null },
  activityColorById: ReadonlyMap<number, ActivityTypeItem>,
): ActivityColorKey {
  const source = activityColorById.get(item.activity_type_id)
  return resolveActivityTypeColor({
    code: item.code,
    color: item.color ?? source?.color,
  })
}

function resolveDefaultSelectedDate(daily: readonly WorkoutDailyItem[]): string {
  if (daily.length === 0) return getLocalDateString()
  const todayStr = getLocalDateString()
  if (daily.some((d) => d.date === todayStr)) return todayStr
  const lastActive = daily.findLast((d) => d.workout_count > 0)
  return lastActive ? lastActive.date : daily[daily.length - 1].date
}

export function WorkoutStatsSection({
  workout,
  calendarMode = 'week',
  activityTypes,
  onOpenAiCopy,
}: {
  workout: WorkoutStatsPayload
  calendarMode?: 'week' | 'month'
  activityTypes?: ActivityTypeItem[]
  onOpenAiCopy?: () => void
}) {
  const [selectedDateOverride, setSelectedDateOverride] = useState<string | null>(null)
  const todayStr = getLocalDateString()

  const activityColorById = useMemo(
    () => new Map((activityTypes ?? []).map((at) => [at.id, at])),
    [activityTypes],
  )

  const selectedDate = useMemo(() => {
    if (selectedDateOverride && workout.daily.some((d) => d.date === selectedDateOverride)) {
      return selectedDateOverride
    }
    return resolveDefaultSelectedDate(workout.daily)
  }, [selectedDateOverride, workout.daily])

  const selectedDay = useMemo(
    () => workout.daily.find((d) => d.date === selectedDate) ?? null,
    [workout.daily, selectedDate],
  )

  const leadingEmptyDays = useMemo(() => {
    if (calendarMode !== 'month' || workout.daily.length === 0) return 0
    return getIsoWeekdayMonFirst(workout.daily[0].date)
  }, [calendarMode, workout.daily])

  const activityBreakdown = workout.by_activity_type ?? []

  return (
    <>
      {/* 1. 주간/월간 운동 캘린더 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">운동 캘린더</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">날짜를 선택해 내역을 확인하세요</span>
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

        <div
          data-testid="workout-calendar-grid"
          className="mt-1 grid grid-cols-7 gap-1"
        >
          {Array.from({ length: leadingEmptyDays }, (_, idx) => (
            <div key={`empty-${idx}`} aria-hidden="true" className="h-14 rounded-xl" />
          ))}

          {workout.daily.map((day) => {
            const isSelected = day.date === selectedDate
            const isToday = day.date === todayStr
            const activities = day.activities ?? []
            const hasWorkout = day.workout_count > 0
            const dayNum = extractDayOfMonth(day.date)
            const visibleActivities = activities.slice(0, 4)
            const extraCount = activities.length - visibleActivities.length

            return (
              <button
                key={day.date}
                type="button"
                aria-label={`${day.date}${hasWorkout ? ` (${day.workout_count}건)` : ' (휴식일)'}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedDateOverride(day.date)}
                className={`flex h-14 flex-col items-center justify-between rounded-xl border px-1 py-1.5 transition ${
                  isSelected
                    ? 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                    : hasWorkout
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

                {hasWorkout ? (
                  <div className="flex max-w-full flex-wrap items-center justify-center gap-0.5">
                    {visibleActivities.map((act) => {
                      const colorKey = getActivityColorKey(act, activityColorById)
                      return (
                        <span
                          key={`${day.date}-${act.activity_type_id}-${act.code}`}
                          data-activity-color={colorKey}
                          title={`${act.name} ${act.count}회`}
                          className="h-2 w-2 rounded-full bg-[var(--ft-at-bar)]"
                        />
                      )
                    })}
                    {extraCount > 0 && (
                      <span className="ft-text-2xs font-bold text-[var(--ft-text-muted)]">
                        +{extraCount}
                      </span>
                    )}
                  </div>
                ) : (
                  <span aria-hidden="true" className="h-2" />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. 선택 날짜 운동 내역 */}
      <div className={STATS_SECTION_CLASS} data-testid="workout-selected-day-entries">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)] tabular-nums">
            {selectedDate} 운동 내역
          </h3>
          <span className="ft-text-xs font-medium text-[var(--ft-text-muted)] tabular-nums">
            {selectedDay ? `${selectedDay.workout_count}건` : '0건'}
          </span>
        </div>

        {!selectedDay || (selectedDay.entries ?? []).length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-4 text-center text-xs text-[var(--ft-text-muted)]">
            휴식일 — 기록된 운동이 없습니다.
          </p>
        ) : (
          <ul className="space-y-2">
            {(selectedDay.entries ?? []).map((entry) => {
              const colorKey = getActivityColorKey(entry, activityColorById)
              const detailText = formatEntryDetailSummary(entry)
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
                        {formatEntryTimeLabel(entry)}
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

      {/* 3. 기간 요약 KPI 카드 */}
      <div className={EDGE_STRIP_SECTION_CLASS}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">기간 요약</h3>
          {onOpenAiCopy && (
            <button
              type="button"
              onClick={onOpenAiCopy}
              className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-accent-soft)] px-2.5 py-1 ft-text-xs font-semibold text-[var(--ft-accent-text)] hover:opacity-90"
            >
              AI 운동 복사
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">운동 일수</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {workout.kpi.active_days}일
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">연속 달성</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {workout.kpi.streak_days ?? 0}일
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">총 기록</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {workout.kpi.total_workouts}건
            </p>
          </div>
        </div>
      </div>

      {/* 4. 활동별 요약 */}
      <div className={STATS_SECTION_CLASS} data-testid="workout-activity-summary">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">활동별 요약</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">기간 내 활동 분포</span>
        </div>
        {activityBreakdown.length === 0 ? (
          <p className="text-xs text-[var(--ft-text-muted)]">기록된 활동이 없습니다.</p>
        ) : (
          <ul className="space-y-2.5">
            {activityBreakdown.map((item) => {
              const colorKey = getActivityColorKey(item, activityColorById)
              const metricParts = [`${item.count}회`]
              if (item.total_sets > 0) {
                metricParts.push(`${item.total_sets}세트`)
              } else if (item.total_reps > 0) {
                metricParts.push(`${item.total_reps}회 수행`)
              }
              if (item.total_duration_minutes > 0) {
                metricParts.push(formatMinutesAsDuration(item.total_duration_minutes))
              }
              return (
                <li key={`${item.activity_type_id}-${item.code}`} className="space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5 font-semibold text-[var(--ft-text-primary)]">
                      <span
                        data-activity-color={colorKey}
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--ft-at-bar)]"
                      />
                      <span className="truncate">{item.name}</span>
                    </span>
                    <span className="shrink-0 ft-text-xs font-medium text-[var(--ft-text-secondary)] tabular-nums">
                      {metricParts.join(' · ')} ({item.share_pct}%)
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--ft-bg-muted)]"
                  >
                    <div
                      data-activity-color={colorKey}
                      className="rounded-full bg-[var(--ft-at-bar)]"
                      style={{ width: `${Math.min(100, item.share_pct)}%` }}
                    />
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {/* 5. 종목별 기록 측정(PR) */}
      <div className={STATS_SECTION_CLASS} data-testid="workout-benchmark-pr-card">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">종목별 기록 측정(PR)</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">전체 누적 기준</span>
        </div>
        {!workout.benchmarks || workout.benchmarks.length === 0 ? (
          <p className="text-xs text-[var(--ft-text-muted)]">기록된 측정 기록이 없습니다.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {workout.benchmarks.map((item) => {
              const deltaLabel = formatBenchmarkDelta(item.delta, item.unit)
              const deltaToneClass =
                item.delta !== null && item.delta > 0
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : item.delta !== null && item.delta < 0
                    ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : 'bg-[var(--ft-bg-muted)] text-[var(--ft-text-muted)]'
              return (
                <li
                  key={`${item.exercise_name}:${item.unit}`}
                  className={KPI_TILE_CLASS}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-[var(--ft-text-primary)]">
                        {item.exercise_name}
                      </p>
                      <p className="ft-text-xs text-[var(--ft-text-muted)] tabular-nums">
                        총 {item.test_count}회 측정
                      </p>
                    </div>
                    {deltaLabel !== null && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 ft-text-xs font-semibold tabular-nums ${deltaToneClass}`}
                      >
                        {deltaLabel}
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-[var(--ft-border)] pt-2">
                    <div>
                      <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">최고 (PR)</p>
                      <p className="mt-0.5 text-sm font-extrabold text-[var(--ft-text-primary)] tabular-nums">
                        {formatBenchmarkValue(item.best_value, item.unit)}
                      </p>
                      <p className="ft-text-2xs text-[var(--ft-text-muted)] tabular-nums">
                        {item.best_date}
                      </p>
                    </div>
                    <div>
                      <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">최근</p>
                      <p className="mt-0.5 text-sm font-bold text-[var(--ft-text-secondary)] tabular-nums">
                        {formatBenchmarkValue(item.latest_value, item.unit)}
                      </p>
                      <p className="ft-text-2xs text-[var(--ft-text-muted)] tabular-nums">
                        {item.latest_date}
                      </p>
                    </div>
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
