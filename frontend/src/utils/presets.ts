import type { ActivityTypeItem, EntryFieldPresetItem } from '../types/tracker'
import { readErrorDetail } from './api'

export type PresetApplyMode = 'append' | 'replace'

export interface SupportedPresetField {
  key: string
  label: string
}

const BUILTIN_PRESET_FIELD_LABELS: Record<string, SupportedPresetField[]> = {
  formula: [{ key: 'amount_ml', label: '수유량 (ml)' }],
  baby_food: [
    { key: 'menu', label: '메뉴' },
    { key: 'amount_g', label: '양 (g)' },
  ],
  medication: [
    { key: 'medicine_name', label: '약명' },
    { key: 'dosage', label: '용량' },
    { key: 'temperature_c', label: '체온 (℃)' },
  ],
  hospital: [
    { key: 'hospital_name', label: '병원명' },
    { key: 'diagnosis', label: '진료 내용' },
    { key: 'temperature_c', label: '체온 (℃)' },
  ],
}

export function getSupportedPresetFields(activityType: ActivityTypeItem): SupportedPresetField[] {
  const fields: SupportedPresetField[] = []
  if (activityType.source_type === 'custom') {
    for (const field of activityType.field_schema ?? []) {
      if (field.type === 'text' || field.type === 'number') {
        fields.push({
          key: field.key,
          label: field.unit ? `${field.label} (${field.unit})` : field.label,
        })
      }
    }
  } else {
    fields.push(...(BUILTIN_PRESET_FIELD_LABELS[activityType.code] ?? []))
  }
  fields.push({ key: 'memo', label: '메모' })
  return fields
}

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

export async function reorderFieldPresets(
  trackerId: number,
  payload: { activity_type_id: number; field_key: string; preset_ids: number[] },
): Promise<{ presets?: EntryFieldPresetItem[]; error?: string }> {
  try {
    const res = await fetch(`/api/trackers/${trackerId}/presets/reorder`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      return { error: await readErrorDetail(res, '프리셋 순서 변경에 실패했습니다.') }
    }
    return { presets: (await res.json()) as EntryFieldPresetItem[] }
  } catch {
    return { error: '네트워크 오류가 발생했습니다.' }
  }
}
