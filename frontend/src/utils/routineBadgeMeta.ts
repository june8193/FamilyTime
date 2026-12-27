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
    badgeClass: 'bg-[var(--ft-danger-text)] text-[var(--ft-danger-fg)]',
    buttonClass: 'bg-[var(--ft-danger-bg)]',
    cardContainerClass: 'border-l-[3px] border-l-[var(--ft-danger-text)] bg-[var(--ft-danger-bg)]',
    cardTextClass: 'text-[var(--ft-danger-text)]',
  },
  overdue: {
    label: '초과',
    badgeClass: 'bg-[var(--ft-warn-text)] text-[var(--ft-accent-fg)]',
    buttonClass: 'bg-[var(--ft-warn-bg)]',
    cardContainerClass: 'border-l-[3px] border-l-[var(--ft-warn-text)] bg-[var(--ft-warn-bg)]',
    cardTextClass: 'text-[var(--ft-warn-text)]',
  },
  active: {
    label: '권장',
    badgeClass: 'bg-[var(--ft-accent)] text-[var(--ft-accent-fg)]',
    buttonClass: 'bg-[var(--ft-accent-soft)]',
    cardContainerClass: 'border-l-[3px] border-l-[var(--ft-accent)] bg-[var(--ft-accent-soft)]',
    cardTextClass: 'text-[var(--ft-accent-text)]',
  },
  completed: {
    label: '완료',
    badgeClass: 'bg-[var(--ft-timer-btn)] text-[var(--ft-timer-btn-fg)]',
    buttonClass: 'bg-[var(--ft-timer-bg)]',
    cardContainerClass: 'border-l-[3px] border-l-[var(--ft-timer-btn)] bg-[var(--ft-timer-bg)]',
    cardTextClass: 'text-[var(--ft-timer-text)]',
  },
}
