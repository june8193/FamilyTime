export const SUBTAB_LIST_CLASS =
  'ft-subtab-scroller mt-4 flex flex-nowrap gap-1.5 overflow-x-auto py-0.5'

export const SUBTAB_LIST_WRAPPER_CLASS =
  'border-b border-[var(--ft-border)] px-4 py-2.5 lg:border-b-0 lg:px-0 lg:py-0'

export const SETTINGS_VIEW_SHELL_CLASS =
  'bg-[var(--ft-bg-surface)] text-[var(--ft-text-primary)] lg:rounded-2xl lg:border lg:border-[var(--ft-border)] lg:p-6 lg:shadow-sm'

export const SETTINGS_VIEW_HEADING_WRAPPER_CLASS =
  'hidden border-b border-[var(--ft-border)] pb-3 lg:block'

export const SETTINGS_DIVIDER_STACK_CLASS =
  'divide-y divide-[var(--ft-border)] lg:divide-y-0 lg:space-y-5'

export const SETTINGS_SECTION_CARD_CLASS =
  'px-4 py-4 lg:rounded-xl lg:border lg:border-[var(--ft-border)] lg:bg-[var(--ft-bg-subtle)] lg:p-4'

/**
 * Returns Pill chip classes for settings sub-tab buttons, pairing border and
 * underline cues on the selected state so selection never relies on color alone.
 */
export function getSubtabPillClass(isSelected: boolean): string {
  return `relative flex-none shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
    isSelected
      ? "border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] text-[var(--ft-accent-text)] shadow-xs after:absolute after:inset-x-3.5 after:bottom-0 after:border-b-2 after:border-[var(--ft-accent)] after:content-['']"
      : 'border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)]'
  }`
}
