import { useState, type KeyboardEvent } from 'react'
import type { EntryFieldPresetItem } from '../types/tracker'
import { applyPresetValue, isPresetTokenActive, type PresetApplyMode } from '../utils/presets'

interface FieldPresetChipsProps {
  fieldKey: string
  mode: PresetApplyMode
  currentValue: string
  presets: EntryFieldPresetItem[]
  readOnly?: boolean
  onApply: (nextValue: string) => void
  onAddPreset?: (fieldKey: string, value: string) => Promise<{ ok: boolean; error?: string }>
  onDeletePreset?: (presetId: number) => Promise<void>
}

export function FieldPresetChips({
  fieldKey,
  mode,
  currentValue,
  presets,
  readOnly = false,
  onApply,
  onAddPreset,
  onDeletePreset,
}: FieldPresetChipsProps) {
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [draftValue, setDraftValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (readOnly || !onAddPreset) {
    return null
  }

  const isEditing = editing && presets.length > 0
  const trimmedCurrent = currentValue.trim()
  const showQuickSave =
    !isEditing &&
    trimmedCurrent.length > 0 &&
    !presets.some((p) => p.value === trimmedCurrent)

  const submitDraft = async (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed) {
      setError('값을 입력해 주세요.')
      return
    }
    setError(null)
    setBusy(true)
    try {
      const result = await onAddPreset(fieldKey, trimmed)
      if (!result.ok) {
        setError(result.error ?? '프리셋 저장에 실패했습니다.')
        return
      }
      setDraftValue('')
      setAdding(false)
    } finally {
      setBusy(false)
    }
  }

  const handleDraftKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      void submitDraft(draftValue)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setAdding(false)
      setDraftValue('')
      setError(null)
    }
  }

  return (
    <div data-testid={`preset-chips-${fieldKey}`} className="mt-1.5 space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        {presets.map((preset) => {
          const active = isPresetTokenActive(currentValue, preset.value, mode)
          if (isEditing) {
            return (
              <span
                key={preset.id}
                className="inline-flex items-center gap-1 rounded-full border border-stone-300 bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-slate-700"
              >
                <span>{preset.value}</span>
                {onDeletePreset && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`${preset.value} 프리셋 삭제`}
                    onClick={() => void onDeletePreset(preset.id)}
                    className="ml-0.5 rounded-full px-1 text-[11px] font-bold text-rose-600 hover:bg-rose-100 disabled:opacity-50"
                  >
                    ×
                  </button>
                )}
              </span>
            )
          }
          return (
            <button
              key={preset.id}
              type="button"
              aria-pressed={active}
              onClick={() => onApply(applyPresetValue(currentValue, preset.value, mode))}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                active
                  ? 'border-blue-500 bg-blue-50 text-blue-700'
                  : 'border-stone-200 bg-stone-50 text-slate-700 hover:bg-stone-100'
              }`}
            >
              {preset.value}
            </button>
          )
        })}

        {showQuickSave && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void submitDraft(trimmedCurrent)}
            className="rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
          >
            + &quot;{trimmedCurrent}&quot; 저장
          </button>
        )}

        {!isEditing && !adding && (
          <button
            type="button"
            onClick={() => {
              setAdding(true)
              setError(null)
            }}
            className="rounded-full border border-dashed border-stone-300 px-2.5 py-0.5 text-xs font-medium text-slate-500 hover:border-slate-400 hover:text-slate-700"
          >
            + 추가
          </button>
        )}

        {presets.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setEditing(!isEditing)
              setAdding(false)
              setError(null)
            }}
            className="ml-auto text-[11px] font-semibold text-slate-500 hover:text-slate-800"
          >
            {isEditing ? '완료' : '편집'}
          </button>
        )}
      </div>

      {adding && (
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={draftValue}
            onChange={(e) => setDraftValue(e.target.value)}
            onKeyDown={handleDraftKeyDown}
            placeholder="새 프리셋 입력"
            maxLength={120}
            className="min-w-0 flex-1 rounded-lg border border-stone-300 px-2.5 py-1 text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void submitDraft(draftValue)}
            className="rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            확인
          </button>
          <button
            type="button"
            onClick={() => {
              setAdding(false)
              setDraftValue('')
              setError(null)
            }}
            className="rounded-lg border border-stone-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-stone-50"
          >
            취소
          </button>
        </div>
      )}

      {error && <p className="text-[11px] font-medium text-rose-600">{error}</p>}
    </div>
  )
}
