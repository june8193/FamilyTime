import {
  DIET_TODAY_SUMMARY_TITLE,
  buildDietTodaySummaryTiles,
  type DietTodaySummary,
  type DietTodaySummaryCounts,
} from '../utils/dietTodaySummary'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

interface DietTodaySummaryTilesProps {
  counts: DietTodaySummaryCounts
  largeTextMode?: boolean
}

export function DietTodaySummaryTiles({
  counts,
  largeTextMode = false,
}: DietTodaySummaryTilesProps) {
  const tiles = buildDietTodaySummaryTiles(counts)

  return (
    <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="min-w-0 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5"
        >
          <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">{tile.label}</p>
          <p
            className={`mt-1 font-bold text-[var(--ft-text-primary)] tabular-nums ${
              largeTextMode ? 'text-sm' : 'text-xs'
            }`}
          >
            {tile.value}
          </p>
        </div>
      ))}
    </div>
  )
}

interface DietTodaySummaryBarProps {
  summary: DietTodaySummary
  largeTextMode: boolean
}

export function DietTodaySummaryBar({ summary, largeTextMode }: DietTodaySummaryBarProps) {
  return (
    <section
      data-testid="diet-today-summary-bar"
      aria-label={DIET_TODAY_SUMMARY_TITLE}
      className={`${EDGE_CARD_SECTION_CLASS} py-3.5 lg:p-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2
            className={`shrink-0 font-bold text-[var(--ft-text-secondary)] ${
              largeTextMode ? 'text-sm' : 'text-xs'
            }`}
          >
            {DIET_TODAY_SUMMARY_TITLE}
          </h2>
          <span className="truncate ft-text-xs font-medium text-[var(--ft-text-muted)] tabular-nums">
            {summary.todayKey}
          </span>
        </div>
        {summary.hasCalories && (
          <p className="ft-text-xs font-medium text-[var(--ft-text-secondary)] tabular-nums">
            기록된 칼로리:{' '}
            <span className="font-bold text-[var(--ft-text-primary)]">
              {summary.caloriesKcal.toLocaleString('ko-KR')}kcal
            </span>
          </p>
        )}
      </div>

      <div className="mt-2.5">
        <DietTodaySummaryTiles counts={summary} largeTextMode={largeTextMode} />
      </div>
    </section>
  )
}
