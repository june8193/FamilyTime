import { useEffect, useRef, type RefObject } from 'react'

/**
 * Synchronizes a native `<dialog>` element's `close` event with a React `onClose`
 * callback and resets `dialog.returnValue` to avoid stale values across opens.
 */
export function useDialogCloseSync(
  dialogRef: RefObject<HTMLDialogElement | null>,
  onClose: () => void,
) {
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return

    const handleClose = () => {
      dialog.returnValue = ''
      onCloseRef.current()
    }

    dialog.addEventListener('close', handleClose)
    return () => {
      dialog.removeEventListener('close', handleClose)
    }
  }, [dialogRef])
}
