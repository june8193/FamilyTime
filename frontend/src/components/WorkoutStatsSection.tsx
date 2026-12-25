import { useMemo } from 'react'
import type {
  CalendarMode,
  WorkoutDayEntryItem,
  WorkoutStatsPayload,
} from '../types/stats'
import type { ActivityTypeItem } from '../types/tracker'
import {
  formatDurationSeconds,
  formatSideSummary,
  getPositiveNumber,
} from '../utils/activityCatalog'
import { buildActivityColorResolver, isActivityColorKey } from '../utils/activityColor'
import { extractClockHhMm, formatMinutesAsDuration } from '../utils/stats'
import { EDGE_CARD_SECTION_CLASS, EDGE_STRIP_SECTION_CLASS } from './layoutStyles'
import { StatsCalendarPanel } from './StatsCalendarPanel'

const STATS_SECTION_CLASS = `${EDGE_CARD_SECTION_CLASS} py-4 lg:p-4`
const KPI_TILE_CLASS =
  'min-w-0 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3.5 lg:bg-[var(--ft-bg-surface)] lg:shadow-sm'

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

function formatEntryTimeLabel(entry: WorkoutDayEntryItem): string {
  const start = extractClockHhMm(entry.started_at)
  const end = extractClockHhMm(entry.ended_at)
  if (end && end !== start) {
    if (getPositiveNumber(entry.details.duration_seconds) !== null) {
      return `${start} ~ ${end}`
    }
    if (entry.duration_minutes > 0) {
      return `${start} ~ ${end} (${formatMinutesAsDuration(entry.duration_minutes)})`
    }
  }
  return start
}

const KNOWN_SUMMARY_DETAIL_KEYS = new Set([
  'exercise_name',
  'body_part',
  'sets',
  'reps',
  'duration_seconds',
  'side',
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
  const sideLabel = formatSideSummary(details.side)
  if (sideLabel) {
    parts.push(sideLabel)
  }
  const durationSeconds = getPositiveNumber(details.duration_seconds)
  if (durationSeconds !== null) {
    parts.push(formatDurationSeconds(durationSeconds))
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

export function WorkoutStatsSection({
  workout,
  calendarMode = 'week',
  activityTypes,
  onOpenAiCopy,
}: {
  workout: WorkoutStatsPayload
  calendarMode?: CalendarMode
  activityTypes?: ActivityTypeItem[]
  onOpenAiCopy?: () => void
}) {
  const activityBreakdown = workout.by_activity_type ?? []
  const muscleGroupBreakdown = workout.by_muscle_group ?? []
  const resolveColorKey = useMemo(
    () => buildActivityColorResolver(activityTypes),
    [activityTypes],
  )

  return (
    <>
      <StatsCalendarPanel
        title="운동 캘린더"
        headerRight={
          <span className="ft-text-xs text-[var(--ft-text-muted)]">날짜를 선택해 내역을 확인하세요</span>
        }
        calendarTestId="workout-calendar-grid"
        entriesTestId="workout-selected-day-entries"
        daily={workout.daily}
        calendarMode={calendarMode}
        isActiveDay={(day) => day.workout_count > 0}
        getDayAriaLabel={(day) =>
          `${day.date}${day.workout_count > 0 ? ` (${day.workout_count}건)` : ' (휴식일)'}`
        }
        renderDayIndicators={(day, resolveColorKey) => {
          const activities = day.activities ?? []
          const visibleActivities = activities.slice(0, 4)
          const extraCount = activities.length - visibleActivities.length
          return (
            <div className="flex max-w-full flex-wrap items-center justify-center gap-0.5">
              {visibleActivities.map((act) => {
                const colorKey = resolveColorKey(act)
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
          )
        }}
        getEntriesTitle={(date) => `${date} 운동 내역`}
        getEntriesCountLabel={(day) => (day ? `${day.workout_count}건` : '0건')}
        getDayEntries={(day) => day?.entries ?? []}
        emptyMessage="휴식일 — 기록된 운동이 없습니다."
        activityTypes={activityTypes}
        formatTimeLabel={formatEntryTimeLabel}
        formatDetailSummary={formatEntryDetailSummary}
      />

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

      {/* 3.5 부위별 세트 분포 */}
      <div className={STATS_SECTION_CLASS} data-testid="workout-muscle-group-summary">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">부위별 세트 분포</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">기간 내 부위별 세트 비중</span>
        </div>
        {muscleGroupBreakdown.length === 0 ? (
          <p className="text-xs text-[var(--ft-text-muted)]">기록된 부위별 세트가 없습니다.</p>
        ) : (
          <ul className="space-y-2.5">
            {muscleGroupBreakdown.map((item) => {
              const colorKey = isActivityColorKey(item.color) ? item.color : 'slate'
              const metricParts = [`${item.total_sets}세트`]
              if (item.total_volume_kg > 0) {
                metricParts.push(`${item.total_volume_kg.toLocaleString('ko-KR')}kg`)
              }
              return (
                <li
                  key={item.muscle_group_id !== null ? `mg-${item.muscle_group_id}` : 'mg-unassigned'}
                  className="space-y-1 text-xs"
                >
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
              const colorKey = resolveColorKey(item)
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
