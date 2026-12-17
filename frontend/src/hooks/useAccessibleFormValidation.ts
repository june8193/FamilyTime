import { useEffect, type RefObject } from 'react'

type FormFieldElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

interface DirtyState {
  hasInteracted: boolean
  hasBlurred: boolean
}

const dirtyStateMap = new WeakMap<FormFieldElement, DirtyState>()
const flaggedSet = new WeakSet<FormFieldElement>()
const announcedSet = new WeakSet<FormFieldElement>()

let sharedAnnouncer: HTMLDivElement | null = null
let announceTimer: ReturnType<typeof setTimeout> | undefined
let announcedField: FormFieldElement | null = null

function getOrCreateAnnouncer(): HTMLDivElement | null {
  if (typeof document === 'undefined') return null
  if (sharedAnnouncer && sharedAnnouncer.isConnected) return sharedAnnouncer
  const el = document.createElement('div')
  el.setAttribute('aria-live', 'polite')
  el.className = 'visually-hidden'
  document.body.append(el)
  sharedAnnouncer = el
  return el
}

function supportsNativeUserInvalid(el: FormFieldElement): boolean {
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) {
    return false
  }
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false
  if (!CSS.supports('selector(:user-invalid)')) return false
  try {
    el.matches(':user-invalid')
    return true
  } catch {
    return false
  }
}

function isFormField(target: EventTarget | null): target is FormFieldElement {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLSelectElement ||
    target instanceof HTMLTextAreaElement
  )
}

function linkError(el: FormFieldElement, shown: boolean): void {
  const errorId = el.dataset.error
  if (!errorId) return
  const ids = (el.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId)
  if (shown) ids.push(errorId)
  if (ids.length > 0) {
    el.setAttribute('aria-describedby', ids.join(' '))
  } else {
    el.removeAttribute('aria-describedby')
  }
}

function spokenText(node: HTMLElement): string {
  const copy = node.cloneNode(true) as HTMLElement
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove())
  copy
    .querySelectorAll('[role="img"][aria-label]')
    .forEach((n) => n.replaceWith(`${n.getAttribute('aria-label')}: `))
  return (copy.textContent || '').replace(/\s+/g, ' ').trim()
}

function announceError(el: FormFieldElement): void {
  const errorId = el.dataset.error
  if (!errorId) return
  const errorEl = document.getElementById(errorId)
  const announcer = getOrCreateAnnouncer()
  if (!errorEl || !announcer) return

  const labelEl = el.labels?.[0]
  const labelPrefix = labelEl ? `${spokenText(labelEl)}: ` : ''
  clearTimeout(announceTimer)
  announcer.textContent = ''
  announcedField = el
  announceTimer = setTimeout(() => {
    announcer.textContent = labelPrefix + spokenText(errorEl)
  }, 500)
}

function clearPendingAnnouncement(el: FormFieldElement): void {
  if (announcedField !== el) return
  clearTimeout(announceTimer)
  if (sharedAnnouncer) {
    sharedAnnouncer.textContent = ''
  }
  announcedField = null
}

function syncFieldAria(el: FormFieldElement, invalid: boolean, announce: boolean): void {
  if (invalid) {
    if (announce && !announcedSet.has(el)) {
      announceError(el)
      announcedSet.add(el)
    }
    el.setAttribute('aria-invalid', 'true')
    linkError(el, true)
    flaggedSet.add(el)
  } else if (flaggedSet.has(el) || el.getAttribute('aria-invalid') !== 'true') {
    el.setAttribute('aria-invalid', 'false')
    linkError(el, false)
    flaggedSet.delete(el)
    announcedSet.delete(el)
    clearPendingAnnouncement(el)
  }
}

/**
 * Synchronizes `:user-invalid` (or WeakMap `.user-invalid-fallback`) with `aria-invalid`,
 * `aria-describedby` error messages (`data-error`), and a polite live-region announcer.
 */
export function useAccessibleFormValidation(
  formRef: RefObject<HTMLFormElement | null>,
): void {
  useEffect(() => {
    const form = formRef.current
    if (!form) return

    const fields = form.querySelectorAll<FormFieldElement>('input, select, textarea')
    fields.forEach((el) => {
      if (!el.hasAttribute('aria-invalid')) {
        el.setAttribute('aria-invalid', 'false')
      }
    })

    const handleNativeSync = (el: FormFieldElement, announce: boolean) => {
      syncFieldAria(el, el.matches(':user-invalid'), announce)
    }

    const handleFallbackEvent = (event: Event, el: FormFieldElement) => {
      if (event.type === 'invalid') {
        dirtyStateMap.set(el, { hasInteracted: true, hasBlurred: true })
        const invalid = !el.validity.valid
        el.classList.toggle('user-invalid-fallback', invalid)
        syncFieldAria(el, invalid, false)
        return
      }

      const state = dirtyStateMap.get(el) ?? { hasInteracted: false, hasBlurred: false }
      if (event.type === 'input' || event.type === 'change') {
        state.hasInteracted = true
        dirtyStateMap.set(el, state)
        if (state.hasBlurred) {
          const invalid = !el.validity.valid
          el.classList.toggle('user-invalid-fallback', invalid)
          syncFieldAria(el, invalid, event.type === 'change')
        }
      } else if (event.type === 'blur') {
        state.hasBlurred = true
        dirtyStateMap.set(el, state)
        if (state.hasInteracted) {
          const invalid = !el.validity.valid
          el.classList.toggle('user-invalid-fallback', invalid)
          syncFieldAria(el, invalid, true)
        }
      }
    }

    const onBlur = (event: FocusEvent) => {
      if (!isFormField(event.target)) return
      if (supportsNativeUserInvalid(event.target)) {
        handleNativeSync(event.target, true)
      } else {
        handleFallbackEvent(event, event.target)
      }
    }

    const onInput = (event: Event) => {
      if (!isFormField(event.target)) return
      if (supportsNativeUserInvalid(event.target)) {
        if (event.target.hasAttribute('aria-invalid')) {
          handleNativeSync(event.target, false)
        }
      } else {
        handleFallbackEvent(event, event.target)
      }
    }

    const onChange = (event: Event) => {
      if (!isFormField(event.target)) return
      if (supportsNativeUserInvalid(event.target)) {
        handleNativeSync(event.target, true)
      } else {
        handleFallbackEvent(event, event.target)
      }
    }

    const onInvalid = (event: Event) => {
      if (!isFormField(event.target)) return
      announcedSet.add(event.target)
      if (supportsNativeUserInvalid(event.target)) {
        handleNativeSync(event.target, false)
      } else {
        handleFallbackEvent(event, event.target)
      }
    }

    const onReset = () => {
      setTimeout(() => {
        const controls = form.querySelectorAll<FormFieldElement>('input, select, textarea')
        controls.forEach((el) => {
          dirtyStateMap.delete(el)
          el.classList.remove('user-invalid-fallback')
          syncFieldAria(el, false, false)
        })
      })
    }

    form.addEventListener('blur', onBlur, true)
    form.addEventListener('input', onInput)
    form.addEventListener('change', onChange, true)
    form.addEventListener('invalid', onInvalid, true)
    form.addEventListener('reset', onReset, true)

    return () => {
      form.removeEventListener('blur', onBlur, true)
      form.removeEventListener('input', onInput)
      form.removeEventListener('change', onChange, true)
      form.removeEventListener('invalid', onInvalid, true)
      form.removeEventListener('reset', onReset, true)
    }
  }, [formRef])
}
