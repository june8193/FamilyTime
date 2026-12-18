import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useFieldPresets } from '../hooks/useFieldPresets'
import type { CustomFieldDefinition, EntryItem } from '../types/tracker'
import { readErrorDetail } from '../utils/api'
import {
  saveEntryRequest,
  toCustomDetailsFormState,
  toLocalDateTimeInputValue,
  type EntryFormState,
} from '../utils/babycare'
import { ActivityIcon } from './ActivityIcon'
import { EntryFieldsSection } from './EntryFieldsSection'
import { BottomSheetDialog, NativeDialog } from './NativeDialog'

interface EntryDetailModalProps {
  trackerId: number
  entry: EntryItem
  canEdit: boolean
  supportsTimer: boolean
  fieldSchema?: CustomFieldDefinition[] | null
  onClose: () => void
  onUpdated: () => Promise<void>
  onSoftDeleted: (deletedEntry: EntryItem) => Promise<void>
}

function entryToFormState(
  entry: EntryItem,
  fieldSchema?: CustomFieldDefinition[] | null,
): EntryFormState {
  const d = entry.details
  return {
    startedAt: toLocalDateTimeInputValue(entry.started_at),
    endedAt: entry.ended_at ? toLocalDateTimeInputValue(entry.ended_at) : '',
    memo: entry.memo ?? '',
    sleepType: d.sleep_type === '밤잠' ? '밤잠' : '낮잠',
    sleepManuallySet: true,
    side: d.side === '우' ? '우' : '좌',
    amountMl: typeof d.amount_ml === 'number' ? String(d.amount_ml) : '',
    menu: typeof d.menu === 'string' ? d.menu : '',
    amountG: typeof d.amount_g === 'number' ? String(d.amount_g) : '',
    diaperType:
      d.diaper_type === '대변' || d.diaper_type === '혼합' ? d.diaper_type : '소변',
    medicineName: typeof d.medicine_name === 'string' ? d.medicine_name : '',
    dosage: typeof d.dosage === 'string' ? d.dosage : '',
    hospitalName: typeof d.hospital_name === 'string' ? d.hospital_name : '',
    diagnosis: typeof d.diagnosis === 'string' ? d.diagnosis : '',
    temperatureC: typeof d.temperature_c === 'number' ? String(d.temperature_c) : '',
    customDetails: toCustomDetailsFormState(d, fieldSchema),
  }
}

export function EntryDetailModal({
  trackerId,
  entry,
  canEdit,
  supportsTimer,
  fieldSchema,
  onClose,
  onUpdated,
  onSoftDeleted,
}: EntryDetailModalProps) {
  const titleId = useId()
  const confirmTitleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)
  const [form, setForm] = useState<EntryFormState>(() => entryToFormState(entry, fieldSchema))
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const fieldPresets = useFieldPresets(
    trackerId,
    entry.activity_type_id,
    canEdit,
  )

  const activityType = { code: entry.activity_type_code, field_schema: fieldSchema ?? null }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const errMsg = await saveEntryRequest({
        url: `/api/trackers/${trackerId}/entries/${entry.id}`,
        method: 'PATCH',
        activityType,
        form,
        fallbackError: '기록 수정에 실패했습니다.',
      })
      if (errMsg) {
        setError(errMsg)
        return
      }
      await onUpdated()
      onClose()
    } catch {
      setError('네트워크 오류가 발생했습니다.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = async () => {
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch(`/api/trackers/${trackerId}/entries/${entry.id}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (!res.ok) {
        setError(await readErrorDetail(res, '기록 삭제에 실패했습니다.'))
        setConfirmDeleteOpen(false)
        return
      }
      await onSoftDeleted(entry)
      onClose()
    } catch {
      setError('네트워크 오류가 발생했습니다.')
      setConfirmDeleteOpen(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <BottomSheetDialog open={true} onClose={onClose} labelledBy={titleId}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ft-border)] pb-3">
          <div className="flex min-w-0 items-center gap-2 text-[var(--ft-text-primary)]">
            <ActivityIcon code={entry.activity_type_code} className="h-5 w-5 shrink-0" />
            <h2 id={titleId} className="truncate text-base font-bold text-[var(--ft-text-primary)]">
              {entry.activity_type_name} 상세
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

        <div className="mt-3 flex flex-wrap gap-2 rounded-xl bg-[var(--ft-bg-subtle)] px-3 py-2 text-xs text-[var(--ft-text-secondary)]">
          <span>작성: {entry.created_by_name ?? '알 수 없음'}</span>
          <span>·</span>
          <span>수정: {entry.updated_by_name ?? '알 수 없음'}</span>
        </div>

        <form ref={formRef} onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
          <EntryFieldsSection
            activityType={activityType}
            supportsTimer={supportsTimer}
            form={form}
            readOnly={!canEdit}
            hadSavedEndedAt={Boolean(entry.ended_at)}
            presets={fieldPresets}
            onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
            onStartedAtChange={(val) => setForm((prev) => ({ ...prev, startedAt: val }))}
          />

          {error && (
            <p className="rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-danger-text)]">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {canEdit ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3.5 py-2 text-xs font-bold text-[var(--ft-danger-text)] hover:opacity-90"
              >
                삭제
              </button>
            ) : (
              <span />
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
              >
                닫기
              </button>
              {canEdit && (
                <button
                  type="submit"
                  disabled={submitting}
                  className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
                >
                  저장
                </button>
              )}
            </div>
          </div>
        </form>

      <NativeDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        labelledBy={confirmTitleId}
        lightDismiss
        className="w-full max-w-xs"
      >
        <div className="w-full rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-2xl">
          <h3 id={confirmTitleId} className="text-sm font-bold text-[var(--ft-text-primary)]">
            기록을 삭제할까요?
          </h3>
          <p className="mt-1.5 text-xs text-[var(--ft-text-secondary)]">
            삭제 후 5초 동안 실행 취소로 복구할 수 있습니다.
          </p>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              ref={(el) => {
                el?.setAttribute('autofocus', '')
              }}
              onClick={() => setConfirmDeleteOpen(false)}
              className="rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-3.5 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              취소
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleConfirmDelete()}
              className="rounded-xl bg-[var(--ft-danger-text)] px-3.5 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
            >
              삭제 확인
            </button>
          </div>
        </div>
      </NativeDialog>
    </BottomSheetDialog>
  )
}
