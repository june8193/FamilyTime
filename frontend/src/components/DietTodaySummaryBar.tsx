import {
  DIET_TODAY_SUMMARY_TITLE,
  buildDietTodaySummaryTiles,
  type DietTodaySummary,
  type DietTodaySummaryCounts,
} from '../utils/dietTodaySummary'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

export const SUMMARY_KPI_TILE_CLASS = 'min-w-0 rounded-xl bg-[var(--ft-bg-subtle)] p-2.5'

interface DietTodaySummaryTilesProps {
  counts: DietTodaySummaryCounts
}

export function DietTodaySummaryTiles({ counts }: DietTodaySummaryTilesProps) {
  const tiles = buildDietTodaySummaryTiles(counts)

  return (
    <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
      {tiles.map((tile) => (
        <div key={tile.label} className={SUMMARY_KPI_TILE_CLASS}>
          <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">{tile.label}</p>
          <p className="mt-1 text-xs font-bold text-[var(--ft-text-primary)] tabular-nums">
            {tile.value}
          </p>
        </div>
      ))}
    </div>
  )
}

interface DietTodaySummaryBarProps {
  summary: DietTodaySummary
}

export function DietTodaySummaryBar({ summary }: DietTodaySummaryBarProps) {
  return (
    <section
      data-testid="diet-today-summary-bar"
      aria-label={DIET_TODAY_SUMMARY_TITLE}
      className={`${EDGE_CARD_SECTION_CLASS} py-3.5 lg:p-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="shrink-0 text-xs font-bold text-[var(--ft-text-secondary)]">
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
        <DietTodaySummaryTiles counts={summary} />
      </div>
    </section>
  )
}
