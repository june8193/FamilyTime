import { useId } from 'react'
import type { WorkoutBenchmarkModalContext } from '../utils/workoutToday'

interface BenchmarkEntryFieldsProps {
  context: WorkoutBenchmarkModalContext
  metricValue: string
  startedAt: string
  memo: string
  onMetricValueChange: (val: string) => void
  onStartedAtChange: (val: string) => void
  onMemoChange: (val: string) => void
}

/** Form fields for logging a benchmark (PR) measurement inside QuickEntryModal. */
export function BenchmarkEntryFields({
  context,
  metricValue,
  startedAt,
  memo,
  onMetricValueChange,
  onStartedAtChange,
  onMemoChange,
}: BenchmarkEntryFieldsProps) {
  const metricInputId = useId()
  const startedAtInputId = useId()
  const memoInputId = useId()

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2 text-xs font-semibold text-[var(--ft-text-secondary)]">
        {context.previousPr !== null
          ? `기존 최고 기록(PR): ${context.previousPr}${context.unit}`
          : `첫 기록 측정 (${context.unit})`}
      </div>
      <div>
        <label
          htmlFor={metricInputId}
          className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
        >
          측정값 ({context.unit})
        </label>
        <input
          id={metricInputId}
          type="number"
          required
          min="0"
          step="any"
          inputMode="decimal"
          value={metricValue}
          onChange={(e) => onMetricValueChange(e.target.value)}
          className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
        />
      </div>
      <div>
        <label
          htmlFor={startedAtInputId}
          className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
        >
          측정 시각
        </label>
        <input
          id={startedAtInputId}
          type="datetime-local"
          required
          value={startedAt}
          onChange={(e) => onStartedAtChange(e.target.value)}
          className="mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
        />
      </div>
      <div>
        <label
          htmlFor={memoInputId}
          className="block text-xs font-semibold text-[var(--ft-text-secondary)]"
        >
          메모 (선택)
        </label>
        <textarea
          id={memoInputId}
          rows={2}
          value={memo}
          onChange={(e) => onMemoChange(e.target.value)}
          placeholder="측정 컨디션이나 메모를 입력하세요"
          className="ft-textarea-autosize mt-1 w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-sm text-[var(--ft-text-primary)]"
        />
      </div>
    </div>
  )
}
