import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useEntryDraft } from '../hooks/useEntryDraft'
import type { FieldPresetsController } from '../utils/presets'
import type { CustomFieldDefinition, EntryItem } from '../types/tracker'
import {
  serializeEntryDraftPayload,
  type NightSleepWindow,
} from '../utils/activityCatalog'
import { readErrorDetail } from '../utils/api'
import { ActivityIcon } from './ActivityIcon'
import { EntryFieldsSection } from './EntryFieldsSection'
import { BottomSheetDialog, NativeDialog } from './NativeDialog'

interface EntryDetailModalProps {
  trackerId: number
  entry: EntryItem
  canEdit: boolean
  supportsTimer: boolean
  fieldSchema?: CustomFieldDefinition[] | null
  fieldPresets?: FieldPresetsController
  nightSleepWindow?: NightSleepWindow
  onClose: () => void
  onUpdated: () => Promise<void>
  onSoftDeleted: (deletedEntry: EntryItem) => Promise<void>
}

export function EntryDetailModal({
  trackerId,
  entry,
  canEdit,
  supportsTimer,
  fieldSchema,
  fieldPresets,
  nightSleepWindow,
  onClose,
  onUpdated,
  onSoftDeleted,
}: EntryDetailModalProps) {
  const titleId = useId()
  const confirmTitleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)
  const activityType = {
    code: entry.activity_type_code,
    field_schema: fieldSchema ?? null,
    supports_timer: supportsTimer,
  }
  const { draft, patchDraft, handleStartedAtChange } = useEntryDraft({
    activityType,
    entry,
    nightSleepWindow,
  })
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch(`/api/trackers/${trackerId}/entries/${entry.id}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(serializeEntryDraftPayload(activityType, draft)),
      })
      if (!res.ok) {
        setError(await readErrorDetail(res, '기록 수정에 실패했습니다.'))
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
            draft={draft}
            nightSleepWindow={nightSleepWindow}
            readOnly={!canEdit}
            hadSavedEndedAt={Boolean(entry.ended_at)}
            presets={canEdit ? fieldPresets : undefined}
            onChange={patchDraft}
            onStartedAtChange={handleStartedAtChange}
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
