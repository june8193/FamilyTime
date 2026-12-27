import type { TimerStopPayload, TimerUpdatePayload } from '../transport/trackerTransport'
import type { EntryItem } from '../types/tracker'
import type { ActivityTypeDescriptor, NightSleepWindow } from '../utils/activityCatalog'
import type { FieldPresetsController } from '../utils/presets'
import { EntryEditorSheet } from './EntryEditorSheet'

interface ActiveTimerSheetProps {
  timer: EntryItem
  canEdit: boolean
  activityType?: ActivityTypeDescriptor | null
  fieldPresets?: FieldPresetsController
  nightSleepWindow?: NightSleepWindow
  onClose: () => void
  onSaveProgress: (timerId: number, payload: TimerUpdatePayload) => Promise<string | null>
  onStopWithCorrection: (timerId: number, payload: TimerStopPayload) => Promise<string | null>
  onCancelTimer: (timerId: number) => Promise<string | null>
}

export function ActiveTimerSheet({
  timer,
  canEdit,
  activityType: activityTypeProp,
  fieldPresets,
  nightSleepWindow,
  onClose,
  onSaveProgress,
  onStopWithCorrection,
  onCancelTimer,
}: ActiveTimerSheetProps) {
  const activityType: ActivityTypeDescriptor = activityTypeProp ?? {
    id: timer.activity_type_id,
    code: timer.activity_type_code,
    field_schema: null,
  }

  return (
    <EntryEditorSheet
      title={`${timer.activity_type_name} 타이머 보정`}
      iconCode={timer.activity_type_code}
      activityType={activityType}
      entry={timer}
      supportsTimer
      isActiveTimer
      readOnly={!canEdit}
      allowClearEndedAt={false}
      allowCoreFieldOptionUpdates={false}
      fieldPresets={fieldPresets}
      nightSleepWindow={nightSleepWindow}
      onClose={onClose}
      onSubmit={(payload) =>
        onStopWithCorrection(timer.id, {
          ...payload,
          ended_at: payload.ended_at ?? undefined,
        })
      }
      renderFooter={({ submitting, readOnly, runAction }) =>
        readOnly ? null : (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void runAction(() => onCancelTimer(timer.id))}
              className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--ft-danger-text)] hover:opacity-90 disabled:opacity-50"
            >
              타이머 취소
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  void runAction((payload) =>
                    onSaveProgress(timer.id, {
                      started_at: payload.started_at,
                      memo: payload.memo,
                      details: payload.details,
                    }),
                  )
                }
                className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
              >
                진행 정보 저장
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-4 py-2 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
              >
                보정 후 종료
              </button>
            </div>
          </div>
        )
      }
    />
  )
}
