/**
 * Returns the local calendar date key (`YYYY-MM-DD`) for the given instant
 * (`Date`, epoch milliseconds, ISO timestamp string, or current time when omitted).
 * Uses `Temporal` when available and falls back to `Date`.
 */
export function getLocalDateKey(source?: Date | number | string): string {
  const ms =
    source === undefined
      ? null
      : source instanceof Date
        ? source.getTime()
        : typeof source === 'number'
          ? Math.trunc(source)
          : new Date(source).getTime()

  if (ms !== null && !Number.isFinite(ms)) {
    return ''
  }

  if (typeof Temporal !== 'undefined') {
    if (ms === null) {
      return Temporal.Now.plainDateISO().toString()
    }
    return Temporal.Instant.fromEpochMilliseconds(ms)
      .toZonedDateTimeISO(Temporal.Now.timeZoneId())
      .toPlainDate()
      .toString()
  }

  const target = ms === null ? new Date() : new Date(ms)
  const y = target.getFullYear()
  const m = String(target.getMonth() + 1).padStart(2, '0')
  const d = String(target.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
