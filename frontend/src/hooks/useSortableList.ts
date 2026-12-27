import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export type SortableKey = string | number

export interface UseSortableListOptions<T> {
  items: readonly T[]
  getItemKey: (item: T) => SortableKey
  getItemLabel: (item: T) => string
  onReorder: (nextItems: T[], movedItem: T, toIndex: number) => void
  disabled?: boolean
}

export interface DropMarker {
  x: number
  y: number
  width: number
}

interface ActiveDrag<T> {
  pointerId: number
  draggedKey: SortableKey
  initialItems: T[]
  initialIndex: number
  targetIndex: number
  initialClientY: number
  initialScrollTop: number
  lastClientY: number
}

function findScrollContainer(startEl: HTMLElement | null): HTMLElement | null {
  let current: HTMLElement | null = startEl
  while (current) {
    if (current.scrollHeight > current.clientHeight) {
      return current
    }
    current = current.parentElement
  }
  return null
}

function computeDropMarker(
  prevRect: DOMRect | null,
  nextRect: DOMRect | null,
): DropMarker | null {
  if (prevRect && nextRect) {
    const x = Math.min(prevRect.left, nextRect.left)
    const width = Math.max(prevRect.right, nextRect.right) - x
    return {
      x,
      y: (prevRect.bottom + nextRect.top) / 2,
      width,
    }
  }
  if (nextRect) {
    return { x: nextRect.left, y: nextRect.top, width: nextRect.width }
  }
  if (prevRect) {
    return { x: prevRect.left, y: prevRect.bottom, width: prevRect.width }
  }
  return null
}

function computeAutoScrollDelta(clientY: number, containerRect: DOMRect): number {
  const edgeZone = Math.min(48, containerRect.height / 3)
  if (edgeZone <= 0) return 0

  if (clientY < containerRect.top + edgeZone) {
    const depth = Math.min(1, (containerRect.top + edgeZone - clientY) / edgeZone)
    return -Math.max(4, Math.round(depth * 16))
  }
  if (clientY > containerRect.bottom - edgeZone) {
    const depth = Math.min(1, (clientY - (containerRect.bottom - edgeZone)) / edgeZone)
    return Math.max(4, Math.round(depth * 16))
  }
  return 0
}

interface ScopedViewTransition {
  ready?: Promise<unknown>
}

type ViewTransitionElement = HTMLUListElement & {
  startViewTransition?: (callback: () => void) => ScopedViewTransition | void
}

function runWithViewTransition(listEl: HTMLUListElement | null, callback: () => void) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const supportsScopedTransition =
    typeof Element !== 'undefined' && 'startViewTransition' in Element.prototype

  if (prefersReducedMotion || !supportsScopedTransition) {
    callback()
    return
  }

  const scopedList = listEl as ViewTransitionElement | null
  if (scopedList && typeof scopedList.startViewTransition === 'function') {
    const transition = scopedList.startViewTransition(callback)
    if (transition?.ready && typeof transition.ready.catch === 'function') {
      transition.ready.catch(() => {})
    }
  } else {
    callback()
  }
}

const FOCUS_RESTORE_DELAY_MS = 500

export function useSortableList<T>({
  items,
  getItemKey,
  getItemLabel,
  onReorder,
  disabled = false,
}: UseSortableListOptions<T>) {
  const [statusMessage, setStatusMessage] = useState('')
  const [draggingKey, setDraggingKey] = useState<SortableKey | null>(null)
  const [dragTranslateY, setDragTranslateY] = useState(0)
  const [dropMarker, setDropMarker] = useState<DropMarker | null>(null)

  const listRef = useRef<HTMLUListElement | null>(null)
  const handleRefs = useRef<Map<SortableKey, HTMLButtonElement>>(new Map())
  const itemRefs = useRef<Map<SortableKey, HTMLLIElement>>(new Map())
  const pendingFocusKeyRef = useRef<SortableKey | null>(null)
  const focusTimerRef = useRef<number | null>(null)
  const focusRestoreKeyRef = useRef<SortableKey | null>(null)
  const activeDragRef = useRef<ActiveDrag<T> | null>(null)
  const autoScrollRafRef = useRef<number | null>(null)

  const onReorderRef = useRef(onReorder)
  const getItemKeyRef = useRef(getItemKey)
  const getItemLabelRef = useRef(getItemLabel)

  const clearPendingFocusTimer = useCallback(() => {
    focusRestoreKeyRef.current = null
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current)
      focusTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    onReorderRef.current = onReorder
    getItemKeyRef.current = getItemKey
    getItemLabelRef.current = getItemLabel
  }, [onReorder, getItemKey, getItemLabel])

  useEffect(() => {
    const handleFocusIn = (event: FocusEvent) => {
      const targetKey = focusRestoreKeyRef.current
      if (targetKey === null) return
      const pendingHandle = handleRefs.current.get(targetKey)
      if (event.target !== pendingHandle) {
        clearPendingFocusTimer()
      }
    }
    const handlePointerDownOutside = () => {
      if (focusRestoreKeyRef.current !== null) {
        clearPendingFocusTimer()
      }
    }
    document.addEventListener('focusin', handleFocusIn)
    document.addEventListener('pointerdown', handlePointerDownOutside)
    return () => {
      document.removeEventListener('focusin', handleFocusIn)
      document.removeEventListener('pointerdown', handlePointerDownOutside)
      clearPendingFocusTimer()
    }
  }, [clearPendingFocusTimer])

  useLayoutEffect(() => {
    const key = pendingFocusKeyRef.current
    if (key === null) return
    pendingFocusKeyRef.current = null
    const itemEl = itemRefs.current.get(key)
    if (itemEl && typeof itemEl.scrollIntoView === 'function') {
      itemEl.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    clearPendingFocusTimer()
    focusRestoreKeyRef.current = key
    focusTimerRef.current = window.setTimeout(() => {
      focusTimerRef.current = null
      focusRestoreKeyRef.current = null
      handleRefs.current.get(key)?.focus({ preventScroll: true })
    }, FOCUS_RESTORE_DELAY_MS)
  }, [clearPendingFocusTimer, items])

  const registerHandle = useCallback(
    (key: SortableKey) => (el: HTMLButtonElement | null) => {
      if (el) {
        handleRefs.current.set(key, el)
      } else {
        handleRefs.current.delete(key)
      }
    },
    [],
  )

  const registerItem = useCallback(
    (key: SortableKey) => (el: HTMLLIElement | null) => {
      if (el) {
        itemRefs.current.set(key, el)
      } else {
        itemRefs.current.delete(key)
      }
    },
    [],
  )

  const stopAutoScroll = useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      window.cancelAnimationFrame(autoScrollRafRef.current)
      autoScrollRafRef.current = null
    }
  }, [])

  const releaseDrag = useCallback(
    (drag: ActiveDrag<T>) => {
      stopAutoScroll()
      // Clear activeDragRef before releasing capture so synchronous lostpointercapture is ignored
      activeDragRef.current = null
      const handle = handleRefs.current.get(drag.draggedKey)
      if (handle) {
        try {
          if (typeof handle.hasPointerCapture === 'function' && handle.hasPointerCapture(drag.pointerId)) {
            handle.releasePointerCapture(drag.pointerId)
          }
        } catch {
          // Ignore if pointer capture was already released
        }
      }
      setDraggingKey(null)
      setDragTranslateY(0)
      setDropMarker(null)
    },
    [stopAutoScroll],
  )

  const cancelDrag = useCallback(
    (drag: ActiveDrag<T>) => {
      const movedItem = drag.initialItems[drag.initialIndex]
      releaseDrag(drag)
      if (movedItem !== undefined) {
        setStatusMessage(`${getItemLabelRef.current(movedItem)} 순서 변경이 취소되었습니다.`)
      }
    },
    [releaseDrag],
  )

  const updateDragPosition = useCallback((clientY: number) => {
    const drag = activeDragRef.current
    if (!drag) return
    drag.lastClientY = clientY

    const scrollContainer = findScrollContainer(listRef.current)
    const scrollDelta = (scrollContainer?.scrollTop ?? 0) - drag.initialScrollTop
    setDragTranslateY(clientY - drag.initialClientY + scrollDelta)

    const keyFn = getItemKeyRef.current
    const siblingRects: DOMRect[] = []
    for (let i = 0; i < drag.initialItems.length; i += 1) {
      if (i === drag.initialIndex) continue
      const k = keyFn(drag.initialItems[i])
      const el = itemRefs.current.get(k)
      if (el) {
        siblingRects.push(el.getBoundingClientRect())
      }
    }

    let targetIndex = 0
    for (const rect of siblingRects) {
      const midpoint = rect.top + rect.height / 2
      if (midpoint < clientY) {
        targetIndex += 1
      }
    }

    drag.targetIndex = targetIndex
    if (targetIndex === drag.initialIndex) {
      setDropMarker(null)
    } else {
      const prevRect = targetIndex > 0 ? (siblingRects[targetIndex - 1] ?? null) : null
      const nextRect = targetIndex < siblingRects.length ? (siblingRects[targetIndex] ?? null) : null
      setDropMarker(computeDropMarker(prevRect, nextRect))
    }
  }, [])

  const scheduleAutoScroll = useCallback(() => {
    if (autoScrollRafRef.current !== null) return

    const step = () => {
      autoScrollRafRef.current = null
      const drag = activeDragRef.current
      if (!drag) return

      const scrollContainer = findScrollContainer(listRef.current)
      if (!scrollContainer) return

      const delta = computeAutoScrollDelta(drag.lastClientY, scrollContainer.getBoundingClientRect())
      if (delta === 0) return

      const prevTop = scrollContainer.scrollTop
      const maxTop = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight)
      const nextTop = Math.min(maxTop, Math.max(0, prevTop + delta))
      if (nextTop !== prevTop) {
        scrollContainer.scrollTop = nextTop
        updateDragPosition(drag.lastClientY)
      }

      if (activeDragRef.current) {
        autoScrollRafRef.current = window.requestAnimationFrame(step)
      }
    }

    autoScrollRafRef.current = window.requestAnimationFrame(step)
  }, [updateDragPosition])

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const drag = activeDragRef.current
      if (!drag || event.pointerId !== drag.pointerId) return
      updateDragPosition(event.clientY)

      const scrollContainer = findScrollContainer(listRef.current)
      if (scrollContainer && computeAutoScrollDelta(event.clientY, scrollContainer.getBoundingClientRect()) !== 0) {
        scheduleAutoScroll()
      } else {
        stopAutoScroll()
      }
    }

    const handlePointerUp = (event: PointerEvent) => {
      const drag = activeDragRef.current
      if (!drag || event.pointerId !== drag.pointerId) return
      const { initialItems, initialIndex, targetIndex } = drag
      const movedItem = initialItems[initialIndex]
      releaseDrag(drag)

      if (targetIndex !== initialIndex && movedItem !== undefined) {
        const finalItems = initialItems.toSpliced(initialIndex, 1).toSpliced(targetIndex, 0, movedItem)
        setStatusMessage(`${getItemLabelRef.current(movedItem)} 항목을 ${targetIndex + 1}번째로 이동했습니다.`)
        onReorderRef.current(finalItems, movedItem, targetIndex)
      }
    }

    const handlePointerCancel = (event: PointerEvent) => {
      const drag = activeDragRef.current
      if (!drag || event.pointerId !== drag.pointerId) return
      cancelDrag(drag)
    }

    const handleLostPointerCapture = (event: Event) => {
      const drag = activeDragRef.current
      if (!drag) return
      const pointerId = (event as PointerEvent).pointerId
      if (pointerId !== drag.pointerId) return
      cancelDrag(drag)
    }

    const handleWindowKeyDown = (event: KeyboardEvent) => {
      const drag = activeDragRef.current
      if (!drag || event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation?.()
      cancelDrag(drag)
    }

    const handleWindowBlur = () => {
      const drag = activeDragRef.current
      if (!drag) return
      cancelDrag(drag)
    }

    document.addEventListener('pointermove', handlePointerMove)
    document.addEventListener('pointerup', handlePointerUp)
    document.addEventListener('pointercancel', handlePointerCancel)
    document.addEventListener('lostpointercapture', handleLostPointerCapture)
    window.addEventListener('keydown', handleWindowKeyDown, { capture: true })
    window.addEventListener('blur', handleWindowBlur)
    return () => {
      stopAutoScroll()
      document.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('pointerup', handlePointerUp)
      document.removeEventListener('pointercancel', handlePointerCancel)
      document.removeEventListener('lostpointercapture', handleLostPointerCapture)
      window.removeEventListener('keydown', handleWindowKeyDown, { capture: true })
      window.removeEventListener('blur', handleWindowBlur)
    }
  }, [cancelDrag, releaseDrag, scheduleAutoScroll, stopAutoScroll, updateDragPosition])

  const handlePointerDown = useCallback(
    (index: number) => (event: React.PointerEvent<HTMLButtonElement>) => {
      if (disabled) return
      if (activeDragRef.current !== null) return
      if (event.pointerType === 'mouse' && event.button !== 0) return

      const movedItem = items[index]
      if (movedItem === undefined) return
      const draggedKey = getItemKey(movedItem)

      try {
        event.currentTarget.setPointerCapture?.(event.pointerId)
      } catch {
        // Ignore in environments without active pointer capture
      }

      const scrollContainer = findScrollContainer(listRef.current)
      clearPendingFocusTimer()
      activeDragRef.current = {
        pointerId: event.pointerId,
        draggedKey,
        initialItems: [...items],
        initialIndex: index,
        targetIndex: index,
        initialClientY: event.clientY,
        initialScrollTop: scrollContainer?.scrollTop ?? 0,
        lastClientY: event.clientY,
      }
      setDraggingKey(draggedKey)
      setDragTranslateY(0)
      setDropMarker(null)
    },
    [clearPendingFocusTimer, disabled, getItemKey, items],
  )

  const handleKeyDown = useCallback(
    (index: number) => (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return
      if (activeDragRef.current !== null) return
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
        clearPendingFocusTimer()
        return
      }

      const delta = event.key === 'ArrowUp' ? -1 : 1
      const targetIndex = index + delta
      if (targetIndex < 0 || targetIndex >= items.length) return

      event.preventDefault()
      clearPendingFocusTimer()
      const movedItem = items[index]
      const nextItems = items.toSpliced(index, 1).toSpliced(targetIndex, 0, movedItem)
      const movedKey = getItemKey(movedItem)
      pendingFocusKeyRef.current = movedKey

      setStatusMessage(`${getItemLabel(movedItem)} 항목을 ${targetIndex + 1}번째로 이동했습니다.`)
      runWithViewTransition(listRef.current, () => {
        onReorder(nextItems, movedItem, targetIndex)
      })
    },
    [clearPendingFocusTimer, disabled, getItemKey, getItemLabel, items, onReorder],
  )

  return {
    listRef,
    orderedItems: items,
    statusMessage,
    draggingKey,
    dragTranslateY,
    dropMarker,
    registerHandle,
    registerItem,
    handlePointerDown,
    handleKeyDown,
  }
}
