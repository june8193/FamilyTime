import { useEffect, useRef, type ReactNode } from 'react'
import { useDialogCloseSync } from '../hooks/useDialogCloseSync'

interface NativeDialogProps {
  open: boolean
  onClose: () => void
  labelledBy: string
  lightDismiss?: boolean
  className?: string
  children: ReactNode
}

function isOutsideDialogBounds(event: PointerEvent, dialog: HTMLDialogElement): boolean {
  const rect = dialog.getBoundingClientRect()
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
}

/**
 * Reusable native modal `<dialog>` wrapper.
 * Opens via `.showModal()`, resets `returnValue` on close, and provides
 * `pointerdown` + `pointerup` coordinate backdrop dismissal when `closedBy`
 * is unsupported by the browser.
 */
export function NativeDialog({
  open,
  onClose,
  labelledBy,
  lightDismiss = false,
  className = '',
  children,
}: NativeDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  useDialogCloseSync(dialogRef, onClose)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    if (open && !dialog.open) {
      dialog.showModal()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !lightDismiss) return
    if ('closedBy' in HTMLDialogElement.prototype) return

    let pressedOutside = false
    const handlePointerDown = (event: PointerEvent) => {
      pressedOutside = isOutsideDialogBounds(event, dialog)
    }
    const handlePointerUp = (event: PointerEvent) => {
      if (pressedOutside && isOutsideDialogBounds(event, dialog)) {
        dialog.close()
      }
      pressedOutside = false
    }

    dialog.addEventListener('pointerdown', handlePointerDown)
    dialog.addEventListener('pointerup', handlePointerUp)
    return () => {
      dialog.removeEventListener('pointerdown', handlePointerDown)
      dialog.removeEventListener('pointerup', handlePointerUp)
    }
  }, [lightDismiss])

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={labelledBy}
      {...(lightDismiss ? ({ closedby: 'any' } as Record<string, string>) : {})}
      className={`ft-modal-dialog ${className}`.trim()}
    >
      {open ? children : null}
    </dialog>
  )
}
