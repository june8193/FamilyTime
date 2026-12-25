import type {
  ActivityTypeItem,
  EntryFieldPresetItem,
  EntryItem,
  EntryPrefillHints,
  RoutineRuleItem,
  TrackerDetail,
  TrackerNoticeItem,
  TrackerSummary,
  WorkoutMuscleGroup,
  WorkoutRoutine,
} from '../types/tracker'
import { readErrorDetail } from '../utils/api'
import {
  createClientId,
  TransportError,
  type EntryPageResponse,
  type RoutineRuleCleanupResponse,
  type TrackerEventName,
  type TrackerEventPayload,
  type TrackerTransport,
} from './trackerTransport'

const SSE_EVENTS: readonly TrackerEventName[] = [
  'tracker_updated',
  'routine_rules_updated',
  'muscle_groups_updated',
  'notices_updated',
]

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  fallbackError: string
  networkError?: string
}

async function requestResponse(
  path: string,
  options: RequestOptions,
  clientId: string,
): Promise<Response> {
  const headers: Record<string, string> = {}
  if (options.method && options.method !== 'GET') {
    headers['X-Client-Id'] = clientId
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  let res: Response
  try {
    res = await fetch(path, {
      method: options.method ?? 'GET',
      credentials: 'include',
      ...(Object.keys(headers).length > 0 ? { headers } : {}),
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    })
  } catch {
    throw new TransportError(options.networkError ?? '네트워크 오류가 발생했습니다.')
  }

  if (!res.ok) {
    throw new TransportError(await readErrorDetail(res, options.fallbackError), res.status)
  }

  return res
}

function parseEventPayload(rawEvent?: Event): TrackerEventPayload | undefined {
  if (!rawEvent || typeof rawEvent !== 'object' || !('data' in rawEvent)) {
    return undefined
  }
  const rawData = (rawEvent as MessageEvent<unknown>).data
  if (typeof rawData !== 'string' || !rawData.trim()) {
    return undefined
  }
  try {
    const parsed: unknown = JSON.parse(rawData)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return undefined
    }
    return parsed as TrackerEventPayload
  } catch {
    return undefined
  }
}

/**
 * Production HTTP + SSE adapter for TrackerTransport.
 * Always sends session cookies (`credentials: 'include'`) and propagates HTTP errors as TransportError.
 */
export function createHttpTrackerTransport(): TrackerTransport {
  const clientId = createClientId()

  const requestJson = async <T>(path: string, options: RequestOptions): Promise<T> => {
    const res = await requestResponse(path, options, clientId)
    return (await res.json()) as T
  }

  const requestVoid = async (
    path: string,
    options: RequestOptions & { method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' },
  ): Promise<void> => {
    await requestResponse(path, options, clientId)
  }

  return {
    clientId,
    listTrackers: () =>
      requestJson<TrackerSummary[]>('/api/trackers', {
        fallbackError: '트래커 목록을 불러오지 못했습니다.',
      }),

    getTracker: (trackerId) =>
      requestJson<TrackerDetail>(`/api/trackers/${trackerId}`, {
        fallbackError: '트래커 정보를 불러오지 못했습니다.',
      }),

    listActivityTypes: (trackerId, options) => {
      const query = options?.includeInactive ? '?include_inactive=true' : ''
      return requestJson<ActivityTypeItem[]>(`/api/trackers/${trackerId}/activity-types${query}`, {
        fallbackError: '활동 유형 목록을 불러오지 못했습니다.',
      })
    },

    createActivityType: (trackerId, payload) =>
      requestJson<ActivityTypeItem>(`/api/trackers/${trackerId}/activity-types`, {
        method: 'POST',
        body: payload,
        fallbackError: '커스텀 활동 유형을 저장하지 못했습니다.',
      }),

    updateActivityType: (trackerId, activityTypeId, payload) =>
      requestJson<ActivityTypeItem>(
        `/api/trackers/${trackerId}/activity-types/${activityTypeId}`,
        {
          method: 'PATCH',
          body: payload,
          fallbackError: '커스텀 활동 유형을 수정하지 못했습니다.',
        },
      ),

    deactivateActivityType: (trackerId, activityTypeId) =>
      requestVoid(`/api/trackers/${trackerId}/activity-types/${activityTypeId}`, {
        method: 'DELETE',
        fallbackError: '활동 유형 상태를 변경하지 못했습니다.',
      }),

    updateActivityColors: (trackerId, activityTypeId, payload) =>
      requestVoid(`/api/trackers/${trackerId}/activity-types/${activityTypeId}/colors`, {
        method: 'PATCH',
        body: payload,
        fallbackError: '활동 색상을 저장하지 못했습니다.',
      }),

    updateSleepSettings: (trackerId, payload) =>
      requestVoid(`/api/trackers/${trackerId}/sleep-settings`, {
        method: 'PATCH',
        body: payload,
        fallbackError: '밤잠 기준 시간대를 저장하지 못했습니다.',
      }),

    updateElapsedSummarySettings: (trackerId, payload) =>
      requestVoid(`/api/trackers/${trackerId}/elapsed-summary-settings`, {
        method: 'PATCH',
        body: payload,
        fallbackError: '경과 요약 항목 설정을 저장하지 못했습니다.',
      }),

    listEntries: (trackerId, options) => {
      const params = new URLSearchParams()
      if (options?.limit !== undefined) {
        params.set('limit', String(options.limit))
      }
      if (options?.cursor) {
        params.set('cursor', options.cursor)
      }
      const query = params.toString()
      const suffix = query ? `?${query}` : ''
      return requestJson<EntryPageResponse>(`/api/trackers/${trackerId}/entries${suffix}`, {
        fallbackError: '기록 목록을 불러오지 못했습니다.',
      })
    },

    getPrefill: (trackerId) =>
      requestJson<EntryPrefillHints>(`/api/trackers/${trackerId}/entries/prefill`, {
        fallbackError: '프리필 정보를 불러오지 못했습니다.',
      }),

    createEntry: (trackerId, payload) =>
      requestJson<EntryItem>(`/api/trackers/${trackerId}/entries`, {
        method: 'POST',
        body: payload,
        fallbackError: '기록 추가에 실패했습니다.',
      }),

    updateEntry: (trackerId, entryId, payload) =>
      requestJson<EntryItem>(`/api/trackers/${trackerId}/entries/${entryId}`, {
        method: 'PATCH',
        body: payload,
        fallbackError: '기록 수정에 실패했습니다.',
      }),

    deleteEntry: (trackerId, entryId) =>
      requestVoid(`/api/trackers/${trackerId}/entries/${entryId}`, {
        method: 'DELETE',
        fallbackError: '기록 삭제에 실패했습니다.',
      }),

    restoreEntry: (trackerId, entryId) =>
      requestJson<EntryItem>(`/api/trackers/${trackerId}/entries/${entryId}/restore`, {
        method: 'POST',
        fallbackError: '기록 복구에 실패했습니다.',
      }),

    listTimers: (trackerId) =>
      requestJson<EntryItem[]>(`/api/trackers/${trackerId}/timers`, {
        fallbackError: '진행 중 타이머 목록을 불러오지 못했습니다.',
      }),

    startTimer: (trackerId, payload) =>
      requestJson<EntryItem>(`/api/trackers/${trackerId}/timers/start`, {
        method: 'POST',
        body: payload,
        fallbackError: '타이머 시작에 실패했습니다.',
      }),

    stopTimer: (trackerId, timerId, payload = {}) =>
      requestJson<EntryItem>(`/api/trackers/${trackerId}/timers/${timerId}/stop`, {
        method: 'POST',
        body: payload,
        fallbackError: '타이머 종료에 실패했습니다.',
      }),

    updateTimer: (trackerId, timerId, payload) =>
      requestJson<EntryItem>(`/api/trackers/${trackerId}/timers/${timerId}`, {
        method: 'PATCH',
        body: payload,
        fallbackError: '타이머 수정에 실패했습니다.',
      }),

    cancelTimer: (trackerId, timerId) =>
      requestVoid(`/api/trackers/${trackerId}/timers/${timerId}`, {
        method: 'DELETE',
        fallbackError: '타이머 취소에 실패했습니다.',
      }),

    listPresets: (trackerId, activityTypeId) => {
      const query = activityTypeId !== undefined ? `?activity_type_id=${activityTypeId}` : ''
      return requestJson<EntryFieldPresetItem[]>(`/api/trackers/${trackerId}/presets${query}`, {
        fallbackError: '프리셋 목록을 불러오지 못했습니다.',
      })
    },

    createPreset: (trackerId, payload) =>
      requestJson<EntryFieldPresetItem>(`/api/trackers/${trackerId}/presets`, {
        method: 'POST',
        body: payload,
        fallbackError: '프리셋 저장에 실패했습니다.',
      }),

    deletePreset: (trackerId, presetId) =>
      requestVoid(`/api/trackers/${trackerId}/presets/${presetId}`, {
        method: 'DELETE',
        fallbackError: '프리셋 삭제에 실패했습니다.',
      }),

    reorderPresets: (trackerId, payload) =>
      requestJson<EntryFieldPresetItem[]>(`/api/trackers/${trackerId}/presets/reorder`, {
        method: 'PUT',
        body: payload,
        fallbackError: '프리셋 순서 변경에 실패했습니다.',
      }),

    listRoutineRules: (trackerId) =>
      requestJson<RoutineRuleItem[]>(`/api/trackers/${trackerId}/routine-rules`, {
        fallbackError: '일과 규칙 목록을 불러오지 못했습니다.',
      }),

    listRoutineRuleHistory: (trackerId) =>
      requestJson<EntryItem[]>(`/api/trackers/${trackerId}/routine-rules/history`, {
        fallbackError: '일과 규칙 이력을 불러오지 못했습니다.',
      }),

    createRoutineRule: (trackerId, payload) =>
      requestJson<RoutineRuleItem>(`/api/trackers/${trackerId}/routine-rules`, {
        method: 'POST',
        body: payload,
        fallbackError: '일과 규칙을 저장하지 못했습니다.',
      }),

    updateRoutineRule: (trackerId, ruleId, payload) =>
      requestJson<RoutineRuleItem>(`/api/trackers/${trackerId}/routine-rules/${ruleId}`, {
        method: 'PATCH',
        body: payload,
        fallbackError: '일과 규칙을 수정하지 못했습니다.',
      }),

    deleteRoutineRule: (trackerId, ruleId) =>
      requestVoid(`/api/trackers/${trackerId}/routine-rules/${ruleId}`, {
        method: 'DELETE',
        fallbackError: '일과 규칙을 삭제하지 못했습니다.',
      }),

    deleteExpiredRoutineRules: (trackerId) =>
      requestJson<RoutineRuleCleanupResponse>(
        `/api/trackers/${trackerId}/routine-rules/expired`,
        {
          method: 'DELETE',
          fallbackError: '만료된 임시 규칙을 정리하지 못했습니다.',
        },
      ),

    reorderRoutineRules: (trackerId, ruleIds) =>
      requestJson<RoutineRuleItem[]>(`/api/trackers/${trackerId}/routine-rules/reorder`, {
        method: 'PUT',
        body: { rule_ids: ruleIds },
        fallbackError: '일과 규칙 순서를 변경하지 못했습니다.',
      }),

    dismissRoutineRule: (trackerId, ruleId) =>
      requestJson<RoutineRuleItem>(`/api/trackers/${trackerId}/routine-rules/${ruleId}/dismiss`, {
        method: 'POST',
        fallbackError: '일과 규칙을 해제하지 못했습니다.',
      }),

    restoreRoutineRule: (trackerId, ruleId) =>
      requestJson<RoutineRuleItem>(`/api/trackers/${trackerId}/routine-rules/${ruleId}/restore`, {
        method: 'POST',
        fallbackError: '일과 규칙을 복원하지 못했습니다.',
      }),

    listWorkoutRoutines: (trackerId) =>
      requestJson<WorkoutRoutine[]>(`/api/trackers/${trackerId}/workout-routines`, {
        fallbackError: '운동 루틴 목록을 불러오지 못했습니다.',
      }),

    createWorkoutRoutine: (trackerId, payload) =>
      requestJson<WorkoutRoutine>(`/api/trackers/${trackerId}/workout-routines`, {
        method: 'POST',
        body: payload,
        fallbackError: '운동 루틴을 저장하지 못했습니다.',
      }),

    updateWorkoutRoutine: (trackerId, routineId, payload) =>
      requestJson<WorkoutRoutine>(`/api/trackers/${trackerId}/workout-routines/${routineId}`, {
        method: 'PATCH',
        body: payload,
        fallbackError: '운동 루틴을 수정하지 못했습니다.',
      }),

    deleteWorkoutRoutine: (trackerId, routineId) =>
      requestVoid(`/api/trackers/${trackerId}/workout-routines/${routineId}`, {
        method: 'DELETE',
        fallbackError: '운동 루틴을 삭제하지 못했습니다.',
      }),

    reorderWorkoutRoutines: (trackerId, routineIds) =>
      requestJson<WorkoutRoutine[]>(`/api/trackers/${trackerId}/workout-routines/reorder`, {
        method: 'PUT',
        body: { routine_ids: routineIds },
        fallbackError: '운동 루틴 순서를 변경하지 못했습니다.',
      }),

    activateWorkoutRoutine: (trackerId, routineId, activatedDate) =>
      requestJson<WorkoutRoutine>(
        `/api/trackers/${trackerId}/workout-routines/${routineId}/activate`,
        {
          method: 'POST',
          body: activatedDate ? { activated_date: activatedDate } : {},
          fallbackError: '운동 루틴을 활성화하지 못했습니다.',
        },
      ),

    deactivateWorkoutRoutine: (trackerId, routineId) =>
      requestJson<WorkoutRoutine>(
        `/api/trackers/${trackerId}/workout-routines/${routineId}/deactivate`,
        {
          method: 'POST',
          body: {},
          fallbackError: '운동 루틴을 비활성화하지 못했습니다.',
        },
      ),

    listMuscleGroups: (trackerId) =>
      requestJson<WorkoutMuscleGroup[]>(`/api/trackers/${trackerId}/muscle-groups`, {
        fallbackError: '운동 부위 목록을 불러오지 못했습니다.',
      }),

    createMuscleGroup: (trackerId, payload) =>
      requestJson<WorkoutMuscleGroup>(`/api/trackers/${trackerId}/muscle-groups`, {
        method: 'POST',
        body: payload,
        fallbackError: '운동 부위를 추가하지 못했습니다.',
      }),

    updateMuscleGroup: (trackerId, muscleGroupId, payload) =>
      requestJson<WorkoutMuscleGroup>(
        `/api/trackers/${trackerId}/muscle-groups/${muscleGroupId}`,
        {
          method: 'PATCH',
          body: payload,
          fallbackError: '운동 부위를 수정하지 못했습니다.',
        },
      ),

    deleteMuscleGroup: (trackerId, muscleGroupId) =>
      requestVoid(`/api/trackers/${trackerId}/muscle-groups/${muscleGroupId}`, {
        method: 'DELETE',
        fallbackError: '운동 부위를 삭제하지 못했습니다.',
      }),

    reorderMuscleGroups: (trackerId, muscleGroupIds) =>
      requestJson<WorkoutMuscleGroup[]>(`/api/trackers/${trackerId}/muscle-groups/reorder`, {
        method: 'PUT',
        body: { muscle_group_ids: muscleGroupIds },
        fallbackError: '운동 부위 순서를 변경하지 못했습니다.',
      }),

    listNotices: (trackerId) =>
      requestJson<TrackerNoticeItem[]>(`/api/trackers/${trackerId}/notices`, {
        fallbackError: '공지 목록을 불러오지 못했습니다.',
      }),

    createNotice: (trackerId, payload) =>
      requestJson<TrackerNoticeItem>(`/api/trackers/${trackerId}/notices`, {
        method: 'POST',
        body: payload,
        fallbackError: '공지를 추가하지 못했습니다.',
      }),

    updateNotice: (trackerId, noticeId, payload) =>
      requestJson<TrackerNoticeItem>(`/api/trackers/${trackerId}/notices/${noticeId}`, {
        method: 'PATCH',
        body: payload,
        fallbackError: '공지를 수정하지 못했습니다.',
      }),

    deleteNotice: (trackerId, noticeId) =>
      requestVoid(`/api/trackers/${trackerId}/notices/${noticeId}`, {
        method: 'DELETE',
        fallbackError: '공지를 삭제하지 못했습니다.',
      }),

    reorderNotices: (trackerId, noticeIds) =>
      requestJson<TrackerNoticeItem[]>(`/api/trackers/${trackerId}/notices/reorder`, {
        method: 'PUT',
        body: { notice_ids: noticeIds },
        fallbackError: '공지 순서를 변경하지 못했습니다.',
      }),

    subscribeTrackerEvents: (trackerId, onEvent, options) => {
      if (typeof EventSource === 'undefined') {
        return () => {}
      }
      const eventSource = new EventSource(`/api/trackers/${trackerId}/events`)
      let openCount = 0
      const handleOpen = () => {
        openCount += 1
        if (openCount >= 2) {
          options?.onReconnect?.()
        }
      }
      eventSource.addEventListener('open', handleOpen)
      const listeners = SSE_EVENTS.map((eventName) => {
        const handler = (rawEvent: Event) => onEvent(eventName, parseEventPayload(rawEvent))
        eventSource.addEventListener(eventName, handler)
        return [eventName, handler] as const
      })
      return () => {
        eventSource.removeEventListener?.('open', handleOpen)
        for (const [eventName, handler] of listeners) {
          eventSource.removeEventListener?.(eventName, handler)
        }
        eventSource.close()
      }
    },
  }
}
