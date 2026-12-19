import { useId, useMemo, useState } from 'react'
import { useVisibilityNow } from '../hooks/useVisibilityNow'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import { formatElapsedSince } from '../utils/babycare'
import { NativeDialog } from './NativeDialog'
import { EDGE_STRIP_SECTION_CLASS } from './layoutStyles'

const MEAL_KEY = '__meal__'
const MEAL_CODES = new Set(['formula', 'breastfeeding', 'baby_food'])
const DEFAULT_BANNER_KEYS = [MEAL_KEY, 'sleep', 'diaper']

function getBannerStorageKey(trackerId: number): string {
  return `familytime:elapsed-banner:${trackerId}`
}

function readSavedBannerKeys(trackerId: number): string[] {
  try {
    const raw = localStorage.getItem(getBannerStorageKey(trackerId))
    if (!raw) return DEFAULT_BANNER_KEYS
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      const valid = parsed.filter((v): v is string => typeof v === 'string')
      return valid.length > 0 ? valid : DEFAULT_BANNER_KEYS
    }
    return DEFAULT_BANNER_KEYS
  } catch {
    return DEFAULT_BANNER_KEYS
  }
}

interface ElapsedSummaryBannerProps {
  trackerId: number | null
  activityTypes: ActivityTypeItem[]
  entries: EntryItem[]
  activeTimers: EntryItem[]
}

export function ElapsedSummaryBanner({
  trackerId,
  activityTypes,
  entries,
  activeTimers,
}: ElapsedSummaryBannerProps) {
  const [customKeysByTracker, setCustomKeysByTracker] = useState<Record<number, string[]>>({})
  const selectedKeys =
    trackerId !== null
      ? (customKeysByTracker[trackerId] ?? readSavedBannerKeys(trackerId))
      : DEFAULT_BANNER_KEYS
  const configTitleId = useId()
  const [configOpen, setConfigOpen] = useState(false)
  const [draftKeys, setDraftKeys] = useState<string[]>(selectedKeys)
  const nowMs = useVisibilityNow(60_000)

  const availableOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string }> = [
      { key: MEAL_KEY, label: '마지막 식사' },
    ]
    for (const at of activityTypes) {
      opts.push({ key: at.code, label: `마지막 ${at.name}` })
    }
    return opts
  }, [activityTypes])

  const labelByKey = useMemo(
    () => new Map(availableOptions.map((o) => [o.key, o.label])),
    [availableOptions],
  )

  const cards = useMemo(() => {
    return selectedKeys.map((key) => {
      const matchesCode = (code: string) => (key === MEAL_KEY ? MEAL_CODES.has(code) : code === key)
      const isRunning = activeTimers.some((t) => matchesCode(t.activity_type_code))
      if (isRunning) {
        return { key, label: labelByKey.get(key) ?? key, value: '진행 중', isRunning: true }
      }
      let latestMs = -1
      let latestIso: string | null = null
      for (const entry of entries) {
        if (!matchesCode(entry.activity_type_code)) continue
        const iso = entry.ended_at ?? entry.started_at
        const ms = new Date(iso).getTime()
        if (!Number.isNaN(ms) && ms > latestMs) {
          latestMs = ms
          latestIso = iso
        }
      }
      return {
        key,
        label: labelByKey.get(key) ?? key,
        value: latestIso ? formatElapsedSince(latestIso, nowMs) : '-',
        isRunning: false,
      }
    })
  }, [selectedKeys, activeTimers, entries, labelByKey, nowMs])

  const handleOpenConfig = () => {
    setDraftKeys(selectedKeys)
    setConfigOpen(true)
  }

  const toggleDraftKey = (key: string) => {
    setDraftKeys((prev) => {
      if (prev.includes(key)) {
        return prev.length <= 1 ? prev : prev.filter((k) => k !== key)
      }
      return [...prev, key]
    })
  }

  const handleSaveConfig = () => {
    const next = draftKeys.length > 0 ? draftKeys : DEFAULT_BANNER_KEYS
    if (trackerId !== null) {
      setCustomKeysByTracker((prev) => ({ ...prev, [trackerId]: next }))
      try {
        localStorage.setItem(getBannerStorageKey(trackerId), JSON.stringify(next))
      } catch {
        // ignore storage errors
      }
    }
    setConfigOpen(false)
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

      {trackerId !== null && (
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

      <NativeDialog
        open={configOpen}
        onClose={() => setConfigOpen(false)}
        labelledBy={configTitleId}
        lightDismiss
        className="w-full max-w-sm"
      >
        <div className="w-full rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-2xl">
          <h3 id={configTitleId} className="text-sm font-bold text-[var(--ft-text-primary)]">
            경과 요약 항목 설정
          </h3>
          <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
            상단 스트립에 표시할 활동 항목을 선택하세요. (최소 1개)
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
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfigOpen(false)}
              className="rounded-xl border border-[var(--ft-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-text-secondary)]"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleSaveConfig}
              className="rounded-xl bg-[var(--ft-accent)] px-4 py-1.5 text-xs font-bold text-white hover:opacity-90"
            >
              저장
            </button>
          </div>
        </div>
      </NativeDialog>
    </section>
  )
}
