import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useFieldPresets } from '../hooks/useFieldPresets'
import type { ActivityTypeItem, EntryPrefillHints } from '../types/tracker'
import {
  buildEntryDetailsPayload,
  executeTimerMutation,
  fromLocalDateTimeInputValue,
  getOppositeBreastfeedingSide,
  saveEntryRequest,
  suggestSleepType,
  toLocalDateTimeInputValue,
  type EntryFormState,
} from '../utils/babycare'
import { ActivityIcon } from './ActivityIcon'
import { EntryFieldsSection } from './EntryFieldsSection'
import { BottomSheetDialog } from './NativeDialog'

interface EntryFormSheetProps {
  trackerId: number
  activityType: ActivityTypeItem
  prefill: EntryPrefillHints
  onClose: () => void
  onSaved: () => Promise<void>
  onConflict?: (message: string) => void
}

export function EntryFormSheet({
  trackerId,
  activityType,
  prefill,
  onClose,
  onSaved,
  onConflict,
}: EntryFormSheetProps) {
  const titleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)
  const [form, setForm] = useState<EntryFormState>(() => {
    const now = new Date()
    return {
      startedAt: toLocalDateTimeInputValue(now),
      endedAt: '',
      memo: '',
      sleepType: suggestSleepType(now),
      sleepManuallySet: false,
      side: getOppositeBreastfeedingSide(prefill.breastfeeding_last_side),
      amountMl: prefill.formula_last_amount_ml ? String(prefill.formula_last_amount_ml) : '160',
      menu: '',
      amountG: '',
      diaperType: '소변',
      medicineName: '',
      dosage: '',
      hospitalName: '',
      diagnosis: '',
      temperatureC: '',
      customDetails: {},
    }
  })

  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const fieldPresets = useFieldPresets(
    trackerId,
    activityType.id,
    true,
  )

  const patchForm = (patch: Partial<EntryFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }))
  }

  const handleStartedAtChange = (nextVal: string) => {
    setForm((prev) => {
      let nextSleepType = prev.sleepType
      if (activityType.code === 'sleep' && !prev.sleepManuallySet && nextVal) {
        const parsed = new Date(nextVal)
        if (!Number.isNaN(parsed.getTime())) {
          nextSleepType = suggestSleepType(parsed)
        }
      }
      return { ...prev, startedAt: nextVal, sleepType: nextSleepType }
    })
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const errMsg = await saveEntryRequest({
        url: `/api/trackers/${trackerId}/entries`,
        method: 'POST',
        activityTypeId: activityType.id,
        activityType,
        form,
        fallbackError: '기록 저장에 실패했습니다.',
      })
      if (errMsg) {
        setError(errMsg)
        return
      }
      await onSaved()
      onClose()
    } catch {
      setError('네트워크 오류가 발생했습니다.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleStartTimer = async () => {
    await executeTimerMutation({
      url: `/api/trackers/${trackerId}/timers/start`,
      method: 'POST',
      body: {
        activity_type_id: activityType.id,
        started_at: form.startedAt ? fromLocalDateTimeInputValue(form.startedAt) : undefined,
        memo: form.memo.trim() || null,
        details: buildEntryDetailsPayload(activityType, form),
      },
      fallbackError: '타이머 시작에 실패했습니다.',
      conflictStatuses: [409],
      onUpdated: onSaved,
      onConflict,
      onClose,
      setError,
      setSubmitting,
    })
  }

  return (
    <BottomSheetDialog open={true} onClose={onClose} labelledBy={titleId}>
      <div className="flex items-center justify-between border-b border-[var(--ft-border)] pb-3">
          <div className="flex items-center gap-2 text-[var(--ft-text-primary)]">
            <ActivityIcon code={activityType.code} className="h-5 w-5" />
            <h2 id={titleId} className="text-base font-bold text-[var(--ft-text-primary)]">
              {activityType.name} 기록
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
          >
            닫기
          </button>
        </div>

        <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-4">
          <EntryFieldsSection
            activityType={activityType}
            supportsTimer={activityType.supports_timer}
            form={form}
            prefill={prefill}
            presets={fieldPresets}
            onChange={patchForm}
            onStartedAtChange={handleStartedAtChange}
          />

          {error && (
            <p className="rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-danger-text)]">
              {error}
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-4 py-2.5 text-sm font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              취소
            </button>
            {activityType.supports_timer && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleStartTimer()}
                className="rounded-xl bg-[var(--ft-timer-btn)] px-4 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                타이머 시작
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[var(--ft-accent)] px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 disabled:opacity-50"
            >
              저장
            </button>
          </div>
        </form>
    </BottomSheetDialog>
  )
}
