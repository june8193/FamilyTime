import { useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import { useEntryDraft } from '../hooks/useEntryDraft'
import type { EntryUpdatePayload } from '../transport/trackerTransport'
import type { FieldPresetsController } from '../utils/presets'
import type { EntryItem } from '../types/tracker'
import {
  serializeEntryDraftPayload,
  type ActivityTypeDescriptor,
  type NightSleepWindow,
} from '../utils/activityCatalog'
import { formatLocalDateTime } from '../utils/babycare'
import { ActivityIcon } from './ActivityIcon'
import { EntryFieldsSection } from './EntryFieldsSection'
import { BottomSheetDialog, NativeDialog } from './NativeDialog'

interface EntryDetailModalProps {
  entry: EntryItem
  canEdit: boolean
  supportsTimer: boolean
  activityType?: ActivityTypeDescriptor | null
  fieldPresets?: FieldPresetsController
  nightSleepWindow?: NightSleepWindow
  onClose: () => void
  onSave: (entryId: number, payload: EntryUpdatePayload) => Promise<string | null>
  onDelete: (entry: EntryItem) => void
  onUpdateCoreFieldOptions?: (fieldKey: string, options: string[]) => Promise<string | null>
}

function isEntryModified(entry: EntryItem): boolean {
  const createdMs = new Date(entry.created_at).getTime()
  const updatedMs = new Date(entry.updated_at).getTime()
  const hasLaterUpdate =
    !Number.isNaN(createdMs) && !Number.isNaN(updatedMs)
      ? updatedMs > createdMs
      : entry.updated_at > entry.created_at
  const hasDifferentEditor =
    entry.updated_by != null && entry.updated_by !== entry.created_by
  return hasLaterUpdate || hasDifferentEditor
}

export function EntryDetailModal({
  entry,
  canEdit,
  supportsTimer,
  activityType: activityTypeProp,
  fieldPresets,
  nightSleepWindow,
  onClose,
  onSave,
  onDelete,
  onUpdateCoreFieldOptions,
}: EntryDetailModalProps) {
  const titleId = useId()
  const confirmTitleId = useId()
  const historyTitleId = useId()
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)
  const activityType: ActivityTypeDescriptor = activityTypeProp
    ? { ...activityTypeProp, supports_timer: supportsTimer }
    : {
        code: entry.activity_type_code,
        field_schema: null,
        supports_timer: supportsTimer,
      }
  const { draft, patchDraft, handleStartedAtChange, effectiveTimes } = useEntryDraft({
    activityType,
    entry,
    nightSleepWindow,
  })
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const modified = isEntryModified(entry)
  const createdByName = entry.created_by_name ?? '알 수 없음'
  const updatedByName = entry.updated_by_name ?? '알 수 없음'

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setSubmitting(true)
    try {
      const err = await onSave(
        entry.id,
        serializeEntryDraftPayload(activityType, draft, undefined, effectiveTimes),
      )
      if (err) {
        setError(err)
        return
      }
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  const handleConfirmDelete = () => {
    setConfirmDeleteOpen(false)
    onDelete(entry)
    onClose()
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

        <div
          data-testid="entry-top-summary"
          className="mt-3 flex flex-wrap gap-2 rounded-xl bg-[var(--ft-bg-subtle)] px-3 py-2 text-xs text-[var(--ft-text-secondary)]"
        >
          <span>작성: {createdByName}</span>
          <span>·</span>
          <span>수정: {updatedByName}</span>
        </div>

        <form ref={formRef} onSubmit={(e) => void handleSave(e)} className="mt-4 space-y-4">
          <EntryFieldsSection
            activityType={activityType}
            supportsTimer={supportsTimer}
            draft={draft}
            durationTimes={effectiveTimes}
            nightSleepWindow={nightSleepWindow}
            readOnly={!canEdit}
            hadSavedEndedAt={Boolean(entry.ended_at)}
            presets={canEdit ? fieldPresets : undefined}
            onUpdateCoreFieldOptions={canEdit ? onUpdateCoreFieldOptions : undefined}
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
                  className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-5 py-2 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
                >
                  저장
                </button>
              )}
            </div>
          </div>
        </form>

      <section
        aria-labelledby={historyTitleId}
        className="mt-4 border-t border-[var(--ft-border)] pt-3"
      >
        <h3
          id={historyTitleId}
          className="text-xs font-semibold text-[var(--ft-text-muted)]"
        >
          기록 이력
        </h3>
        <dl className="mt-2 space-y-1.5 text-xs text-[var(--ft-text-secondary)]">
          <div className="flex items-center justify-between gap-3">
            <dt className="shrink-0 font-medium text-[var(--ft-text-muted)]">작성</dt>
            <dd className="min-w-0 truncate text-right tabular-nums">
              {createdByName} · {formatLocalDateTime(entry.created_at)}
            </dd>
          </div>
          {modified && (
            <div className="flex items-center justify-between gap-3">
              <dt className="shrink-0 font-medium text-[var(--ft-text-muted)]">최종 수정</dt>
              <dd className="min-w-0 truncate text-right tabular-nums">
                {updatedByName} · {formatLocalDateTime(entry.updated_at)}
              </dd>
            </div>
          )}
        </dl>
      </section>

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
              onClick={handleConfirmDelete}
              className="rounded-xl bg-[var(--ft-danger-text)] px-3.5 py-2 text-xs font-bold text-[var(--ft-danger-fg)] hover:opacity-90 disabled:opacity-50"
            >
              삭제 확인
            </button>
          </div>
        </div>
      </NativeDialog>
    </BottomSheetDialog>
  )
}
