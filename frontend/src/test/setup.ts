import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { ensureTemporal } from '../utils/temporal'

await ensureTemporal()

const openModalDialogs = new Set<HTMLDialogElement>()

if (typeof document !== 'undefined' && !document.getElementById('vitest-dialog-ua')) {
  const style = document.createElement('style')
  style.id = 'vitest-dialog-ua'
  style.textContent = 'dialog:not([open]) { display: none; }'
  document.head.appendChild(style)
}

if (typeof HTMLDialogElement !== 'undefined') {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '')
      openModalDialogs.add(this)
      const autoFocusTarget = this.querySelector<HTMLElement>('[autofocus]')
      autoFocusTarget?.focus()
    }
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(
      this: HTMLDialogElement,
      returnValue?: string,
    ) {
      if (returnValue !== undefined) {
        this.returnValue = returnValue
      }
      this.removeAttribute('open')
      openModalDialogs.delete(this)
      this.dispatchEvent(new Event('close'))
    }
  }

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    const topDialog = Array.from(openModalDialogs).at(-1)
    if (!topDialog || !topDialog.open) return
    if (topDialog.getAttribute('closedby') === 'none') return
    const cancelEvent = new Event('cancel', { cancelable: true })
    topDialog.dispatchEvent(cancelEvent)
    if (!cancelEvent.defaultPrevented) {
      topDialog.close()
    }
  })
}

if (typeof HTMLElement !== 'undefined') {
  if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
    Object.defineProperty(HTMLElement.prototype, 'popover', {
      configurable: true,
      get(this: HTMLElement) {
        return this.getAttribute('popover')
      },
      set(this: HTMLElement, value: string | null) {
        if (value === null) {
          this.removeAttribute('popover')
        } else {
          this.setAttribute('popover', value)
        }
      },
    })
  }
  if (!HTMLElement.prototype.showPopover) {
    HTMLElement.prototype.showPopover = function showPopover(this: HTMLElement) {
      this.classList.add(':popover-open')
      this.style.display = 'flex'
    }
  }
  if (!HTMLElement.prototype.hidePopover) {
    HTMLElement.prototype.hidePopover = function hidePopover(this: HTMLElement) {
      this.classList.remove(':popover-open')
      this.style.display = 'none'
    }
  }
}

afterEach(() => {
  openModalDialogs.clear()
  cleanup()
})
