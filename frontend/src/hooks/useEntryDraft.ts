import { useRef, useState } from 'react'
import {
  applyStartedAtToEntryDraft,
  getCopiedEntryTemplate,
  hydrateEntryDraft,
  type EntryDraft,
  type HydrateEntryDraftOptions,
} from '../utils/activityCatalog'

/**
 * Manages `EntryDraft` state for entry/timer sheets and auto-syncs `sleep_type` / `meal_type`
 * on `startedAt` changes until the user manually overrides the subtype.
 */
export function useEntryDraft(options: HydrateEntryDraftOptions) {
  const { activityType, nightSleepWindow, prefill } = options
  const [draft, setDraft] = useState<EntryDraft>(() => hydrateEntryDraft(options))
  const copiedDetails = !options.entry ? getCopiedEntryTemplate(activityType, prefill)?.details : undefined
  const hasCopiedSubtype = Boolean(copiedDetails?.sleep_type || copiedDetails?.meal_type)
  const subtypeManuallyEditedRef = useRef(hasCopiedSubtype)

  const patchDraft = (patch: Partial<EntryDraft>) => {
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

  return { draft, patchDraft, handleStartedAtChange }
}
