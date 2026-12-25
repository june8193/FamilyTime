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

const durationFormatterKo =
  typeof Intl !== 'undefined' && typeof Intl.DurationFormat === 'function'
    ? new Intl.DurationFormat('ko-KR', { style: 'long' })
    : null

const zeroDurationFormatterKo =
  typeof Intl !== 'undefined' && typeof Intl.DurationFormat === 'function'
    ? new Intl.DurationFormat('ko-KR', { style: 'long', minutesDisplay: 'always' })
    : null

export function formatMinutesAsDuration(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes))
  const hours = Math.floor(safe / 60)
  const mins = safe % 60
  if (durationFormatterKo && zeroDurationFormatterKo) {
    if (safe === 0) {
      return zeroDurationFormatterKo.format({ minutes: 0 })
    }
    return durationFormatterKo.format({ hours, minutes: mins })
  }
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

export function formatDailySleepSummary(nightMinutes: number, napMinutes: number): string {
  const totalMinutes = nightMinutes + napMinutes
  return `${formatMinutesAsDuration(totalMinutes)} (밤잠 ${formatMinutesAsDuration(nightMinutes)} · 낮잠 ${formatMinutesAsDuration(napMinutes)})`
}

export function formatRoutineBlockTimeRange(
  block: Pick<RoutineBlockItem, 'start_minute' | 'end_minute' | 'is_point'>,
  durationMinutesOverride?: number,
): string {
  const start = formatMinuteOfDay(block.start_minute)
  if (block.is_point || block.end_minute <= block.start_minute) {
    return start
  }
  const range = `${start} ~ ${formatMinuteOfDay(block.end_minute)}`
  const durationMinutes = Math.round(
    durationMinutesOverride ?? block.end_minute - block.start_minute,
  )
  return durationMinutes > 0
    ? `${range} (${formatMinutesAsDuration(durationMinutes)})`
    : range
}

export function getLocalDateString(date?: Date): string {
  if (typeof Temporal !== 'undefined') {
    if (date === undefined) {
      return Temporal.Now.plainDateISO().toString()
    }
    return Temporal.Instant.fromEpochMilliseconds(date.getTime())
      .toZonedDateTimeISO(Temporal.Now.timeZoneId())
      .toPlainDate()
      .toString()
  }
  const target = date ?? new Date()
  const y = target.getFullYear()
  const m = String(target.getMonth() + 1).padStart(2, '0')
  const d = String(target.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function shiftDateString(dateStr: string, deltaDays: number): string {
  if (typeof Temporal !== 'undefined') {
    return Temporal.PlainDate.from(dateStr).add({ days: deltaDays }).toString()
  }
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1)
  dt.setDate(dt.getDate() + deltaDays)
  return getLocalDateString(dt)
}

/** Return 0 (Mon) through 6 (Sun) for a YYYY-MM-DD date string. */
export function getIsoWeekdayMonFirst(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  const day = new Date(y, (m ?? 1) - 1, d ?? 1).getDay()
  return (day + 6) % 7
}

export function getWeekBounds(anchorDate: string): { startDate: string; endDate: string } {
  const offset = getIsoWeekdayMonFirst(anchorDate)
  const startDate = shiftDateString(anchorDate, -offset)
  const endDate = shiftDateString(startDate, 6)
  return { startDate, endDate }
}

export function getMonthBounds(anchorDate: string): {
  startDate: string
  endDate: string
  days: number
  monthLabel: string
} {
  const [y, m] = anchorDate.split('-').map(Number)
  const year = y || 2026
  const month = m || 1
  const lastDay = new Date(year, month, 0).getDate()
  const mm = String(month).padStart(2, '0')
  return {
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, '0')}`,
    days: lastDay,
    monthLabel: `${year}년 ${month}월`,
  }
}

export function shiftMonthString(anchorDate: string, deltaMonths: number): string {
  const [y, m] = anchorDate.split('-').map(Number)
  const dt = new Date(y || 2026, (m || 1) - 1 + deltaMonths, 1)
  return getLocalDateString(dt)
}

export const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'] as const

export function extractClockHhMm(isoTimestamp: string): string {
  const match = /T(\d{2}:\d{2})/.exec(isoTimestamp)
  return match ? match[1] : isoTimestamp
}

export function extractDayOfMonth(isoDate: string): number {
  const [, , dayPart] = isoDate.split('-')
  return Number(dayPart)
}

export function resolveDefaultSelectedDate<T extends { date: string }>(
  daily: readonly T[],
  isActiveDay: (day: T) => boolean,
): string {
  if (daily.length === 0) return getLocalDateString()
  const todayStr = getLocalDateString()
  if (daily.some((d) => d.date === todayStr)) return todayStr
  const lastActive = daily.findLast(isActiveDay)
  return lastActive ? lastActive.date : daily[daily.length - 1].date
}

export function getLocalTzOffsetMinutes(): number {
  const offset = -new Date().getTimezoneOffset()
  return Number.isFinite(offset) ? offset : 540
}

export function getLocalTimeZone(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
    return tz && tz.trim() ? tz : null
  } catch {
    return null
  }
}

function buildStatsQuery(
  base: Record<string, string>,
  params: { tzOffsetMinutes?: number; timeZone?: string | null },
): URLSearchParams {
  const tzOffset = params.tzOffsetMinutes ?? getLocalTzOffsetMinutes()
  const timeZone = params.timeZone !== undefined ? params.timeZone : getLocalTimeZone()
  const query = new URLSearchParams({
    ...base,
    tz_offset_minutes: String(tzOffset),
  })
  if (timeZone) {
    query.set('time_zone', timeZone)
  }
  return query
}

export async function fetchTrackerStats(
  trackerId: number,
  params: {
    days?: number
    startDate?: string
    endDate: string
    tzOffsetMinutes?: number
    timeZone?: string | null
  },
): Promise<TrackerStatsResponse | null> {
  const base: Record<string, string> = {
    end_date: params.endDate,
  }
  if (params.startDate) {
    base.start_date = params.startDate
  } else {
    base.days = String(params.days ?? 7)
  }
  const query = buildStatsQuery(base, params)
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
    timeZone?: string | null
  },
): Promise<AiCopyResponse | null> {
  const query = buildStatsQuery({ preset: params.preset }, params)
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
