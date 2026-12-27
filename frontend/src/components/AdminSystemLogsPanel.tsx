import { useCallback, useEffect, useId, useState, type FormEvent } from 'react'
import type { LogEvent, LogLevel, LogQueryResponse, LogSource } from '../types/logs'
import { readErrorDetail } from '../utils/api'
import { AdminLogStorageSettings } from './AdminLogStorageSettings'
import {
  getChoiceChipClass,
  GHOST_BTN_CLASS,
  MUTED_BADGE_TONE_CLASS,
  PRIMARY_COMPACT_BTN_CLASS,
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
  TONAL_BTN_CLASS,
} from './layoutStyles'

export interface AdminSystemLogsPanelProps {
  onLogsAcknowledged?: () => void
}

const LEVEL_BADGE_CLASS: Record<LogLevel, string> = {
  ERROR: STATUS_BADGE_TONE_CLASSES.danger,
  WARNING: STATUS_BADGE_TONE_CLASSES.warn,
  INFO: MUTED_BADGE_TONE_CLASS,
}

export function AdminSystemLogsPanel({ onLogsAcknowledged }: AdminSystemLogsPanelProps) {
  const idPrefix = useId()
  const [items, setItems] = useState<LogEvent[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [acknowledging, setAcknowledging] = useState(false)
  const [levelFilter, setLevelFilter] = useState<'' | LogLevel>('')
  const [sourceFilter, setSourceFilter] = useState<'' | LogSource>('')
  const [dateFilter, setDateFilter] = useState('')
  const [keywordInput, setKeywordInput] = useState('')
  const [appliedKeyword, setAppliedKeyword] = useState('')
  const [requestIdFilter, setRequestIdFilter] = useState<string | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const [searchOpen, setSearchOpen] = useState(false)
  const [storageOpen, setStorageOpen] = useState(false)

  const handleFallbackDetected = useCallback(() => {
    setStorageOpen(true)
  }, [])

  const buildLogsUrl = useCallback(() => {
    const params = new URLSearchParams()
    if (levelFilter) params.set('level', levelFilter)
    if (sourceFilter) params.set('source', sourceFilter)
    if (dateFilter) params.set('date', dateFilter)
    if (requestIdFilter) params.set('request_id', requestIdFilter)
    if (appliedKeyword) params.set('q', appliedKeyword)
    const qs = params.toString()
    return qs ? `/api/admin/logs?${qs}` : '/api/admin/logs'
  }, [levelFilter, sourceFilter, dateFilter, requestIdFilter, appliedKeyword])

  useEffect(() => {
    let cancelled = false
    const url = buildLogsUrl()

    async function loadLogs() {
      try {
        const res = await fetch(url, { credentials: 'include' })
        if (cancelled) return
        if (!res.ok) {
          setError(await readErrorDetail(res, '시스템 로그를 불러오지 못했습니다.'))
          return
        }
        const data = (await res.json()) as LogQueryResponse
        if (!cancelled) {
          setItems(data.items)
          setTotal(data.total)
          setError(null)
        }
      } catch {
        if (!cancelled) {
          setError('시스템 로그를 불러오지 못했습니다.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadLogs()
    return () => {
      cancelled = true
    }
  }, [buildLogsUrl, refreshTick])

  const triggerReload = () => {
    setLoading(true)
    setError(null)
    setRefreshTick((prev) => prev + 1)
  }

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault()
    const nextKeyword = keywordInput.trim()
    setLoading(true)
    setError(null)
    if (nextKeyword === appliedKeyword) {
      setRefreshTick((prev) => prev + 1)
    } else {
      setAppliedKeyword(nextKeyword)
    }
  }

  const handleAcknowledgeAll = async () => {
    setAcknowledging(true)
    setError(null)
    try {
      const res = await fetch('/api/admin/logs/ack', {
        method: 'POST',
        credentials: 'include',
      })
      if (!res.ok) {
        setError(await readErrorDetail(res, '오류 확인 처리에 실패했습니다.'))
        return
      }
      onLogsAcknowledged?.()
    } catch {
      setError('오류 확인 처리에 실패했습니다.')
    } finally {
      setAcknowledging(false)
    }
  }

  const getFilterControlClass = (active: boolean) =>
    `h-[30px] shrink-0 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors ${
      active
        ? 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
        : 'bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)]'
    }`

  return (
    <div className="space-y-3">
      <div
        data-testid="logs-filter-chip-bar"
        className="ft-subtab-scroller flex flex-nowrap items-center gap-1.5 overflow-x-auto py-0.5"
      >
        <div className="shrink-0">
          <label htmlFor={`${idPrefix}-level`} className="sr-only">
            로그 레벨
          </label>
          <select
            id={`${idPrefix}-level`}
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as '' | LogLevel)}
            className={getFilterControlClass(Boolean(levelFilter))}
          >
            <option value="">전체 레벨</option>
            <option value="ERROR">ERROR</option>
            <option value="WARNING">WARNING</option>
            <option value="INFO">INFO</option>
          </select>
        </div>

        <div className="shrink-0">
          <label htmlFor={`${idPrefix}-source`} className="sr-only">
            소스
          </label>
          <select
            id={`${idPrefix}-source`}
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as '' | LogSource)}
            className={getFilterControlClass(Boolean(sourceFilter))}
          >
            <option value="">전체 소스</option>
            <option value="backend">backend</option>
            <option value="frontend">frontend</option>
            <option value="ops">ops</option>
          </select>
        </div>

        <div className="shrink-0">
          <label htmlFor={`${idPrefix}-date`} className="sr-only">
            날짜
          </label>
          <input
            id={`${idPrefix}-date`}
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className={getFilterControlClass(Boolean(dateFilter))}
          />
        </div>

        <button
          type="button"
          aria-expanded={searchOpen}
          aria-controls={`${idPrefix}-search-panel`}
          aria-label={searchOpen ? '검색 필터 닫기' : '검색 필터 열기'}
          onClick={() => setSearchOpen((prev) => !prev)}
          className={getChoiceChipClass(searchOpen || Boolean(appliedKeyword))}
        >
          {appliedKeyword ? `검색: ${appliedKeyword}` : '검색'}
        </button>

        <button
          type="button"
          aria-expanded={storageOpen}
          aria-controls={`${idPrefix}-storage-panel`}
          onClick={() => setStorageOpen((prev) => !prev)}
          className={getChoiceChipClass(storageOpen)}
        >
          보관 설정
        </button>
      </div>

      {searchOpen && (
        <form
          id={`${idPrefix}-search-panel`}
          onSubmit={handleSearchSubmit}
          className="flex items-center gap-2 rounded-xl bg-[var(--ft-bg-subtle)] p-2.5"
        >
          <label htmlFor={`${idPrefix}-keyword`} className="sr-only">
            키워드 검색
          </label>
          <input
            id={`${idPrefix}-keyword`}
            type="search"
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            placeholder="메시지·경로·오류 유형"
            className="min-w-0 flex-1 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)]"
          />
          <button
            type="submit"
            className={PRIMARY_COMPACT_BTN_CLASS}
          >
            검색
          </button>
        </form>
      )}

      <AdminLogStorageSettings
        id={`${idPrefix}-storage-panel`}
        isOpen={storageOpen}
        onFallbackDetected={handleFallbackDetected}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-[var(--ft-text-muted)]">
          총 {total}건의 로그 이벤트
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={triggerReload}
            disabled={loading}
            className={TONAL_BTN_CLASS}
          >
            새로고침
          </button>
          <button
            type="button"
            onClick={() => void handleAcknowledgeAll()}
            disabled={acknowledging}
            className={TONAL_BTN_CLASS}
          >
            모두 확인
          </button>
        </div>
      </div>

      {requestIdFilter && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--ft-accent-soft)] px-3 py-2 text-xs text-[var(--ft-accent-text)]">
          <span className="min-w-0">
            연관 추적 중: <code className="break-all font-mono font-semibold">{requestIdFilter}</code>
          </span>
          <button
            type="button"
            onClick={() => setRequestIdFilter(null)}
            className={GHOST_BTN_CLASS}
          >
            연관 필터 해제
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <p className="py-6 text-center text-xs text-[var(--ft-text-muted)]">로그를 불러오는 중...</p>
      ) : items.length === 0 ? (
        <p className="rounded-xl bg-[var(--ft-bg-subtle)] py-6 text-center text-xs text-[var(--ft-text-muted)]">
          조건에 맞는 시스템 로그가 없습니다.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item, idx) => (
            <LogEventCard
              key={`${item.ts}-${item.error_id ?? item.request_id ?? idx}`}
              item={item}
              onSelectRequestId={setRequestIdFilter}
            />
          ))}
        </ul>
      )}
    </div>
  )
}

interface LogEventCardProps {
  item: LogEvent
  onSelectRequestId: (requestId: string) => void
}

function LogEventCard({ item, onSelectRequestId }: LogEventCardProps) {
  const detailId = useId()
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)

  const handleCopyRaw = async () => {
    if (!navigator.clipboard?.writeText) {
      setCopied(false)
      return
    }
    const raw = JSON.stringify(item, null, 2)
    try {
      await navigator.clipboard.writeText(raw)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <li className="rounded-xl bg-[var(--ft-bg-subtle)] p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`${STATUS_BADGE_BASE_CLASS} ${LEVEL_BADGE_CLASS[item.level]}`}
          >
            {item.level}
          </span>
          <span className={`${STATUS_BADGE_BASE_CLASS} bg-[var(--ft-bg-surface)] text-[var(--ft-text-secondary)]`}>
            {item.source}
          </span>
          <span className="tabular-nums ft-text-2xs text-[var(--ft-text-muted)]">{item.ts}</span>
        </div>
        {item.method && item.path && (
          <span className="break-all font-mono ft-text-2xs text-[var(--ft-text-muted)]">
            {item.method} {item.path}
            {item.status_code !== null && item.status_code !== undefined
              ? ` (${item.status_code})`
              : ''}
          </span>
        )}
      </div>

      <p className="mt-1.5 break-words font-medium text-[var(--ft-text-primary)]">{item.message}</p>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        {item.request_id && (
          <button
            type="button"
            onClick={() => onSelectRequestId(item.request_id!)}
            title="동일 request_id 연관 로그 보기"
            className="ft-touch-target max-w-full break-all rounded-lg px-1.5 py-1 text-left font-mono ft-text-2xs text-[var(--ft-accent-text)] transition hover:bg-[var(--ft-accent-soft)]"
          >
            request_id: {item.request_id}
          </button>
        )}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={detailId}
          onClick={() => setExpanded((prev) => !prev)}
          className={GHOST_BTN_CLASS}
        >
          {expanded ? '상세 접기' : '상세 보기'}
        </button>
        <button
          type="button"
          onClick={() => void handleCopyRaw()}
          className={GHOST_BTN_CLASS}
        >
          원문 복사
        </button>
        {copied && (
          <span role="status" className="ft-text-2xs font-medium text-[var(--ft-timer-text)]">
            복사됨
          </span>
        )}
      </div>

      {expanded && (
        <LogEventDetails id={detailId} item={item} />
      )}
    </li>
  )
}

function LogEventDetails({ id, item }: { id: string; item: LogEvent }) {
  const detailFields: Array<{ label: string; value: string | number }> = [
    ...(item.error_id ? [{ label: 'error_id', value: item.error_id }] : []),
    ...(item.member_id !== null && item.member_id !== undefined
      ? [{ label: 'member_id', value: item.member_id }]
      : []),
    ...(item.error_type ? [{ label: 'error_type', value: item.error_type }] : []),
    ...(item.duration_ms !== null && item.duration_ms !== undefined
      ? [{ label: 'duration_ms', value: `${item.duration_ms}ms` }]
      : []),
  ]

  const preBlocks: Array<{ label: string; content: string }> = [
    ...(item.traceback ? [{ label: 'traceback', content: item.traceback }] : []),
    ...(item.client_meta
      ? [{ label: 'client_meta', content: JSON.stringify(item.client_meta, null, 2) }]
      : []),
  ]

  return (
    <div
      id={id}
      className="mt-2.5 space-y-2 rounded-lg bg-[var(--ft-bg-surface)] p-2.5 ft-text-2xs"
    >
      {detailFields.length > 0 && (
        <dl className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {detailFields.map((field) => (
            <div key={field.label}>
              <dt className="inline font-semibold text-[var(--ft-text-muted)]">{field.label}: </dt>
              <dd className="inline font-mono text-[var(--ft-text-primary)]">{field.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {preBlocks.map((block) => (
        <div key={block.label}>
          <p className="font-semibold text-[var(--ft-text-muted)]">{block.label}</p>
          <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-words rounded bg-[var(--ft-bg-subtle)] p-2 font-mono text-[var(--ft-text-primary)]">
            {block.content}
          </pre>
        </div>
      ))}
    </div>
  )
}
