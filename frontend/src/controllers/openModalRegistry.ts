const openModalDialogs = new Set<HTMLDialogElement>()
const openModalListeners = new Set<() => void>()

function notifyOpenModalListeners() {
  for (const listener of Array.from(openModalListeners)) {
    listener()
  }
}

export function registerOpenModal(dialog: HTMLDialogElement): void {
  if (openModalDialogs.has(dialog)) return
  openModalDialogs.add(dialog)
  notifyOpenModalListeners()
}

export function unregisterOpenModal(dialog: HTMLDialogElement): void {
  if (!openModalDialogs.delete(dialog)) return
  notifyOpenModalListeners()
}

/**
 * Returns the number of currently open modal `<dialog>` instances.
 */
export function getOpenModalCount(): number {
  return openModalDialogs.size
}

/**
 * Subscribes to changes in the open modal `<dialog>` count.
 */
export function subscribeOpenModals(listener: () => void): () => void {
  openModalListeners.add(listener)
  return () => {
    openModalListeners.delete(listener)
  }
}
