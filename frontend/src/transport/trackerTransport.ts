import type {
  ActivityDetailFilters,
  ActivityTypeItem,
  CustomFieldDefinition,
  EntryFieldPresetItem,
  EntryItem,
  EntryPrefillHints,
  NoticeLevel,
  RoutineRuleAnchor,
  RoutineRuleIntent,
  RoutineRuleItem,
  RoutineRuleTargetUnit,
  RoutineRuleType,
  TrackerDetail,
  TrackerNoticeItem,
  TrackerSummary,
  WorkoutBenchmarkUnit,
  WorkoutMuscleGroup,
  WorkoutRoutine,
  WorkoutRoutineGoalType,
  WorkoutRoutineType,
  WorkoutTemplateFields,
} from '../types/tracker'

export type TrackerEventName =
  | 'tracker_updated'
  | 'routine_rules_updated'
  | 'workout_routines_updated'
  | 'muscle_groups_updated'
  | 'notices_updated'

export interface TrackerEventPayload {
  tracker_id?: number
  reason?: string
  entry_id?: number
  origin_client_id?: string | null
}

export function createClientId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export const EMPTY_PREFILL: EntryPrefillHints = {
  breastfeeding_last_side: null,
  formula_last_amount_ml: null,
}

/**
 * Domain transport error carrying optional HTTP status code for conflict/permission handling.
 */
export class TransportError extends Error {
  readonly status?: number

  constructor(message: string, status?: number) {
    super(message)
    this.name = 'TransportError'
    this.status = status
  }
}

export interface EntryCreatePayload {
  activity_type_id: number
  started_at: string
  ended_at: string | null
  memo: string | null
  details: Record<string, unknown>
}

export interface EntryUpdatePayload {
  activity_type_id?: number
  started_at?: string
  ended_at?: string | null
  memo?: string | null
  details?: Record<string, unknown>
}

export interface TimerStartPayload {
  activity_type_id: number
  started_at: string
  memo: string | null
  details: Record<string, unknown>
}

export interface TimerStopPayload {
  started_at?: string
  ended_at?: string
  memo?: string | null
  details?: Record<string, unknown>
}

export interface TimerUpdatePayload {
  started_at?: string
  memo?: string | null
  details?: Record<string, unknown>
}

export interface PresetCreatePayload {
  activity_type_id: number
  field_key: string
  value: string
}

export interface PresetReorderPayload {
  activity_type_id: number
  field_key: string
  preset_ids: number[]
}

export interface RoutineRulePayload {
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
  expires_at?: string | null
  message: string | null
  is_enabled: boolean
}

export interface RoutineRuleCleanupResponse {
  deleted_count: number
}

export interface NoticeCreatePayload {
  content: string
  level: NoticeLevel
}

export interface NoticeUpdatePayload {
  content?: string
  level?: NoticeLevel
}

export interface WorkoutRoutineItemInput {
  activity_type_id?: number | null
  muscle_group_id?: number | null
  goal_type?: WorkoutRoutineGoalType | null
  goal_value?: number | null
  goal_per_side?: boolean
  metric_unit?: WorkoutBenchmarkUnit | null
  note?: string | null
}

export interface WorkoutRoutinePayload {
  name: string
  routine_type: WorkoutRoutineType
  color?: string | null
  memo?: string | null
  activated_date?: string | null
  items: WorkoutRoutineItemInput[]
}

export interface WorkoutMuscleGroupCreatePayload {
  name: string
  color?: string | null
}

export interface WorkoutMuscleGroupUpdatePayload {
  name?: string
  color?: string | null
}

export interface ActivityTypePayload {
  name: string
  supports_timer: boolean
  copy_previous_entry?: boolean
  standalone?: boolean
  template_fields?: WorkoutTemplateFields | null
  color: string | null
  muscle_group_id?: number | null
  field_schema: CustomFieldDefinition[] | null
}

export interface ActivityColorUpdatePayload {
  color?: string | null
  subtype_colors?: Record<string, string | null> | null
}

export interface SleepSettingsUpdatePayload {
  night_sleep_start: string
  night_sleep_end: string
}

export interface ElapsedSummarySettingsUpdatePayload {
  elapsed_summary_keys: string[] | null
}

export interface ListEntriesOptions {
  limit?: number
  cursor?: string | null
}

export interface EntryPageResponse {
  items: EntryItem[]
  next_cursor: string | null
  has_more: boolean
}

export interface SubscribeTrackerEventsOptions {
  onReconnect?: () => void
}

/**
 * Domain-level transport port abstracting Tracker state queries, mutations, and live SSE events.
 */
export interface TrackerTransport {
  readonly clientId: string
  listTrackers(): Promise<TrackerSummary[]>
  getTracker(trackerId: number): Promise<TrackerDetail>

  listActivityTypes(
    trackerId: number,
    options?: { includeInactive?: boolean },
  ): Promise<ActivityTypeItem[]>
  createActivityType(trackerId: number, payload: ActivityTypePayload): Promise<ActivityTypeItem>
  updateActivityType(
    trackerId: number,
    activityTypeId: number,
    payload: Partial<ActivityTypePayload> & {
      is_active?: boolean
      subtype_colors?: Record<string, string | null> | null
      core_field_options?: Record<string, string[]> | null
    },
  ): Promise<ActivityTypeItem>
  deactivateActivityType(trackerId: number, activityTypeId: number): Promise<void>
  updateActivityColors(
    trackerId: number,
    activityTypeId: number,
    payload: ActivityColorUpdatePayload,
  ): Promise<void>
  updateSleepSettings(trackerId: number, payload: SleepSettingsUpdatePayload): Promise<void>
  updateElapsedSummarySettings(
    trackerId: number,
    payload: ElapsedSummarySettingsUpdatePayload,
  ): Promise<void>

  listEntries(trackerId: number, options?: ListEntriesOptions): Promise<EntryPageResponse>
  getPrefill(trackerId: number): Promise<EntryPrefillHints>
  createEntry(trackerId: number, payload: EntryCreatePayload): Promise<EntryItem>
  updateEntry(trackerId: number, entryId: number, payload: EntryUpdatePayload): Promise<EntryItem>
  deleteEntry(trackerId: number, entryId: number): Promise<void>
  restoreEntry(trackerId: number, entryId: number): Promise<EntryItem>

  listTimers(trackerId: number): Promise<EntryItem[]>
  startTimer(trackerId: number, payload: TimerStartPayload): Promise<EntryItem>
  stopTimer(trackerId: number, timerId: number, payload?: TimerStopPayload): Promise<EntryItem>
  updateTimer(trackerId: number, timerId: number, payload: TimerUpdatePayload): Promise<EntryItem>
  cancelTimer(trackerId: number, timerId: number): Promise<void>

  listPresets(trackerId: number, activityTypeId?: number): Promise<EntryFieldPresetItem[]>
  createPreset(trackerId: number, payload: PresetCreatePayload): Promise<EntryFieldPresetItem>
  deletePreset(trackerId: number, presetId: number): Promise<void>
  reorderPresets(trackerId: number, payload: PresetReorderPayload): Promise<EntryFieldPresetItem[]>

  listRoutineRules(trackerId: number): Promise<RoutineRuleItem[]>
  listRoutineRuleHistory(trackerId: number): Promise<EntryItem[]>
  createRoutineRule(trackerId: number, payload: RoutineRulePayload): Promise<RoutineRuleItem>
  updateRoutineRule(
    trackerId: number,
    ruleId: number,
    payload: Partial<RoutineRulePayload>,
  ): Promise<RoutineRuleItem>
  deleteRoutineRule(trackerId: number, ruleId: number): Promise<void>
  deleteExpiredRoutineRules(trackerId: number): Promise<RoutineRuleCleanupResponse>
  reorderRoutineRules(trackerId: number, ruleIds: number[]): Promise<RoutineRuleItem[]>
  dismissRoutineRule(trackerId: number, ruleId: number): Promise<RoutineRuleItem>
  restoreRoutineRule(trackerId: number, ruleId: number): Promise<RoutineRuleItem>

  listWorkoutRoutines(trackerId: number): Promise<WorkoutRoutine[]>
  createWorkoutRoutine(
    trackerId: number,
    payload: WorkoutRoutinePayload,
  ): Promise<WorkoutRoutine>
  updateWorkoutRoutine(
    trackerId: number,
    routineId: number,
    payload: Partial<WorkoutRoutinePayload>,
  ): Promise<WorkoutRoutine>
  deleteWorkoutRoutine(trackerId: number, routineId: number): Promise<void>
  reorderWorkoutRoutines(trackerId: number, routineIds: number[]): Promise<WorkoutRoutine[]>
  activateWorkoutRoutine(
    trackerId: number,
    routineId: number,
    activatedDate?: string,
  ): Promise<WorkoutRoutine>
  deactivateWorkoutRoutine(trackerId: number, routineId: number): Promise<WorkoutRoutine>

  listMuscleGroups(trackerId: number): Promise<WorkoutMuscleGroup[]>
  createMuscleGroup(
    trackerId: number,
    payload: WorkoutMuscleGroupCreatePayload,
  ): Promise<WorkoutMuscleGroup>
  updateMuscleGroup(
    trackerId: number,
    muscleGroupId: number,
    payload: WorkoutMuscleGroupUpdatePayload,
  ): Promise<WorkoutMuscleGroup>
  deleteMuscleGroup(trackerId: number, muscleGroupId: number): Promise<void>
  reorderMuscleGroups(
    trackerId: number,
    muscleGroupIds: number[],
  ): Promise<WorkoutMuscleGroup[]>

  listNotices(trackerId: number): Promise<TrackerNoticeItem[]>
  createNotice(trackerId: number, payload: NoticeCreatePayload): Promise<TrackerNoticeItem>
  updateNotice(
    trackerId: number,
    noticeId: number,
    payload: NoticeUpdatePayload,
  ): Promise<TrackerNoticeItem>
  deleteNotice(trackerId: number, noticeId: number): Promise<void>
  reorderNotices(trackerId: number, noticeIds: number[]): Promise<TrackerNoticeItem[]>

  subscribeTrackerEvents(
    trackerId: number,
    onEvent: (event: TrackerEventName, payload?: TrackerEventPayload) => void,
    options?: SubscribeTrackerEventsOptions,
  ): () => void
}
