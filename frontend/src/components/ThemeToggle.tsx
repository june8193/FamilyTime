import type { OsScheme, ThemePreference } from '../hooks/useThemePreference'
import { getSegmentedThumbClass } from './layoutStyles'

interface ThemeToggleProps {
  preference: ThemePreference
  osScheme: OsScheme
  onChange: (next: ThemePreference) => void
}

/**
 * 3-state color-scheme selector (`시스템` with live OS scheme, `라이트`, `다크`).
 */
export function ThemeToggle({ preference, osScheme, onChange }: ThemeToggleProps) {
  const options: { value: ThemePreference; label: string }[] = [
    { value: 'system', label: `시스템 (${osScheme === 'dark' ? '다크' : '라이트'})` },
    { value: 'light', label: '라이트' },
    { value: 'dark', label: '다크' },
  ]

  return (
    <div className="mt-5 border-t border-[var(--ft-border)] pt-3">
      <p className="mb-1.5 px-1 ft-text-xs font-bold text-[var(--ft-text-muted)]">
        화면 테마
      </p>
      <div
        role="group"
        aria-label="화면 테마"
        className="grid w-full grid-cols-1 gap-0.5 rounded-xl bg-[var(--ft-bg-subtle)] p-1 min-[360px]:grid-cols-3"
      >
        {options.map((opt) => {
          const selected = preference === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(opt.value)}
              className={getSegmentedThumbClass(selected)}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
