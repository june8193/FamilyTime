import { useMemo, type ReactNode } from 'react'
import type { GeneralStatsPayload } from '../types/stats'
import { formatMinutesAsDuration } from '../utils/stats'
import { EDGE_CARD_SECTION_CLASS, EDGE_STRIP_SECTION_CLASS } from './layoutStyles'

const STATS_SECTION_CLASS = `${EDGE_CARD_SECTION_CLASS} py-4 lg:p-4`
const KPI_TILE_CLASS =
  'min-w-0 rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3.5 lg:bg-[var(--ft-bg-surface)] lg:shadow-sm'

function GeneralBarRow({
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
        <span className="w-16 shrink-0 truncate ft-text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums sm:order-1">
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

export function GeneralStatsSection({ general }: { general: GeneralStatsPayload }) {
  const maxDailyCount = useMemo(
    () => Math.max(1, ...general.daily.map((d) => d.entry_count)),
    [general.daily],
  )

  const kpiItems = [
    { label: '총 기록 횟수', value: `${general.kpi.total_entries}건` },
    { label: '활동 일수', value: `${general.kpi.active_days}일` },
    { label: '주간 기록 일수', value: `주 ${general.kpi.weekly_active_days}일` },
    { label: '총 소요 시간', value: formatMinutesAsDuration(general.kpi.total_duration_minutes) },
  ]

  return (
    <>
      {/* 1. 일반 트래커 핵심 KPI 카드 */}
      <div className={EDGE_STRIP_SECTION_CLASS}>
        <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 min-[360px]:gap-3 sm:grid-cols-4">
          {kpiItems.map((tile) => (
            <div key={tile.label} className={KPI_TILE_CLASS}>
              <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">{tile.label}</p>
              <p className="mt-1 text-base font-extrabold text-[var(--ft-text-primary)] tabular-nums">
                {tile.value}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* 2. 활동 유형별 분포 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">활동 유형별 분포</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">횟수 · 소요 시간</span>
        </div>
        {general.by_activity_type.length === 0 ? (
          <p className="text-xs text-[var(--ft-text-muted)]">기록된 활동이 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {general.by_activity_type.map((item) => {
              const durationPart =
                item.total_duration_minutes > 0
                  ? ` · ${formatMinutesAsDuration(item.total_duration_minutes)}`
                  : ''
              return (
                <GeneralBarRow
                  key={item.code}
                  label={item.name}
                  summaryLabel={`${item.count}회${durationPart} (${item.share_pct}%)`}
                  summaryWidthClass="sm:w-44"
                >
                  <div className="bg-[var(--ft-accent)]" style={{ width: `${item.share_pct}%` }} />
                </GeneralBarRow>
              )
            })}
          </ul>
        )}
      </div>

      {/* 3. 주별 기록 일수 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">주별 기록 일수</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">주 7일 기준 활동 일수</span>
        </div>
        <ul className="space-y-2">
          {general.weekly.map((week) => (
            <GeneralBarRow
              key={week.week_start}
              label={week.label}
              summaryLabel={`${week.active_days}일 · ${week.entry_count}건`}
              summaryWidthClass="sm:w-32"
            >
              <div
                className="bg-emerald-500"
                style={{ width: `${Math.min(100, (week.active_days / 7) * 100)}%` }}
              />
            </GeneralBarRow>
          ))}
        </ul>
      </div>

      {/* 4. 일별 기록 추이 */}
      <div className={STATS_SECTION_CLASS}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--ft-text-primary)]">일별 기록 추이</h3>
          <span className="ft-text-xs text-[var(--ft-text-muted)]">기록 횟수 / 소요 시간</span>
        </div>
        <ul className="space-y-2">
          {general.daily.map((day) => {
            const durationPart =
              day.duration_minutes > 0
                ? ` · ${formatMinutesAsDuration(day.duration_minutes)}`
                : ''
            return (
              <GeneralBarRow
                key={day.date}
                label={day.label}
                summaryLabel={`${day.entry_count}건${durationPart}`}
                summaryWidthClass="sm:w-36"
              >
                <div
                  className="bg-indigo-500"
                  style={{ width: `${(day.entry_count / maxDailyCount) * 100}%` }}
                />
              </GeneralBarRow>
            )
          })}
        </ul>
      </div>
    </>
  )
}
