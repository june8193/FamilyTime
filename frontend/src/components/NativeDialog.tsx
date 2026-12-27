import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { registerOpenModal, unregisterOpenModal } from '../controllers/openModalRegistry'
import { useDialogCloseSync } from '../hooks/useDialogCloseSync'

interface NativeDialogProps {
  id?: string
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
  id,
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

    const handleClose = () => {
      unregisterOpenModal(dialog)
    }

    if (open) {
      if (!dialog.open) {
        dialog.showModal()
      }
      registerOpenModal(dialog)
      dialog.addEventListener('close', handleClose)
      return () => {
        dialog.removeEventListener('close', handleClose)
        unregisterOpenModal(dialog)
      }
    }

    if (dialog.open) {
      dialog.close()
    }
    unregisterOpenModal(dialog)
  }, [open])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !lightDismiss) return
    if ('closedBy' in HTMLDialogElement.prototype) return

    let pressedOutside = false
    const isForThisDialog = (event: PointerEvent) =>
      !(event.target instanceof Element) || event.target.closest('dialog[open]') === dialog
    const handlePointerDown = (event: PointerEvent) => {
      if (!isForThisDialog(event)) return
      pressedOutside = isOutsideDialogBounds(event, dialog)
    }
    const handlePointerUp = (event: PointerEvent) => {
      if (!isForThisDialog(event)) return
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
      id={id}
      ref={dialogRef}
      aria-labelledby={labelledBy}
      {...(lightDismiss ? ({ closedby: 'any' } as Record<string, string>) : {})}
      className={`ft-modal-dialog ${className}`.trim()}
    >
      {open ? children : null}
    </dialog>
  )
}

interface BottomSheetDialogProps extends Omit<NativeDialogProps, 'className'> {
  header?: ReactNode
  scrollBodyRef?: RefObject<HTMLDivElement | null>
}

/**
 * Mobile bottom-sheet / desktop centered-modal variant of `NativeDialog`
 * with an optional pinned header, independent scroll body, and minimal Safe Area bottom padding.
 */
export function BottomSheetDialog({
  id,
  open,
  onClose,
  labelledBy,
  lightDismiss = true,
  header,
  scrollBodyRef,
  children,
}: BottomSheetDialogProps) {
  return (
    <NativeDialog
      id={id}
      open={open}
      onClose={onClose}
      labelledBy={labelledBy}
      lightDismiss={lightDismiss}
      className="ft-bottom-sheet w-full sm:max-w-md"
    >
      <div className="flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] text-[var(--ft-text-primary)] shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl">
        {header && (
          <div className="shrink-0 border-b border-[var(--ft-border)] px-5 pb-3 pt-4">
            {header}
          </div>
        )}
        <div
          ref={scrollBodyRef}
          className={`min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] ${header ? 'pt-4' : 'pt-5'}`}
        >
          {children}
        </div>
      </div>
    </NativeDialog>
  )
}
