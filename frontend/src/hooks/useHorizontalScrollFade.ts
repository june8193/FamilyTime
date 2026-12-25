import { useEffect, useRef, type RefObject } from 'react'

const SCROLL_FADE_DEADZONE_PX = 4

/**
 * Toggles `.more-start` / `.more-end` classes on a horizontal scroll container
 * when CSS scroll-driven `animation-timeline: scroll()` is unsupported.
 */
export function useHorizontalScrollFade<T extends HTMLElement = HTMLDivElement>(
  refreshKey?: unknown,
): RefObject<T | null> {
  const scrollerRef = useRef<T | null>(null)

  useEffect(() => {
    const scroller = scrollerRef.current
    if (!scroller) return
    const supportsScrollTimeline =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('animation-timeline', 'scroll()')
    if (supportsScrollTimeline) {
      scroller.classList.remove('more-start', 'more-end')
      return
    }

    const updateFadeClasses = () => {
      const { scrollLeft, clientWidth, scrollWidth } = scroller
      scroller.classList.toggle('more-start', scrollLeft > SCROLL_FADE_DEADZONE_PX)
      scroller.classList.toggle(
        'more-end',
        scrollLeft + clientWidth < scrollWidth - SCROLL_FADE_DEADZONE_PX,
      )
    }

    updateFadeClasses()
    scroller.addEventListener('scroll', updateFadeClasses, { passive: true })

    let resizeObserver: ResizeObserver | undefined
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateFadeClasses)
      resizeObserver.observe(scroller)
    } else {
      window.addEventListener('resize', updateFadeClasses)
    }

    return () => {
      scroller.removeEventListener('scroll', updateFadeClasses)
      if (resizeObserver) {
        resizeObserver.disconnect()
      } else {
        window.removeEventListener('resize', updateFadeClasses)
      }
    }
  }, [refreshKey])

  return scrollerRef
}

/**
 * Scrolls an element into view while respecting `prefers-reduced-motion`
 * and guarding environments without `scrollIntoView`.
 */
export function scrollElementIntoView(
  el: HTMLElement | null | undefined,
  options: Pick<ScrollIntoViewOptions, 'block' | 'inline'> = {},
): void {
  if (!el || typeof el.scrollIntoView !== 'function') return
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({
    ...options,
    behavior: prefersReducedMotion ? 'auto' : 'smooth',
  })
}

/**
 * Scrolls an element into view along the inline axis while respecting
 * `prefers-reduced-motion` and guarding environments without `scrollIntoView`.
 */
export function scrollElementIntoViewNearest(el: HTMLElement | null | undefined): void {
  scrollElementIntoView(el, { block: 'nearest', inline: 'nearest' })
}
