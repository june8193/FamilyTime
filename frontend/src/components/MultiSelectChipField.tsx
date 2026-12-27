import { useState, type KeyboardEvent } from 'react'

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
            <span className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(false)
                  setAdding(true)
                  setError(null)
                }}
                className="rounded-full border border-dashed border-[var(--ft-border-strong)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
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
                  className="rounded-full px-2 py-0.5 text-xs font-semibold text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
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
                className="inline-flex items-center gap-1 rounded-full border border-[var(--ft-border-strong)] bg-[var(--ft-bg-muted)] px-3 py-2 text-sm font-bold text-[var(--ft-text-secondary)]"
              >
                <span>{opt}</span>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`${opt} 삭제`}
                  onClick={() => void handleDeleteOption(opt)}
                  className="ml-0.5 rounded-full px-1 text-xs font-bold text-[var(--ft-danger-text)] hover:bg-[var(--ft-danger-bg)] disabled:opacity-50"
                >
                  ×
                </button>
              </span>
            ))
          : displayOptions.map((opt) => (
              <label key={opt} data-tone={tone} className="ft-radio-chip px-3 py-2.5 text-sm font-bold">
                <input
                  type="checkbox"
                  checked={selectedValues.includes(opt)}
                  disabled={disabled}
                  onChange={() => toggleOption(opt)}
                  className="visually-hidden"
                />
                <span>{opt}</span>
              </label>
            ))}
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
            className="shrink-0 rounded-xl bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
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
            className="shrink-0 rounded-xl border border-[var(--ft-border)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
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
