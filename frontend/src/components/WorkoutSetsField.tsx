import { useId } from 'react'
import { createEmptyWorkoutSet, type WorkoutSetDraft } from '../utils/activityCatalog'

interface WorkoutSetsFieldProps {
  label: string
  required?: boolean
  sets: WorkoutSetDraft[]
  readOnly: boolean
  onChange: (nextSets: WorkoutSetDraft[]) => void
}

/**
 * Dynamic set list editor for strength workouts (`weight_kg` optional/bodyweight, `reps` required >= 1).
 * Uses `min-w-0` and `flex-wrap` so controls remain usable without horizontal overflow on mobile and largeTextMode.
 */
export function WorkoutSetsField({
  label,
  required = true,
  sets,
  readOnly,
  onChange,
}: WorkoutSetsFieldProps) {
  const idPrefix = useId()
  const rows = sets.length > 0 ? sets : [createEmptyWorkoutSet()]

  const updateRow = (index: number, patch: Partial<WorkoutSetDraft>) => {
    onChange(rows.map((row, idx) => (idx === index ? { ...row, ...patch } : row)))
  }

  const handleAdd = () => {
    onChange([...rows, createEmptyWorkoutSet()])
  }

  const handleDuplicate = (index: number) => {
    const target = rows[index]
    const next = [...rows]
    next.splice(index + 1, 0, { ...target })
    onChange(next)
  }

  const handleRemove = (index: number) => {
    if (rows.length <= 1) return
    onChange(rows.filter((_, idx) => idx !== index))
  }

  return (
    <fieldset className="min-w-0 border-0 p-0">
      <legend className="mb-1.5 flex w-full items-center justify-between gap-2 text-xs font-semibold text-[var(--ft-text-secondary)]">
        <span>
          {label} ({required ? '필수' : '선택'})
        </span>
        <span className="tabular-nums text-[var(--ft-text-muted)]">{rows.length}세트</span>
      </legend>

      <div className="space-y-2">
        {rows.map((set, idx) => {
          const weightId = `${idPrefix}-set-${idx}-weight`
          const repsId = `${idPrefix}-set-${idx}-reps`
          return (
            <div
              key={idx}
              data-testid={`workout-set-row-${idx + 1}`}
              className="min-w-0 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-2.5"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="w-10 shrink-0 text-xs font-bold text-[var(--ft-text-secondary)] tabular-nums">
                  {idx + 1}세트
                </span>

                <div className="relative min-w-0 flex-1 basis-24">
                  <label htmlFor={weightId} className="visually-hidden">
                    {idx + 1}세트 중량 (kg)
                  </label>
                  <input
                    id={weightId}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    placeholder="맨몸"
                    disabled={readOnly}
                    value={set.weightKg}
                    onChange={(e) => updateRow(idx, { weightKg: e.target.value })}
                    className="w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 pr-8 text-sm text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[var(--ft-text-muted)]"
                  >
                    kg
                  </span>
                </div>

                <div className="relative min-w-0 flex-1 basis-20">
                  <label htmlFor={repsId} className="visually-hidden">
                    {idx + 1}세트 횟수
                  </label>
                  <input
                    id={repsId}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    required
                    placeholder="횟수"
                    disabled={readOnly}
                    value={set.reps}
                    onChange={(e) => updateRow(idx, { reps: e.target.value })}
                    className="w-full min-w-0 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 pr-7 text-sm text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-[var(--ft-text-muted)]"
                  >
                    회
                  </span>
                </div>

                {!readOnly && (
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={`${idx + 1}세트 복제`}
                      onClick={() => handleDuplicate(idx)}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1.5 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
                    >
                      복제
                    </button>
                    <button
                      type="button"
                      disabled={rows.length <= 1}
                      aria-label={`${idx + 1}세트 삭제`}
                      onClick={() => handleRemove(idx)}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2 py-1.5 text-xs font-semibold text-[var(--ft-danger-text)] hover:opacity-90 disabled:opacity-40"
                    >
                      삭제
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {!readOnly && (
        <button
          type="button"
          onClick={handleAdd}
          className="mt-2 inline-flex items-center gap-1 rounded-xl border border-dashed border-[var(--ft-border-strong)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-text-secondary)] hover:border-[var(--ft-text-primary)] hover:text-[var(--ft-text-primary)]"
        >
          + 세트 추가
        </button>
      )}
    </fieldset>
  )
}
