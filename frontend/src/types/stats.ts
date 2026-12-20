import type { TrackerCategory } from './tracker'

export type RoutineBlockKind =
  | 'night_sleep'
  | 'nap_sleep'
  | 'formula'
  | 'breastfeeding'
  | 'baby_food'
  | 'diaper'

export interface StatsKpiSummary {
  avg_daily_sleep_minutes: number
  avg_night_sleep_minutes: number
  avg_nap_sleep_minutes: number
  avg_night_bedtime: string | null
  avg_night_waketime: string | null
  avg_meal_interval_minutes: number | null
  avg_daily_formula_ml: number
  total_formula_ml: number
  total_meal_count: number
  total_diaper_count: number
}

export interface DailyStatsItem {
  date: string
  label: string
  night_sleep_minutes: number
  nap_sleep_minutes: number
  total_sleep_minutes: number
  formula_ml: number
  formula_count: number
  breastfeeding_count: number
  breastfeeding_minutes: number
  baby_food_count: number
  meal_count: number
  diaper_pee_count: number
  diaper_poop_count: number
  diaper_mixed_count: number
  diaper_total_count: number
}

export interface RoutineBlockItem {
  kind: RoutineBlockKind
  label: string
  start_minute: number
  end_minute: number
  is_point: boolean
  subtype?: string | null
}

export interface RoutineDayItem {
  date: string
  label: string
  blocks: RoutineBlockItem[]
}

export interface WorkoutKpiSummary {
  active_days: number
  streak_days?: number
  weekly_frequency: number
  total_workouts: number
  total_sets: number
  total_volume_kg: number
  total_cardio_minutes: number
  total_cardio_distance_km: number
  total_cardio_calories_kcal: number
  total_mobility_count: number
  total_mobility_minutes: number
}

export interface WorkoutWeeklyItem {
  week_start: string
  label: string
  active_days: number
  workout_count: number
  total_sets: number
  total_volume_kg: number
}

export type CalendarMode = 'week' | 'month'

export interface ActivityStatsRef {
  activity_type_id: number
  code: string
  name: string
  color?: string | null
}

export interface CalendarDayEntryBase extends ActivityStatsRef {
  id: number
  started_at: string
  ended_at: string
  details: Record<string, unknown>
  memo?: string | null
}

export type WorkoutActivityRef = ActivityStatsRef

export interface WorkoutDayActivityItem extends WorkoutActivityRef {
  count: number
}

export interface WorkoutDayEntryItem extends CalendarDayEntryBase {
  duration_minutes: number
}

export interface WorkoutDailyItem {
  date: string
  label: string
  workout_count: number
  total_sets: number
  total_volume_kg: number
  cardio_minutes: number
  cardio_distance_km: number
  cardio_calories_kcal: number
  mobility_minutes: number
  activities?: WorkoutDayActivityItem[]
  entries?: WorkoutDayEntryItem[]
}

export interface WorkoutActivitySummaryItem extends WorkoutActivityRef {
  count: number
  total_sets: number
  total_reps: number
  total_volume_kg: number
  total_duration_minutes: number
  share_pct: number
}

export interface WorkoutBodyPartItem {
  body_part: string
  sets: number
  volume_kg: number
  set_share_pct: number
  volume_share_pct: number
}

export interface WorkoutCardioSummary {
  session_count: number
  total_minutes: number
  total_distance_km: number
  total_calories_kcal: number
}

export interface WorkoutBenchmarkItem {
  exercise_name: string
  unit: string
  best_value: number
  best_date: string
  latest_value: number
  latest_date: string
  previous_value: number | null
  delta: number | null
  test_count: number
}

export interface WorkoutStatsPayload {
  kpi: WorkoutKpiSummary
  weekly: WorkoutWeeklyItem[]
  daily: WorkoutDailyItem[]
  body_parts: WorkoutBodyPartItem[]
  cardio_summary: WorkoutCardioSummary
  by_activity_type?: WorkoutActivitySummaryItem[]
  benchmarks?: WorkoutBenchmarkItem[]
}

export interface GeneralKpiSummary {
  total_entries: number
  active_days: number
  weekly_active_days: number
  total_duration_minutes: number
}

export interface GeneralActivityTypeItem {
  code: string
  name: string
  count: number
  total_duration_minutes: number
  share_pct: number
}

export interface GeneralDailyItem {
  date: string
  label: string
  entry_count: number
  duration_minutes: number
}

export interface GeneralWeeklyItem {
  week_start: string
  label: string
  active_days: number
  entry_count: number
  duration_minutes: number
}

export interface GeneralStatsPayload {
  kpi: GeneralKpiSummary
  by_activity_type: GeneralActivityTypeItem[]
  weekly: GeneralWeeklyItem[]
  daily: GeneralDailyItem[]
}

export interface DietKpiSummary {
  active_days: number
  total_meals: number
  total_snacks: number
  total_water_ml: number
  avg_daily_water_ml: number
  total_calories_kcal: number
  calorie_recorded_days: number
  avg_recorded_day_calories_kcal: number | null
  alcohol_days: number
  alcohol_count: number
  this_week_alcohol_days: number
  this_week_alcohol_count: number
  this_month_alcohol_days: number
  this_month_alcohol_count: number
}

export interface DietWeeklyItem {
  week_start: string
  label: string
  alcohol_days: number
  alcohol_count: number
}

export interface DietMonthlyAlcoholItem {
  month: string
  label: string
  alcohol_days: number
  alcohol_count: number
}

export type DietDayEntryItem = CalendarDayEntryBase

export interface DietDailyItem {
  date: string
  label: string
  meal_count: number
  snack_count: number
  water_ml: number
  calories_kcal: number
  has_calories: boolean
  alcohol_count: number
  alcohol_day: boolean
  entries?: DietDayEntryItem[]
}

export interface DietMealTypeItem {
  meal_type: string
  count: number
  share_pct: number
}

export interface DietDrinkTypeItem {
  drink_type: string
  count: number
  days: number
  share_pct: number
}

export interface DietStatsPayload {
  kpi: DietKpiSummary
  weekly: DietWeeklyItem[]
  monthly_alcohol: DietMonthlyAlcoholItem[]
  daily: DietDailyItem[]
  meal_types: DietMealTypeItem[]
  drink_types: DietDrinkTypeItem[]
}

export interface TrackerStatsResponse {
  tracker_id: number
  category?: TrackerCategory
  start_date: string
  end_date: string
  days: number
  kpi?: StatsKpiSummary | null
  daily: DailyStatsItem[]
  routine_days: RoutineDayItem[]
  workout?: WorkoutStatsPayload | null
  diet?: DietStatsPayload | null
  general?: GeneralStatsPayload | null
}

export type AiCopyPreset = 'today' | 'last_24h' | 'last_3d' | 'last_7d' | 'custom'

export interface AiCopyResponse {
  tracker_id: number
  preset: AiCopyPreset
  start_at: string
  end_at: string
  markdown: string
}
