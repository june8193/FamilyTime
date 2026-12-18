import type { ActivityTypeItem, EntryFieldPresetItem } from '../types/tracker'

export type PresetApplyMode = 'append' | 'replace'

export interface FieldPresetsController {
  presetsByField: Record<string, EntryFieldPresetItem[]>
  addPreset: (fieldKey: string, value: string) => Promise<{ ok: boolean; error?: string }>
  removePreset: (presetId: number) => Promise<void>
}

export function buildFieldPresetsController(
  allPresets: readonly EntryFieldPresetItem[],
  activityTypeId: number,
  actions: {
    createPreset: (payload: {
      activity_type_id: number
      field_key: string
      value: string
    }) => Promise<string | null>
    deletePreset: (presetId: number) => Promise<string | null>
  },
): FieldPresetsController {
  const presetsByField: Record<string, EntryFieldPresetItem[]> = {}
  for (const preset of allPresets) {
    if (preset.activity_type_id !== activityTypeId) continue
    const list = presetsByField[preset.field_key]
    if (list) {
      list.push(preset)
    } else {
      presetsByField[preset.field_key] = [preset]
    }
  }
  return {
    presetsByField,
    addPreset: async (fieldKey, value) => {
      const error = await actions.createPreset({
        activity_type_id: activityTypeId,
        field_key: fieldKey,
        value,
      })
      return error ? { ok: false, error } : { ok: true }
    },
    removePreset: async (presetId) => {
      await actions.deletePreset(presetId)
    },
  }
}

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
