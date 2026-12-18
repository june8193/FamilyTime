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

export interface TrackerStatsResponse {
  tracker_id: number
  start_date: string
  end_date: string
  days: number
  kpi: StatsKpiSummary
  daily: DailyStatsItem[]
  routine_days: RoutineDayItem[]
}

export type AiCopyPreset = 'today' | 'last_24h' | 'last_3d' | 'last_7d' | 'custom'

export interface AiCopyResponse {
  tracker_id: number
  preset: AiCopyPreset
  start_at: string
  end_at: string
  markdown: string
}
