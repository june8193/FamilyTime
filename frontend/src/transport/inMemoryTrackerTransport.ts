import {
  WORKOUT_BENCHMARK_UNITS,
  type ActivityTypeItem,
  type BreastfeedingSide,
  type EntryFieldPresetItem,
  type EntryItem,
  type EntryPrefillHints,
  type RoutineRuleItem,
  type TrackerDetail,
  type TrackerNoticeItem,
  type TrackerSummary,
  type WorkoutBenchmarkUnit,
  type WorkoutMuscleGroup,
  type WorkoutRoutine,
  type WorkoutRoutineItem,
  type WorkoutRoutineType,
} from '../types/tracker'
import {
  createClientId,
  TransportError,
  type TrackerEventName,
  type TrackerEventPayload,
  type TrackerTransport,
  type WorkoutRoutineItemInput,
} from './trackerTransport'
import { filterValidFieldDetails, normalizeMultiSelectValues } from '../utils/activityCatalog'
import { getLocalDateKey } from '../utils/localDateKey'
import { isRoutineRuleExpired } from '../utils/routineRules'
import { removeMuscleGroupFromRoutineItems } from '../utils/workoutToday'

export interface InMemoryTrackerSeed {
  clientId?: string
  trackers?: TrackerDetail[]
  entries?: EntryItem[]
  presets?: EntryFieldPresetItem[]
  routineRules?: RoutineRuleItem[]
  workoutRoutines?: WorkoutRoutine[]
  muscleGroups?: WorkoutMuscleGroup[]
  notices?: TrackerNoticeItem[]
}

const DEFAULT_WORKOUT_MUSCLE_GROUPS: readonly { name: string; color: string }[] = [
  { name: '가슴', color: 'rose' },
  { name: '등', color: 'sky' },
  { name: '하체', color: 'emerald' },
  { name: '어깨', color: 'amber' },
  { name: '팔', color: 'violet' },
  { name: '코어', color: 'teal' },
  { name: '유산소', color: 'orange' },
]

const VALID_WORKOUT_BENCHMARK_UNITS: ReadonlySet<string> = new Set(WORKOUT_BENCHMARK_UNITS)

const MAX_WORKOUT_ROUTINE_GOAL_VALUE = 100000

export interface InMemoryTrackerTransport extends TrackerTransport {
  failNext(operation: keyof TrackerTransport, error: Error): void
  clearFailures(operation?: keyof TrackerTransport): void
  emitEvent(trackerId: number, event: TrackerEventName, payload?: TrackerEventPayload): void
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

function encodeEntryCursor(entry: EntryItem): string {
  return btoa(JSON.stringify({ started_at: entry.started_at, id: entry.id }))
}

function decodeEntryCursor(cursor: string): { startedAtMs: number; id: number } {
  try {
    const parsed = JSON.parse(atob(cursor)) as { started_at?: unknown; id?: unknown }
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.started_at !== 'string' ||
      typeof parsed.id !== 'number' ||
      !Number.isInteger(parsed.id) ||
      parsed.id <= 0
    ) {
      throw new Error('invalid')
    }
    const startedAtMs = Date.parse(parsed.started_at)
    if (Number.isNaN(startedAtMs)) {
      throw new Error('invalid')
    }
    return { startedAtMs, id: parsed.id }
  } catch {
    throw new TransportError('Invalid pagination cursor', 422)
  }
}

function reorderItems<T extends { id: number; display_order: number }>(
  items: T[],
  orderedIds: number[],
  matchesBucket: (item: T) => boolean,
): T[] {
  const rank = new Map<number, number>(orderedIds.map((id, idx) => [id, idx + 1]))
  const updated: T[] = []
  for (const item of items) {
    if (matchesBucket(item)) {
      const nextOrder = rank.get(item.id)
      if (nextOrder !== undefined) {
        item.display_order = nextOrder
      }
      updated.push(item)
    }
  }
  updated.sort((a, b) => a.display_order - b.display_order || a.id - b.id)
  return clone(updated)
}

/**
 * In-memory TrackerTransport adapter for Vitest integration and store tests.
 * Supports state transitions, 409 Active Timer conflict rules, failure injection, and SSE push simulation.
 */
export function createInMemoryTrackerTransport(
  seed: InMemoryTrackerSeed = {},
): InMemoryTrackerTransport {
  const trackers = new Map<number, TrackerDetail>(
    (seed.trackers ?? []).map((t) => [t.id, clone(t)]),
  )
  const entries: EntryItem[] = clone(seed.entries ?? [])
  const presets: EntryFieldPresetItem[] = clone(seed.presets ?? [])
  const routineRules: RoutineRuleItem[] = clone(seed.routineRules ?? [])
  const workoutRoutines: WorkoutRoutine[] = clone(seed.workoutRoutines ?? [])
  const muscleGroups: WorkoutMuscleGroup[] = clone(seed.muscleGroups ?? [])
  if (seed.muscleGroups === undefined) {
    let seedMgId = 9000
    for (const tracker of trackers.values()) {
      if (tracker.category === 'workout') {
        const ts = tracker.created_at
        DEFAULT_WORKOUT_MUSCLE_GROUPS.forEach((mg, order) => {
          muscleGroups.push({
            id: seedMgId++,
            tracker_id: tracker.id,
            name: mg.name,
            color: mg.color,
            display_order: order,
            created_at: ts,
            updated_at: ts,
          })
        })
      }
    }
  }
  const notices: TrackerNoticeItem[] = clone(seed.notices ?? [])

  const failureQueues = new Map<keyof TrackerTransport, Error[]>()
  const eventListeners = new Map<
    number,
    Set<(event: TrackerEventName, payload?: TrackerEventPayload) => void>
  >()
  const clientId = seed.clientId ?? createClientId()

  let nextId =
    Math.max(
      1000,
      ...entries.map((e) => e.id),
      ...presets.map((p) => p.id),
      ...routineRules.map((r) => r.id),
      ...muscleGroups.map((m) => m.id),
      ...notices.map((n) => n.id),
      ...Array.from(trackers.values()).flatMap((t) => t.activity_types.map((a) => a.id)),
    ) + 1

  const takeFailure = (operation: keyof TrackerTransport) => {
    const queue = failureQueues.get(operation)
    if (queue && queue.length > 0) {
      throw queue.shift()!
    }
  }

  const requireTracker = (trackerId: number): TrackerDetail => {
    const tracker = trackers.get(trackerId)
    if (!tracker) {
      throw new TransportError(`트래커(${trackerId})를 찾을 수 없습니다.`, 404)
    }
    return tracker
  }

  const requireEditorRole = (trackerId: number): TrackerDetail => {
    const tracker = requireTracker(trackerId)
    if (tracker.my_role !== 'Owner' && tracker.my_role !== 'Editor') {
      throw new TransportError('이 트래커를 수정할 권한이 없습니다.', 403)
    }
    return tracker
  }

  const requireWorkoutEditor = (trackerId: number): TrackerDetail => {
    const tracker = requireEditorRole(trackerId)
    if (tracker.category !== 'workout') {
      throw new TransportError('Muscle groups are only supported on workout Trackers', 422)
    }
    return tracker
  }

  const requireActivityType = (tracker: TrackerDetail, activityTypeId: number): ActivityTypeItem => {
    const activityType = tracker.activity_types.find((a) => a.id === activityTypeId)
    if (!activityType) {
      throw new TransportError(`활동 유형(${activityTypeId})을 찾을 수 없습니다.`, 404)
    }
    return activityType
  }

  const hasActiveTimer = (trackerId: number, activityTypeId: number, excludeId?: number) =>
    entries.some(
      (e) =>
        e.tracker_id === trackerId &&
        e.activity_type_id === activityTypeId &&
        e.deleted_at === null &&
        e.ended_at === null &&
        e.id !== excludeId,
    )

  const requireEditableWorkoutRoutine = (
    trackerId: number,
    routineId: number,
  ): WorkoutRoutine => {
    requireEditorRole(trackerId)
    const routine = workoutRoutines.find((r) => r.id === routineId && r.tracker_id === trackerId)
    if (!routine) {
      throw new TransportError('운동 루틴을 찾을 수 없습니다.', 404)
    }
    return routine
  }

  const setWorkoutRoutineActivatedDate = (
    trackerId: number,
    routineId: number,
    activatedDate: string | null,
  ): WorkoutRoutine => {
    const routine = requireEditableWorkoutRoutine(trackerId, routineId)
    routine.activated_date = activatedDate
    routine.updated_at = nowIso()
    return clone(routine)
  }

  const nowIso = () => new Date().toISOString()

  const updateRoutineRuleDismissal = (
    trackerId: number,
    ruleId: number,
    dismissed: boolean,
  ): RoutineRuleItem => {
    requireEditorRole(trackerId)
    const item = routineRules.find((r) => r.id === ruleId && r.tracker_id === trackerId)
    if (!item) {
      throw new TransportError('일과 규칙을 찾을 수 없습니다.', 404)
    }
    const timestamp = nowIso()
    item.dismissed_at = dismissed ? timestamp : null
    item.updated_at = timestamp
    return clone(item)
  }

  const buildWorkoutRoutineItems = (
    trackerId: number,
    routineId: number,
    routineType: WorkoutRoutineType,
    inputs: WorkoutRoutineItemInput[],
  ): WorkoutRoutineItem[] => {
    const tracker = trackers.get(trackerId)
    return inputs.map((item, idx) => {
      const activityTypeId = item.activity_type_id ?? null
      const muscleGroupId = item.muscle_group_id ?? null
      const goalPerSide = item.goal_per_side === true
      if ((activityTypeId !== null) === (muscleGroupId !== null)) {
        throw new TransportError(
          'Exactly one of activity_type_id or muscle_group_id must be set',
          422,
        )
      }
      let metricUnit: WorkoutBenchmarkUnit | null = null
      if (routineType === 'benchmark') {
        if (muscleGroupId !== null) {
          throw new TransportError(
            'Benchmark routine items only support activity_type_id',
            422,
          )
        }
        if (item.goal_type != null || item.goal_value != null) {
          throw new TransportError(
            'Benchmark routine items must not set goal_type or goal_value',
            422,
          )
        }
        if (goalPerSide) {
          throw new TransportError(
            'Benchmark routine items must not set goal_per_side',
            422,
          )
        }
        if (item.metric_unit == null) {
          throw new TransportError(
            'Benchmark routine items require metric_unit',
            422,
          )
        }
        if (!VALID_WORKOUT_BENCHMARK_UNITS.has(item.metric_unit)) {
          throw new TransportError(
            `metric_unit must be one of ${WORKOUT_BENCHMARK_UNITS.join(', ')}`,
            422,
          )
        }
        metricUnit = item.metric_unit
      } else {
        if (item.metric_unit != null) {
          throw new TransportError(
            'Regular routine items must not set metric_unit',
            422,
          )
        }
        const effectiveGoalType = item.goal_type ?? 'none'
        if (effectiveGoalType === 'none') {
          if (item.goal_value != null) {
            throw new TransportError(
              "goal_value must be null when goal_type is 'none'",
              422,
            )
          }
          if (goalPerSide) {
            throw new TransportError(
              "goal_per_side cannot be true when goal_type is 'none'",
              422,
            )
          }
        } else if (
          item.goal_value == null ||
          !Number.isInteger(item.goal_value) ||
          item.goal_value < 1 ||
          item.goal_value > MAX_WORKOUT_ROUTINE_GOAL_VALUE
        ) {
          throw new TransportError(
            `goal_value must be an integer between 1 and ${MAX_WORKOUT_ROUTINE_GOAL_VALUE} for goal_type '${effectiveGoalType}'`,
            422,
          )
        }
        if (goalPerSide) {
          if (muscleGroupId !== null) {
            throw new TransportError(
              'goal_per_side is not supported for muscle group targets',
              422,
            )
          }
          const activityType = tracker?.activity_types.find((a) => a.id === activityTypeId)
          if (activityType?.template_fields?.side !== true) {
            throw new TransportError(
              'goal_per_side requires an Activity Type with template_fields.side enabled',
              422,
            )
          }
        }
      }
      return {
        id: nextId++,
        routine_id: routineId,
        activity_type_id: activityTypeId,
        muscle_group_id: routineType === 'regular' ? muscleGroupId : null,
        goal_type: routineType === 'regular' ? (item.goal_type ?? 'none') : null,
        goal_value:
          routineType === 'regular' && (item.goal_type ?? 'none') !== 'none'
            ? (item.goal_value ?? null)
            : null,
        goal_per_side: routineType === 'regular' ? goalPerSide : false,
        metric_unit: metricUnit,
        note: item.note?.trim() || null,
        display_order: idx,
      }
    })
  }

  const buildEntryItem = (
    trackerId: number,
    activityType: ActivityTypeItem,
    payload: {
      started_at: string
      ended_at: string | null
      memo: string | null
      details: Record<string, unknown>
    },
  ): EntryItem => {
    const timestamp = nowIso()
    return {
      id: nextId++,
      tracker_id: trackerId,
      activity_type_id: activityType.id,
      activity_type_code: activityType.code,
      activity_type_name: activityType.name,
      started_at: payload.started_at,
      ended_at: payload.ended_at,
      memo: payload.memo,
      details: clone(payload.details),
      created_by: 1,
      created_by_name: 'Member',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: timestamp,
      updated_at: timestamp,
    }
  }

  const requireActiveTimerIndex = (trackerId: number, timerId: number): number => {
    const idx = entries.findIndex(
      (e) =>
        e.id === timerId &&
        e.tracker_id === trackerId &&
        e.deleted_at === null &&
        e.ended_at === null,
    )
    if (idx === -1) {
      throw new TransportError('진행 중인 타이머를 찾을 수 없습니다.', 404)
    }
    return idx
  }

  return {
    clientId,

    failNext(operation, error) {
      const queue = failureQueues.get(operation) ?? []
      queue.push(error)
      failureQueues.set(operation, queue)
    },

    clearFailures(operation) {
      if (operation) {
        failureQueues.delete(operation)
      } else {
        failureQueues.clear()
      }
    },

    emitEvent(trackerId, event, payload) {
      const listeners = eventListeners.get(trackerId)
      if (!listeners) return
      for (const listener of Array.from(listeners)) {
        if (payload !== undefined) {
          listener(event, payload)
        } else {
          listener(event)
        }
      }
    },

    async listTrackers() {
      takeFailure('listTrackers')
      const summaries: TrackerSummary[] = Array.from(trackers.values()).map((t) => ({
        id: t.id,
        category: t.category,
        name: t.name,
        birth_date: t.birth_date,
        my_role: t.my_role,
        night_sleep_start: t.night_sleep_start,
        night_sleep_end: t.night_sleep_end,
        elapsed_summary_keys: t.elapsed_summary_keys ?? null,
      }))
      return clone(summaries)
    },

    async getTracker(trackerId) {
      takeFailure('getTracker')
      const tracker = clone(requireTracker(trackerId))
      tracker.activity_types = tracker.activity_types.filter((a) => a.is_active !== false)
      return tracker
    },

    async listActivityTypes(trackerId, options) {
      takeFailure('listActivityTypes')
      const tracker = requireTracker(trackerId)
      const list = options?.includeInactive
        ? tracker.activity_types
        : tracker.activity_types.filter((a) => a.is_active !== false)
      return clone(list)
    },

    async createActivityType(trackerId, payload) {
      takeFailure('createActivityType')
      const tracker = requireTracker(trackerId)
      if (payload.muscle_group_id !== undefined && payload.muscle_group_id !== null) {
        if (tracker.category !== 'workout') {
          throw new TransportError('muscle_group_id is only supported for workout trackers', 422)
        }
        const exists = muscleGroups.some(
          (m) => m.id === payload.muscle_group_id && m.tracker_id === trackerId,
        )
        if (!exists) {
          throw new TransportError('Muscle group not found in this Tracker', 422)
        }
      }
      const id = nextId++
      const item: ActivityTypeItem = {
        id,
        tracker_id: trackerId,
        category: tracker.category,
        code: `custom_${id}`,
        name: payload.name,
        source_type: 'custom',
        supports_timer: payload.supports_timer,
        is_active: true,
        copy_previous_entry: payload.copy_previous_entry ?? tracker.category === 'workout',
        standalone: payload.standalone ?? false,
        template_fields: payload.template_fields ? clone(payload.template_fields) : null,
        display_order: tracker.activity_types.length + 1,
        color: payload.color,
        subtype_colors: null,
        muscle_group_id: payload.muscle_group_id ?? null,
        field_schema: payload.field_schema ? clone(payload.field_schema) : null,
      }
      tracker.activity_types.push(item)
      return clone(item)
    },

    async updateActivityType(trackerId, activityTypeId, payload) {
      takeFailure('updateActivityType')
      const tracker = requireTracker(trackerId)
      const item = requireActivityType(tracker, activityTypeId)
      if (payload.supports_timer === false && hasActiveTimer(trackerId, activityTypeId)) {
        throw new TransportError('진행 중인 타이머가 있어 타이머 기능을 끌 수 없습니다', 409)
      }
      if (payload.name !== undefined) item.name = payload.name
      if (payload.supports_timer !== undefined) item.supports_timer = payload.supports_timer
      if (payload.copy_previous_entry !== undefined) {
        item.copy_previous_entry = payload.copy_previous_entry
      }
      if (payload.standalone !== undefined) {
        item.standalone = payload.standalone
      }
      if (payload.template_fields !== undefined) {
        item.template_fields = payload.template_fields ? clone(payload.template_fields) : null
      }
      if (payload.color !== undefined) item.color = payload.color
      if (payload.muscle_group_id !== undefined) {
        if (payload.muscle_group_id !== null) {
          if (tracker.category !== 'workout') {
            throw new TransportError('muscle_group_id is only supported for workout trackers', 422)
          }
          const exists = muscleGroups.some(
            (m) => m.id === payload.muscle_group_id && m.tracker_id === trackerId,
          )
          if (!exists) {
            throw new TransportError('Muscle group not found in this Tracker', 422)
          }
        }
        item.muscle_group_id = payload.muscle_group_id
      }
      if (payload.subtype_colors !== undefined) {
        if (payload.subtype_colors === null) {
          item.subtype_colors = null
        } else {
          const next: Record<string, string> = { ...(item.subtype_colors ?? {}) }
          for (const [key, value] of Object.entries(payload.subtype_colors)) {
            if (value === null) {
              delete next[key]
            } else {
              next[key] = value
            }
          }
          item.subtype_colors = Object.keys(next).length > 0 ? next : null
        }
      }
      if (payload.field_schema !== undefined) {
        item.field_schema = payload.field_schema ? clone(payload.field_schema) : null
      }
      if (payload.core_field_options !== undefined) {
        if (payload.core_field_options === null) {
          item.core_field_options = null
        } else {
          const normalized: Record<string, string[]> = {}
          for (const [key, rawOpts] of Object.entries(payload.core_field_options)) {
            normalized[key] = normalizeMultiSelectValues(rawOpts)
          }
          item.core_field_options = normalized
        }
      }
      if (payload.is_active !== undefined) item.is_active = payload.is_active
      return clone(item)
    },

    async deactivateActivityType(trackerId, activityTypeId) {
      takeFailure('deactivateActivityType')
      const tracker = requireTracker(trackerId)
      const item = requireActivityType(tracker, activityTypeId)
      item.is_active = false
    },

    async updateActivityColors(trackerId, activityTypeId, payload) {
      takeFailure('updateActivityColors')
      const tracker = requireTracker(trackerId)
      const item = requireActivityType(tracker, activityTypeId)
      if (payload.color !== undefined) item.color = payload.color
      if (payload.subtype_colors !== undefined) {
        if (payload.subtype_colors === null) {
          item.subtype_colors = null
        } else {
          const next: Record<string, string> = { ...(item.subtype_colors ?? {}) }
          for (const [key, value] of Object.entries(payload.subtype_colors)) {
            if (value === null) {
              delete next[key]
            } else {
              next[key] = value
            }
          }
          item.subtype_colors = Object.keys(next).length > 0 ? next : null
        }
      }
    },

    async updateSleepSettings(trackerId, payload) {
      takeFailure('updateSleepSettings')
      const tracker = requireTracker(trackerId)
      tracker.night_sleep_start = payload.night_sleep_start
      tracker.night_sleep_end = payload.night_sleep_end
    },

    async updateElapsedSummarySettings(trackerId, payload) {
      takeFailure('updateElapsedSummarySettings')
      const tracker = requireTracker(trackerId)
      if (tracker.my_role === 'Viewer') {
        throw new TransportError('권한이 없습니다.', 403)
      }
      if (payload.elapsed_summary_keys === null) {
        tracker.elapsed_summary_keys = null
        return
      }
      const deduped: string[] = []
      const seen = new Set<string>()
      for (const raw of payload.elapsed_summary_keys) {
        const key = typeof raw === 'string' ? raw.trim() : ''
        if (!key) {
          throw new TransportError('잘못된 경과 요약 항목입니다.', 422)
        }
        if (!seen.has(key)) {
          seen.add(key)
          deduped.push(key)
        }
      }
      tracker.elapsed_summary_keys = deduped
    },

    async listEntries(trackerId, options) {
      takeFailure('listEntries')
      const limit = options?.limit ?? 50
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new TransportError('limit must be between 1 and 100', 422)
      }
      const decodedCursor = options?.cursor ? decodeEntryCursor(options.cursor) : null

      const sorted = entries
        .filter((e) => e.tracker_id === trackerId && e.deleted_at === null)
        .sort(
          (a, b) =>
            Date.parse(b.started_at) - Date.parse(a.started_at) || b.id - a.id,
        )

      const filtered = decodedCursor
        ? sorted.filter((e) => {
            const ms = Date.parse(e.started_at)
            return (
              ms < decodedCursor.startedAtMs ||
              (ms === decodedCursor.startedAtMs && e.id < decodedCursor.id)
            )
          })
        : sorted

      const hasMore = filtered.length > limit
      const pageItems = filtered.slice(0, limit)
      const nextCursor =
        hasMore && pageItems.length > 0
          ? encodeEntryCursor(pageItems[pageItems.length - 1])
          : null

      return {
        items: clone(pageItems),
        next_cursor: nextCursor,
        has_more: hasMore,
      }
    },

    async getPrefill(trackerId) {
      takeFailure('getPrefill')
      const activeEntries = entries
        .filter((e) => e.tracker_id === trackerId && e.deleted_at === null)
        .sort((a, b) => b.started_at.localeCompare(a.started_at) || b.id - a.id)

      const hints: EntryPrefillHints = {
        breastfeeding_last_side: null,
        formula_last_amount_ml: null,
        latest_by_activity: {},
      }
      const tracker = trackers.get(trackerId)
      const activityById = new Map<number, ActivityTypeItem>(
        (tracker?.activity_types ?? []).map((at) => [at.id, at]),
      )
      for (const entry of activeEntries) {
        const key = String(entry.activity_type_id)
        if (!hints.latest_by_activity![key]) {
          const activityType = activityById.get(entry.activity_type_id)
          const filteredDetails = activityType
            ? filterValidFieldDetails(activityType, entry.details)
            : { ...entry.details }
          hints.latest_by_activity![key] = {
            details: filteredDetails,
            memo: entry.memo ?? null,
          }
        }
        if (
          hints.breastfeeding_last_side === null &&
          entry.activity_type_code === 'breastfeeding' &&
          (entry.details.side === '좌' || entry.details.side === '우')
        ) {
          hints.breastfeeding_last_side = entry.details.side as BreastfeedingSide
        }
        if (
          hints.formula_last_amount_ml === null &&
          entry.activity_type_code === 'formula' &&
          typeof entry.details.amount_ml === 'number'
        ) {
          hints.formula_last_amount_ml = entry.details.amount_ml
        }
      }
      return hints
    },

    async createEntry(trackerId, payload) {
      takeFailure('createEntry')
      const tracker = requireTracker(trackerId)
      const activityType = requireActivityType(tracker, payload.activity_type_id)
      const item = buildEntryItem(trackerId, activityType, {
        ...payload,
        ended_at: activityType.supports_timer ? payload.ended_at : payload.started_at,
      })
      entries.push(item)
      return clone(item)
    },

    async updateEntry(trackerId, entryId, payload) {
      takeFailure('updateEntry')
      const item = entries.find(
        (e) => e.id === entryId && e.tracker_id === trackerId && e.deleted_at === null,
      )
      if (!item) {
        throw new TransportError('기록을 찾을 수 없습니다.', 404)
      }
      const tracker = trackers.get(trackerId)
      let activityType = tracker?.activity_types.find((a) => a.id === item.activity_type_id)
      if (payload.activity_type_id !== undefined) {
        const requiredTracker = requireTracker(trackerId)
        activityType = requireActivityType(requiredTracker, payload.activity_type_id)
        item.activity_type_id = activityType.id
        item.activity_type_code = activityType.code
        item.activity_type_name = activityType.name
      }
      if (payload.started_at !== undefined) item.started_at = payload.started_at
      if (payload.ended_at !== undefined) item.ended_at = payload.ended_at
      if (activityType && !activityType.supports_timer) {
        item.ended_at = item.started_at
      }
      if (payload.memo !== undefined) item.memo = payload.memo
      if (payload.details !== undefined) item.details = clone(payload.details)
      item.updated_at = nowIso()
      return clone(item)
    },

    async deleteEntry(trackerId, entryId) {
      takeFailure('deleteEntry')
      const item = entries.find(
        (e) => e.id === entryId && e.tracker_id === trackerId && e.deleted_at === null,
      )
      if (!item) {
        throw new TransportError('기록을 찾을 수 없습니다.', 404)
      }
      item.deleted_at = nowIso()
    },

    async restoreEntry(trackerId, entryId) {
      takeFailure('restoreEntry')
      const item = entries.find((e) => e.id === entryId && e.tracker_id === trackerId)
      if (!item) {
        throw new TransportError('복구할 기록을 찾을 수 없습니다.', 404)
      }
      if (
        item.ended_at === null &&
        hasActiveTimer(trackerId, item.activity_type_id, item.id)
      ) {
        throw new TransportError('이미 진행 중인 타이머가 있어 복구할 수 없습니다.', 409)
      }
      item.deleted_at = null
      item.deleted_by = null
      item.deleted_by_name = null
      item.updated_at = nowIso()
      return clone(item)
    },

    async listTimers(trackerId) {
      takeFailure('listTimers')
      const tracker = trackers.get(trackerId)
      const supportsTimerIds = tracker
        ? new Set(tracker.activity_types.filter((a) => a.supports_timer).map((a) => a.id))
        : null
      const timers = entries.filter(
        (e) =>
          e.tracker_id === trackerId &&
          e.deleted_at === null &&
          e.ended_at === null &&
          (supportsTimerIds === null || supportsTimerIds.has(e.activity_type_id)),
      )
      return clone(timers)
    },

    async startTimer(trackerId, payload) {
      takeFailure('startTimer')
      const tracker = requireTracker(trackerId)
      const activityType = requireActivityType(tracker, payload.activity_type_id)
      if (hasActiveTimer(trackerId, activityType.id)) {
        throw new TransportError('이미 진행 중인 타이머가 있습니다.', 409)
      }
      const timer = buildEntryItem(trackerId, activityType, {
        ...payload,
        ended_at: null,
      })
      entries.push(timer)
      return clone(timer)
    },

    async stopTimer(trackerId, timerId, payload = {}) {
      takeFailure('stopTimer')
      const timer = entries[requireActiveTimerIndex(trackerId, timerId)]
      if (payload.started_at !== undefined) timer.started_at = payload.started_at
      timer.ended_at = payload.ended_at ?? nowIso()
      if (payload.memo !== undefined) timer.memo = payload.memo
      if (payload.details !== undefined) timer.details = clone(payload.details)
      timer.updated_at = nowIso()
      return clone(timer)
    },

    async updateTimer(trackerId, timerId, payload) {
      takeFailure('updateTimer')
      const timer = entries[requireActiveTimerIndex(trackerId, timerId)]
      if (payload.started_at !== undefined) timer.started_at = payload.started_at
      if (payload.memo !== undefined) timer.memo = payload.memo
      if (payload.details !== undefined) timer.details = clone(payload.details)
      timer.updated_at = nowIso()
      return clone(timer)
    },

    async cancelTimer(trackerId, timerId) {
      takeFailure('cancelTimer')
      const index = requireActiveTimerIndex(trackerId, timerId)
      entries.splice(index, 1)
    },

    async listPresets(trackerId, activityTypeId) {
      takeFailure('listPresets')
      const list = presets
        .filter(
          (p) =>
            p.tracker_id === trackerId &&
            (activityTypeId === undefined || p.activity_type_id === activityTypeId),
        )
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id)
      return clone(list)
    },

    async createPreset(trackerId, payload) {
      takeFailure('createPreset')
      const timestamp = nowIso()
      const bucketCount = presets.filter(
        (p) =>
          p.tracker_id === trackerId &&
          p.activity_type_id === payload.activity_type_id &&
          p.field_key === payload.field_key,
      ).length
      const item: EntryFieldPresetItem = {
        id: nextId++,
        tracker_id: trackerId,
        activity_type_id: payload.activity_type_id,
        field_key: payload.field_key,
        value: payload.value,
        display_order: bucketCount + 1,
        created_by: 1,
        created_at: timestamp,
        updated_at: timestamp,
      }
      presets.push(item)
      return clone(item)
    },

    async deletePreset(trackerId, presetId) {
      takeFailure('deletePreset')
      const idx = presets.findIndex((p) => p.id === presetId && p.tracker_id === trackerId)
      if (idx === -1) {
        throw new TransportError('프리셋을 찾을 수 없습니다.', 404)
      }
      presets.splice(idx, 1)
    },

    async reorderPresets(trackerId, payload) {
      takeFailure('reorderPresets')
      return reorderItems(
        presets,
        payload.preset_ids,
        (p) =>
          p.tracker_id === trackerId &&
          p.activity_type_id === payload.activity_type_id &&
          p.field_key === payload.field_key,
      )
    },

    async listRoutineRules(trackerId) {
      takeFailure('listRoutineRules')
      const list = routineRules
        .filter((r) => r.tracker_id === trackerId)
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id)
      return clone(list)
    },

    async listRoutineRuleHistory(trackerId) {
      takeFailure('listRoutineRuleHistory')
      const activeConsecutiveRules = routineRules.filter(
        (r) => r.tracker_id === trackerId && r.rule_type === 'consecutive_days' && r.is_enabled,
      )
      if (activeConsecutiveRules.length === 0) return []
      const activityIds = new Set(
        activeConsecutiveRules.flatMap((r) => r.source_activity_type_ids),
      )
      if (activityIds.size === 0) return []
      const maxWindow = Math.max(
        ...activeConsecutiveRules.map(
          (r) => (r.max_consecutive_days ?? 0) + (r.rest_days ?? 0),
        ),
      )
      const lookbackDays = Math.min(180, maxWindow + 7)
      const sinceMs = Date.now() - lookbackDays * 86_400_000
      const list = entries
        .filter(
          (e) =>
            e.tracker_id === trackerId &&
            e.deleted_at === null &&
            activityIds.has(e.activity_type_id) &&
            Date.parse(e.started_at) >= sinceMs,
        )
        .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at) || b.id - a.id)
      return clone(list)
    },

    async createRoutineRule(trackerId, payload) {
      takeFailure('createRoutineRule')
      const timestamp = nowIso()
      const count = routineRules.filter((r) => r.tracker_id === trackerId).length
      const item: RoutineRuleItem = {
        id: nextId++,
        tracker_id: trackerId,
        ...clone(payload),
        source_activity_filters: clone(payload.source_activity_filters ?? {}),
        target_activity_filters: clone(payload.target_activity_filters ?? {}),
        max_consecutive_days: payload.max_consecutive_days ?? null,
        rest_days: payload.rest_days ?? null,
        target_count: payload.target_count ?? null,
        target_unit: payload.target_unit ?? null,
        activated_date: payload.activated_date ?? null,
        dismissed_at: null,
        expires_at: payload.expires_at ?? null,
        display_order: count + 1,
        created_by: 1,
        updated_by: null,
        created_at: timestamp,
        updated_at: timestamp,
      }
      routineRules.push(item)
      return clone(item)
    },

    async updateRoutineRule(trackerId, ruleId, payload) {
      takeFailure('updateRoutineRule')
      const item = routineRules.find((r) => r.id === ruleId && r.tracker_id === trackerId)
      if (!item) {
        throw new TransportError('일과 규칙을 찾을 수 없습니다.', 404)
      }
      Object.assign(item, clone(payload), { updated_at: nowIso() })
      return clone(item)
    },

    async deleteRoutineRule(trackerId, ruleId) {
      takeFailure('deleteRoutineRule')
      const idx = routineRules.findIndex((r) => r.id === ruleId && r.tracker_id === trackerId)
      if (idx === -1) {
        throw new TransportError('일과 규칙을 찾을 수 없습니다.', 404)
      }
      routineRules.splice(idx, 1)
    },

    async deleteExpiredRoutineRules(trackerId) {
      takeFailure('deleteExpiredRoutineRules')
      requireEditorRole(trackerId)
      const nowMs = Date.now()
      let deletedCount = 0
      for (let i = routineRules.length - 1; i >= 0; i -= 1) {
        const rule = routineRules[i]
        if (rule.tracker_id !== trackerId) continue
        if (isRoutineRuleExpired(rule, nowMs)) {
          routineRules.splice(i, 1)
          deletedCount += 1
        }
      }
      return { deleted_count: deletedCount }
    },

    async reorderRoutineRules(trackerId, ruleIds) {
      takeFailure('reorderRoutineRules')
      return reorderItems(routineRules, ruleIds, (r) => r.tracker_id === trackerId)
    },

    async dismissRoutineRule(trackerId, ruleId) {
      takeFailure('dismissRoutineRule')
      return updateRoutineRuleDismissal(trackerId, ruleId, true)
    },

    async restoreRoutineRule(trackerId, ruleId) {
      takeFailure('restoreRoutineRule')
      return updateRoutineRuleDismissal(trackerId, ruleId, false)
    },

    async listWorkoutRoutines(trackerId) {
      takeFailure('listWorkoutRoutines')
      const tracker = requireTracker(trackerId)
      if (tracker.category !== 'workout') {
        throw new TransportError('운동 트래커에서만 지원됩니다.', 422)
      }
      const list = workoutRoutines
        .filter((r) => r.tracker_id === trackerId)
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id)
      return clone(list)
    },

    async createWorkoutRoutine(trackerId, payload) {
      takeFailure('createWorkoutRoutine')
      const tracker = requireEditorRole(trackerId)
      if (tracker.category !== 'workout') {
        throw new TransportError('운동 트래커에서만 지원됩니다.', 422)
      }
      const timestamp = nowIso()
      const existing = workoutRoutines.filter((r) => r.tracker_id === trackerId)
      const nextOrder =
        existing.length === 0 ? 0 : Math.max(...existing.map((r) => r.display_order)) + 1
      const routineId = nextId++

      const routine: WorkoutRoutine = {
        id: routineId,
        tracker_id: trackerId,
        name: payload.name.trim(),
        routine_type: payload.routine_type,
        color: (payload.color as WorkoutRoutine['color']) ?? null,
        memo: payload.memo?.trim() || null,
        display_order: nextOrder,
        activated_date: payload.activated_date ?? null,
        items: buildWorkoutRoutineItems(trackerId, routineId, payload.routine_type, payload.items),
        created_by: 1,
        updated_by: 1,
        created_at: timestamp,
        updated_at: timestamp,
      }
      workoutRoutines.push(routine)
      return clone(routine)
    },

    async updateWorkoutRoutine(trackerId, routineId, payload) {
      takeFailure('updateWorkoutRoutine')
      const routine = requireEditableWorkoutRoutine(trackerId, routineId)
      const nextType = payload.routine_type ?? routine.routine_type
      if (payload.items !== undefined) {
        routine.items = buildWorkoutRoutineItems(trackerId, routine.id, nextType, payload.items)
      } else if (payload.routine_type !== undefined && payload.routine_type !== routine.routine_type) {
        buildWorkoutRoutineItems(
          trackerId,
          routine.id,
          nextType,
          routine.items.map((item) => ({
            activity_type_id: item.activity_type_id,
            muscle_group_id: item.muscle_group_id,
            goal_type: item.goal_type,
            goal_value: item.goal_value,
            goal_per_side: item.goal_per_side,
            metric_unit: item.metric_unit,
            note: item.note,
          })),
        )
      }
      if (payload.name !== undefined) routine.name = payload.name.trim()
      if (payload.routine_type !== undefined) routine.routine_type = payload.routine_type
      if (payload.color !== undefined) routine.color = payload.color as WorkoutRoutine['color']
      if (payload.memo !== undefined) routine.memo = payload.memo?.trim() || null
      if (payload.activated_date !== undefined) routine.activated_date = payload.activated_date
      routine.updated_at = nowIso()
      return clone(routine)
    },

    async deleteWorkoutRoutine(trackerId, routineId) {
      takeFailure('deleteWorkoutRoutine')
      requireEditorRole(trackerId)
      const idx = workoutRoutines.findIndex((r) => r.id === routineId && r.tracker_id === trackerId)
      if (idx === -1) {
        throw new TransportError('운동 루틴을 찾을 수 없습니다.', 404)
      }
      workoutRoutines.splice(idx, 1)
    },

    async reorderWorkoutRoutines(trackerId, routineIds) {
      takeFailure('reorderWorkoutRoutines')
      requireEditorRole(trackerId)
      return reorderItems(workoutRoutines, routineIds, (r) => r.tracker_id === trackerId)
    },

    async activateWorkoutRoutine(trackerId, routineId, activatedDate) {
      takeFailure('activateWorkoutRoutine')
      return setWorkoutRoutineActivatedDate(
        trackerId,
        routineId,
        activatedDate ?? getLocalDateKey(),
      )
    },

    async deactivateWorkoutRoutine(trackerId, routineId) {
      takeFailure('deactivateWorkoutRoutine')
      return setWorkoutRoutineActivatedDate(trackerId, routineId, null)
    },

    async listMuscleGroups(trackerId) {
      takeFailure('listMuscleGroups')
      const tracker = requireTracker(trackerId)
      if (tracker.category !== 'workout') {
        throw new TransportError('Muscle groups are only supported on workout Trackers', 422)
      }
      const list = muscleGroups
        .filter((m) => m.tracker_id === trackerId)
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id)
      return clone(list)
    },

    async createMuscleGroup(trackerId, payload) {
      takeFailure('createMuscleGroup')
      requireWorkoutEditor(trackerId)
      const trimmed = payload.name.trim()
      if (!trimmed) {
        throw new TransportError('Muscle group name must not be blank', 422)
      }
      if (muscleGroups.some((m) => m.tracker_id === trackerId && m.name === trimmed)) {
        throw new TransportError('Muscle group with this name already exists in this Tracker', 409)
      }
      const existing = muscleGroups.filter((m) => m.tracker_id === trackerId)
      const nextOrder =
        existing.length > 0 ? Math.max(...existing.map((m) => m.display_order)) + 1 : 0
      const timestamp = nowIso()
      const group: WorkoutMuscleGroup = {
        id: nextId++,
        tracker_id: trackerId,
        name: trimmed,
        color: payload.color ?? null,
        display_order: nextOrder,
        created_at: timestamp,
        updated_at: timestamp,
      }
      muscleGroups.push(group)
      return clone(group)
    },

    async updateMuscleGroup(trackerId, muscleGroupId, payload) {
      takeFailure('updateMuscleGroup')
      requireWorkoutEditor(trackerId)
      const group = muscleGroups.find(
        (m) => m.id === muscleGroupId && m.tracker_id === trackerId,
      )
      if (!group) {
        throw new TransportError('Muscle group not found', 404)
      }
      if (payload.name !== undefined) {
        const trimmed = payload.name.trim()
        if (!trimmed) {
          throw new TransportError('Muscle group name must not be blank', 422)
        }
        if (
          muscleGroups.some(
            (m) => m.tracker_id === trackerId && m.id !== muscleGroupId && m.name === trimmed,
          )
        ) {
          throw new TransportError('Muscle group with this name already exists in this Tracker', 409)
        }
        group.name = trimmed
      }
      if (payload.color !== undefined) {
        group.color = payload.color
      }
      group.updated_at = nowIso()
      return clone(group)
    },

    async deleteMuscleGroup(trackerId, muscleGroupId) {
      takeFailure('deleteMuscleGroup')
      const tracker = requireWorkoutEditor(trackerId)
      const idx = muscleGroups.findIndex(
        (m) => m.id === muscleGroupId && m.tracker_id === trackerId,
      )
      if (idx === -1) {
        throw new TransportError('Muscle group not found', 404)
      }
      muscleGroups.splice(idx, 1)
      for (const at of tracker.activity_types) {
        if (at.muscle_group_id === muscleGroupId) {
          at.muscle_group_id = null
        }
      }
      for (const routine of workoutRoutines) {
        if (routine.tracker_id !== trackerId) continue
        routine.items = removeMuscleGroupFromRoutineItems(routine.items, muscleGroupId)
      }
    },

    async reorderMuscleGroups(trackerId, muscleGroupIds) {
      takeFailure('reorderMuscleGroups')
      requireWorkoutEditor(trackerId)
      return reorderItems(muscleGroups, muscleGroupIds, (m) => m.tracker_id === trackerId)
    },

    async listNotices(trackerId) {
      takeFailure('listNotices')
      const list = notices
        .filter((n) => n.tracker_id === trackerId)
        .sort((a, b) => a.display_order - b.display_order || a.id - b.id)
      return clone(list)
    },

    async createNotice(trackerId, payload) {
      takeFailure('createNotice')
      const timestamp = nowIso()
      const count = notices.filter((n) => n.tracker_id === trackerId).length
      const item: TrackerNoticeItem = {
        id: nextId++,
        tracker_id: trackerId,
        content: payload.content,
        level: payload.level,
        display_order: count + 1,
        created_by: 1,
        updated_by: null,
        created_at: timestamp,
        updated_at: timestamp,
      }
      notices.push(item)
      return clone(item)
    },

    async updateNotice(trackerId, noticeId, payload) {
      takeFailure('updateNotice')
      const item = notices.find((n) => n.id === noticeId && n.tracker_id === trackerId)
      if (!item) {
        throw new TransportError('공지를 찾을 수 없습니다.', 404)
      }
      if (payload.content !== undefined) item.content = payload.content
      if (payload.level !== undefined) item.level = payload.level
      item.updated_at = nowIso()
      return clone(item)
    },

    async deleteNotice(trackerId, noticeId) {
      takeFailure('deleteNotice')
      const idx = notices.findIndex((n) => n.id === noticeId && n.tracker_id === trackerId)
      if (idx === -1) {
        throw new TransportError('공지를 찾을 수 없습니다.', 404)
      }
      notices.splice(idx, 1)
    },

    async reorderNotices(trackerId, noticeIds) {
      takeFailure('reorderNotices')
      return reorderItems(notices, noticeIds, (n) => n.tracker_id === trackerId)
    },

    subscribeTrackerEvents(trackerId, onEvent) {
      let listeners = eventListeners.get(trackerId)
      if (!listeners) {
        listeners = new Set()
        eventListeners.set(trackerId, listeners)
      }
      listeners.add(onEvent)
      return () => {
        listeners?.delete(onEvent)
      }
    },
  }
}
