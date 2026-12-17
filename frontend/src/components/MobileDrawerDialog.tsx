import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { useDialogCloseSync } from '../hooks/useDialogCloseSync'

interface MobileDrawerDialogProps {
  id: string
  open: boolean
  onClose: () => void
  children: ReactNode
}

/**
 * Mobile navigation drawer implemented as a modal `<dialog>` with
 * horizontal `scroll-snap` swipe-to-dismiss and progressive enhancement.
 */
export function MobileDrawerDialog({ id, open, onClose, children }: MobileDrawerDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const scrollerRef = useRef<HTMLDivElement | null>(null)
  const sheetRef = useRef<HTMLElement | null>(null)
  useDialogCloseSync(dialogRef, onClose)

  const closeImmediately = useCallback(() => {
    const dialog = dialogRef.current
    if (dialog?.open) {
      dialog.close()
    }
  }, [])

  const requestClose = useCallback(() => {
    const dialog = dialogRef.current
    const scroller = scrollerRef.current
    if (!dialog?.open) return

    if (
      typeof IntersectionObserver === 'undefined' ||
      !scroller ||
      typeof scroller.scrollTo !== 'function' ||
      scroller.offsetWidth === 0
    ) {
      dialog.close()
      return
    }
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' })
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    const scroller = scrollerRef.current
    if (!dialog) return

    let cancelled = false

    async function openDrawer() {
      if (!dialog || dialog.open) return
      dialog.showModal()

      if (!scroller || typeof scroller.scrollTo !== 'function') return

      const supportsInitialTarget =
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports('scroll-initial-target', 'nearest')

      if (!supportsInitialTarget && scroller.offsetWidth > 0) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' })
        await new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        })
      }

      if (!cancelled && dialog.open) {
        scroller.scrollTo({ left: 0, behavior: 'auto' })
      }
    }

    if (open && !dialog.open) {
      void openDrawer()
    } else if (!open && dialog.open) {
      dialog.close()
    }

    return () => {
      cancelled = true
    }
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    const scroller = scrollerRef.current
    const sheet = sheetRef.current
    if (!dialog || !scroller || !sheet) return

    const handleClick = (event: MouseEvent) => {
      if (!sheet.contains(event.target as Node)) {
        requestClose()
      }
    }

    const handleCancel = (event: Event) => {
      if (
        event.cancelable &&
        typeof IntersectionObserver !== 'undefined' &&
        scroller.offsetWidth > 0
      ) {
        event.preventDefault()
        requestClose()
      }
    }

    dialog.addEventListener('click', handleClick)
    dialog.addEventListener('cancel', handleCancel)

    let observer: IntersectionObserver | null = null
    if (typeof IntersectionObserver !== 'undefined' && window.innerWidth > 0) {
      const visibleThreshold = Math.min(1, 1 / window.innerWidth)
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries.at(-1)
          if (!entry) return
          if (entry.intersectionRatio < visibleThreshold && dialog.open) {
            closeImmediately()
          }
        },
        { root: dialog, threshold: [visibleThreshold, 1] },
      )
      observer.observe(sheet)
    }

    const supportsScrollTimeline =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('animation-timeline: scroll()')

    const handleScroll = () => {
      if (sheet.offsetWidth <= 0) return
      const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / sheet.offsetWidth))
      dialog.style.setProperty('--drawer-backdrop', String(ratio))
    }

    if (!supportsScrollTimeline) {
      scroller.addEventListener('scroll', handleScroll, { passive: true })
    }

    return () => {
      dialog.removeEventListener('click', handleClick)
      dialog.removeEventListener('cancel', handleCancel)
      observer?.disconnect()
      if (!supportsScrollTimeline) {
        scroller.removeEventListener('scroll', handleScroll)
      }
    }
  }, [closeImmediately, requestClose])

  return (
    <dialog
      ref={dialogRef}
      id={id}
      data-testid="mobile-drawer"
      aria-label="모바일 내비게이션 드로어"
      className="ft-drawer lg:hidden"
    >
      <div ref={scrollerRef} className="ft-drawer-scroller">
        <nav
          ref={sheetRef}
          className="ft-drawer-sheet bg-[var(--ft-bg-surface)] p-4 text-[var(--ft-text-primary)] shadow-xl"
        >
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              autoFocus
              aria-label="메뉴 닫기"
              onClick={requestClose}
              className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              닫기
            </button>
          </div>
          {open ? children : null}
        </nav>
      </div>
    </dialog>
  )
}
