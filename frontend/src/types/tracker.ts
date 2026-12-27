export interface MemberProfile {
  id: number
  email: string
  display_name: string
  is_system_admin: boolean
}

export type TrackerRole = 'Owner' | 'Editor' | 'Viewer'

export const TRACKER_ROLES: readonly TrackerRole[] = ['Owner', 'Editor', 'Viewer']

export const TRACKER_ROLE_LABEL: Record<TrackerRole, string> = {
  Owner: '소유자',
  Editor: '편집 가능',
  Viewer: '읽기 전용',
}

export type TrackerCategory = 'babycare' | 'workout' | 'diet' | 'general'

export const TRACKER_CATEGORIES: readonly TrackerCategory[] = [
  'babycare',
  'workout',
  'diet',
  'general',
]

export const TRACKER_CATEGORY_LABEL: Record<TrackerCategory, string> = {
  babycare: '육아',
  workout: '운동',
  diet: '식단/수면',
  general: '일반',
}

export interface TrackerSummary {
  id: number
  category: TrackerCategory
  name: string
  birth_date: string | null
  my_role: TrackerRole
  night_sleep_start?: string
  night_sleep_end?: string
  elapsed_summary_keys?: string[] | null
}

export type CustomFieldType = 'number' | 'text' | 'select' | 'boolean'

export interface WorkoutSet {
  weight_kg?: number | null
  reps: number
}

export interface CustomFieldDefinition {
  key: string
  label: string
  type: CustomFieldType
  required: boolean
  unit?: string | null
  options?: string[] | null
  display_mode?: 'chip' | 'dropdown' | null
}

export interface WorkoutTemplateFields {
  sets: boolean
  reps: boolean
  duration_seconds?: boolean
  side?: boolean
  memo: boolean
}

export interface ActivityTypeItem {
  id: number
  tracker_id: number | null
  category: string
  code: string
  name: string
  source_type: 'built-in' | 'custom' | string
  supports_timer: boolean
  is_active?: boolean
  copy_previous_entry?: boolean
  standalone?: boolean
  template_fields?: WorkoutTemplateFields | null
  display_order: number
  color?: string | null
  subtype_colors?: Record<string, string> | null
  muscle_group_id?: number | null
  field_schema: CustomFieldDefinition[] | null
  core_field_options?: Record<string, string[]> | null
}

export interface TrackerDetail {
  id: number
  category: TrackerCategory
  name: string
  birth_date: string | null
  my_role: TrackerRole
  night_sleep_start?: string
  night_sleep_end?: string
  elapsed_summary_keys?: string[] | null
  created_at: string
  updated_at: string
  activity_types: ActivityTypeItem[]
}

export interface TrackerMemberItem {
  member_id: number
  email: string
  display_name: string
  role: TrackerRole
}

export interface MemberDirectoryItem {
  id: number
  email: string
  display_name: string
}

export interface EntryItem {
  id: number
  tracker_id: number
  activity_type_id: number
  activity_type_code: string
  activity_type_name: string
  started_at: string
  ended_at: string | null
  memo: string | null
  details: Record<string, unknown>
  created_by: number | null
  created_by_name: string | null
  updated_by: number | null
  updated_by_name: string | null
  deleted_at: string | null
  deleted_by: number | null
  deleted_by_name: string | null
  created_at: string
  updated_at: string
}

export type SleepType = '낮잠' | '밤잠'
export type EntrySide = '좌' | '우'
export type BreastfeedingSide = EntrySide
export type DiaperType = '소변' | '대변' | '혼합'
export type MealType = '아침' | '점심' | '저녁' | '야식'
export type DrinkType = '맥주' | '소주' | '와인' | '위스키' | '기타'

export interface LatestEntryTemplate {
  details: Record<string, unknown>
  memo: string | null
}

export interface EntryPrefillHints {
  breastfeeding_last_side: BreastfeedingSide | null
  formula_last_amount_ml: number | null
  latest_by_activity?: Record<string, LatestEntryTemplate>
}

export interface EntryFieldPresetItem {
  id: number
  tracker_id: number
  activity_type_id: number
  field_key: string
  value: string
  display_order: number
  created_by: number | null
  created_at: string
  updated_at: string
}

export type RoutineRuleIntent = 'recommended' | 'restricted'
export type RoutineRuleType =
  | 'elapsed_interval'
  | 'daily_window'
  | 'count_interval'
  | 'consecutive_days'
  | 'daily_goal'
  | 'temporary_guide'
export type RoutineRuleAnchor = 'start' | 'end_or_start'
export type RoutineRuleTargetUnit = 'sets' | 'entries'
export type RoutineRuleStatus =
  | 'inactive'
  | 'upcoming'
  | 'active'
  | 'overdue'
  | 'restricted'
  | 'completed'
  | 'dismissed'
export type QuickActionRuleBadgeStatus = 'restricted' | 'overdue' | 'active' | 'completed'
export type ActivityDetailFilters = Record<string, Record<string, string[]>>
export type SourceActivityFilters = ActivityDetailFilters

export interface RoutineRuleItem {
  id: number
  tracker_id: number
  name: string
  intent: RoutineRuleIntent
  rule_type: RoutineRuleType
  source_activity_type_ids: number[]
  source_activity_filters?: ActivityDetailFilters
  target_activity_type_ids: number[]
  target_activity_filters?: ActivityDetailFilters
  target_count?: number | null
  anchor: RoutineRuleAnchor | null
  min_minutes: number | null
  max_minutes: number | null
  active_window_start: string | null
  active_window_end: string | null
  daily_start: string | null
  daily_end: string | null
  max_consecutive_days?: number | null
  rest_days?: number | null
  target_unit?: RoutineRuleTargetUnit | null
  activated_date?: string | null
  dismissed_at?: string | null
  expires_at?: string | null
  message: string | null
  is_enabled: boolean
  display_order: number
  created_by: number | null
  updated_by: number | null
  created_at: string
  updated_at: string
}

export type NoticeLevel = 'normal' | 'warn'

export interface TrackerNoticeItem {
  id: number
  tracker_id: number
  content: string
  level: NoticeLevel
  display_order: number
  created_by: number | null
  updated_by: number | null
  created_at: string
  updated_at: string
}

export type WorkoutRoutineType = 'regular' | 'benchmark'
export type WorkoutRoutineGoalType = 'none' | 'reps' | 'sets' | 'seconds' | 'minutes' | 'count'
export type WorkoutBenchmarkUnit = '회' | 'kg' | '초' | '분' | 'km' | 'm'
export const WORKOUT_BENCHMARK_UNITS: readonly WorkoutBenchmarkUnit[] = [
  '회',
  'kg',
  '초',
  '분',
  'km',
  'm',
]

export interface WorkoutRoutineItem {
  id: number
  routine_id: number
  activity_type_id: number | null
  muscle_group_id?: number | null
  goal_type: WorkoutRoutineGoalType | null
  goal_value: number | null
  goal_per_side?: boolean
  metric_unit: WorkoutBenchmarkUnit | null
  note: string | null
  display_order: number
}

export interface WorkoutMuscleGroup {
  id: number
  tracker_id: number
  name: string
  color: string | null
  display_order: number
  created_at: string
  updated_at: string
}

export interface WorkoutRoutine {
  id: number
  tracker_id: number
  name: string
  routine_type: WorkoutRoutineType
  color: string | null
  memo: string | null
  display_order: number
  activated_date: string | null
  items: WorkoutRoutineItem[]
  created_by: number | null
  updated_by: number | null
  created_at: string
  updated_at: string
}
