import { useRef, useState } from 'react'
import {
  applyStartedAtToEntryDraft,
  getCopiedEntryTemplate,
  hydrateEntryDraft,
  type EntryDraft,
  type HydrateEntryDraftOptions,
} from '../utils/activityCatalog'
import { fromLocalDateTimeInputValue } from '../utils/babycare'

function resolveEffectiveIso(
  currentInput: string,
  initialInput: string,
  originalIso: string | null | undefined,
): string | null {
  if (!currentInput) return null
  if (originalIso && currentInput === initialInput) {
    const parsed = new Date(originalIso)
    return Number.isNaN(parsed.getTime()) ? originalIso : parsed.toISOString()
  }
  return fromLocalDateTimeInputValue(currentInput)
}

/**
 * Manages `EntryDraft` state for entry/timer sheets and auto-syncs `sleep_type` / `meal_type`
 * on `startedAt` changes until the user manually overrides the subtype.
 * Also preserves original ISO timestamps (including seconds) for unmodified time inputs.
 */
export function useEntryDraft(options: HydrateEntryDraftOptions) {
  const { activityType, entry, isActiveTimer = false, nightSleepWindow, prefill } = options
  const [initial] = useState(() => {
    const mountNow = options.now ?? new Date()
    const initialDraft = hydrateEntryDraft({ ...options, now: mountNow })
    return {
      draft: initialDraft,
      startedAt: initialDraft.startedAt,
      endedAt: initialDraft.endedAt,
      endedAtIso: isActiveTimer ? mountNow.toISOString() : entry?.ended_at,
    }
  })
  const [draft, setDraft] = useState<EntryDraft>(initial.draft)
  const [endedAtEdited, setEndedAtEdited] = useState(false)
  const copiedDetails = !entry ? getCopiedEntryTemplate(activityType, prefill)?.details : undefined
  const hasCopiedSubtype = Boolean(copiedDetails?.sleep_type || copiedDetails?.meal_type)
  const subtypeManuallyEditedRef = useRef(hasCopiedSubtype)

  const patchDraft = (patch: Partial<EntryDraft>) => {
    if ('endedAt' in patch) {
      setEndedAtEdited(true)
    }
    if (
      patch.details &&
      (('sleep_type' in patch.details && patch.details.sleep_type !== draft.details.sleep_type) ||
        ('meal_type' in patch.details && patch.details.meal_type !== draft.details.meal_type))
    ) {
      subtypeManuallyEditedRef.current = true
    }
    setDraft((prev) => ({ ...prev, ...patch }))
  }

  const handleStartedAtChange = (val: string) => {
    setDraft((prev) =>
      applyStartedAtToEntryDraft(
        prev,
        val,
        activityType.code,
        subtypeManuallyEditedRef.current,
        nightSleepWindow,
      ),
    )
  }

  let effectiveEndedAt: string | null = null
  if (activityType.supports_timer !== false) {
    if (isActiveTimer && endedAtEdited) {
      effectiveEndedAt = draft.endedAt ? fromLocalDateTimeInputValue(draft.endedAt) : null
    } else {
      effectiveEndedAt = resolveEffectiveIso(draft.endedAt, initial.endedAt, initial.endedAtIso)
    }
  }

  const effectiveTimes = {
    startedAt: resolveEffectiveIso(draft.startedAt, initial.startedAt, entry?.started_at),
    endedAt: effectiveEndedAt,
  }

  return {
    draft,
    patchDraft,
    handleStartedAtChange,
    effectiveTimes,
  }
}
