import { useId, useMemo, useState } from 'react'
import { useVisibilityNow } from '../hooks/useVisibilityNow'
import type { ActivityTypeItem, EntryItem, TrackerCategory } from '../types/tracker'
import {
  buildElapsedSummaryCards,
  getElapsedSummaryOptions,
  resolveElapsedSummaryKeys,
  shouldShowElapsedSummaryBanner,
} from '../utils/elapsedSummary'
import { NativeDialog } from './NativeDialog'
import { EDGE_STRIP_SECTION_CLASS } from './layoutStyles'

interface ElapsedSummaryBannerProps {
  trackerId: number | null
  category: TrackerCategory
  elapsedSummaryKeys: string[] | null
  canEdit: boolean
  activityTypes: ActivityTypeItem[]
  entries: EntryItem[]
  activeTimers: EntryItem[]
  onSaveKeys: (keys: string[] | null) => Promise<string | null>
}

export function ElapsedSummaryBanner({
  trackerId,
  category,
  elapsedSummaryKeys,
  canEdit,
  activityTypes,
  entries,
  activeTimers,
  onSaveKeys,
}: ElapsedSummaryBannerProps) {
  const configTitleId = useId()
  const [configOpen, setConfigOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>([])
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const nowMs = useVisibilityNow(60_000)

  const availableOptions = useMemo(
    () => getElapsedSummaryOptions(category, activityTypes),
    [category, activityTypes],
  )

  const selectedKeys = useMemo(
    () => resolveElapsedSummaryKeys(category, elapsedSummaryKeys, activityTypes),
    [category, elapsedSummaryKeys, activityTypes],
  )

  const cards = useMemo(
    () =>
      buildElapsedSummaryCards({
        category,
        selectedKeys,
        options: availableOptions,
        entries,
        activeTimers,
        nowMs,
      }),
    [category, selectedKeys, availableOptions, entries, activeTimers, nowMs],
  )

  if (!shouldShowElapsedSummaryBanner(elapsedSummaryKeys, activityTypes)) {
    return null
  }

  const handleOpenConfig = () => {
    setDraftKeys(selectedKeys)
    setSaveError(null)
    setConfigOpen(true)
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
      setConfigOpen(false)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <section
      data-testid="elapsed-summary-banner"
      aria-label="경과 요약"
      className={`flex flex-wrap items-center gap-2 ${EDGE_STRIP_SECTION_CLASS}`}
    >
      {cards.map((card) => (
        <div
          key={card.key}
          data-testid="elapsed-pill"
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs shadow-2xs"
        >
          <span className="whitespace-nowrap font-medium text-[var(--ft-text-secondary)]">
            {card.label}
          </span>
          <span
            className={`whitespace-nowrap font-bold tabular-nums ${
              card.isRunning ? 'text-[var(--ft-timer-text)]' : 'text-[var(--ft-text-primary)]'
            }`}
          >
            {card.value}
          </span>
        </div>
      ))}

      {trackerId !== null && canEdit && (
        <button
          type="button"
          onClick={handleOpenConfig}
          aria-label="경과 요약 항목 설정"
          title="경과 요약 항목 설정"
          className="inline-flex items-center justify-center rounded-full border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-2 text-[var(--ft-text-secondary)] transition hover:border-[var(--ft-border-strong)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)]"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-4 w-4"
            aria-hidden="true"
          >
            <line x1="4" y1="7" x2="20" y2="7" />
            <line x1="4" y1="17" x2="20" y2="17" />
            <circle cx="9" cy="7" r="2.5" fill="var(--ft-bg-surface)" />
            <circle cx="15" cy="17" r="2.5" fill="var(--ft-bg-surface)" />
          </svg>
        </button>
      )}

      {canEdit && (
        <NativeDialog
          open={configOpen}
          onClose={() => {
            if (!isSaving) setConfigOpen(false)
          }}
          labelledBy={configTitleId}
          lightDismiss={!isSaving}
          className="w-full max-w-sm"
        >
          <div className="w-full rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-2xl">
            <h3 id={configTitleId} className="text-sm font-bold text-[var(--ft-text-primary)]">
              경과 요약 항목 설정
            </h3>
            <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
              상단 스트립에 표시할 활동 항목을 선택하세요. (모두 해제하면 배너가 숨겨집니다)
            </p>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto">
              {availableOptions.map((opt) => (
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
                  onClick={() => setConfigOpen(false)}
                  disabled={isSaving}
                  className="rounded-xl border border-[var(--ft-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-text-secondary)] disabled:opacity-50"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={() => void submitKeys(draftKeys)}
                  disabled={isSaving}
                  className="rounded-xl bg-[var(--ft-accent)] px-4 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                >
                  저장
                </button>
              </div>
            </div>
          </div>
        </NativeDialog>
      )}
    </section>
  )
}
