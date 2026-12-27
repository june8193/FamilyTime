export const SUBTAB_LIST_CLASS =
  'ft-subtab-scroller mt-4 flex flex-nowrap gap-4 overflow-x-auto'

export const SUBTAB_LIST_WRAPPER_CLASS =
  'border-b border-[var(--ft-border)] px-4 lg:px-0'

export const SETTINGS_VIEW_SHELL_CLASS =
  'bg-[var(--ft-bg-surface)] text-[var(--ft-text-primary)] lg:rounded-2xl lg:border lg:border-[var(--ft-border)] lg:p-6 lg:shadow-sm'

export const SETTINGS_VIEW_HEADING_WRAPPER_CLASS =
  'hidden border-b border-[var(--ft-border)] pb-3 lg:block'

export const SETTINGS_DIVIDER_STACK_CLASS =
  'divide-y divide-[var(--ft-border)] lg:divide-y-0 lg:space-y-5'

export const SETTINGS_SECTION_CARD_CLASS =
  'px-4 py-4 lg:rounded-xl lg:border lg:border-[var(--ft-border)] lg:bg-[var(--ft-bg-subtle)] lg:p-4'

/**
 * Returns borderless Underline styles for settings sub-tab buttons, pairing
 * color and Forced-Colors-safe bottom border cues on the selected state while
 * sizing the button box directly to at least 44x44px so the horizontal
 * `overflow-x-auto` scroller never clips the touch target.
 */
export function getSubtabUnderlineClass(isSelected: boolean): string {
  return `relative inline-flex min-h-11 min-w-11 flex-none shrink-0 items-center justify-center whitespace-nowrap bg-transparent px-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ft-accent)] ${
    isSelected
      ? "text-[var(--ft-accent-text)] after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-[var(--ft-accent)] after:content-['']"
      : 'text-[var(--ft-text-secondary)] hover:text-[var(--ft-text-primary)]'
  }`
}

/**
 * @deprecated Use `getSubtabUnderlineClass`. Kept as an alias so existing
 * callers render the borderless Underline sub-tab style consistently.
 */
export function getSubtabPillClass(isSelected: boolean): string {
  return getSubtabUnderlineClass(isSelected)
}
