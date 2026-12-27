import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import { getLocalDateKey } from './localDateKey'
import { getIsoWeekdayMonFirst, shiftDateString, formatMinutesAsDuration } from './stats'

export const DIET_TODAY_SUMMARY_TITLE = '오늘 식단/수면 요약'

export interface DietTodaySummaryCounts {
  mealSnackCount: number
  todaySleepMinutes: number
  thisWeekAlcoholDays: number
}

export interface DietTodaySummary extends DietTodaySummaryCounts {
  todayKey: string
  mealCount: number
  snackCount: number
  hasCalories: boolean
  caloriesKcal: number
}

export interface DietSummaryTile {
  label: string
  value: string
}

export function buildDietTodaySummaryTiles(counts: DietTodaySummaryCounts): DietSummaryTile[] {
  return [
    { label: '오늘 식사·간식', value: `${counts.mealSnackCount}건` },
    { label: '오늘 수면', value: formatMinutesAsDuration(counts.todaySleepMinutes) },
    { label: '이번 주 음주', value: `${counts.thisWeekAlcoholDays}일` },
  ]
}

function getLocalDayBoundsMs(nowMs: number): { dayStartMs: number; dayEndMs: number } {
  const now = new Date(nowMs)
  const year = now.getFullYear()
  const monthIndex = now.getMonth()
  const day = now.getDate()
  return {
    dayStartMs: new Date(year, monthIndex, day, 0, 0, 0, 0).getTime(),
    dayEndMs: new Date(year, monthIndex, day + 1, 0, 0, 0, 0).getTime(),
  }
}

function computeCompletedDayOverlapMinutes(
  startedMs: number,
  endedAt: string | null,
  dayStartMs: number,
  dayEndMs: number,
): number {
  if (!endedAt) return 0
  const endedMs = new Date(endedAt).getTime()
  if (!Number.isFinite(endedMs) || endedMs <= startedMs) return 0
  const overlapStart = Math.max(startedMs, dayStartMs)
  const overlapEnd = Math.min(endedMs, dayEndMs)
  if (overlapEnd <= overlapStart) return 0
  return Math.max(0, Math.round((overlapEnd - overlapStart) / 60_000))
}

function toOptionalNonNegativeInt(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return null
  }
  return Math.max(0, Math.round(raw))
}

export function projectDietTodaySummary({
  entries,
  activityTypes,
  nowMs,
}: {
  entries: readonly EntryItem[]
  activityTypes: readonly ActivityTypeItem[]
  nowMs: number
}): DietTodaySummary {
  const todayKey = getLocalDateKey(nowMs)
  const { dayStartMs, dayEndMs } = getLocalDayBoundsMs(nowMs)
  const thisWeekStartKey = shiftDateString(todayKey, -getIsoWeekdayMonFirst(todayKey))
  const codeById = new Map<number, string>()
  for (const at of activityTypes) {
    codeById.set(at.id, at.code)
  }

  let mealCount = 0
  let snackCount = 0
  let todaySleepMinutes = 0
  let hasCalories = false
  let caloriesKcal = 0
  const alcoholDays = new Set<string>()

  for (const entry of entries) {
    if (entry.deleted_at !== null) continue
    const startedMs = new Date(entry.started_at).getTime()
    if (!Number.isFinite(startedMs)) continue

    const entryDateKey = getLocalDateKey(startedMs)
    const code = codeById.get(entry.activity_type_id) ?? entry.activity_type_code

    if (code === 'sleep') {
      todaySleepMinutes += computeCompletedDayOverlapMinutes(
        startedMs,
        entry.ended_at,
        dayStartMs,
        dayEndMs,
      )
    }

    if (entryDateKey === todayKey) {
      if (code === 'meal') {
        mealCount += 1
      } else if (code === 'snack') {
        snackCount += 1
      }

      const calories = toOptionalNonNegativeInt(entry.details.calories_kcal)
      if (calories !== null) {
        hasCalories = true
        caloriesKcal += calories
      }
    }

    if (code === 'alcohol' && entryDateKey >= thisWeekStartKey && entryDateKey <= todayKey) {
      alcoholDays.add(entryDateKey)
    }
  }

  return {
    todayKey,
    mealCount,
    snackCount,
    mealSnackCount: mealCount + snackCount,
    todaySleepMinutes,
    thisWeekAlcoholDays: alcoholDays.size,
    hasCalories,
    caloriesKcal,
  }
}
