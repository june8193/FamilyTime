import type { OsScheme, ThemePreference } from '../hooks/useThemePreference'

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
      <p className="mb-1.5 px-1 ft-text-xs font-bold uppercase tracking-wider text-[var(--ft-text-muted)]">
        화면 테마
      </p>
      <div role="group" aria-label="화면 테마" className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-3 min-[360px]:gap-1">
        {options.map((opt) => {
          const selected = preference === opt.value
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(opt.value)}
              className={`rounded-lg border px-1.5 py-1.5 ft-text-xs font-semibold transition ${
                selected
                  ? 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                  : 'border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]'
              }`}
            >
              {opt.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
