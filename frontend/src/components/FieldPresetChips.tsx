import { useId, useState, type KeyboardEvent } from 'react'
import type { EntryFieldPresetItem } from '../types/tracker'
import { applyPresetValue, isPresetTokenActive, type PresetApplyMode } from '../utils/presets'
import {
  CONTROL_DISABLED_CLASS,
  CONTROL_FOCUS_RING_CLASS,
  GHOST_BTN_CLASS,
  getChoiceChipClass,
} from './layoutStyles'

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
  const draftInputId = useId()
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
      if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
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
                className="inline-flex h-[30px] items-center gap-1 rounded-lg bg-[var(--ft-bg-muted)] px-2.5 text-xs font-medium text-[var(--ft-text-secondary)]"
              >
                <span>{preset.value}</span>
                {onDeletePreset && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`${preset.value} 프리셋 삭제`}
                    onClick={() => void onDeletePreset(preset.id)}
                    className={`ft-touch-target ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md ft-text-xs font-bold text-[var(--ft-danger-text)] transition hover:bg-[var(--ft-danger-bg)] ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`}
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
              className={getChoiceChipClass(active)}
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
            className={`ft-touch-target inline-flex h-[30px] max-w-full items-center rounded-lg bg-[var(--ft-timer-bg)] px-2.5 text-xs font-semibold text-[var(--ft-timer-text)] transition hover:opacity-90 ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`}
          >
            <span className="min-w-0 truncate">+ &quot;{trimmedCurrent}&quot; 저장</span>
          </button>
        )}

        {!isEditing && !adding && (
          <button
            type="button"
            onClick={() => {
              setAdding(true)
              setError(null)
            }}
            className={GHOST_BTN_CLASS}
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
            className={`ml-auto ${GHOST_BTN_CLASS}`}
          >
            {isEditing ? '완료' : '편집'}
          </button>
        )}
      </div>

      {adding && (
        <div className="flex items-center gap-1.5">
          <label htmlFor={draftInputId} className="sr-only">
            새 프리셋 입력
          </label>
          <input
            id={draftInputId}
            type="text"
            value={draftValue}
            onChange={(e) => setDraftValue(e.target.value)}
            onKeyDown={handleDraftKeyDown}
            placeholder="새 프리셋 입력"
            maxLength={120}
            className="min-w-0 flex-1 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs text-[var(--ft-text-primary)]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void submitDraft(draftValue)}
            className={`ft-touch-target inline-flex h-8 shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-2.5 text-xs font-semibold text-[var(--ft-accent-fg)] transition hover:opacity-90 ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`}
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
            className={GHOST_BTN_CLASS}
          >
            취소
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="ft-text-xs font-medium text-[var(--ft-danger-text)]">
          {error}
        </p>
      )}
    </div>
  )
}
