import { useEffect, useState } from 'react'
import type { TrackerStatsResponse } from '../types/stats'
import { fetchTrackerStats, formatMinutesAsDuration, getLocalDateString } from '../utils/stats'
import { RoutineBlockStrip } from './RoutineBlockStrip'

interface TodaySummaryCardProps {
  trackerId: number | null
  refreshTrigger: string
  onOpenAiCopy?: () => void
}

export function TodaySummaryCard({
  trackerId,
  refreshTrigger,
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
  const day = activeStats?.daily[0]
  const routineDay = activeStats?.routine_days[0]

  return (
    <section
      data-testid="today-summary-card"
      className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold text-slate-700">오늘 요약</h2>
          <span className="text-[11px] font-medium text-slate-500">{todayStr}</span>
        </div>
        {trackerId !== null && onOpenAiCopy && (
          <button
            type="button"
            onClick={onOpenAiCopy}
            className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
          >
            AI 일과 복사
          </button>
        )}
      </div>

      {trackerId === null || !day ? (
        <p className="mt-2 text-xs text-slate-400">
          {trackerId === null ? '트래커를 선택하면 오늘 요약이 표시됩니다.' : '오늘 요약 불러오는 중...'}
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
              <p className="text-[11px] font-semibold text-slate-500">총 수면</p>
              <p className="mt-1 text-xs font-bold text-slate-900">
                {formatMinutesAsDuration(day.total_sleep_minutes)}
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
              <p className="text-[11px] font-semibold text-slate-500">분유 · 식사</p>
              <p className="mt-1 text-xs font-bold text-slate-900">
                {day.formula_ml}ml · {day.meal_count}회
              </p>
            </div>
            <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
              <p className="text-[11px] font-semibold text-slate-500">기저귀</p>
              <p className="mt-1 text-xs font-bold text-slate-900">{day.diaper_total_count}회</p>
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[11px] font-semibold text-slate-600">
              24시간 일과 블록 미리보기
            </p>
            <RoutineBlockStrip blocks={routineDay?.blocks ?? []} heightClass="h-4" showAxis />
          </div>
        </div>
      )}
    </section>
  )
}
