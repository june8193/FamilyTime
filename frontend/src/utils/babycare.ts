import { formatMinutesAsDuration } from './stats'

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'] as const

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function getDateParts(source: Date | string) {
  const d = typeof source === 'string' ? new Date(source) : source
  return {
    year: d.getFullYear(),
    month: pad2(d.getMonth() + 1),
    day: pad2(d.getDate()),
    hour: pad2(d.getHours()),
    minute: pad2(d.getMinutes()),
    weekday: WEEKDAYS_KO[d.getDay()],
  }
}

export function toLocalDateTimeInputValue(source: Date | string): string {
  const p = getDateParts(source)
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

export function fromLocalDateTimeInputValue(value: string): string {
  return new Date(value).toISOString()
}

export function formatTimelineDateHeader(iso: string): string {
  const p = getDateParts(iso)
  return `${p.year}-${p.month}-${p.day} (${p.weekday})`
}

export function getLocalDateKey(iso: string): string {
  const p = getDateParts(iso)
  return `${p.year}-${p.month}-${p.day}`
}

export function formatTimeHHmm(iso: string): string {
  const p = getDateParts(iso)
  return `${p.hour}:${p.minute}`
}

export function formatLocalDateTime(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  const p = getDateParts(d)
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`
}

/** Formats a non-negative duration in seconds as `30초`, `2분`, or `1분 30초`. */
export function formatDurationSeconds(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(totalSeconds))
  if (secs < 60) return `${secs}초`
  const mins = Math.floor(secs / 60)
  const rem = secs % 60
  return rem === 0 ? `${mins}분` : `${mins}분 ${rem}초`
}

export function formatDurationBetween(
  startedAt: string,
  endedAt: string | null | undefined,
): string | null {
  if (!endedAt) return null
  const startMs = new Date(startedAt).getTime()
  const endMs = new Date(endedAt).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return null
  const diffMs = endMs - startMs
  const totalSeconds = Math.round(diffMs / 1000)
  if (totalSeconds <= 0) return null
  if (totalSeconds < 600) {
    return formatDurationSeconds(totalSeconds)
  }
  const roundedMinutes = Math.round(diffMs / 60_000)
  return formatMinutesAsDuration(roundedMinutes)
}

export function formatEntryTimeRange(
  startedAt: string,
  endedAt: string | null | undefined,
): string {
  if (endedAt && endedAt !== startedAt) {
    const range = `${formatTimeHHmm(startedAt)} ~ ${formatTimeHHmm(endedAt)}`
    const duration = formatDurationBetween(startedAt, endedAt)
    return duration ? `${range} (${duration})` : range
  }
  return formatTimeHHmm(startedAt)
}

function decomposeTimerElapsed(
  startedAtIso: string,
  nowMs: number,
): { hours: number; minutes: number; seconds: number } | null {
  const startedMs = new Date(startedAtIso).getTime()
  if (Number.isNaN(startedMs)) return null
  const totalSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000))
  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
  }
}

export function formatTimerElapsed(startedAtIso: string, nowMs: number): string {
  const parts = decomposeTimerElapsed(startedAtIso, nowMs)
  if (!parts) return '0분 00초'
  const { hours, minutes, seconds } = parts
  if (hours > 0) {
    return `${hours}시간 ${pad2(minutes)}분 ${pad2(seconds)}초`
  }
  return `${minutes}분 ${pad2(seconds)}초`
}

export function formatTimerClock(startedAtIso: string, nowMs: number): string {
  const parts = decomposeTimerElapsed(startedAtIso, nowMs)
  if (!parts) return '00:00'
  const { hours, minutes, seconds } = parts
  if (hours > 0) {
    return `${hours}:${pad2(minutes)}:${pad2(seconds)}`
  }
  return `${pad2(minutes)}:${pad2(seconds)}`
}

const relativeTimeFormatterKo = new Intl.RelativeTimeFormat('ko-KR', { numeric: 'always' })

export function formatElapsedSince(iso: string, nowMs: number): string {
  const targetMs = new Date(iso).getTime()
  if (Number.isNaN(targetMs)) return '-'
  const diffMinutes = Math.max(0, Math.floor((nowMs - targetMs) / 60_000))
  if (diffMinutes < 1) return '방금 전'
  if (diffMinutes < 60) {
    return relativeTimeFormatterKo.format(-diffMinutes, 'minute')
  }
  const hours = Math.floor(diffMinutes / 60)
  const mins = diffMinutes % 60
  if (hours < 24) {
    if (mins > 0) {
      return `${formatMinutesAsDuration(diffMinutes)} 전`
    }
    return relativeTimeFormatterKo.format(-hours, 'hour')
  }
  const days = Math.floor(hours / 24)
  return relativeTimeFormatterKo.format(-days, 'day')
}
