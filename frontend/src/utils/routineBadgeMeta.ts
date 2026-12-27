import type { QuickActionRuleBadgeStatus } from '../types/tracker'

export const ROUTINE_BADGE_META: Record<
  QuickActionRuleBadgeStatus,
  {
    label: string
    badgeClass: string
    buttonClass: string
    cardContainerClass: string
    cardTextClass: string
  }
> = {
  restricted: {
    label: '제한',
    badgeClass:
      'border border-[var(--ft-danger-border)] bg-[var(--ft-bg-surface)] text-[var(--ft-danger-text)]',
    buttonClass:
      'border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] ring-2 ring-[var(--ft-danger-border)]',
    cardContainerClass: 'border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)]',
    cardTextClass: 'text-[var(--ft-danger-text)]',
  },
  overdue: {
    label: '초과',
    badgeClass:
      'border border-[var(--ft-warn-border)] bg-[var(--ft-bg-surface)] text-[var(--ft-warn-text)]',
    buttonClass:
      'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] ring-2 ring-[var(--ft-warn-border)]',
    cardContainerClass: 'border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)]',
    cardTextClass: 'text-[var(--ft-warn-text)]',
  },
  active: {
    label: '권장',
    badgeClass: 'bg-[var(--ft-accent)] text-[var(--ft-accent-fg)]',
    buttonClass:
      'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] ring-2 ring-[var(--ft-accent)]',
    cardContainerClass: 'border-[var(--ft-accent)] bg-[var(--ft-accent-soft)]',
    cardTextClass: 'text-[var(--ft-accent-text)]',
  },
  completed: {
    label: '완료',
    badgeClass: 'bg-[var(--ft-timer-btn)] text-white',
    buttonClass:
      'border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] ring-2 ring-[var(--ft-timer-border)]',
    cardContainerClass: 'border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)]',
    cardTextClass: 'text-[var(--ft-timer-text)]',
  },
}
