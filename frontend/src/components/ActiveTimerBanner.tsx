import { useEffect, useState } from 'react'
import type { ActivityTypeItem, EntryItem, TrackerRole } from '../types/tracker'
import {
  formatEntrySummary,
  formatTimeHHmm,
  formatTimerElapsed,
  isTimerOverdue,
} from '../utils/babycare'
import { ActivityIcon } from './ActivityIcon'

interface ActiveTimerBannerProps {
  timers: EntryItem[]
  activityTypes?: ActivityTypeItem[]
  myRole: TrackerRole
  largeTextMode: boolean
  onStopTimer: (timer: EntryItem) => Promise<void>
  onSelectTimer: (timer: EntryItem) => void
}

export function ActiveTimerBanner({
  timers,
  activityTypes,
  myRole,
  largeTextMode,
  onStopTimer,
  onSelectTimer,
}: ActiveTimerBannerProps) {
  const [nowMs, setNowMs] = useState(() => Date.now())

  useEffect(() => {
    if (timers.length === 0) return
    const id = window.setInterval(() => {
      setNowMs(Date.now())
    }, 1000)
    return () => window.clearInterval(id)
  }, [timers.length])

  if (timers.length === 0) return null

  return (
    <section
      data-testid="active-timers-section"
      aria-label="진행 중 타이머"
      className="space-y-2"
    >
      {timers.map((timer) => {
        const overdue = isTimerOverdue(timer, nowMs)
        const elapsed = formatTimerElapsed(timer.started_at, nowMs)
        const summary = formatEntrySummary(timer, activityTypes)

        return (
          <div
            key={timer.id}
            data-testid={`active-timer-${timer.id}`}
            data-overdue={overdue ? 'true' : 'false'}
            className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-sm transition ${
              overdue
                ? 'border-amber-400 bg-amber-50 text-amber-950'
                : 'border-emerald-300 bg-emerald-50/90 text-emerald-950'
            }`}
          >
            <button
              type="button"
              onClick={() => onSelectTimer(timer)}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white shadow-xs">
                <ActivityIcon code={timer.activity_type_code} className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`font-extrabold ${largeTextMode ? 'text-base' : 'text-sm'}`}>
                    {timer.activity_type_name}
                  </span>
                  {summary && (
                    <span className="rounded-full bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {summary}
                    </span>
                  )}
                  <span className="font-mono text-xs font-bold">{elapsed}</span>
                  {overdue && (
                    <span className="rounded-full bg-amber-200 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                      종료를 잊으셨나요?
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs opacity-80">
                  {formatTimeHHmm(timer.started_at)} 시작
                  {timer.created_by_name ? ` · ${timer.created_by_name}` : ''}
                </p>
              </div>
            </button>

            {myRole !== 'Viewer' && (
              <button
                type="button"
                onClick={() => {
                  if (overdue) {
                    onSelectTimer(timer)
                  } else {
                    void onStopTimer(timer)
                  }
                }}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold text-white transition ${
                  overdue
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                종료
              </button>
            )}
          </div>
        )
      })}
    </section>
  )
}
