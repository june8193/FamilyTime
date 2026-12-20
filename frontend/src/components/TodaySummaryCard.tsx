import { useEffect, useState } from 'react'
import type { TrackerStatsResponse } from '../types/stats'
import type { ActivityTypeItem } from '../types/tracker'
import { fetchTrackerStats, formatMinutesAsDuration, getLocalDateString } from '../utils/stats'
import { RoutineBlockStrip } from './RoutineBlockStrip'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

const AI_COPY_BUTTON_LABEL: Record<string, string> = {
  workout: 'AI 운동 복사',
  diet: 'AI 식단 복사',
  general: 'AI 복사',
  babycare: 'AI 일과 복사',
}

interface TodaySummaryCardProps {
  trackerId: number | null
  refreshTrigger: string
  activityTypes?: ActivityTypeItem[]
  onOpenAiCopy?: () => void
}

export function TodaySummaryCard({
  trackerId,
  refreshTrigger,
  activityTypes,
  onOpenAiCopy,
}: TodaySummaryCardProps) {
  const [todayStats, setTodayStats] = useState<TrackerStatsResponse | null>(null)
  const todayStr = getLocalDateString()

  useEffect(() => {
    if (trackerId === null) return
    const tid = trackerId
    let cancelled = false
    async function load() {
      const data = await fetchTrackerStats(tid, { days: 1, endDate: todayStr })
      if (!cancelled) {
        setTodayStats(data)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [trackerId, todayStr, refreshTrigger])

  const activeStats = trackerId !== null && todayStats?.tracker_id === trackerId ? todayStats : null
  const activeCategory = activeStats?.category ?? 'babycare'
  const isWorkoutStats = activeCategory === 'workout' && Boolean(activeStats?.workout)
  const isDietStats = activeCategory === 'diet' && Boolean(activeStats?.diet)
  const isGeneralStats = activeCategory === 'general' && Boolean(activeStats?.general)
  const workoutDay = activeStats?.workout?.daily[0]
  const dietDay = activeStats?.diet?.daily[0]
  const generalDay = activeStats?.general?.daily[0]
  const day = activeStats?.daily[0]
  const routineDay = activeStats?.routine_days[0]

  return (
    <section
      data-testid="today-summary-card"
      className={`${EDGE_CARD_SECTION_CLASS} py-4 lg:p-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="shrink-0 text-xs font-bold text-[var(--ft-text-secondary)]">
            {isWorkoutStats ? '오늘 운동 요약' : '오늘 요약'}
          </h2>
          <span className="truncate ft-text-xs font-medium text-[var(--ft-text-muted)] tabular-nums">{todayStr}</span>
        </div>
        {trackerId !== null && onOpenAiCopy && (
          <button
            type="button"
            onClick={onOpenAiCopy}
            className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-accent-soft)] px-2.5 py-1 ft-text-xs font-semibold text-[var(--ft-accent-text)] hover:opacity-90"
          >
            {AI_COPY_BUTTON_LABEL[activeCategory] ?? 'AI 일과 복사'}
          </button>
        )}
      </div>

      {trackerId === null || (!day && !workoutDay && !dietDay && !generalDay) ? (
        <p className="mt-2 text-xs text-[var(--ft-text-muted)]">
          {trackerId === null ? '트래커를 선택하면 오늘 요약이 표시됩니다.' : '오늘 요약 불러오는 중...'}
        </p>
      ) : isDietStats && dietDay && activeStats?.diet ? (
        <div className="mt-3 space-y-2">
          <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
            {[
              { label: '오늘 식사·간식', value: `${dietDay.meal_count + dietDay.snack_count}건` },
              { label: '오늘 수분', value: `${dietDay.water_ml.toLocaleString('ko-KR')}ml` },
              { label: '이번 주 음주', value: `${activeStats.diet.kpi.this_week_alcohol_days}일` },
            ].map((tile) => (
              <div
                key={tile.label}
                className="min-w-0 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5"
              >
                <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">{tile.label}</p>
                <p className="mt-1 text-xs font-bold text-[var(--ft-text-primary)] tabular-nums">
                  {tile.value}
                </p>
              </div>
            ))}
          </div>
          {dietDay.has_calories && (
            <p className="ft-text-xs font-medium text-[var(--ft-text-secondary)] tabular-nums">
              오늘 기록된 칼로리:{' '}
              <span className="font-bold text-[var(--ft-text-primary)]">
                {dietDay.calories_kcal.toLocaleString('ko-KR')}kcal
              </span>
            </p>
          )}
        </div>
      ) : isWorkoutStats && workoutDay ? (
        (() => {
          const todayDurationMinutes = (workoutDay.entries ?? []).reduce(
            (sum, entry) => sum + entry.duration_minutes,
            0,
          )
          const thirdTile =
            workoutDay.total_sets > 0
              ? { label: '오늘 세트', value: `${workoutDay.total_sets}세트` }
              : todayDurationMinutes > 0
                ? { label: '소요 시간', value: formatMinutesAsDuration(todayDurationMinutes) }
                : { label: '오늘 세트', value: '0세트' }
          return (
            <div className="mt-3 grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
              {[
                { label: '오늘 기록', value: `${workoutDay.workout_count}건` },
                { label: '활동 유형', value: `${workoutDay.activities?.length ?? 0}종` },
                thirdTile,
              ].map((tile) => (
                <div
                  key={tile.label}
                  className="min-w-0 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5"
                >
                  <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">{tile.label}</p>
                  <p className="mt-1 text-xs font-bold text-[var(--ft-text-primary)] tabular-nums">
                    {tile.value}
                  </p>
                </div>
              ))}
            </div>
          )
        })()
      ) : isGeneralStats && generalDay && activeStats?.general ? (
        <div className="mt-3 grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
          {[
            { label: '오늘 기록', value: `${generalDay.entry_count}건` },
            { label: '총 소요 시간', value: formatMinutesAsDuration(generalDay.duration_minutes) },
            { label: '활동 유형', value: `${activeStats.general.by_activity_type.length}종` },
          ].map((tile) => (
            <div
              key={tile.label}
              className="min-w-0 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5"
            >
              <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">{tile.label}</p>
              <p className="mt-1 text-xs font-bold text-[var(--ft-text-primary)] tabular-nums">
                {tile.value}
              </p>
            </div>
          ))}
        </div>
      ) : day ? (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3">
            <div className="min-w-0 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
              <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">총 수면</p>
              <p className="mt-1 text-xs font-bold text-[var(--ft-text-primary)] tabular-nums">
                {formatMinutesAsDuration(day.total_sleep_minutes)}
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
              <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">분유 · 식사</p>
              <p className="mt-1 text-xs font-bold text-[var(--ft-text-primary)] tabular-nums">
                {day.formula_ml}ml · {day.meal_count}회
              </p>
            </div>
            <div className="min-w-0 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5">
              <p className="ft-text-xs font-semibold text-[var(--ft-text-muted)]">기저귀</p>
              <p className="mt-1 text-xs font-bold text-[var(--ft-text-primary)] tabular-nums">{day.diaper_total_count}회</p>
            </div>
          </div>

          <div>
            <p className="mb-1.5 ft-text-xs font-semibold text-[var(--ft-text-secondary)]">
              24시간 일과 블록 미리보기
            </p>
            <RoutineBlockStrip
              blocks={routineDay?.blocks ?? []}
              activityTypes={activityTypes}
              heightClass="h-4"
              showAxis
            />
          </div>
        </div>
      ) : null}
    </section>
  )
}
