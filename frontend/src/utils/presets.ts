import type { EntryFieldPresetItem } from '../types/tracker'
import { readErrorDetail } from './api'

export type PresetApplyMode = 'append' | 'replace'

export function parseCommaTokens(value: string): string[] {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
}

export function applyPresetValue(
  currentValue: string,
  presetValue: string,
  mode: PresetApplyMode,
): string {
  if (mode === 'replace') {
    return presetValue
  }
  const tokens = parseCommaTokens(currentValue)
  if (tokens.includes(presetValue)) {
    return tokens.filter((t) => t !== presetValue).join(', ')
  }
  return [...tokens, presetValue].join(', ')
}

export function isPresetTokenActive(
  currentValue: string,
  presetValue: string,
  mode: PresetApplyMode,
): boolean {
  if (mode === 'replace') {
    return currentValue.trim() === presetValue
  }
  return parseCommaTokens(currentValue).includes(presetValue)
}

export async function fetchFieldPresets(
  trackerId: number,
  activityTypeId?: number,
): Promise<EntryFieldPresetItem[]> {
  try {
    const query = activityTypeId !== undefined ? `?activity_type_id=${activityTypeId}` : ''
    const res = await fetch(`/api/trackers/${trackerId}/presets${query}`, {
      credentials: 'include',
    })
    if (!res.ok) return []
    const data: unknown = await res.json()
    return Array.isArray(data) ? (data as EntryFieldPresetItem[]) : []
  } catch {
    return []
  }
}

export async function createFieldPreset(
  trackerId: number,
  payload: { activity_type_id: number; field_key: string; value: string },
): Promise<{ preset?: EntryFieldPresetItem; error?: string }> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/presets`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      return { error: await readErrorDetail(res, '프리셋 저장에 실패했습니다.') }
    }
    return { preset: (await res.json()) as EntryFieldPresetItem }
  } catch {
    return { error: '네트워크 오류가 발생했습니다.' }
  }
}

export async function deleteFieldPreset(
  trackerId: number,
  presetId: number,
): Promise<string | null> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/presets/${presetId}`, {
      method: 'DELETE',
      credentials: 'include',
    })
    if (!res.ok) {
      return await readErrorDetail(res, '프리셋 삭제에 실패했습니다.')
    }
    return null
  } catch {
    return '네트워크 오류가 발생했습니다.'
  }
}
