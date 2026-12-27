import { useId, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import type { TrackerLiveStore } from '../stores/trackerLiveStore'
import type { NoticeLevel } from '../types/tracker'
import { NoticeLevelBadge } from './TrackerNoticeSection'
import { SortableList } from './SortableList'

const MAX_NOTICES_PER_TRACKER = 20
const MAX_NOTICE_CONTENT_LENGTH = 300

interface TrackerNoticesManagerProps {
  store: TrackerLiveStore
  onError?: (msg: string | null) => void
  showHeading?: boolean
}

function validateNoticeContent(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return '공지 내용을 입력해 주세요.'
  }
  if (trimmed.length > MAX_NOTICE_CONTENT_LENGTH) {
    return `공지 내용은 최대 ${MAX_NOTICE_CONTENT_LENGTH}자까지 입력할 수 있습니다.`
  }
  return null
}

interface NoticeContentFieldProps {
  id: string
  name: string
  label: string
  value: string
  placeholder?: string
  onChange: (value: string) => void
}

function NoticeContentField({
  id,
  name,
  label,
  value,
  placeholder,
  onChange,
}: NoticeContentFieldProps) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-semibold text-[var(--ft-text-secondary)]">
          {label}
        </label>
        <span className="ft-text-xs tabular-nums text-[var(--ft-text-muted)]">
          {value.trim().length} / {MAX_NOTICE_CONTENT_LENGTH}
        </span>
      </div>
      <textarea
        id={id}
        name={name}
        rows={3}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
      />
    </div>
  )
}

interface NoticeLevelRadioGroupProps {
  name: string
  value: NoticeLevel
  onChange: (level: NoticeLevel) => void
}

function NoticeLevelRadioGroup({ name, value, onChange }: NoticeLevelRadioGroupProps) {
  return (
    <fieldset className="flex flex-wrap items-center gap-3">
      <legend className="sr-only">강조 구분</legend>
      <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[var(--ft-text-secondary)]">
        <input
          type="radio"
          name={name}
          value="normal"
          checked={value === 'normal'}
          onChange={() => onChange('normal')}
          className="accent-[var(--ft-accent)]"
        />
        <span>안내</span>
      </label>
      <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[var(--ft-warn-text)]">
        <input
          type="radio"
          name={name}
          value="warn"
          checked={value === 'warn'}
          onChange={() => onChange('warn')}
          className="accent-[var(--ft-accent)]"
        />
        <span>주의</span>
      </label>
    </fieldset>
  )
}

export function TrackerNoticesManager({
  store,
  onError,
  showHeading = true,
}: TrackerNoticesManagerProps) {
  const idPrefix = useId()
  const addFormRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(addFormRef)

  const { notices, loadingTrackerData: loading } = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
  )
  const [newContent, setNewContent] = useState('')
  const [newLevel, setNewLevel] = useState<NoticeLevel>('normal')
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editContent, setEditContent] = useState('')
  const [editLevel, setEditLevel] = useState<NoticeLevel>('normal')
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const atLimit = notices.length >= MAX_NOTICES_PER_TRACKER

  const reportError = (msg: string | null) => {
    setLocalError(msg)
    onError?.(msg)
  }

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault()
    if (atLimit) {
      reportError(`최대 ${MAX_NOTICES_PER_TRACKER}건까지 등록할 수 있습니다.`)
      return
    }
    const validationError = validateNoticeContent(newContent)
    if (validationError) {
      reportError(validationError)
      return
    }

    reportError(null)
    setBusy(true)
    try {
      const err = await store.createNotice({
        content: newContent.trim(),
        level: newLevel,
      })
      if (err) {
        reportError(err)
        return
      }
      setNewContent('')
      setNewLevel('normal')
    } finally {
      setBusy(false)
    }
  }

  const handleStartEdit = (notice: (typeof notices)[number]) => {
    reportError(null)
    setEditingId(notice.id)
    setEditContent(notice.content)
    setEditLevel(notice.level)
  }

  const handleCancelEdit = () => {
    setEditingId(null)
    setEditContent('')
    setEditLevel('normal')
    reportError(null)
  }

  const handleSaveEdit = async (e: FormEvent, noticeId: number) => {
    e.preventDefault()
    const validationError = validateNoticeContent(editContent)
    if (validationError) {
      reportError(validationError)
      return
    }

    reportError(null)
    setBusy(true)
    try {
      const err = await store.updateNotice(noticeId, {
        content: editContent.trim(),
        level: editLevel,
      })
      if (err) {
        reportError(err)
        return
      }
      setEditingId(null)
    } finally {
      setBusy(false)
    }
  }

  const handleReorder = async (nextNotices: (typeof notices)[number][]) => {
    reportError(null)
    setBusy(true)
    try {
      const err = await store.reorderNotices(nextNotices)
      if (err) {
        reportError(err)
      }
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (noticeId: number) => {
    reportError(null)
    setBusy(true)
    try {
      const err = await store.deleteNotice(noticeId)
      if (err) {
        reportError(err)
        return
      }
      if (editingId === noticeId) {
        setEditingId(null)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-4">
      {showHeading && (
        <div className="flex items-center justify-between gap-2">
          <h3 className="min-w-0 text-sm font-semibold text-[var(--ft-text-primary)]">트래커 공지 관리</h3>
          <span className="shrink-0 whitespace-nowrap text-xs tabular-nums text-[var(--ft-text-muted)]">
            {notices.length} / {MAX_NOTICES_PER_TRACKER}건
          </span>
        </div>
      )}

      {localError && (
        <p
          role="alert"
          className="rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]"
        >
          {localError}
        </p>
      )}

      <form
        ref={addFormRef}
        noValidate
        onSubmit={(e) => void handleAdd(e)}
        className="space-y-3 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3"
      >
        <NoticeContentField
          id={`${idPrefix}-new-content`}
          name="content"
          label="공지 내용"
          value={newContent}
          placeholder="가족이 함께 기억할 돌봄 수칙이나 주의사항을 입력하세요 (줄바꿈 지원)"
          onChange={(value) => {
            setNewContent(value)
            if (localError) reportError(null)
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <NoticeLevelRadioGroup
            name={`${idPrefix}-new-level`}
            value={newLevel}
            onChange={setNewLevel}
          />

          <button
            type="submit"
            disabled={busy || atLimit}
            className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--ft-accent-fg)] transition hover:opacity-90 disabled:opacity-50"
          >
            공지 추가
          </button>
        </div>

        {atLimit && (
          <p className="text-xs font-medium text-[var(--ft-warn-text)]">
            최대 {MAX_NOTICES_PER_TRACKER}건까지 등록할 수 있습니다. 기존 공지를 수정하거나 삭제해 주세요.
          </p>
        )}
      </form>

      {loading ? (
        <p className="text-xs text-[var(--ft-text-muted)]">공지를 불러오는 중...</p>
      ) : notices.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--ft-border)] px-4 py-5 text-center text-xs text-[var(--ft-text-muted)]">
          등록된 공지가 없습니다. 위 입력란에서 첫 공지를 추가해 보세요.
        </p>
      ) : (
        <SortableList
          items={notices}
          getItemKey={(notice) => notice.id}
          getItemLabel={(notice) => notice.content.replace(/\s+/g, ' ').trim()}
          onReorder={(nextNotices) => void handleReorder(nextNotices)}
          disabled={busy || editingId !== null}
          aria-label="트래커 공지 목록"
          listClassName="space-y-2"
          itemClassName="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-3"
          getItemProps={(notice) => ({ 'data-testid': `manage-notice-row-${notice.id}` })}
          renderItem={(notice) => {
            const isEditing = editingId === notice.id
            return isEditing ? (
              <form onSubmit={(e) => void handleSaveEdit(e, notice.id)} className="space-y-2.5">
                <NoticeContentField
                  id={`${idPrefix}-edit-content-${notice.id}`}
                  name="editContent"
                  label="공지 내용 수정"
                  value={editContent}
                  onChange={(value) => {
                    setEditContent(value)
                    if (localError) reportError(null)
                  }}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <NoticeLevelRadioGroup
                    name={`${idPrefix}-edit-level-${notice.id}`}
                    value={editLevel}
                    onChange={setEditLevel}
                  />
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={busy}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
                    >
                      취소
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-2.5 py-1 text-xs font-semibold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
                    >
                      저장
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="space-y-2">
                <div className="flex items-start gap-2">
                  <NoticeLevelBadge level={notice.level} surface="subtle" />
                  <p className="min-w-0 flex-1 whitespace-pre-line break-words text-sm text-[var(--ft-text-primary)]">
                    {notice.content}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleStartEdit(notice)}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(notice.id)}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2.5 py-1 text-xs font-medium text-[var(--ft-danger-text)] hover:opacity-90 disabled:opacity-50"
                  >
                    삭제
                  </button>
                </div>
              </div>
            )
          }}
        />
      )}
    </section>
  )
}
