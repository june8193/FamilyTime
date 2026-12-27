import type { KeyboardEvent } from 'react'

export function handleTabListKeyDown<T extends string>(
  event: KeyboardEvent<HTMLElement>,
  keys: readonly T[],
  activeKey: T,
  onSelect: (key: T) => void,
) {
  const currentIndex = keys.indexOf(activeKey)
  if (currentIndex === -1) return

  let nextIndex = -1
  if (event.key === 'ArrowRight') {
    nextIndex = (currentIndex + 1) % keys.length
  } else if (event.key === 'ArrowLeft') {
    nextIndex = (currentIndex - 1 + keys.length) % keys.length
  } else if (event.key === 'Home') {
    nextIndex = 0
  } else if (event.key === 'End') {
    nextIndex = keys.length - 1
  }

  if (nextIndex === -1) return

  event.preventDefault()
  const nextKey = keys[nextIndex]
  onSelect(nextKey)

  const tabs = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')
  tabs[nextIndex]?.focus()
}
