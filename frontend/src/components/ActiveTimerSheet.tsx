import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useFieldPresets } from '../hooks/useFieldPresets'
import type { CustomFieldDefinition, EntryItem } from '../types/tracker'
import {
  buildEntryDetailsPayload,
  executeTimerMutation,
  fromLocalDateTimeInputValue,
  suggestSleepType,
  toCustomDetailsFormState,
  toLocalDateTimeInputValue,
  type EntryFormState,
} from '../utils/babycare'
import { ActivityIcon } from './ActivityIcon'
import { EntryFieldsSection } from './EntryFieldsSection'
import { BottomSheetDialog } from './NativeDialog'

interface ActiveTimerSheetProps {
  trackerId: number
  timer: EntryItem
  canEdit: boolean
  fieldSchema?: CustomFieldDefinition[] | null
  onClose: () => void
  onUpdated: () => Promise<void>
  onConflict: (message: string) => void
}

function buildTimerFormState(
  timer: EntryItem,
  fieldSchema?: CustomFieldDefinition[] | null,
): EntryFormState {
  const d = timer.details
  const startedDate = new Date(timer.started_at)
  return {
    startedAt: toLocalDateTimeInputValue(startedDate),
    endedAt: toLocalDateTimeInputValue(new Date()),
    memo: timer.memo ?? '',
    sleepType:
      d.sleep_type === '낮잠' || d.sleep_type === '밤잠'
        ? d.sleep_type
        : suggestSleepType(startedDate),
    sleepManuallySet: true,
    side: d.side === '우' ? '우' : '좌',
    amountMl: '160',
    menu: '',
    amountG: '',
    diaperType: '소변',
    medicineName: '',
    dosage: '',
    hospitalName: '',
    diagnosis: '',
    temperatureC: '',
    customDetails: toCustomDetailsFormState(d, fieldSchema),
  }
}

export function ActiveTimerSheet({
  trackerId,
  timer,
  canEdit,
  fieldSchema,
  onClose,
  onUpdated,
  onConflict,
}: ActiveTimerSheetProps) {
  const titleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)
  const [form, setForm] = useState<EntryFormState>(() => buildTimerFormState(timer, fieldSchema))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const fieldPresets = useFieldPresets(
    trackerId,
    timer.activity_type_id,
    canEdit,
  )

  const patchForm = (patch: Partial<EntryFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  const runTimerAction = async (
    url: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body: Record<string, unknown> | undefined,
    fallbackError: string,
  ) => {
    await executeTimerMutation({
      url,
      method,
      body,
      fallbackError,
      conflictStatuses: [404, 409],
      onUpdated,
      onConflict,
      onClose,
      setError,
      setSubmitting,
    })
  }

  const activityType = { code: timer.activity_type_code, field_schema: fieldSchema ?? null }

  const handleStopWithCorrection = async (e: FormEvent) => {
    e.preventDefault()
    await runTimerAction(
      `/api/trackers/${trackerId}/timers/${timer.id}/stop`,
      'POST',
      {
        started_at: fromLocalDateTimeInputValue(form.startedAt),
        ended_at: fromLocalDateTimeInputValue(form.endedAt),
        memo: form.memo.trim() || null,
        details: buildEntryDetailsPayload(activityType, form),
      },
      '타이머 종료에 실패했습니다.',
    )
  }

  const handleSaveStartOnly = async () => {
    await runTimerAction(
      `/api/trackers/${trackerId}/timers/${timer.id}`,
      'PATCH',
      {
        started_at: fromLocalDateTimeInputValue(form.startedAt),
        memo: form.memo.trim() || null,
        details: buildEntryDetailsPayload(activityType, form),
      },
      '타이머 수정에 실패했습니다.',
    )
  }

  const handleCancelTimer = async () => {
    await runTimerAction(
      `/api/trackers/${trackerId}/timers/${timer.id}`,
      'DELETE',
      undefined,
      '타이머 취소에 실패했습니다.',
    )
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
            form={form}
            readOnly={!canEdit}
            allowClearEndedAt={false}
            presets={fieldPresets}
            onChange={patchForm}
            onStartedAtChange={(val) => patchForm({ startedAt: val })}
          />

          {error && (
            <p className="rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-danger-text)]">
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
                  className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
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
