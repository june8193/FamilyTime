import { useMemo, type ReactNode } from 'react'
import type { CalendarMode, DietDailyItem, DietDayEntryItem, DietStatsPayload } from '../types/stats'
import type { ActivityTypeItem } from '../types/tracker'
import { extractClockHhMm } from '../utils/stats'
import { EDGE_CARD_SECTION_CLASS, EDGE_STRIP_SECTION_CLASS } from './layoutStyles'
import { StatsCalendarPanel } from './StatsCalendarPanel'

const STATS_SECTION_CLASS = `${EDGE_CARD_SECTION_CLASS} py-4 lg:p-4`
const KPI_TILE_CLASS =
  'min-w-0 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3.5 lg:bg-[var(--ft-bg-surface)] lg:shadow-sm'

interface DietIndicator {
  key: 'meal' | 'water' | 'alcohol'
  label: string
  colorClass: string
}

function getDietDayIndicators(day: DietDailyItem): DietIndicator[] {
  const indicators: DietIndicator[] = []
  const mealAndSnack = day.meal_count + day.snack_count
  if (mealAndSnack > 0) {
    indicators.push({ key: 'meal', label: `식사·간식 ${mealAndSnack}건`, colorClass: 'bg-emerald-500' })
  }
  if (day.water_ml > 0) {
    indicators.push({ key: 'water', label: `수분 ${day.water_ml}ml`, colorClass: 'bg-sky-500' })
  }
  if (day.alcohol_count > 0) {
    indicators.push({ key: 'alcohol', label: `음주 ${day.alcohol_count}건`, colorClass: 'bg-rose-500' })
  }
  return indicators
}

function hasDietEntries(day: DietDailyItem): boolean {
  return day.meal_count + day.snack_count > 0 || day.water_ml > 0 || day.alcohol_count > 0
}

function buildDayAriaLabel(day: DietDailyItem): string {
  const indicators = getDietDayIndicators(day)
  return indicators.length > 0
    ? `${day.date} (${indicators.map((i) => i.label).join(', ')})`
    : `${day.date} (기록 없음)`
}

function formatDietEntryDetail(entry: DietDayEntryItem): string | null {
  const { details } = entry
  const parts: string[] = []
  if (entry.code === 'meal') {
    if (typeof details.meal_type === 'string' && details.meal_type.trim()) {
      parts.push(details.meal_type.trim())
    }
    if (typeof details.menu === 'string' && details.menu.trim()) {
      parts.push(details.menu.trim())
    }
  } else if (entry.code === 'snack') {
    if (typeof details.snack_type === 'string' && details.snack_type.trim()) {
      parts.push(details.snack_type.trim())
    }
    if (typeof details.menu === 'string' && details.menu.trim()) {
      parts.push(details.menu.trim())
    }
  } else if (entry.code === 'water') {
    if (typeof details.amount_ml === 'number' && details.amount_ml > 0) {
      parts.push(`${details.amount_ml.toLocaleString('ko-KR')}ml`)
    }
  } else if (entry.code === 'alcohol') {
    if (typeof details.drink_type === 'string' && details.drink_type.trim()) {
      parts.push(details.drink_type.trim())
    }
    if (typeof details.amount === 'string' && details.amount.trim()) {
      parts.push(details.amount.trim())
    }
  }

  if (typeof details.calories_kcal === 'number' && details.calories_kcal > 0) {
    parts.push(`${details.calories_kcal.toLocaleString('ko-KR')}kcal`)
  }
  return parts.length > 0 ? parts.join(' · ') : null
}

function DietBarRow({
  label,
  summaryLabel,
  summaryWidthClass = 'sm:w-36',
  children,
}: {
  label: string
  summaryLabel: string
  summaryWidthClass?: string
  children: ReactNode
}) {
  return (
    <li className="flex flex-col gap-1.5 text-xs sm:flex-row sm:items-center sm:gap-2">
      <div className="flex items-baseline justify-between gap-2 sm:contents">
        <span className="w-12 shrink-0 ft-text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums sm:order-1">
          {label}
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

export function DietStatsSection({
  diet,
  calendarMode = 'week',
  activityTypes,
}: {
  diet: DietStatsPayload
  calendarMode?: CalendarMode
  activityTypes?: ActivityTypeItem[]
}) {
  const maxMonthlyAlcoholDays = useMemo(
    () => Math.max(1, ...diet.monthly_alcohol.map((m) => m.alcohol_days)),
    [diet.monthly_alcohol],
  )
  const maxDailyWater = useMemo(
    () => Math.max(1, ...diet.daily.map((d) => d.water_ml)),
    [diet.daily],
  )
  const maxDailyIntakeCount = useMemo(
    () => Math.max(1, ...diet.daily.map((d) => d.meal_count + d.snack_count)),
    [diet.daily],
  )
  const hasAnyWater = diet.kpi.total_water_ml > 0

  return (
    <>
      <StatsCalendarPanel
        title="식단 캘린더"
        headerRight={
          <div className="flex items-center gap-2.5 ft-text-xs text-[var(--ft-text-muted)]">
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />
              식사
            </span>
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-sky-500" />
              수분
            </span>
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-rose-500" />
              음주
            </span>
          </div>
        }
        calendarTestId="diet-calendar-grid"
        entriesTestId="diet-selected-day-entries"
        daily={diet.daily}
        calendarMode={calendarMode}
        isActiveDay={hasDietEntries}
        getDayAriaLabel={buildDayAriaLabel}
        renderDayIndicators={(day) => (
          <div className="flex items-center justify-center gap-1">
            {getDietDayIndicators(day).map((ind) => (
              <span
                key={ind.key}
                data-diet-indicator={ind.key}
                title={ind.label}
                className={`h-2 w-2 rounded-full ${ind.colorClass}`}
              />
            ))}
          </div>
        )}
        getEntriesTitle={(date) => `${date} 식단 내역`}
        getEntriesCountLabel={(day) => `${(day?.entries ?? []).length}건`}
        getDayEntries={(day) => day?.entries ?? []}
        emptyMessage="기록된 식단 내역이 없습니다."
        activityTypes={activityTypes}
        formatTimeLabel={(entry) => extractClockHhMm(entry.started_at)}
        formatDetailSummary={formatDietEntryDetail}
      />

      {/* 1. 식단 · 음주 핵심 KPI 카드 */}
      <div className={EDGE_STRIP_SECTION_CLASS}>
        <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 min-[360px]:gap-3 sm:grid-cols-4">
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">이번 주 음주</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {diet.kpi.this_week_alcohol_days}일
            </p>
            <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)] tabular-nums">
              {diet.kpi.this_week_alcohol_count}건
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">이번 달 음주</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {diet.kpi.this_month_alcohol_days}일
            </p>
            <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)] tabular-nums">
              {diet.kpi.this_month_alcohol_count}건
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">일평균 수분</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {diet.kpi.avg_daily_water_ml.toLocaleString('ko-KR')}ml
            </p>
            <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)] tabular-nums">
              총 {diet.kpi.total_water_ml.toLocaleString('ko-KR')}ml
            </p>
          </div>
          {diet.kpi.calorie_recorded_days > 0 && diet.kpi.avg_recorded_day_calories_kcal !== null ? (
            <div className={KPI_TILE_CLASS}>
              <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">일평균 칼로리</p>
              <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
                {diet.kpi.avg_recorded_day_calories_kcal.toLocaleString('ko-KR')}kcal
              </p>
              <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)] tabular-nums">
                총 {diet.kpi.total_calories_kcal.toLocaleString('ko-KR')}kcal
              </p>
            </div>
          ) : (
            <div className={KPI_TILE_CLASS}>
              <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">식사 · 간식</p>
              <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
                {diet.kpi.total_meals + diet.kpi.total_snacks}건
              </p>
              <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)] tabular-nums">
                기록 {diet.kpi.active_days}일
              </p>
            </div>
          )}
        </div>
      </div>

      {/* 2. 주별 음주 빈도 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">주별 음주 빈도</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">음주 일수 기준 (보조: 건수)</span>
        </div>
        <ul className="space-y-2">
          {diet.weekly.map((week) => (
            <DietBarRow
              key={week.week_start}
              label={week.label}
              summaryLabel={`${week.alcohol_days}일 · ${week.alcohol_count}건`}
              summaryWidthClass="sm:w-28"
            >
              <div
                className="bg-rose-500"
                style={{ width: `${Math.min(100, (week.alcohol_days / 7) * 100)}%` }}
              />
            </DietBarRow>
          ))}
        </ul>
      </div>

      {/* 3. 최근 6개월 음주 추이 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">최근 6개월 음주 추이</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">월별 음주 일수</span>
        </div>
        <ul className="space-y-2">
          {diet.monthly_alcohol.map((month) => (
            <DietBarRow
              key={month.month}
              label={month.label}
              summaryLabel={`${month.alcohol_days}일 · ${month.alcohol_count}건`}
              summaryWidthClass="sm:w-28"
            >
              <div
                className="bg-amber-500"
                style={{ width: `${(month.alcohol_days / maxMonthlyAlcoholDays) * 100}%` }}
              />
            </DietBarRow>
          ))}
        </ul>
      </div>

      {/* 4. 주종별 분포 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">주종별 분포</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">
            기간 음주 {diet.kpi.alcohol_days}일 · {diet.kpi.alcohol_count}건
          </span>
        </div>
        {diet.drink_types.length === 0 ? (
          <p className="text-xs text-[var(--ft-text-muted)]">기록된 음주가 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {diet.drink_types.map((dt) => (
              <DietBarRow
                key={dt.drink_type}
                label={dt.drink_type}
                summaryLabel={`${dt.count}건 · ${dt.days}일 (${dt.share_pct}%)`}
                summaryWidthClass="sm:w-40"
              >
                <div className="bg-indigo-500" style={{ width: `${dt.share_pct}%` }} />
              </DietBarRow>
            ))}
          </ul>
        )}
      </div>

      {/* 5. 일별 수분 · 식사 · 칼로리 추이 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">일별 수분 · 식사 · 칼로리 추이</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">
            {hasAnyWater ? '수분(ml) 기준' : '식사·간식 건수'}
          </span>
        </div>
        <ul className="space-y-2">
          {diet.daily.map((day) => {
            const pct = hasAnyWater
              ? (day.water_ml / maxDailyWater) * 100
              : ((day.meal_count + day.snack_count) / maxDailyIntakeCount) * 100
            const baseSummary = `${day.water_ml.toLocaleString('ko-KR')}ml · 식사 ${day.meal_count} · 간식 ${day.snack_count}`
            const summaryLabel = day.has_calories
              ? `${baseSummary} · ${day.calories_kcal.toLocaleString('ko-KR')}kcal`
              : baseSummary
            return (
              <DietBarRow
                key={day.date}
                label={day.label}
                summaryLabel={summaryLabel}
                summaryWidthClass="sm:w-56"
              >
                <div className="bg-sky-500" style={{ width: `${pct}%` }} />
              </DietBarRow>
            )
          })}
        </ul>
      </div>

      {/* 6. 식사 구분별 분포 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">식사 구분별 분포</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">총 {diet.kpi.total_meals}건</span>
        </div>
        {diet.meal_types.length === 0 ? (
          <p className="text-xs text-[var(--ft-text-muted)]">기록된 식사가 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {diet.meal_types.map((mt) => (
              <DietBarRow
                key={mt.meal_type}
                label={mt.meal_type}
                summaryLabel={`${mt.count}건 (${mt.share_pct}%)`}
                summaryWidthClass="sm:w-28"
              >
                <div className="bg-emerald-500" style={{ width: `${mt.share_pct}%` }} />
              </DietBarRow>
            ))}
          </ul>
        )}
      </div>
    </>
  )
}
