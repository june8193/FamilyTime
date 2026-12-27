/**
 * Sets the literal HTML `autofocus` attribute so native `dialog.showModal()`
 * focuses the target element on open without triggering React's lowercase-prop warning.
 */
export function setAutofocusAttribute(element: HTMLElement | null): void {
  element?.setAttribute('autofocus', '')
}
