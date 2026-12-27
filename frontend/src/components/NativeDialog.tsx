import { useEffect, useRef, type ReactNode } from 'react'
import { useDialogCloseSync } from '../hooks/useDialogCloseSync'

const openModalDialogs = new Set<HTMLDialogElement>()
const openModalListeners = new Set<() => void>()

function notifyOpenModalListeners() {
  for (const listener of Array.from(openModalListeners)) {
    listener()
  }
}

function registerOpenModal(dialog: HTMLDialogElement) {
  if (openModalDialogs.has(dialog)) return
  openModalDialogs.add(dialog)
  notifyOpenModalListeners()
}

function unregisterOpenModal(dialog: HTMLDialogElement) {
  if (!openModalDialogs.delete(dialog)) return
  notifyOpenModalListeners()
}

/**
 * Returns the number of currently open `NativeDialog` modal instances.
 */
// oxlint-disable-next-line react/only-export-components
export function getOpenModalCount(): number {
  return openModalDialogs.size
}

/**
 * Subscribes to changes in the open `NativeDialog` modal count.
 */
// oxlint-disable-next-line react/only-export-components
export function subscribeOpenModals(listener: () => void): () => void {
  openModalListeners.add(listener)
  return () => {
    openModalListeners.delete(listener)
  }
}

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

/**
 * Mobile bottom-sheet / desktop centered-modal variant of `NativeDialog`
 * with Safe Area bottom padding and scroll-contained surface.
 */
export function BottomSheetDialog({
  id,
  open,
  onClose,
  labelledBy,
  lightDismiss = true,
  children,
}: Omit<NativeDialogProps, 'className'>) {
  return (
    <NativeDialog
      id={id}
      open={open}
      onClose={onClose}
      labelledBy={labelledBy}
      lightDismiss={lightDismiss}
      className="ft-bottom-sheet w-full sm:max-w-md"
    >
      <div className="ft-safe-bottom max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-2xl sm:rounded-2xl">
        {children}
      </div>
    </NativeDialog>
  )
}
