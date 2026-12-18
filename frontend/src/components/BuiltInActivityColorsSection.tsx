import { useId, useState } from 'react'
import type { TrackerLiveStore } from '../stores/trackerLiveStore'
import type { ActivityColorUpdatePayload } from '../transport/trackerTransport'
import type { ActivityTypeItem } from '../types/tracker'
import {
  ACTIVITY_COLOR_LABELS,
  getBuiltInDefaultColor,
  isActivityColorKey,
  resolveActivityTypeColor,
} from '../utils/activityColor'
import { ColorSwatchPicker } from './ColorSwatchPicker'

interface SubtypeOption {
  key: string
  label: string
  resetLabel: string
}

const ACTIVITY_SUBTYPE_OPTIONS: Readonly<Record<string, readonly SubtypeOption[]>> = {
  sleep: [
    { key: '밤잠', label: '밤잠', resetLabel: '대표색 따름' },
    { key: '낮잠', label: '낮잠', resetLabel: '기본값' },
  ],
  diaper: [
    { key: '소변', label: '소변', resetLabel: '대표색 따름' },
    { key: '대변', label: '대변', resetLabel: '대표색 따름' },
    { key: '혼합', label: '혼합', resetLabel: '대표색 따름' },
  ],
  breastfeeding: [
    { key: '좌', label: '좌', resetLabel: '대표색 따름' },
    { key: '우', label: '우', resetLabel: '대표색 따름' },
  ],
}

const RECOMMENDED_PRESETS: Readonly<Record<string, ActivityColorUpdatePayload>> = {
  sleep: { color: 'indigo', subtype_colors: { 밤잠: 'indigo', 낮잠: 'sky' } },
  breastfeeding: { color: 'orange', subtype_colors: { 좌: 'orange', 우: 'pink' } },
  diaper: { color: 'yellow', subtype_colors: { 소변: 'yellow', 대변: 'brown', 혼합: 'olive' } },
}

interface BuiltInActivityColorsSectionProps {
  store: TrackerLiveStore
  activityTypes: ActivityTypeItem[]
  onError: (msg: string | null) => void
}

export function BuiltInActivityColorsSection({
  store,
  activityTypes,
  onError,
}: BuiltInActivityColorsSectionProps) {
  const headingId = useId()
  const [savingId, setSavingId] = useState<number | null>(null)
  const [bulkSaving, setBulkSaving] = useState(false)

  const builtInTypes = activityTypes.filter((t) => t.source_type === 'built-in')

  const applyColorUpdates = async (
    updates: Array<{ activityTypeId: number; payload: ActivityColorUpdatePayload }>,
    setBusy: (busy: boolean) => void,
  ) => {
    onError(null)
    setBusy(true)
    try {
      const err = await store.updateActivityColors(updates)
      if (err) {
        onError(err)
      }
    } finally {
      setBusy(false)
    }
  }

  const patchColors = (activityTypeId: number, payload: ActivityColorUpdatePayload) =>
    applyColorUpdates([{ activityTypeId, payload }], (busy) =>
      setSavingId(busy ? activityTypeId : null),
    )

  const handleApplyRecommended = () =>
    applyColorUpdates(
      builtInTypes
        .filter((t) => t.code in RECOMMENDED_PRESETS)
        .map((t) => ({ activityTypeId: t.id, payload: RECOMMENDED_PRESETS[t.code] })),
      setBulkSaving,
    )

  const handleResetAll = () => {
    const customized = builtInTypes.filter((t) => {
      const defaultColor = getBuiltInDefaultColor(t.code)
      const hasCustomRep = defaultColor !== null && resolveActivityTypeColor(t) !== defaultColor
      const hasCustomSubtypes = Boolean(t.subtype_colors && Object.keys(t.subtype_colors).length > 0)
      return hasCustomRep || hasCustomSubtypes
    })
    const targets = customized.length > 0 ? customized : builtInTypes
    return applyColorUpdates(
      targets.map((t) => ({ activityTypeId: t.id, payload: { color: null, subtype_colors: null } })),
      setBulkSaving,
    )
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 id={headingId} className="text-sm font-semibold text-[var(--ft-text-primary)]">
            기본 활동 색상 설정
          </h3>
          <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
            기본 9종 활동의 대표 색상과 세부 유형 색상을 설정할 수 있습니다.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={bulkSaving}
            onClick={() => void handleApplyRecommended()}
            className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 ft-text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
          >
            추천 조합
          </button>
          <button
            type="button"
            disabled={bulkSaving}
            onClick={() => void handleResetAll()}
            className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 ft-text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
          >
            전체 초기화
          </button>
        </div>
      </div>

      <div className="space-y-2">
        {builtInTypes.map((activityType) => {
          const effectiveColor = resolveActivityTypeColor(activityType)
          const defaultColor = getBuiltInDefaultColor(activityType.code)
          const selectedRepColor =
            defaultColor !== null && effectiveColor === defaultColor ? null : effectiveColor
          const subtypeOptions = ACTIVITY_SUBTYPE_OPTIONS[activityType.code] ?? []
          const isSaving = bulkSaving || savingId === activityType.id

          return (
            <details
              key={activityType.id}
              className="group rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)]"
            >
              <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 text-xs font-semibold text-[var(--ft-text-primary)] [&::-webkit-details-marker]:hidden">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 16 16"
                  className="h-3.5 w-3.5 shrink-0 text-[var(--ft-text-muted)] transition-transform group-open:rotate-90 motion-reduce:transition-none"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M6 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span
                  aria-hidden="true"
                  data-activity-color={effectiveColor}
                  className="inline-block h-3 w-3 shrink-0 rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)]"
                />
                <span className="min-w-0 truncate">{activityType.name}</span>
                <span className="ml-auto shrink-0 whitespace-nowrap ft-text-xs font-normal text-[var(--ft-text-muted)]">
                  {ACTIVITY_COLOR_LABELS[effectiveColor]}
                </span>
              </summary>
              <div className="space-y-3 border-t border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-3">
                <ColorSwatchPicker
                  legend="대표 색상"
                  resetLabel="기본값"
                  value={selectedRepColor}
                  disabled={isSaving}
                  ringOffsetClass="peer-checked:ring-offset-[var(--ft-bg-surface)]"
                  onChange={(next) => {
                    void patchColors(activityType.id, { color: next })
                  }}
                />
                {subtypeOptions.map((sub) => {
                  const rawSubtypeColor = activityType.subtype_colors?.[sub.key]
                  const selectedSubColor = isActivityColorKey(rawSubtypeColor)
                    ? rawSubtypeColor
                    : null
                  return (
                    <div key={sub.key} className="border-t border-[var(--ft-border)] pt-3">
                      <ColorSwatchPicker
                        legend={sub.label}
                        resetLabel={sub.resetLabel}
                        value={selectedSubColor}
                        disabled={isSaving}
                        ringOffsetClass="peer-checked:ring-offset-[var(--ft-bg-surface)]"
                        onChange={(next) => {
                          void patchColors(activityType.id, {
                            subtype_colors: { [sub.key]: next },
                          })
                        }}
                      />
                    </div>
                  )
                })}
              </div>
            </details>
          )
        })}
      </div>
    </section>
  )
}
