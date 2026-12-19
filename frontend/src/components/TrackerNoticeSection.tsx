import { useEffect, useId, useState } from 'react'
import type { NoticeLevel, TrackerNoticeItem } from '../types/tracker'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

interface TrackerNoticeSectionProps {
  trackerId: number | null
  notices: readonly TrackerNoticeItem[]
  largeTextMode?: boolean
  onManageNotices?: () => void
}

interface NoticeSignature {
  updated_at: string
  level: NoticeLevel
  content: string
}

type StoredCollapsedSignatures = Record<string, NoticeSignature>

function getNoticeCollapseStorageKey(trackerId: number): string {
  return `familytime:notice-collapsed:${trackerId}`
}

function toNoticeSignature(notice: TrackerNoticeItem): NoticeSignature {
  return {
    updated_at: notice.updated_at,
    level: notice.level,
    content: notice.content,
  }
}

function isSameNoticeSignature(a: NoticeSignature | undefined, b: TrackerNoticeItem): boolean {
  return (
    a !== undefined &&
    a.updated_at === b.updated_at &&
    a.level === b.level &&
    a.content === b.content
  )
}

function buildSignatureMap(notices: readonly TrackerNoticeItem[]): StoredCollapsedSignatures {
  const map: StoredCollapsedSignatures = {}
  for (const notice of notices) {
    map[String(notice.id)] = toNoticeSignature(notice)
  }
  return map
}

function isValidNoticeSignature(value: unknown): value is NoticeSignature {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return (
    typeof record.updated_at === 'string' &&
    (record.level === 'normal' || record.level === 'warn') &&
    typeof record.content === 'string'
  )
}

function runStorageOp<T>(fn: () => T, fallback: T): T {
  try {
    return fn()
  } catch {
    return fallback
  }
}

function readStoredCollapsedSignatures(trackerId: number | null): StoredCollapsedSignatures | null {
  if (trackerId === null) return null
  return runStorageOp(() => {
    const raw = localStorage.getItem(getNoticeCollapseStorageKey(trackerId))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
    const entries = Object.entries(parsed as Record<string, unknown>)
    if (entries.length === 0 || !entries.every(([, val]) => isValidNoticeSignature(val))) {
      return null
    }
    return parsed as StoredCollapsedSignatures
  }, null)
}

function writeStoredCollapsedSignatures(
  trackerId: number | null,
  signatures: StoredCollapsedSignatures | null,
) {
  if (trackerId === null) return
  runStorageOp(() => {
    const key = getNoticeCollapseStorageKey(trackerId)
    if (signatures === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, JSON.stringify(signatures))
    }
  }, undefined)
}

function hasNewOrModifiedNotice(
  savedSignatures: StoredCollapsedSignatures,
  notices: readonly TrackerNoticeItem[],
): boolean {
  return notices.some((notice) => !isSameNoticeSignature(savedSignatures[String(notice.id)], notice))
}

function getFirstNoticeSummary(notices: readonly TrackerNoticeItem[]): string {
  if (notices.length === 0) return ''
  const firstLine = notices[0].content.split(/\r?\n/)[0]?.trim() ?? ''
  return firstLine || notices[0].content.trim()
}

export function NoticeLevelBadge({
  level,
  largeTextMode = false,
  surface = 'surface',
}: {
  level: NoticeLevel
  largeTextMode?: boolean
  surface?: 'surface' | 'subtle'
}) {
  const isWarn = level === 'warn'
  const normalBg = surface === 'subtle' ? 'bg-[var(--ft-bg-subtle)]' : 'bg-[var(--ft-bg-surface)]'
  return (
    <span
      className={`mt-0.5 shrink-0 rounded-full border px-2 py-0.5 font-bold ${
        largeTextMode ? 'text-xs' : 'text-[11px]'
      } ${
        isWarn
          ? 'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]'
          : `border-[var(--ft-border-strong)] ${normalBg} text-[var(--ft-text-secondary)]`
      }`}
    >
      {isWarn ? '주의' : '안내'}
    </span>
  )
}

export function TrackerNoticeSection({
  trackerId,
  notices,
  largeTextMode = false,
  onManageNotices,
}: TrackerNoticeSectionProps) {
  const listId = useId()
  const [, setStorageRevision] = useState(0)

  const storedSignatures =
    trackerId !== null && notices.length > 0 ? readStoredCollapsedSignatures(trackerId) : null
  const shouldAutoExpand =
    storedSignatures !== null && hasNewOrModifiedNotice(storedSignatures, notices)

  useEffect(() => {
    if (trackerId === null || !shouldAutoExpand) return
    writeStoredCollapsedSignatures(trackerId, null)
  }, [trackerId, shouldAutoExpand])

  if (notices.length === 0) {
    return null
  }

  const isCollapsed = storedSignatures !== null && !shouldAutoExpand
  const firstSummary = getFirstNoticeSummary(notices)
  const extraCount = notices.length - 1

  const handleToggleCollapse = () => {
    if (trackerId === null) return
    writeStoredCollapsedSignatures(trackerId, isCollapsed ? null : buildSignatureMap(notices))
    setStorageRevision((rev) => rev + 1)
  }

  return (
    <section
      data-testid="tracker-notice-section"
      aria-label="트래커 공지"
      className={`${EDGE_CARD_SECTION_CLASS} py-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleToggleCollapse}
          aria-expanded={!isCollapsed}
          aria-controls={listId}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left transition hover:opacity-80"
        >
          <span
            aria-hidden="true"
            className={`shrink-0 text-[var(--ft-text-muted)] transition-transform ${
              isCollapsed ? '-rotate-90' : 'rotate-0'
            }`}
          >
            ▾
          </span>
          <span
            className={`shrink-0 font-bold text-[var(--ft-text-secondary)] ${
              largeTextMode ? 'text-sm' : 'text-xs'
            }`}
          >
            공지 ({notices.length})
          </span>
          {isCollapsed && (
            <span
              className={`flex min-w-0 flex-1 items-center gap-1.5 text-[var(--ft-text-muted)] ${
                largeTextMode ? 'text-sm' : 'text-xs'
              }`}
            >
              <span className="truncate">{firstSummary}</span>
              {extraCount > 0 && <span className="shrink-0">외 {extraCount}건</span>}
            </span>
          )}
        </button>
        {onManageNotices && (
          <button
            type="button"
            onClick={onManageNotices}
            className={`shrink-0 rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 font-semibold text-[var(--ft-text-secondary)] transition hover:border-[var(--ft-border-strong)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] ${
              largeTextMode ? 'text-sm' : 'text-xs'
            }`}
          >
            관리
          </button>
        )}
      </div>

      {!isCollapsed && (
        <ul id={listId} className="mt-2.5 space-y-2">
          {notices.map((notice) => {
            const isWarn = notice.level === 'warn'
            return (
              <li
                key={notice.id}
                data-testid={`notice-item-${notice.id}`}
                className={`flex items-start gap-2 rounded-xl border px-3 py-2 ${
                  isWarn
                    ? 'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)]'
                    : 'border-[var(--ft-border)] bg-[var(--ft-bg-subtle)]'
                }`}
              >
                <NoticeLevelBadge level={notice.level} largeTextMode={largeTextMode} />
                <p
                  className={`min-w-0 flex-1 whitespace-pre-line break-words leading-relaxed ${
                    largeTextMode ? 'text-base' : 'text-sm'
                  } ${isWarn ? 'font-medium text-[var(--ft-warn-text)]' : 'text-[var(--ft-text-primary)]'}`}
                >
                  {notice.content}
                </p>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
