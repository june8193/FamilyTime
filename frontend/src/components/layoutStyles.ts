export const EDGE_DIVIDER_STACK_CLASS =
  'divide-y divide-[var(--ft-border)] bg-[var(--ft-bg-surface)] lg:space-y-4 lg:divide-y-0 lg:bg-transparent'

export const EDGE_STRIP_SECTION_CLASS =
  'bg-[var(--ft-bg-surface)] px-4 py-3 lg:bg-transparent lg:px-0 lg:py-0'

export const EDGE_CARD_SECTION_CLASS =
  'bg-[var(--ft-bg-surface)] px-4 lg:rounded-2xl lg:border lg:border-[var(--ft-border)] lg:shadow-sm'

export const CONTROL_FOCUS_RING_CLASS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)]'

export const CONTROL_DISABLED_CLASS = 'disabled:cursor-not-allowed disabled:opacity-50'

export const PRIMARY_CTA_BTN_CLASS =
  `inline-flex h-11 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-4 text-sm font-semibold text-[var(--ft-accent-fg)] transition hover:opacity-95 ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`

export const PRIMARY_COMPACT_BTN_CLASS =
  `inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-3.5 text-xs font-semibold text-[var(--ft-accent-fg)] transition hover:opacity-90 ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`

export const DANGER_COMPACT_BTN_CLASS =
  `inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--ft-danger-bg)] px-3.5 text-xs font-semibold text-[var(--ft-danger-text)] transition hover:opacity-90 ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`

export const TONAL_BTN_CLASS =
  `inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[var(--ft-bg-subtle)] px-3.5 text-xs font-semibold text-[var(--ft-text-primary)] transition hover:bg-[var(--ft-bg-muted)] ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`

const GHOST_BTN_BASE_CLASS =
  `ft-touch-target inline-flex h-8 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg text-xs font-semibold transition ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`

export const GHOST_BTN_CLASS =
  `${GHOST_BTN_BASE_CLASS} px-2 text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)] hover:text-[var(--ft-text-primary)]`

export const GHOST_ACCENT_BTN_CLASS =
  `${GHOST_BTN_BASE_CLASS} px-2 text-[var(--ft-accent-text)] hover:bg-[var(--ft-accent-soft)]`

export const GHOST_DANGER_BTN_CLASS =
  `${GHOST_BTN_BASE_CLASS} px-2 text-[var(--ft-danger-text)] hover:bg-[var(--ft-danger-bg)]`

export const GHOST_ICON_BTN_CLASS =
  `${GHOST_BTN_BASE_CLASS} w-8 text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)] hover:text-[var(--ft-text-primary)]`

export const MUTED_BADGE_TONE_CLASS =
  'bg-[var(--ft-bg-muted)] text-[var(--ft-text-secondary)]'

export const SUMMARY_KPI_TILE_CLASS = 'min-w-0 rounded-xl bg-[var(--ft-bg-subtle)] p-2.5'

const CHIP_GEOMETRY_CLASS =
  'inline-flex h-[30px] shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors'

const CHOICE_CHIP_BASE_CLASS = `ft-touch-target ${CHIP_GEOMETRY_CLASS}`

const CHOICE_CHIP_LABEL_STATE_CLASS =
  'cursor-pointer select-none has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ft-accent)] has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50'

export type ChoiceChipTone = 'accent' | 'teal'
export type ChoiceChipIdleSurface = 'subtle' | 'surface'

function getChoiceChipToneClass(
  isSelected: boolean,
  tone: ChoiceChipTone,
  idleSurface: ChoiceChipIdleSurface,
): string {
  if (!isSelected) {
    const bgClass =
      idleSurface === 'surface' ? 'bg-[var(--ft-bg-surface)]' : 'bg-[var(--ft-bg-subtle)]'
    return `${bgClass} text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)]`
  }
  return tone === 'teal'
    ? 'bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]'
    : 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
}

export function getFilterChipControlClass(
  isSelected: boolean,
  tone: ChoiceChipTone = 'accent',
  idleSurface: ChoiceChipIdleSurface = 'subtle',
): string {
  return `${CHIP_GEOMETRY_CLASS} ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS} ${getChoiceChipToneClass(isSelected, tone, idleSurface)}`
}

export function getChoiceChipClass(
  isSelected: boolean,
  tone: ChoiceChipTone = 'accent',
  idleSurface: ChoiceChipIdleSurface = 'subtle',
): string {
  return `ft-touch-target ${getFilterChipControlClass(isSelected, tone, idleSurface)}`
}

export function getChoiceChipLabelClass(
  isSelected: boolean,
  tone: ChoiceChipTone = 'accent',
  idleSurface: ChoiceChipIdleSurface = 'subtle',
): string {
  return `${CHOICE_CHIP_BASE_CLASS} ${CHOICE_CHIP_LABEL_STATE_CLASS} ${getChoiceChipToneClass(isSelected, tone, idleSurface)}`
}

export const EDITABLE_CHIP_WRAPPER_CLASS =
  'inline-flex h-[30px] items-center gap-1 rounded-lg bg-[var(--ft-bg-muted)] px-2.5 text-xs font-semibold text-[var(--ft-text-secondary)]'

export const EDITABLE_CHIP_DELETE_BTN_CLASS =
  `ft-touch-target ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-md text-xs font-bold text-[var(--ft-danger-text)] transition hover:bg-[var(--ft-danger-bg)] ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`

export const SEGMENTED_TRACK_CLASS =
  'inline-flex items-center gap-0.5 rounded-xl bg-[var(--ft-bg-subtle)] p-1'

export function getSegmentedThumbClass(isSelected: boolean): string {
  return `ft-touch-target inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 text-xs font-semibold transition-colors ${CONTROL_FOCUS_RING_CLASS} ${
    isSelected
      ? 'bg-[var(--ft-bg-surface)] text-[var(--ft-text-primary)] shadow-xs'
      : 'text-[var(--ft-text-secondary)] hover:text-[var(--ft-text-primary)]'
  }`
}

export const STATUS_BADGE_BASE_CLASS =
  'inline-flex h-5 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md px-1.5 ft-text-xs font-semibold'

export type StatusBadgeTone = 'neutral' | 'accent' | 'timer' | 'warn' | 'danger'

export const STATUS_BADGE_TONE_CLASSES: Record<StatusBadgeTone, string> = {
  neutral: 'bg-[var(--ft-bg-subtle)] text-[var(--ft-text-secondary)]',
  accent: 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]',
  timer: 'bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]',
  warn: 'bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]',
  danger: 'bg-[var(--ft-danger-bg)] text-[var(--ft-danger-text)]',
}

export const ROUTINE_INLINE_ACTION_BTN_CLASS =
  'ft-touch-target shrink-0 rounded-lg px-1.5 py-0.5 font-semibold text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-subtle)] hover:text-[var(--ft-text-primary)] disabled:cursor-not-allowed disabled:opacity-60'

export const ENTRY_DATETIME_INPUT_CLASS =
  'mt-1 w-full min-w-0 max-w-full rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs text-[var(--ft-text-primary)] tabular-nums disabled:bg-[var(--ft-bg-subtle)]'

export const ENTRY_WARN_STATUS_CLASS =
  'rounded-xl border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-3 py-2 text-xs font-medium text-[var(--ft-warn-text)]'

export const ENTRY_TIME_NOW_BTN_CLASS = GHOST_ACCENT_BTN_CLASS

export const ENTRY_TIME_STEPPER_GROUP_CLASS =
  'grid grid-cols-3 rounded-xl bg-[var(--ft-bg-subtle)] p-0.5 sm:grid-cols-6 sm:divide-x sm:divide-[var(--ft-border)] max-sm:[&>*:not(:nth-child(3n))]:border-r max-sm:[&>*:not(:nth-child(3n))]:border-[var(--ft-border)] max-sm:[&>*:nth-child(n+4)]:border-t max-sm:[&>*:nth-child(n+4)]:border-[var(--ft-border)]'

export const ENTRY_TIME_STEPPER_BTN_CLASS =
  `ft-touch-target max-sm:min-h-11 min-w-0 whitespace-nowrap bg-transparent px-1.5 py-2 text-center text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums transition hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] focus-visible:relative focus-visible:z-10 ${CONTROL_FOCUS_RING_CLASS} ${CONTROL_DISABLED_CLASS}`
