import type { AiCopyPreset, AiCopyResponse, RoutineBlockItem, RoutineBlockKind, TrackerStatsResponse } from '../types/stats'

export const ROUTINE_BLOCK_META: Record<
  RoutineBlockKind,
  { colorClass: string; label: string }
> = {
  night_sleep: { colorClass: 'bg-indigo-600', label: '밤잠' },
  nap_sleep: { colorClass: 'bg-sky-400', label: '낮잠' },
  formula: { colorClass: 'bg-amber-500', label: '분유' },
  breastfeeding: { colorClass: 'bg-orange-400', label: '모유' },
  baby_food: { colorClass: 'bg-emerald-500', label: '이유식' },
  diaper: { colorClass: 'bg-teal-500', label: '기저귀' },
}

export const ROUTINE_BLOCK_LEGEND = (
  Object.entries(ROUTINE_BLOCK_META) as Array<
    [RoutineBlockKind, { colorClass: string; label: string }]
  >
).map(([kind, meta]) => ({ kind, ...meta }))

export function formatMinutesAsDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const hours = Math.floor(safe / 60)
  const mins = safe % 60
  if (hours > 0 && mins > 0) return `${hours}시간 ${mins}분`
  if (hours > 0) return `${hours}시간`
  return `${mins}분`
}

export function formatMinuteOfDay(minute: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(minute)))
  const hours = Math.floor(clamped / 60)
  const mins = clamped % 60
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

export function formatRoutineBlockTimeRange(
  block: Pick<RoutineBlockItem, 'start_minute' | 'end_minute' | 'is_point'>,
): string {
  const start = formatMinuteOfDay(block.start_minute)
  if (block.is_point || block.end_minute <= block.start_minute) {
    return start
  }
  return `${start} ~ ${formatMinuteOfDay(block.end_minute)}`
}

export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function shiftDateString(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1)
  dt.setDate(dt.getDate() + deltaDays)
  return getLocalDateString(dt)
}

export function getLocalTzOffsetMinutes(): number {
  const offset = -new Date().getTimezoneOffset()
  return Number.isFinite(offset) ? offset : 540
}

export async function fetchTrackerStats(
  trackerId: number,
  params: { days: number; endDate: string; tzOffsetMinutes?: number },
): Promise<TrackerStatsResponse | null> {
  const tz = params.tzOffsetMinutes ?? getLocalTzOffsetMinutes()
  const query = new URLSearchParams({
    days: String(params.days),
    end_date: params.endDate,
    tz_offset_minutes: String(tz),
  })
  try {
    const res = await fetch(`/api/trackers/${trackerId}/stats?${query.toString()}`, {
      credentials: 'include',
    })
    if (!res.ok) return null
    return (await res.json()) as TrackerStatsResponse
  } catch {
    return null
  }
}

export async function fetchTrackerAiCopy(
  trackerId: number,
  params: {
    preset: AiCopyPreset
    startDate?: string
    endDate?: string
    tzOffsetMinutes?: number
  },
): Promise<AiCopyResponse | null> {
  const tz = params.tzOffsetMinutes ?? getLocalTzOffsetMinutes()
  const query = new URLSearchParams({
    preset: params.preset,
    tz_offset_minutes: String(tz),
  })
  if (params.preset === 'custom' && params.startDate && params.endDate) {
    query.set('start_date', params.startDate)
    query.set('end_date', params.endDate)
  }
  try {
    const res = await fetch(`/api/trackers/${trackerId}/stats/ai-copy?${query.toString()}`, {
      credentials: 'include',
    })
    if (!res.ok) return null
    return (await res.json()) as AiCopyResponse
  } catch {
    return null
  }
}
