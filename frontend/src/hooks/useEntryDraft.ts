import { useRef, useState } from 'react'
import {
  applyStartedAtToEntryDraft,
  hydrateEntryDraft,
  type EntryDraft,
  type HydrateEntryDraftOptions,
} from '../utils/activityCatalog'

/**
 * Manages `EntryDraft` state for entry/timer sheets and auto-syncs `sleep_type`
 * on `startedAt` changes until the user manually overrides `sleep_type`.
 */
export function useEntryDraft(options: HydrateEntryDraftOptions) {
  const { activityType, nightSleepWindow } = options
  const [draft, setDraft] = useState<EntryDraft>(() => hydrateEntryDraft(options))
  const sleepTypeManuallyEditedRef = useRef(false)

  const patchDraft = (patch: Partial<EntryDraft>) => {
    if (
      patch.details &&
      'sleep_type' in patch.details &&
      patch.details.sleep_type !== draft.details.sleep_type
    ) {
      sleepTypeManuallyEditedRef.current = true
    }
    setDraft((prev) => ({ ...prev, ...patch }))
  }

  const handleStartedAtChange = (val: string) => {
    setDraft((prev) =>
      applyStartedAtToEntryDraft(
        prev,
        val,
        activityType.code,
        sleepTypeManuallyEditedRef.current,
        nightSleepWindow,
      ),
    )
  }

  return { draft, patchDraft, handleStartedAtChange }
}
