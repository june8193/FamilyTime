import { useMemo, useState } from 'react'
import { useVisibilityNow } from '../hooks/useVisibilityNow'
import type { ActivityTypeItem, EntryItem, TrackerCategory } from '../types/tracker'
import {
  buildElapsedSummaryCards,
  getElapsedSummaryOptions,
  resolveElapsedSummaryKeys,
  shouldShowElapsedSummaryBanner,
} from '../utils/elapsedSummary'
import { ElapsedSummaryConfigModal } from './ElapsedSummaryConfigModal'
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
  const [configOpen, setConfigOpen] = useState(false)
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
          onClick={() => setConfigOpen(true)}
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
        <ElapsedSummaryConfigModal
          open={configOpen}
          options={availableOptions}
          initialSelectedKeys={selectedKeys}
          onClose={() => setConfigOpen(false)}
          onSaveKeys={onSaveKeys}
        />
      )}
    </section>
  )
}
