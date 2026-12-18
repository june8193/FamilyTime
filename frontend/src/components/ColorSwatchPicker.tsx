import { useId } from 'react'
import {
  ACTIVITY_COLOR_KEYS,
  ACTIVITY_COLOR_LABELS,
  type ActivityColorKey,
} from '../utils/activityColor'

function ColorCheckIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
    >
      <path d="M3.5 8.5 6.5 11.5 12.5 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

interface ColorSwatchPickerProps {
  legend: string
  value: ActivityColorKey | null
  onChange: (next: ActivityColorKey | null) => void
  resetLabel?: string
  disabled?: boolean
  ringOffsetClass?: string
}

export function ColorSwatchPicker({
  legend,
  value,
  onChange,
  resetLabel,
  disabled = false,
  ringOffsetClass = 'peer-checked:ring-offset-[var(--ft-bg-subtle)]',
}: ColorSwatchPickerProps) {
  const idPrefix = useId()
  const groupName = `${idPrefix}-color`

  return (
    <fieldset className="space-y-1.5" disabled={disabled}>
      <legend className="text-xs font-medium text-[var(--ft-text-secondary)]">{legend}</legend>
      <div className="flex flex-wrap items-center gap-2">
        {resetLabel && (
          <div>
            <input
              id={`${idPrefix}-color-reset`}
              type="radio"
              name={groupName}
              value=""
              checked={value === null}
              onChange={() => onChange(null)}
              className="sr-only peer"
            />
            <label
              htmlFor={`${idPrefix}-color-reset`}
              className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 ft-text-xs font-medium text-[var(--ft-text-secondary)] transition-colors hover:bg-[var(--ft-bg-muted)] peer-checked:border-[var(--ft-accent)] peer-checked:bg-[var(--ft-bg-surface)] peer-checked:text-[var(--ft-accent-text)] peer-checked:ring-2 peer-checked:ring-[var(--ft-accent)]/30 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ft-accent)] peer-disabled:cursor-not-allowed peer-disabled:opacity-50"
            >
              {value === null && <ColorCheckIcon className="h-3 w-3 shrink-0" />}
              <span>{resetLabel}</span>
            </label>
          </div>
        )}
        {ACTIVITY_COLOR_KEYS.map((key) => {
          const radioId = `${idPrefix}-color-${key}`
          const selected = value === key
          return (
            <div key={key}>
              <input
                id={radioId}
                type="radio"
                name={groupName}
                value={key}
                checked={selected}
                onChange={() => onChange(key)}
                className="sr-only peer"
              />
              <label
                htmlFor={radioId}
                data-activity-color={key}
                className={`relative inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)] text-white transition-transform after:absolute after:-inset-2 after:content-[''] hover:scale-105 peer-checked:ring-2 peer-checked:ring-[var(--ft-text-primary)] peer-checked:ring-offset-2 ${ringOffsetClass} peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ft-accent)] peer-disabled:cursor-not-allowed peer-disabled:opacity-50`}
              >
                <span className="sr-only">{ACTIVITY_COLOR_LABELS[key]}</span>
                {selected && <ColorCheckIcon className="h-3.5 w-3.5" />}
              </label>
            </div>
          )
        })}
      </div>
    </fieldset>
  )
}
