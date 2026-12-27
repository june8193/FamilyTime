import { scrollElementIntoView } from '../hooks/useHorizontalScrollFade'

export const ACTIVE_TIMERS_SECTION_TEST_ID = 'active-timers-section'

export function getActiveTimerTestId(timerId: number): string {
  return `active-timer-${timerId}`
}

/** Scrolls the matching Active Timer banner (or the banner container) into view. */
export function focusActiveTimerBanner(timerId: number): void {
  const target =
    document.querySelector<HTMLElement>(`[data-testid="${getActiveTimerTestId(timerId)}"]`) ??
    document.querySelector<HTMLElement>(`[data-testid="${ACTIVE_TIMERS_SECTION_TEST_ID}"]`)
  scrollElementIntoView(target, { block: 'center' })
}
