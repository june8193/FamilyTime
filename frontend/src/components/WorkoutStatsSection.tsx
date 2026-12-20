import { useMemo, type ReactNode } from 'react'
import type { WorkoutStatsPayload } from '../types/stats'
import { formatMinutesAsDuration } from '../utils/stats'
import { EDGE_CARD_SECTION_CLASS, EDGE_STRIP_SECTION_CLASS } from './layoutStyles'

const STATS_SECTION_CLASS = `${EDGE_CARD_SECTION_CLASS} py-4 lg:p-4`
const KPI_TILE_CLASS =
  'min-w-0 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3.5 lg:bg-[var(--ft-bg-surface)] lg:shadow-sm'

function formatVolumeKg(volumeKg: number): string {
  const rounded = Math.round(volumeKg * 10) / 10
  return `${rounded.toLocaleString('ko-KR')}kg`
}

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

function WorkoutBarRow({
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

export function WorkoutStatsSection({ workout }: { workout: WorkoutStatsPayload }) {
  const maxDailyVolume = useMemo(
    () => Math.max(1, ...workout.daily.map((d) => d.total_volume_kg)),
    [workout.daily],
  )
  const maxDailySets = useMemo(
    () => Math.max(1, ...workout.daily.map((d) => d.total_sets)),
    [workout.daily],
  )
  const hasAnyVolume = workout.kpi.total_volume_kg > 0

  return (
    <>
      {/* 1. 운동 핵심 KPI 카드 */}
      <div className={EDGE_STRIP_SECTION_CLASS}>
        <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 min-[360px]:gap-3 sm:grid-cols-4">
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">주간 운동 빈도</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              주 {workout.kpi.weekly_frequency}회
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">총 운동 일수</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {workout.kpi.active_days}일
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">총 세트 수</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {workout.kpi.total_sets}세트
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">총 볼륨</p>
            <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
              {formatVolumeKg(workout.kpi.total_volume_kg)}
            </p>
          </div>
        </div>
      </div>

      {/* 2. 주별 운동 빈도 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">주별 운동 빈도</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">주 7일 기준 운동 일수</span>
        </div>
        <ul className="space-y-2">
          {workout.weekly.map((week) => (
            <WorkoutBarRow
              key={week.week_start}
              label={week.label}
              summaryLabel={`${week.active_days}일 · ${week.total_sets}세트`}
              summaryWidthClass="sm:w-32"
            >
              <div
                className="bg-emerald-500"
                style={{ width: `${Math.min(100, (week.active_days / 7) * 100)}%` }}
              />
            </WorkoutBarRow>
          ))}
        </ul>
      </div>

      {/* 3. 일별 볼륨 · 세트 추이 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">일별 볼륨 · 세트 추이</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">
            {hasAnyVolume ? '총 볼륨(kg) / 세트' : '세트 수'}
          </span>
        </div>
        <ul className="space-y-2">
          {workout.daily.map((day) => {
            const pct = hasAnyVolume
              ? (day.total_volume_kg / maxDailyVolume) * 100
              : (day.total_sets / maxDailySets) * 100
            return (
              <WorkoutBarRow
                key={day.date}
                label={day.label}
                summaryLabel={`${formatVolumeKg(day.total_volume_kg)} · ${day.total_sets}세트`}
                summaryWidthClass="sm:w-36"
              >
                <div className="bg-[var(--ft-accent)]" style={{ width: `${pct}%` }} />
              </WorkoutBarRow>
            )
          })}
        </ul>
      </div>

      {/* 4. 부위별 세트 · 볼륨 분포 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">부위별 세트 · 볼륨 분포</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">근력 운동 기준</span>
        </div>
        {workout.body_parts.length === 0 ? (
          <p className="text-xs text-[var(--ft-text-muted)]">기록된 근력 운동이 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {workout.body_parts.map((bp) => {
              const barPct = hasAnyVolume ? bp.volume_share_pct : bp.set_share_pct
              const shareText = hasAnyVolume
                ? `${bp.volume_share_pct}%`
                : `${bp.set_share_pct}%`
              return (
                <WorkoutBarRow
                  key={bp.body_part}
                  label={bp.body_part}
                  summaryLabel={`${bp.sets}세트 · ${formatVolumeKg(bp.volume_kg)} (${shareText})`}
                  summaryWidthClass="sm:w-48"
                >
                  <div className="bg-indigo-500" style={{ width: `${barPct}%` }} />
                </WorkoutBarRow>
              )
            })}
          </ul>
        )}
      </div>

      {/* 5. 유산소 · 회복 요약 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">유산소 · 회복 요약</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">
            유산소 {workout.cardio_summary.session_count}회 · 스트레칭 {workout.kpi.total_mobility_count}회
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">유산소 시간</p>
            <p className="mt-1 text-sm font-bold text-[var(--ft-text-primary)] tabular-nums">
              {formatMinutesAsDuration(workout.cardio_summary.total_minutes)}
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">유산소 거리</p>
            <p className="mt-1 text-sm font-bold text-[var(--ft-text-primary)] tabular-nums">
              {workout.cardio_summary.total_distance_km}km
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">소모 칼로리</p>
            <p className="mt-1 text-sm font-bold text-[var(--ft-text-primary)] tabular-nums">
              {workout.cardio_summary.total_calories_kcal}kcal
            </p>
          </div>
          <div className={KPI_TILE_CLASS}>
            <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">스트레칭 · 회복</p>
            <p className="mt-1 text-sm font-bold text-[var(--ft-text-primary)] tabular-nums">
              {formatMinutesAsDuration(workout.kpi.total_mobility_minutes)}
            </p>
          </div>
        </div>
      </div>

      {/* 6. 종목별 기록 측정(PR) */}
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
