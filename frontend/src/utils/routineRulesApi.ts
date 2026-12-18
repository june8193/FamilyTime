import type {
  ActivityTypeItem,
  RoutineRuleAnchor,
  RoutineRuleIntent,
  RoutineRuleItem,
  RoutineRuleType,
  SourceActivityFilters,
} from '../types/tracker'
import { readErrorDetail } from './api'

export interface RoutineRulePayload {
  name: string
  intent: RoutineRuleIntent
  rule_type: RoutineRuleType
  source_activity_type_ids: number[]
  source_activity_filters?: SourceActivityFilters
  target_activity_type_ids: number[]
  anchor: RoutineRuleAnchor | null
  min_minutes: number | null
  max_minutes: number | null
  active_window_start: string | null
  active_window_end: string | null
  daily_start: string | null
  daily_end: string | null
  message: string | null
  is_enabled: boolean
}

export interface RecommendedRoutinePreset {
  key: 'recommended_meal' | 'nap_wake_window' | 'night_sleep' | 'evening_snack_limit' | 'pre_meal_snack_limit'
  name: string
  description: string
  intent: RoutineRuleIntent
}

export const RECOMMENDED_ROUTINE_PRESETS: readonly RecommendedRoutinePreset[] = [
  {
    key: 'recommended_meal',
    name: '권장 식사',
    description: '수유·이유식 후 3~4시간 (07:00~21:00)',
    intent: 'recommended',
  },
  {
    key: 'nap_wake_window',
    name: '낮잠 깨시',
    description: '수면(밤잠) 종료 후 2~3시간 (07:00~19:00)',
    intent: 'recommended',
  },
  {
    key: 'night_sleep',
    name: '밤잠 권장',
    description: '수면(낮잠) 종료 후 3~4시간 (16:00~22:00)',
    intent: 'recommended',
  },
  {
    key: 'evening_snack_limit',
    name: '저녁 간식 제한',
    description: '매일 18:00~21:00',
    intent: 'restricted',
  },
  {
    key: 'pre_meal_snack_limit',
    name: '식사 전 간식 제한',
    description: '식사 후 2~3시간 (07:00~20:00)',
    intent: 'restricted',
  },
]

function findActiveIdsByCode(activityTypes: readonly ActivityTypeItem[], codes: readonly string[]): number[] {
  const codeSet = new Set(codes)
  return activityTypes
    .filter((at) => at.is_active !== false && codeSet.has(at.code))
    .map((at) => at.id)
}

function findSnackTargetIds(activityTypes: readonly ActivityTypeItem[]): number[] {
  return activityTypes
    .filter(
      (at) =>
        at.is_active !== false &&
        (at.name.includes('간식') || at.code.toLowerCase().includes('snack')),
    )
    .map((at) => at.id)
}

function buildSleepTypeFilters(sleepIds: readonly number[], sleepType: '낮잠' | '밤잠'): SourceActivityFilters {
  if (sleepIds.length === 0) return {}
  return { [String(sleepIds[0])]: { sleep_type: [sleepType] } }
}

export function buildRecommendedPresetPayload(
  key: RecommendedRoutinePreset['key'],
  activityTypes: readonly ActivityTypeItem[],
): RoutineRulePayload {
  const mealIds = findActiveIdsByCode(activityTypes, ['breastfeeding', 'formula', 'baby_food'])
  const sleepIds = findActiveIdsByCode(activityTypes, ['sleep'])
  const snackIds = findSnackTargetIds(activityTypes)

  switch (key) {
    case 'recommended_meal':
      return {
        name: '권장 식사',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: mealIds,
        target_activity_type_ids: [],
        anchor: 'start',
        min_minutes: 180,
        max_minutes: 240,
        active_window_start: '07:00',
        active_window_end: '21:00',
        daily_start: null,
        daily_end: null,
        message: '식사·수유할 시간이에요.',
        is_enabled: true,
      }
    case 'nap_wake_window':
      return {
        name: '낮잠 깨시',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: sleepIds,
        source_activity_filters: buildSleepTypeFilters(sleepIds, '밤잠'),
        target_activity_type_ids: [],
        anchor: 'end_or_start',
        min_minutes: 120,
        max_minutes: 180,
        active_window_start: '07:00',
        active_window_end: '19:00',
        daily_start: null,
        daily_end: null,
        message: '깨시가 지났어요. 낮잠을 준비해 보세요.',
        is_enabled: true,
      }
    case 'night_sleep':
      return {
        name: '밤잠 권장',
        intent: 'recommended',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: sleepIds,
        source_activity_filters: buildSleepTypeFilters(sleepIds, '낮잠'),
        target_activity_type_ids: [],
        anchor: 'end_or_start',
        min_minutes: 180,
        max_minutes: 240,
        active_window_start: '16:00',
        active_window_end: '22:00',
        daily_start: null,
        daily_end: null,
        message: '밤잠 들 시간이에요.',
        is_enabled: true,
      }
    case 'evening_snack_limit':
      return {
        name: '저녁 간식 제한',
        intent: 'restricted',
        rule_type: 'daily_window',
        source_activity_type_ids: [],
        target_activity_type_ids: snackIds,
        anchor: null,
        min_minutes: null,
        max_minutes: null,
        active_window_start: null,
        active_window_end: null,
        daily_start: '18:00',
        daily_end: '21:00',
        message: '저녁 식사·취침 전 간식은 피해주세요.',
        is_enabled: true,
      }
    case 'pre_meal_snack_limit':
      return {
        name: '식사 전 간식 제한',
        intent: 'restricted',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: mealIds,
        target_activity_type_ids: snackIds,
        anchor: 'start',
        min_minutes: 120,
        max_minutes: 180,
        active_window_start: '07:00',
        active_window_end: '20:00',
        daily_start: null,
        daily_end: null,
        message: '곧 식사 시간이에요. 간식은 잠시 미뤄주세요.',
        is_enabled: true,
      }
  }
}

export async function fetchRoutineRulesList(trackerId: number): Promise<RoutineRuleItem[]> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/routine-rules`, {
      credentials: 'include',
    })
    if (!res.ok) return []
    const data: unknown = await res.json()
    return Array.isArray(data) ? (data as RoutineRuleItem[]) : []
  } catch {
    return []
  }
}

async function requestRoutineRulesJson<T>(
  url: string,
  method: 'POST' | 'PATCH' | 'PUT',
  body: unknown,
  fallbackError: string,
  networkError: string,
): Promise<{ data?: T; error?: string }> {
  try {
    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      return { error: await readErrorDetail(res, fallbackError) }
    }
    return { data: (await res.json()) as T }
  } catch {
    return { error: networkError }
  }
}

export async function createRoutineRule(
  trackerId: number,
  payload: RoutineRulePayload,
): Promise<{ rule?: RoutineRuleItem; error?: string }> {
  const { data, error } = await requestRoutineRulesJson<RoutineRuleItem>(
    `/api/trackers/${trackerId}/routine-rules`,
    'POST',
    payload,
    '일과 규칙을 저장하지 못했습니다.',
    '일과 규칙 저장 중 네트워크 오류가 발생했습니다.',
  )
  return data ? { rule: data } : { error }
}

export async function updateRoutineRule(
  trackerId: number,
  ruleId: number,
  payload: Partial<RoutineRulePayload>,
): Promise<{ rule?: RoutineRuleItem; error?: string }> {
  const { data, error } = await requestRoutineRulesJson<RoutineRuleItem>(
    `/api/trackers/${trackerId}/routine-rules/${ruleId}`,
    'PATCH',
    payload,
    '일과 규칙을 수정하지 못했습니다.',
    '일과 규칙 수정 중 네트워크 오류가 발생했습니다.',
  )
  return data ? { rule: data } : { error }
}

export async function deleteRoutineRule(trackerId: number, ruleId: number): Promise<string | null> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/routine-rules/${ruleId}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    if (!res.ok) {
      return await readErrorDetail(res, '일과 규칙을 삭제하지 못했습니다.')
    }
    return null
  } catch {
    return '일과 규칙 삭제 중 네트워크 오류가 발생했습니다.'
  }
}

export async function reorderRoutineRules(
  trackerId: number,
  ruleIds: number[],
): Promise<{ rules?: RoutineRuleItem[]; error?: string }> {
  const { data, error } = await requestRoutineRulesJson<RoutineRuleItem[]>(
    `/api/trackers/${trackerId}/routine-rules/reorder`,
    'PUT',
    { rule_ids: ruleIds },
    '일과 규칙 순서를 변경하지 못했습니다.',
    '일과 규칙 순서 변경 중 네트워크 오류가 발생했습니다.',
  )
  return Array.isArray(data) ? { rules: data } : { error }
}
