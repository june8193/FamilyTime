import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useEntryDraft } from '../hooks/useEntryDraft'
import type { TimerStopPayload, TimerUpdatePayload } from '../transport/trackerTransport'
import type { FieldPresetsController } from '../utils/presets'
import type { EntryItem } from '../types/tracker'
import {
  serializeEntryDraftDetails,
  serializeEntryDraftPayload,
  type ActivityTypeDescriptor,
  type NightSleepWindow,
} from '../utils/activityCatalog'
import { fromLocalDateTimeInputValue } from '../utils/babycare'
import { ActivityIcon } from './ActivityIcon'
import { EntryFieldsSection } from './EntryFieldsSection'
import { BottomSheetDialog } from './NativeDialog'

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
  const titleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)
  const activityType: ActivityTypeDescriptor = activityTypeProp ?? {
    code: timer.activity_type_code,
    field_schema: null,
  }
  const { draft, patchDraft, handleStartedAtChange, effectiveTimes } = useEntryDraft({
    activityType,
    entry: timer,
    isActiveTimer: true,
    nightSleepWindow,
  })
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const runTimerAction = async (action: () => Promise<string | null>) => {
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

  const handleStopWithCorrection = async (e: FormEvent) => {
    e.preventDefault()
    const payload = serializeEntryDraftPayload(activityType, draft, undefined, effectiveTimes)
    await runTimerAction(() =>
      onStopWithCorrection(timer.id, {
        ...payload,
        ended_at: payload.ended_at ?? undefined,
      }),
    )
  }

  const handleSaveStartOnly = async () => {
    await runTimerAction(() =>
      onSaveProgress(timer.id, {
        started_at: effectiveTimes.startedAt ?? fromLocalDateTimeInputValue(draft.startedAt),
        memo: draft.memo.trim() || null,
        details: serializeEntryDraftDetails(activityType, draft),
      }),
    )
  }

  const handleCancelTimer = async () => {
    await runTimerAction(() => onCancelTimer(timer.id))
  }

  return (
    <BottomSheetDialog open={true} onClose={onClose} labelledBy={titleId}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ft-border)] pb-3">
          <div className="flex min-w-0 items-center gap-2 text-[var(--ft-text-primary)]">
            <ActivityIcon code={timer.activity_type_code} className="h-5 w-5 shrink-0" />
            <h2 id={titleId} className="truncate text-base font-bold text-[var(--ft-text-primary)]">
              {timer.activity_type_name} 타이머 보정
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

        <form ref={formRef} onSubmit={(e) => void handleStopWithCorrection(e)} className="mt-4 space-y-4">
          <EntryFieldsSection
            activityType={activityType}
            supportsTimer
            draft={draft}
            durationTimes={effectiveTimes}
            nightSleepWindow={nightSleepWindow}
            readOnly={!canEdit}
            allowClearEndedAt={false}
            presets={canEdit ? fieldPresets : undefined}
            onChange={patchDraft}
            onStartedAtChange={handleStartedAtChange}
          />

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-danger-text)]"
            >
              {error}
            </p>
          )}

          {canEdit && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCancelTimer()}
                className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-bold text-[var(--ft-danger-text)] hover:opacity-90 disabled:opacity-50"
              >
                타이머 취소
              </button>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSaveStartOnly()}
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
          )}
        </form>
    </BottomSheetDialog>
  )
}
