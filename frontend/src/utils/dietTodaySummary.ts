import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import { toLocalDateKey } from './routineRules'
import { getIsoWeekdayMonFirst, shiftDateString } from './stats'

export interface DietTodaySummary {
  todayKey: string
  mealCount: number
  snackCount: number
  mealSnackCount: number
  waterMl: number
  thisWeekAlcoholDays: number
  hasCalories: boolean
  caloriesKcal: number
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
  const todayKey = toLocalDateKey(nowMs)
  const thisWeekStartKey = shiftDateString(todayKey, -getIsoWeekdayMonFirst(todayKey))
  const codeById = new Map<number, string>()
  for (const at of activityTypes) {
    codeById.set(at.id, at.code)
  }

  let mealCount = 0
  let snackCount = 0
  let waterMl = 0
  let hasCalories = false
  let caloriesKcal = 0
  const alcoholDays = new Set<string>()

  for (const entry of entries) {
    if (entry.deleted_at !== null) continue
    const startedMs = new Date(entry.started_at).getTime()
    if (!Number.isFinite(startedMs)) continue

    const entryDateKey = toLocalDateKey(startedMs)
    const code = codeById.get(entry.activity_type_id) ?? entry.activity_type_code

    if (entryDateKey === todayKey) {
      if (code === 'meal') {
        mealCount += 1
      } else if (code === 'snack') {
        snackCount += 1
      } else if (code === 'water') {
        waterMl += toOptionalNonNegativeInt(entry.details.amount_ml) ?? 0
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
    waterMl,
    thisWeekAlcoholDays: alcoholDays.size,
    hasCalories,
    caloriesKcal,
  }
}
