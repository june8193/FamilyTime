import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { ActivityTypeItem, EntryFieldPresetItem } from '../types/tracker'
import {
  createFieldPreset,
  deleteFieldPreset,
  fetchFieldPresets,
  getSupportedPresetFields,
  reorderFieldPresets,
} from '../utils/presets'

interface TrackerPresetsSectionProps {
  trackerId: number
  activityTypes: ActivityTypeItem[]
  onError: (msg: string | null) => void
}

function fieldKeyId(activityTypeId: number, fieldKey: string): string {
  return `${activityTypeId}:${fieldKey}`
}

export function TrackerPresetsSection({
  trackerId,
  activityTypes,
  onError,
}: TrackerPresetsSectionProps) {
  const [presets, setPresets] = useState<EntryFieldPresetItem[]>([])
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [busyKey, setBusyKey] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    void fetchFieldPresets(trackerId).then((items) => {
      if (!cancelled) {
        setPresets(items)
      }
    })
    return () => {
      cancelled = true
    }
  }, [trackerId])

  const activeTypes = useMemo(
    () => activityTypes.filter((at) => at.is_active !== false),
    [activityTypes],
  )

  const presetsByField = useMemo(() => {
    const grouped = new Map<string, EntryFieldPresetItem[]>()
    for (const preset of presets) {
      const key = fieldKeyId(preset.activity_type_id, preset.field_key)
      const list = grouped.get(key)
      if (list) {
        list.push(preset)
      } else {
        grouped.set(key, [preset])
      }
    }
    return grouped
  }, [presets])

  const handleAdd = async (e: FormEvent, activityTypeId: number, fieldKey: string) => {
    e.preventDefault()
    const key = fieldKeyId(activityTypeId, fieldKey)
    const value = (drafts[key] ?? '').trim()
    if (!value) {
      onError('프리셋 값을 입력해 주세요.')
      return
    }
    onError(null)
    setBusyKey(key)
    try {
      const result = await createFieldPreset(trackerId, {
        activity_type_id: activityTypeId,
        field_key: fieldKey,
        value,
      })
      if (!result.preset) {
        onError(result.error ?? '프리셋 저장에 실패했습니다.')
        return
      }
      const created = result.preset
      setPresets((prev) => [...prev, created])
      setDrafts((prev) => ({ ...prev, [key]: '' }))
    } finally {
      setBusyKey(null)
    }
  }

  const handleDelete = async (preset: EntryFieldPresetItem) => {
    const key = fieldKeyId(preset.activity_type_id, preset.field_key)
    onError(null)
    setBusyKey(key)
    try {
      const err = await deleteFieldPreset(trackerId, preset.id)
      if (err) {
        onError(err)
        return
      }
      setPresets((prev) => prev.filter((item) => item.id !== preset.id))
    } finally {
      setBusyKey(null)
    }
  }

  const handleMove = async (
    activityTypeId: number,
    fieldKey: string,
    index: number,
    direction: -1 | 1,
  ) => {
    const key = fieldKeyId(activityTypeId, fieldKey)
    const list = presetsByField.get(key) ?? []
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= list.length) return

    const nextIds = list.map((item) => item.id)
    const [movedId] = nextIds.splice(index, 1)
    nextIds.splice(targetIndex, 0, movedId)

    onError(null)
    setBusyKey(key)
    try {
      const result = await reorderFieldPresets(trackerId, {
        activity_type_id: activityTypeId,
        field_key: fieldKey,
        preset_ids: nextIds,
      })
      if (!result.presets) {
        onError(result.error ?? '프리셋 순서 변경에 실패했습니다.')
        return
      }
      const reordered = result.presets
      setPresets((prev) => [
        ...prev.filter(
          (item) => !(item.activity_type_id === activityTypeId && item.field_key === fieldKey),
        ),
        ...reordered,
      ])
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <section>
      <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">빠른 입력 프리셋 관리</h3>
      <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
        활동 유형과 입력 필드별로 자주 쓰는 프리셋을 추가·삭제하고 노출 순서를 조정할 수 있습니다.
      </p>

      <div className="mt-3 space-y-3">
        {activeTypes.map((at) => {
          const supportedFields = getSupportedPresetFields(at)
          return (
            <div
              key={at.id}
              data-testid={`preset-group-${at.id}`}
              className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3"
            >
              <h4 className="text-xs font-semibold text-[var(--ft-text-primary)]">{at.name} 프리셋</h4>
              <div className="mt-2 space-y-2.5">
                {supportedFields.map((field) => {
                  const key = fieldKeyId(at.id, field.key)
                  const list = presetsByField.get(key) ?? []
                  const isBusy = busyKey === key

                  return (
                    <div
                      key={field.key}
                      data-testid={`preset-field-${at.id}-${field.key}`}
                      className="rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="min-w-0 text-xs font-medium text-[var(--ft-text-secondary)]">{field.label}</span>
                        <span className="shrink-0 whitespace-nowrap ft-text-xs text-[var(--ft-text-muted)] tabular-nums">{list.length}개</span>
                      </div>

                      {list.length > 0 && (
                        <ul className="mt-2 space-y-1">
                          {list.map((preset, idx) => (
                            <li
                              key={preset.id}
                              data-testid="preset-manage-item"
                              data-value={preset.value}
                              className="flex items-center justify-between gap-2 rounded-md border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-2.5 py-1.5 text-xs"
                            >
                              <span className="min-w-0 flex-1 break-words font-medium text-[var(--ft-text-primary)]">
                                {preset.value}
                              </span>
                              <div className="flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy || idx === 0}
                                  aria-label={`${preset.value} 위로 이동`}
                                  onClick={() => void handleMove(at.id, field.key, idx, -1)}
                                  className="shrink-0 whitespace-nowrap rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-1.5 py-0.5 ft-text-2xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-40"
                                >
                                  ▲
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || idx === list.length - 1}
                                  aria-label={`${preset.value} 아래로 이동`}
                                  onClick={() => void handleMove(at.id, field.key, idx, 1)}
                                  className="shrink-0 whitespace-nowrap rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-1.5 py-0.5 ft-text-2xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-40"
                                >
                                  ▼
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  aria-label={`${preset.value} 프리셋 삭제`}
                                  onClick={() => void handleDelete(preset)}
                                  className="shrink-0 whitespace-nowrap rounded border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-1.5 py-0.5 ft-text-2xs font-semibold text-[var(--ft-danger-text)] hover:opacity-90 disabled:opacity-40"
                                >
                                  삭제
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}

                      <form
                        onSubmit={(e) => void handleAdd(e, at.id, field.key)}
                        className="mt-2 flex items-center gap-1.5"
                      >
                        <input
                          type="text"
                          aria-label={`${at.name} ${field.label} 프리셋 추가`}
                          placeholder="새 프리셋 입력"
                          disabled={isBusy}
                          value={drafts[key] ?? ''}
                          onChange={(e) =>
                            setDrafts((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          className="min-w-0 flex-1 rounded-md border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs text-[var(--ft-text-primary)]"
                        />
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="shrink-0 whitespace-nowrap rounded-md bg-[var(--ft-accent)] px-2.5 py-1 ft-text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                        >
                          추가
                        </button>
                      </form>
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
