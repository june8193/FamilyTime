import { useState, type KeyboardEvent } from 'react'
import {
  CONTROL_DISABLED_CLASS,
  CONTROL_FOCUS_RING_CLASS,
  GHOST_BTN_CLASS,
  getChoiceChipClass,
} from './layoutStyles'

const MULTI_SELECT_LABEL_STATE_CLASS =
  'cursor-pointer select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ft-accent)] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50'

function getMultiSelectChipClass(isSelected: boolean, tone: 'blue' | 'pink' | 'teal'): string {
  const baseClass =
    isSelected && tone === 'teal'
      ? `ft-touch-target inline-flex h-[30px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg bg-[var(--ft-timer-bg)] px-2.5 text-xs font-semibold text-[var(--ft-timer-text)] transition-colors ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`
      : getChoiceChipClass(isSelected)
  return `${baseClass} ${MULTI_SELECT_LABEL_STATE_CLASS}`
}

interface MultiSelectChipFieldProps {
  legend: string
  options: readonly string[]
  selectedValues: readonly string[]
  disabled: boolean
  tone?: 'blue' | 'pink' | 'teal'
  layout?: 'grid-2' | 'grid-3' | 'wrap'
  itemLabel?: string
  addPlaceholder?: string
  onChangeSelected: (next: string[]) => void
  onUpdateOptions?: (nextOptions: string[]) => Promise<string | null>
}

export function MultiSelectChipField({
  legend,
  options,
  selectedValues,
  disabled,
  tone = 'teal',
  layout = 'wrap',
  itemLabel = '항목',
  addPlaceholder,
  onChangeSelected,
  onUpdateOptions,
}: MultiSelectChipFieldProps) {
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [draftOption, setDraftOption] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const canManageOptions = !disabled && Boolean(onUpdateOptions)
  const isEditing = canManageOptions && editing && options.length > 0
  const deletedSelected = selectedValues.filter((v) => !options.includes(v))
  const displayOptions = [...options, ...deletedSelected]

  const layoutClass =
    layout === 'grid-3'
      ? 'grid grid-cols-3 gap-2'
      : layout === 'wrap'
        ? 'flex flex-wrap items-center gap-2'
        : 'grid grid-cols-2 gap-2'

  const toggleOption = (opt: string) => {
    if (selectedValues.includes(opt)) {
      onChangeSelected(selectedValues.filter((v) => v !== opt))
    } else {
      onChangeSelected([...selectedValues, opt])
    }
  }

  const handleAddOption = async () => {
    if (!onUpdateOptions) return
    const trimmed = draftOption.trim()
    if (!trimmed) {
      setError(`${itemLabel} 이름을 입력해 주세요.`)
      return
    }
    if (options.includes(trimmed)) {
      setError(`이미 있는 ${itemLabel}입니다.`)
      return
    }
    setError(null)
    setBusy(true)
    try {
      const err = await onUpdateOptions([...options, trimmed])
      if (err) {
        setError(err)
        return
      }
      if (!selectedValues.includes(trimmed)) {
        onChangeSelected([...selectedValues, trimmed])
      }
      setDraftOption('')
      setAdding(false)
    } finally {
      setBusy(false)
    }
  }

  const handleDeleteOption = async (opt: string) => {
    if (!onUpdateOptions) return
    setError(null)
    setBusy(true)
    try {
      const nextOptions = options.filter((o) => o !== opt)
      const err = await onUpdateOptions(nextOptions)
      if (err) {
        setError(err)
        return
      }
      if (selectedValues.includes(opt)) {
        onChangeSelected(selectedValues.filter((v) => v !== opt))
      }
      if (nextOptions.length === 0) {
        setEditing(false)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleDraftKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
      void handleAddOption()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setAdding(false)
      setDraftOption('')
      setError(null)
    }
  }

  return (
    <fieldset className="min-w-0 border-0 p-0">
      <legend className="mb-1.5 w-full text-xs font-semibold text-[var(--ft-text-secondary)]">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span>{legend}</span>
          {canManageOptions && !adding && (
            <span className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(false)
                  setAdding(true)
                  setError(null)
                }}
                className={GHOST_BTN_CLASS}
              >
                + {itemLabel} 추가
              </button>
              {options.length > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setAdding(false)
                    setEditing((prev) => !prev)
                    setError(null)
                  }}
                  className={GHOST_BTN_CLASS}
                >
                  {isEditing ? '완료' : '편집'}
                </button>
              )}
            </span>
          )}
        </span>
      </legend>

      <div className={layoutClass}>
        {isEditing
          ? options.map((opt) => (
              <span
                key={opt}
                className="inline-flex h-[30px] items-center gap-1 rounded-lg bg-[var(--ft-bg-muted)] px-2.5 text-xs font-semibold text-[var(--ft-text-secondary)]"
              >
                <span>{opt}</span>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`${opt} 삭제`}
                  onClick={() => void handleDeleteOption(opt)}
                  className={`ft-touch-target ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md text-xs font-bold text-[var(--ft-danger-text)] transition hover:bg-[var(--ft-danger-bg)] ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`}
                >
                  ×
                </button>
              </span>
            ))
          : displayOptions.map((opt) => {
              const isSelected = selectedValues.includes(opt)
              return (
                <label
                  key={opt}
                  data-tone={tone}
                  className={getMultiSelectChipClass(isSelected, tone)}
                >
                  <input
                    type="checkbox"
                    checked={isSelected}
                    disabled={disabled}
                    onChange={() => toggleOption(opt)}
                    className="visually-hidden"
                  />
                  <span>{opt}</span>
                </label>
              )
            })}
      </div>

      {canManageOptions && adding && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input
            type="text"
            aria-label={`새 ${itemLabel} 이름`}
            value={draftOption}
            disabled={busy}
            placeholder={addPlaceholder}
            onChange={(e) => {
              setDraftOption(e.target.value)
              if (error) setError(null)
            }}
            onKeyDown={handleDraftKeyDown}
            className="min-w-0 flex-1 rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-sm text-[var(--ft-text-primary)]"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAddOption()}
            className={`ft-touch-target inline-flex h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-3 text-xs font-bold text-[var(--ft-accent-fg)] transition hover:opacity-90 ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`}
          >
            추가
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setAdding(false)
              setDraftOption('')
              setError(null)
            }}
            className={GHOST_BTN_CLASS}
          >
            취소
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="mt-1.5 text-xs font-medium text-[var(--ft-danger-text)]">
          {error}
        </p>
      )}
    </fieldset>
  )
}
