import { useState } from 'react'
import type { EntryCreatePayload, TimerStartPayload } from '../transport/trackerTransport'
import type { ActivityTypeItem, EntryPrefillHints } from '../types/tracker'
import type { NightSleepWindow } from '../utils/activityCatalog'
import type { FieldPresetsController } from '../utils/presets'
import type { WorkoutBenchmarkModalContext } from '../utils/workoutToday'
import { BenchmarkEntryFields } from './BenchmarkEntryFields'
import { EntryEditorSheet } from './EntryEditorSheet'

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
  const [benchmarkMetricValue, setBenchmarkMetricValue] = useState<string>(() => {
    const initial = benchmarkContext?.todayValue ?? benchmarkContext?.previousPr
    return initial !== null && initial !== undefined ? String(initial) : ''
  })

  return (
    <EntryEditorSheet
      title={`${activityType.name} 기록`}
      iconCode={activityType.code}
      activityType={activityType}
      supportsTimer={activityType.supports_timer}
      includeActivityTypeId
      defaultEndedAtToStartedAt={activityType.supports_timer}
      prefill={prefill}
      fieldPresets={fieldPresets}
      nightSleepWindow={nightSleepWindow}
      onClose={onClose}
      onUpdateCoreFieldOptions={onUpdateCoreFieldOptions}
      confirmRestrictedAction={
        confirmRestrictedAction
          ? (details) => confirmRestrictedAction(activityType.id, details)
          : undefined
      }
      buildDetails={
        benchmarkContext
          ? () => ({
              is_benchmark: true,
              metric_value: Number(benchmarkMetricValue),
              unit: benchmarkContext.unit,
            })
          : undefined
      }
      onSubmit={(payload) =>
        onCreateEntry({
          ...payload,
          activity_type_id: payload.activity_type_id ?? activityType.id,
        })
      }
      renderBody={
        benchmarkContext
          ? ({ draft, patchDraft, onStartedAtChange }) => (
              <BenchmarkEntryFields
                context={benchmarkContext}
                metricValue={benchmarkMetricValue}
                startedAt={draft.startedAt}
                memo={draft.memo}
                onMetricValueChange={setBenchmarkMetricValue}
                onStartedAtChange={onStartedAtChange}
                onMemoChange={(val) => patchDraft({ memo: val })}
              />
            )
          : undefined
      }
      renderFooter={({ submitting, close, runAction }) => (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={close}
            className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
          >
            취소
          </button>
          {!benchmarkContext && activityType.supports_timer && (
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                void runAction(
                  (payload) =>
                    onStartTimer({
                      activity_type_id: payload.activity_type_id ?? activityType.id,
                      started_at: new Date().toISOString(),
                      memo: payload.memo,
                      details: payload.details,
                    }),
                  { validateForm: true, confirmRestricted: true },
                )
              }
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
      )}
    />
  )
}
