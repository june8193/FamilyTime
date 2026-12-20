import { type ReactNode, useEffect, useMemo, useState } from 'react'
import type { CalendarMode, DailyStatsItem, TrackerStatsResponse } from '../types/stats'
import type { ActivityTypeItem, TrackerCategory } from '../types/tracker'
import { resolveRoutineBlockColor, resolveSubtypeColorOverride } from '../utils/activityColor'
import {
  fetchTrackerStats,
  formatMinutesAsDuration,
  getLocalDateString,
  getMonthBounds,
  getWeekBounds,
  ROUTINE_BLOCK_LEGEND,
  shiftDateString,
  shiftMonthString,
} from '../utils/stats'
import { DietStatsSection } from './DietStatsSection'
import { GeneralStatsSection } from './GeneralStatsSection'
import { RoutineBlockStrip, RoutineHourAxis } from './RoutineBlockStrip'
import { WorkoutStatsSection } from './WorkoutStatsSection'
import {
  EDGE_CARD_SECTION_CLASS,
  EDGE_DIVIDER_STACK_CLASS,
  EDGE_STRIP_SECTION_CLASS,
} from './layoutStyles'

interface StatsDashboardProps {
  trackerId: number
  refreshTrigger: string
  category?: TrackerCategory
  activityTypes?: ActivityTypeItem[]
  active?: boolean
  onOpenAiCopy?: () => void
}

const PRESET_DAYS = [7, 14, 30] as const
type PresetDays = (typeof PRESET_DAYS)[number]

const STATS_SECTION_CLASS = `${EDGE_CARD_SECTION_CLASS} py-4 lg:p-4`

const KPI_TILE_CLASS =
  'min-w-0 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3.5 lg:bg-[var(--ft-bg-surface)] lg:shadow-sm'

const DIAPER_BAR_SERIES: ReadonlyArray<{
  subtype: string
  testId: string
  fallbackClass: string
  getCount: (day: DailyStatsItem) => number
}> = [
  { subtype: '소변', testId: 'daily-diaper-pee-bar', fallbackClass: 'bg-teal-400', getCount: (d) => d.diaper_pee_count },
  { subtype: '대변', testId: 'daily-diaper-poop-bar', fallbackClass: 'bg-amber-700', getCount: (d) => d.diaper_poop_count },
  { subtype: '혼합', testId: 'daily-diaper-mixed-bar', fallbackClass: 'bg-purple-500', getCount: (d) => d.diaper_mixed_count },
]

function DailyBarRow({
  dateLabel,
  summaryLabel,
  summaryWidthClass = 'sm:w-24',
  children,
}: {
  dateLabel: string
  summaryLabel: string
  summaryWidthClass?: string
  children: ReactNode
}) {
  return (
    <li className="flex flex-col gap-1.5 text-xs sm:flex-row sm:items-center sm:gap-2">
      <div className="flex items-baseline justify-between gap-2 sm:contents">
        <span className="w-10 shrink-0 ft-text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums sm:order-1">
          {dateLabel}
        </span>
        <span
          className={`min-w-0 text-right ft-text-xs font-medium text-[var(--ft-text-secondary)] tabular-nums sm:order-3 sm:shrink-0 ${summaryWidthClass}`}
        >
          {summaryLabel}
        </span>
      </div>
      <div
        aria-hidden="true"
        className="flex h-4 w-full overflow-hidden rounded-md bg-[var(--ft-bg-muted)] sm:order-2 sm:w-auto sm:flex-1"
      >
        {children}
      </div>
    </li>
  )
}

function useStatsPeriodController(isCalendarCategory: boolean) {
  const [days, setDays] = useState<PresetDays>(7)
  const [endDate, setEndDate] = useState<string>(() => getLocalDateString())
  const [calendarMode, setCalendarMode] = useState<CalendarMode>('week')
  const [anchorDate, setAnchorDate] = useState<string>(() => getLocalDateString())

  const calendarRange = useMemo(() => {
    if (calendarMode === 'month') {
      const m = getMonthBounds(anchorDate)
      return { startDate: m.startDate, endDate: m.endDate, days: m.days, label: m.monthLabel }
    }
    const w = getWeekBounds(anchorDate)
    return { startDate: w.startDate, endDate: w.endDate, days: 7, label: `${w.startDate} ~ ${w.endDate}` }
  }, [calendarMode, anchorDate])

  const shiftPeriod = (direction: -1 | 1) => {
    if (isCalendarCategory) {
      setAnchorDate((prev) =>
        calendarMode === 'month'
          ? shiftMonthString(prev, direction)
          : shiftDateString(prev, direction * 7),
      )
      return
    }
    setEndDate((prev) => shiftDateString(prev, direction * days))
  }

  const queryParams = isCalendarCategory
    ? { startDate: calendarRange.startDate, endDate: calendarRange.endDate, days: calendarRange.days }
    : { days, endDate }

  const keyPart = isCalendarCategory
    ? `cal:${calendarMode}:${calendarRange.startDate}:${calendarRange.endDate}`
    : `${days}:${endDate}`

  return {
    days,
    setDays,
    endDate,
    calendarMode,
    setCalendarMode,
    calendarRange,
    shiftPeriod,
    queryParams,
    keyPart,
  }
}

export function StatsDashboard({
  trackerId,
  refreshTrigger,
  category,
  activityTypes,
  active = true,
  onOpenAiCopy,
}: StatsDashboardProps) {
  const [stats, setStats] = useState<TrackerStatsResponse | null>(null)
  const [loadedKey, setLoadedKey] = useState<string | null>(null)

  const resolvedCategory = category ?? stats?.category
  const isCalendarCategory = resolvedCategory === 'workout' || resolvedCategory === 'diet'
  const period = useStatsPeriodController(isCalendarCategory)
  const requestKey = `${trackerId}:${period.keyPart}:${refreshTrigger}`
  const loading = loadedKey !== requestKey

  useEffect(() => {
    if (!active || loadedKey === requestKey) return
    let cancelled = false
    async function load() {
      const data = await fetchTrackerStats(trackerId, period.queryParams)
      if (!cancelled) {
        setStats(data)
        setLoadedKey(requestKey)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [active, loadedKey, trackerId, period.queryParams, requestKey])

  const maxSleepMinutes = useMemo(() => {
    if (!stats) return 60
    return Math.max(60, ...stats.daily.map((d) => d.total_sleep_minutes))
  }, [stats])

  const maxFormulaMl = useMemo(() => {
    if (!stats) return 100
    return Math.max(100, ...stats.daily.map((d) => d.formula_ml))
  }, [stats])

  const maxDiaperCount = useMemo(() => {
    if (!stats) return 1
    return Math.max(1, ...stats.daily.map((d) => d.diaper_total_count))
  }, [stats])

  const routineDaysToDisplay = useMemo(() => {
    if (!stats) return []
    return stats.routine_days.slice(-14).toReversed()
  }, [stats])

  const nightSleepColor = resolveRoutineBlockColor({ kind: 'night_sleep' }, activityTypes)
  const napSleepColor = resolveRoutineBlockColor({ kind: 'nap_sleep' }, activityTypes)
  const formulaColor = resolveRoutineBlockColor({ kind: 'formula' }, activityTypes)

  return (
    <section
      data-testid="stats-dashboard"
      className={EDGE_DIVIDER_STACK_CLASS}
    >
      <div className={`flex flex-wrap items-center justify-between gap-2.5 ${EDGE_CARD_SECTION_CLASS} py-3 sm:gap-3`}>
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={isCalendarCategory ? '캘린더 보기 전환' : '조회 기간 프리셋'}
        >
          {(isCalendarCategory
            ? ([
                { key: 'week', label: '주간', active: period.calendarMode === 'week', onSelect: () => period.setCalendarMode('week') },
                { key: 'month', label: '월간', active: period.calendarMode === 'month', onSelect: () => period.setCalendarMode('month') },
              ] as const)
            : PRESET_DAYS.map((preset) => ({
                key: String(preset),
                label: `${preset}일`,
                active: period.days === preset,
                onSelect: () => period.setDays(preset),
              }))
          ).map((btn) => (
            <button
              key={btn.key}
              type="button"
              aria-pressed={btn.active}
              onClick={btn.onSelect}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold tabular-nums transition ${
                btn.active
                  ? 'bg-[var(--ft-accent)] text-white'
                  : 'bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex max-w-full items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            aria-label="이전 기간"
            onClick={() => period.shiftPeriod(-1)}
            className="shrink-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 text-xs font-bold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
          >
            &lt;
          </button>
          <span className="whitespace-nowrap text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums">
            {isCalendarCategory
              ? period.calendarRange.label
              : stats
                ? `${stats.start_date} ~ ${stats.end_date}`
                : period.endDate}
          </span>
          <button
            type="button"
            aria-label="다음 기간"
            onClick={() => period.shiftPeriod(1)}
            className="shrink-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 text-xs font-bold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
          >
            &gt;
          </button>
        </div>
      </div>

      {loading && !stats && (
        <div className="bg-[var(--ft-bg-surface)] p-6 text-center text-xs text-[var(--ft-text-muted)] lg:rounded-2xl lg:border lg:border-[var(--ft-border)] lg:shadow-sm">
          통계를 불러오는 중...
        </div>
      )}

      {stats && stats.category === 'workout' && stats.workout && (
        <WorkoutStatsSection
          workout={stats.workout}
          calendarMode={period.calendarMode}
          activityTypes={activityTypes}
          onOpenAiCopy={onOpenAiCopy}
        />
      )}

      {stats && stats.category === 'diet' && stats.diet && (
        <DietStatsSection
          diet={stats.diet}
          calendarMode={period.calendarMode}
          activityTypes={activityTypes}
        />
      )}

      {stats && stats.category === 'general' && stats.general && (
        <GeneralStatsSection general={stats.general} />
      )}

      {stats && (!stats.category || stats.category === 'babycare') && stats.kpi && (
        <>
          {/* 1. 핵심 요약 KPI 카드 */}
          <div className={EDGE_STRIP_SECTION_CLASS}>
            <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 min-[360px]:gap-3 sm:grid-cols-4">
              <div className={KPI_TILE_CLASS}>
                <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">일 평균 총 수면시간</p>
                <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
                  {formatMinutesAsDuration(stats.kpi.avg_daily_sleep_minutes)}
                </p>
              </div>
              <div className={KPI_TILE_CLASS}>
                <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">평균 밤잠 입면 · 기상</p>
                <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
                  {stats.kpi.avg_night_bedtime && stats.kpi.avg_night_waketime
                    ? `${stats.kpi.avg_night_bedtime} ~ ${stats.kpi.avg_night_waketime}`
                    : '-'}
                </p>
              </div>
              <div className={KPI_TILE_CLASS}>
                <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">평균 식사 간격</p>
                <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
                  {stats.kpi.avg_meal_interval_minutes !== null
                    ? formatMinutesAsDuration(stats.kpi.avg_meal_interval_minutes)
                    : '-'}
                </p>
              </div>
              <div className={KPI_TILE_CLASS}>
                <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">일 평균 분유량</p>
                <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
                  {stats.kpi.avg_daily_formula_ml}ml
                </p>
              </div>
            </div>
          </div>

          {/* 2. 24시간 일과 블록 차트 */}
          <div className={STATS_SECTION_CLASS}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">24시간 일과 블록</h3>
              <div className="flex flex-wrap items-center gap-2 ft-text-xs text-[var(--ft-text-secondary)]">
                {ROUTINE_BLOCK_LEGEND.map((item) => (
                  <span key={item.kind} className="inline-flex items-center gap-1">
                    <span
                      data-testid={`routine-legend-${item.kind}`}
                      data-activity-color={resolveRoutineBlockColor({ kind: item.kind }, activityTypes)}
                      className="h-2.5 w-2.5 rounded-sm bg-[var(--ft-at-bar)]"
                    />{' '}
                    {item.label}
                  </span>
                ))}
              </div>
            </div>

            <div className="mb-1.5 pl-12">
              <RoutineHourAxis />
            </div>

            <div className="space-y-1.5">
              {routineDaysToDisplay.map((day) => (
                <div key={day.date} className="flex items-center gap-2">
                  <span className="w-10 shrink-0 ft-text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums">
                    {day.label}
                  </span>
                  <RoutineBlockStrip blocks={day.blocks} activityTypes={activityTypes} />
                </div>
              ))}
            </div>
          </div>

          {/* 3. 일별 수면 추이 (낮잠/밤잠 누적 막대) */}
          <div className={STATS_SECTION_CLASS}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">일별 수면 추이</h3>
              <span className="ft-text-xs text-[var(--ft-text-muted)]">밤잠 / 낮잠 누적</span>
            </div>
            <ul className="space-y-2">
              {stats.daily.map((day) => (
                <DailyBarRow
                  key={day.date}
                  dateLabel={day.label}
                  summaryLabel={`${formatMinutesAsDuration(day.total_sleep_minutes)} (밤잠 ${formatMinutesAsDuration(day.night_sleep_minutes)} · 낮잠 ${formatMinutesAsDuration(day.nap_sleep_minutes)})`}
                  summaryWidthClass="sm:w-52"
                >
                  <div
                    data-testid="daily-sleep-night-bar"
                    data-activity-color={nightSleepColor}
                    className="bg-[var(--ft-at-bar)]"
                    style={{ width: `${(day.night_sleep_minutes / maxSleepMinutes) * 100}%` }}
                  />
                  <div
                    data-testid="daily-sleep-nap-bar"
                    data-activity-color={napSleepColor}
                    className="bg-[var(--ft-at-bar)]"
                    style={{ width: `${(day.nap_sleep_minutes / maxSleepMinutes) * 100}%` }}
                  />
                </DailyBarRow>
              ))}
            </ul>
          </div>

          {/* 4. 일별 분유량 · 식사 횟수 추이 */}
          <div className={STATS_SECTION_CLASS}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">일별 분유량 · 식사 횟수 추이</h3>
              <span className="ft-text-xs text-[var(--ft-text-muted)]">ml / 통합 식사 횟수</span>
            </div>
            <ul className="space-y-2">
              {stats.daily.map((day) => (
                <DailyBarRow
                  key={day.date}
                  dateLabel={day.label}
                  summaryLabel={`${day.formula_ml}ml · ${day.meal_count}회`}
                  summaryWidthClass="sm:w-24"
                >
                  <div
                    data-testid="daily-formula-bar"
                    data-activity-color={formulaColor}
                    className="bg-[var(--ft-at-bar)]"
                    style={{ width: `${(day.formula_ml / maxFormulaMl) * 100}%` }}
                  />
                </DailyBarRow>
              ))}
            </ul>
          </div>

          {/* 5. 일별 기저귀 추이 */}
          <div className={STATS_SECTION_CLASS}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">일별 기저귀 추이</h3>
              <span className="ft-text-xs text-[var(--ft-text-muted)]">소변 / 대변 / 혼합</span>
            </div>
            <ul className="space-y-2">
              {stats.daily.map((day) => (
                <DailyBarRow
                  key={day.date}
                  dateLabel={day.label}
                  summaryLabel={`${day.diaper_total_count}회 (소변 ${day.diaper_pee_count} · 대변 ${day.diaper_poop_count} · 혼합 ${day.diaper_mixed_count})`}
                  summaryWidthClass="sm:w-48"
                >
                  {DIAPER_BAR_SERIES.map((series) => {
                    const customColor = resolveSubtypeColorOverride('diaper', series.subtype, activityTypes)
                    return (
                      <div
                        key={series.subtype}
                        data-testid={series.testId}
                        data-activity-color={customColor}
                        className={customColor ? 'bg-[var(--ft-at-bar)]' : series.fallbackClass}
                        style={{ width: `${(series.getCount(day) / maxDiaperCount) * 100}%` }}
                      />
                    )
                  })}
                </DailyBarRow>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}
