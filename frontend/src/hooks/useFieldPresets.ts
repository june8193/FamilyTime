import { useCallback, useEffect, useMemo, useState } from 'react'
import type { EntryFieldPresetItem } from '../types/tracker'
import { createFieldPreset, deleteFieldPreset, fetchFieldPresets } from '../utils/presets'

export interface FieldPresetsController {
  presetsByField: Record<string, EntryFieldPresetItem[]>
  addPreset: (fieldKey: string, value: string) => Promise<{ ok: boolean; error?: string }>
  removePreset: (presetId: number) => Promise<void>
}

export function useFieldPresets(
  trackerId: number | undefined,
  activityTypeId: number | undefined,
  enabled = true,
): FieldPresetsController {
  const activeKey =
    enabled && trackerId !== undefined && activityTypeId !== undefined
      ? `${trackerId}:${activityTypeId}`
      : null

  const [state, setState] = useState<{ key: string | null; items: EntryFieldPresetItem[] }>({
    key: null,
    items: [],
  })

  useEffect(() => {
    if (!activeKey || trackerId === undefined || activityTypeId === undefined) {
      return
    }
    let cancelled = false
    void fetchFieldPresets(trackerId, activityTypeId).then((items) => {
      if (!cancelled) {
        setState({ key: activeKey, items })
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeKey, trackerId, activityTypeId])

  const presets = useMemo(
    () => (activeKey !== null && state.key === activeKey ? state.items : []),
    [activeKey, state],
  )

  const presetsByField = useMemo(() => {
    const grouped: Record<string, EntryFieldPresetItem[]> = {}
    for (const preset of presets) {
      const list = grouped[preset.field_key]
      if (list) {
        list.push(preset)
      } else {
        grouped[preset.field_key] = [preset]
      }
    }
    return grouped
  }, [presets])

  const addPreset = useCallback(
    async (fieldKey: string, value: string): Promise<{ ok: boolean; error?: string }> => {
      if (!activeKey || trackerId === undefined || activityTypeId === undefined) {
        return { ok: false, error: '트래커 정보를 찾을 수 없습니다.' }
      }
      const result = await createFieldPreset(trackerId, {
        activity_type_id: activityTypeId,
        field_key: fieldKey,
        value,
      })
      if (result.preset) {
        const created = result.preset
        setState((prev) => ({
          key: activeKey,
          items: prev.key === activeKey ? [...prev.items, created] : [created],
        }))
        return { ok: true }
      }
      return { ok: false, error: result.error }
    },
    [activeKey, trackerId, activityTypeId],
  )

  const removePreset = useCallback(
    async (presetId: number): Promise<void> => {
      if (!activeKey || trackerId === undefined) return
      const err = await deleteFieldPreset(trackerId, presetId)
      if (!err) {
        setState((prev) => ({
          key: activeKey,
          items: prev.key === activeKey ? prev.items.filter((p) => p.id !== presetId) : [],
        }))
      }
    },
    [activeKey, trackerId],
  )

  return { presetsByField, addPreset, removePreset }
}
