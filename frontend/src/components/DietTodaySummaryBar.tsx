import type { DietTodaySummary } from '../utils/dietTodaySummary'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

interface DietTodaySummaryBarProps {
  summary: DietTodaySummary
  largeTextMode: boolean
}

export function DietTodaySummaryBar({ summary, largeTextMode }: DietTodaySummaryBarProps) {
  const tiles = [
    { label: '오늘 식사·간식', value: `${summary.mealSnackCount}건` },
    { label: '오늘 수분', value: `${summary.waterMl.toLocaleString('ko-KR')}ml` },
    { label: '이번 주 음주', value: `${summary.thisWeekAlcoholDays}일` },
  ]

  return (
    <section
      data-testid="diet-today-summary-bar"
      aria-label="오늘 식단 요약"
      className={`${EDGE_CARD_SECTION_CLASS} py-3.5 lg:p-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2
            className={`shrink-0 font-bold text-[var(--ft-text-secondary)] ${
              largeTextMode ? 'text-sm' : 'text-xs'
            }`}
          >
            오늘 식단 요약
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

      <div className="mt-2.5 grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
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
    </section>
  )
}
