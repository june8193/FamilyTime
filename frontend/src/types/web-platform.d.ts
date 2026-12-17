import type { Temporal as TemporalApi } from 'temporal-polyfill'

declare global {
  // eslint-disable-next-line no-var
  var Temporal: typeof TemporalApi

  interface Date {
    toTemporalInstant(): TemporalApi.Instant
  }

  namespace Intl {
    interface DurationFormatOptions {
      localeMatcher?: 'lookup' | 'best fit'
      style?: 'long' | 'short' | 'narrow' | 'digital'
      years?: 'long' | 'short' | 'narrow'
      yearsDisplay?: 'auto' | 'always'
      months?: 'long' | 'short' | 'narrow'
      monthsDisplay?: 'auto' | 'always'
      weeks?: 'long' | 'short' | 'narrow'
      weeksDisplay?: 'auto' | 'always'
      days?: 'long' | 'short' | 'narrow'
      daysDisplay?: 'auto' | 'always'
      hours?: 'long' | 'short' | 'narrow' | 'numeric' | '2-digit'
      hoursDisplay?: 'auto' | 'always'
      minutes?: 'long' | 'short' | 'narrow' | 'numeric' | '2-digit'
      minutesDisplay?: 'auto' | 'always'
      seconds?: 'long' | 'short' | 'narrow' | 'numeric' | '2-digit'
      secondsDisplay?: 'auto' | 'always'
      numberingSystem?: string
    }

    interface DurationInput {
      years?: number
      months?: number
      weeks?: number
      days?: number
      hours?: number
      minutes?: number
      seconds?: number
      milliseconds?: number
      microseconds?: number
      nanoseconds?: number
    }

    class DurationFormat {
      constructor(locales?: string | string[], options?: DurationFormatOptions)
      format(duration: DurationInput): string
      formatToParts(duration: DurationInput): Array<{ type: string; value: string; unit?: string }>
      resolvedOptions(): DurationFormatOptions & { locale: string }
    }
  }
}

export {}
