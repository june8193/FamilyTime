import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useEntryDraft } from '../hooks/useEntryDraft'
import type { EntryCreatePayload, TimerStartPayload } from '../transport/trackerTransport'
import type { ActivityTypeItem, EntryPrefillHints } from '../types/tracker'
import {
  serializeEntryDraftDetails,
  type NightSleepWindow,
} from '../utils/activityCatalog'
import { fromLocalDateTimeInputValue } from '../utils/babycare'
import type { FieldPresetsController } from '../utils/presets'
import type { WorkoutBenchmarkModalContext } from '../utils/workoutToday'
import { ActivityIcon } from './ActivityIcon'
import { BenchmarkEntryFields } from './BenchmarkEntryFields'
import { EntryFieldsSection } from './EntryFieldsSection'
import { BottomSheetDialog } from './NativeDialog'

interface QuickEntryModalProps {
  activityType: ActivityTypeItem
  prefill?: EntryPrefillHints
  fieldPresets?: FieldPresetsController
  nightSleepWindow?: NightSleepWindow
  benchmarkContext?: WorkoutBenchmarkModalContext | null
  onClose: () => void
  onCreateEntry: (payload: EntryCreatePayload) => Promise<string | null>
  onStartTimer: (payload: TimerStartPayload) => Promise<string | null>
  onUpdateCoreFieldOptions?: (fieldKey: string, options: string[]) => Promise<string | null>
  confirmRestrictedAction?: (
    activityTypeId: number,
    details: Record<string, unknown> | null,
  ) => Promise<boolean>
}

export function QuickEntryModal({
  activityType,
  prefill,
  fieldPresets,
  nightSleepWindow,
  benchmarkContext = null,
  onClose,
  onCreateEntry,
  onStartTimer,
  onUpdateCoreFieldOptions,
  confirmRestrictedAction,
}: QuickEntryModalProps) {
  const titleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)
  const { draft, patchDraft, handleStartedAtChange } = useEntryDraft({
    activityType,
    prefill,
    nightSleepWindow,
  })
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [benchmarkMetricValue, setBenchmarkMetricValue] = useState<string>(() => {
    const initial = benchmarkContext?.todayValue ?? benchmarkContext?.previousPr
    return initial !== null && initial !== undefined ? String(initial) : ''
  })

  const submitModalAction = async (action: () => Promise<string | null>) => {
    setError(null)
    setSubmitting(true)
    try {
      const err = await action()
      if (err) {
        setError(err)
        return
      }
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  const buildCommonFields = () => {
    const details = benchmarkContext
      ? {
          is_benchmark: true,
          metric_value: Number(benchmarkMetricValue),
          unit: benchmarkContext.unit,
        }
      : serializeEntryDraftDetails(activityType, draft)
    return {
      activity_type_id: activityType.id,
      started_at: fromLocalDateTimeInputValue(draft.startedAt),
      memo: draft.memo.trim() || null,
      details,
    }
  }

  const confirmAndBuildCommonFields = async () => {
    const common = buildCommonFields()
    if (confirmRestrictedAction) {
      const confirmed = await confirmRestrictedAction(common.activity_type_id, common.details)
      if (!confirmed) return null
    }
    return common
  }

  const handleCreateEntry = async (e: FormEvent) => {
    e.preventDefault()
    const common = await confirmAndBuildCommonFields()
    if (!common) return
    const endedAt = activityType.supports_timer
      ? fromLocalDateTimeInputValue(draft.endedAt || draft.startedAt)
      : null
    await submitModalAction(() =>
      onCreateEntry({
        ...common,
        ended_at: endedAt,
      }),
    )
  }

  const handleStartTimer = async () => {
    if (formRef.current && !formRef.current.reportValidity()) {
      return
    }
    const common = await confirmAndBuildCommonFields()
    if (!common) return
    await submitModalAction(() =>
      onStartTimer({
        ...common,
        started_at: new Date().toISOString(),
      }),
    )
  }

  return (
    <BottomSheetDialog open={true} onClose={onClose} labelledBy={titleId}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ft-border)] pb-3">
        <div className="flex min-w-0 items-center gap-2 text-[var(--ft-text-primary)]">
          <ActivityIcon code={activityType.code} className="h-5 w-5 shrink-0" />
          <h2 id={titleId} className="truncate text-base font-bold text-[var(--ft-text-primary)]">
            {activityType.name} 기록
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
        >
          닫기
        </button>
      </div>

      <form ref={formRef} onSubmit={(e) => void handleCreateEntry(e)} className="mt-4 space-y-4">
        {benchmarkContext ? (
          <BenchmarkEntryFields
            context={benchmarkContext}
            metricValue={benchmarkMetricValue}
            startedAt={draft.startedAt}
            memo={draft.memo}
            onMetricValueChange={setBenchmarkMetricValue}
            onStartedAtChange={handleStartedAtChange}
            onMemoChange={(val) => patchDraft({ memo: val })}
          />
        ) : (
          <EntryFieldsSection
            activityType={activityType}
            supportsTimer={activityType.supports_timer}
            draft={draft}
            prefill={prefill}
            nightSleepWindow={nightSleepWindow}
            presets={fieldPresets}
            onUpdateCoreFieldOptions={onUpdateCoreFieldOptions}
            onChange={patchDraft}
            onStartedAtChange={handleStartedAtChange}
          />
        )}

        {error && (
          <p
            role="alert"
            className="rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-danger-text)]"
          >
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
          >
            취소
          </button>
          {!benchmarkContext && activityType.supports_timer && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleStartTimer()}
              className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] px-4 py-2 text-xs font-bold text-[var(--ft-timer-text)] hover:opacity-90 disabled:opacity-50"
            >
              타이머 시작
            </button>
          )}
          <button
            type="submit"
            disabled={submitting}
            className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-5 py-2 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
          >
            기록 저장
          </button>
        </div>
      </form>
    </BottomSheetDialog>
  )
}
