import { useId, useState } from 'react'
import type { ElapsedSummaryOption } from '../utils/elapsedSummary'
import { NativeDialog } from './NativeDialog'

interface ElapsedSummaryConfigModalProps {
  open: boolean
  options: readonly ElapsedSummaryOption[]
  initialSelectedKeys: readonly string[]
  onClose: () => void
  onSaveKeys: (keys: string[] | null) => Promise<string | null>
}

/**
 * Shared modal dialog for selecting elapsed-summary items or resetting to category defaults.
 * Used by both ElapsedSummaryBanner (home) and TrackerElapsedSummarySettingsSection (settings).
 */
export function ElapsedSummaryConfigModal({
  open,
  options,
  initialSelectedKeys,
  onClose,
  onSaveKeys,
}: ElapsedSummaryConfigModalProps) {
  const titleId = useId()
  const [prevOpen, setPrevOpen] = useState(open)
  const [draftKeys, setDraftKeys] = useState<string[]>(() => [...initialSelectedKeys])
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setDraftKeys([...initialSelectedKeys])
      setSaveError(null)
    }
  }

  const toggleDraftKey = (key: string) => {
    setDraftKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  const submitKeys = async (keys: string[] | null) => {
    setIsSaving(true)
    setSaveError(null)
    try {
      const err = await onSaveKeys(keys)
      if (err) {
        setSaveError(err)
        return
      }
      onClose()
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <NativeDialog
      open={open}
      onClose={() => {
        if (!isSaving) onClose()
      }}
      labelledBy={titleId}
      lightDismiss={!isSaving}
      className="w-full max-w-sm"
    >
      <div className="w-full rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-2xl">
        <h3 id={titleId} className="text-sm font-bold text-[var(--ft-text-primary)]">
          경과 요약 항목 설정
        </h3>
        <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
          상단 스트립에 표시할 활동 항목을 선택하세요. (모두 해제하면 배너가 숨겨집니다)
        </p>
        <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
          {options.map((opt) => (
            <label
              key={opt.key}
              className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--ft-border)] px-3 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)]"
            >
              <input
                type="checkbox"
                checked={draftKeys.includes(opt.key)}
                onChange={() => toggleDraftKey(opt.key)}
                disabled={isSaving}
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>
        {saveError && (
          <p role="alert" className="mt-2 text-xs font-medium text-[var(--ft-danger)]">
            {saveError}
          </p>
        )}
        <div className="mt-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => void submitKeys(null)}
            disabled={isSaving}
            className="rounded-xl border border-[var(--ft-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)] disabled:opacity-50"
          >
            기본값 복원
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-xl border border-[var(--ft-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-text-secondary)] disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => void submitKeys(draftKeys)}
              disabled={isSaving}
              className="rounded-xl bg-[var(--ft-accent)] px-4 py-1.5 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
            >
              저장
            </button>
          </div>
        </div>
      </div>
    </NativeDialog>
  )
}
