import type {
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
