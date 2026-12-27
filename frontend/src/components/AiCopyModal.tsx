import { useEffect, useId, useRef, useState } from 'react'
import type { AiCopyPreset, AiCopyResponse } from '../types/stats'
import { getLocalDateKey } from '../utils/localDateKey'
import { fetchTrackerAiCopy, shiftDateString } from '../utils/stats'
import { NativeDialog } from './NativeDialog'

export interface AiCopyFeedback {
  kind: 'success' | 'error'
  message: string
}

interface AiCopyModalProps {
  trackerId: number
  initialResult?: AiCopyResponse | null
  initialFeedback?: AiCopyFeedback | null
  onClose: () => void
  onCopied: () => void
}

const PRESET_OPTIONS: Array<{ value: AiCopyPreset; label: string }> = [
  { value: 'today', label: '오늘' },
  { value: 'last_24h', label: '최근 24시간' },
  { value: 'last_3d', label: '최근 3일' },
  { value: 'last_7d', label: '최근 7일' },
  { value: 'custom', label: '직접 선택' },
]

export function AiCopyModal({
  trackerId,
  initialResult = null,
  initialFeedback = null,
  onClose,
  onCopied,
}: AiCopyModalProps) {
  const titleId = useId()
  const previewLabelId = useId()
  const todayStr = getLocalDateKey()
  const [preset, setPreset] = useState<AiCopyPreset>('last_24h')
  const [startDate, setStartDate] = useState<string>(() => shiftDateString(todayStr, -1))
  const [endDate, setEndDate] = useState<string>(todayStr)
  const [result, setResult] = useState<AiCopyResponse | null>(initialResult)
  const [loading, setLoading] = useState(!initialResult)
  const [copyFeedback, setCopyFeedback] = useState<AiCopyFeedback | null>(initialFeedback)
  const skipInitialFetchRef = useRef(Boolean(initialResult))

  const isCustomValid = preset !== 'custom' || (Boolean(startDate) && Boolean(endDate) && startDate <= endDate)

  useEffect(() => {
    if (!isCustomValid) return
    if (skipInitialFetchRef.current && preset === 'last_24h') {
      skipInitialFetchRef.current = false
      return
    }
    skipInitialFetchRef.current = false
    let cancelled = false
    async function load() {
      setLoading(true)
      const data = await fetchTrackerAiCopy(trackerId, {
        preset,
        startDate: preset === 'custom' ? startDate : undefined,
        endDate: preset === 'custom' ? endDate : undefined,
      })
      if (!cancelled) {
        setResult(data)
        setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [trackerId, preset, startDate, endDate, isCustomValid])

  const handleCopy = async () => {
    if (!result?.markdown) return
    setCopyFeedback(null)
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(result.markdown)
      } else {
        throw new Error('Clipboard unavailable')
      }
      setCopyFeedback({ kind: 'success', message: '클립보드에 복사되었습니다.' })
      onCopied()
    } catch {
      setCopyFeedback({
        kind: 'error',
        message: '클립보드 복사에 실패했습니다. 아래 텍스트를 직접 선택해 복사해주세요.',
      })
    }
  }

  return (
    <NativeDialog
      open={true}
      onClose={onClose}
      labelledBy={titleId}
      lightDismiss
      className="w-full max-w-lg"
    >
      <div className="max-h-[90dvh] w-full overflow-y-auto rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-bold text-[var(--ft-text-primary)]">
              AI 상담용 일과 복사
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ft-text-muted)]">
              완료된 기록만 구조화된 마크다운으로 정리합니다.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border-strong)] px-2.5 py-1 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
          >
            닫기
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {PRESET_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setPreset(option.value)}
              className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                preset === option.value
                  ? 'border border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                  : 'border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3 sm:grid-cols-2">
            <label className="block min-w-0 ft-text-xs font-semibold text-[var(--ft-text-secondary)]">
              시작일
              <input
                type="date"
                aria-label="시작일"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)] tabular-nums"
              />
            </label>
            <label className="block min-w-0 ft-text-xs font-semibold text-[var(--ft-text-secondary)]">
              종료일
              <input
                type="date"
                aria-label="종료일"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ft-text-primary)] tabular-nums"
              />
            </label>
          </div>
        )}

        {!isCustomValid && (
          <p className="mt-2 text-xs text-[var(--ft-danger-text)]">시작일은 종료일보다 늦을 수 없습니다.</p>
        )}

        <div className="mt-3">
          <p id={previewLabelId} className="mb-1.5 ft-text-xs font-semibold text-[var(--ft-text-secondary)]">
            마크다운 미리보기
          </p>
          <pre
            tabIndex={0}
            role="region"
            aria-labelledby={previewLabelId}
            data-testid="ai-copy-preview"
            className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3 font-mono text-xs leading-relaxed text-[var(--ft-text-primary)]"
          >
            <code>
              {loading ? '일과를 정리하는 중...' : (result?.markdown ?? '일과를 불러오지 못했습니다.')}
            </code>
          </pre>
        </div>

        <p
          role="status"
          className={`mt-2 min-h-[1rem] text-xs ${
            copyFeedback?.kind === 'error'
              ? 'text-[var(--ft-danger-text)]'
              : copyFeedback?.kind === 'success'
                ? 'font-medium text-[var(--ft-timer-text)]'
                : 'sr-only'
          }`}
        >
          {copyFeedback?.message ?? ''}
        </p>

        <div className="mt-3 flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border-strong)] px-3.5 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
          >
            취소
          </button>
          <button
            type="button"
            disabled={loading || !result?.markdown}
            onClick={() => void handleCopy()}
            className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-4 py-2 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
          >
            클립보드 복사
          </button>
        </div>
      </div>
    </NativeDialog>
  )
}
