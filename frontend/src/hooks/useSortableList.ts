import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export type SortableKey = string | number

export interface UseSortableListOptions<T> {
  items: readonly T[]
  getItemKey: (item: T) => SortableKey
  getItemLabel: (item: T) => string
  onReorder: (nextItems: T[], movedItem: T, toIndex: number) => void
  disabled?: boolean
}

interface ActiveDrag<T> {
  pointerId: number
  draggedKey: SortableKey
  initialItems: T[]
  initialIndex: number
  currentItems: T[]
  currentIndex: number
  grabOffsetY: number
  lastClientY: number
  translateY: number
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

type ViewTransitionElement = HTMLUListElement & {
  startViewTransition?: (callback: () => void) => void
}

function runWithViewTransition(listEl: HTMLUListElement | null, callback: () => void) {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (prefersReducedMotion) {
    callback()
    return
  }

  const scopedList = listEl as ViewTransitionElement | null
  const doc = document as Document & { startViewTransition?: (cb: () => void) => void }
  if (scopedList && typeof scopedList.startViewTransition === 'function') {
    scopedList.startViewTransition(callback)
  } else if (typeof doc.startViewTransition === 'function') {
    doc.startViewTransition(callback)
  } else {
    callback()
  }
}

export function useSortableList<T>({
  items,
  getItemKey,
  getItemLabel,
  onReorder,
  disabled = false,
}: UseSortableListOptions<T>) {
  const [statusMessage, setStatusMessage] = useState('')
  const [previewItems, setPreviewItems] = useState<T[] | null>(null)
  const [draggingKey, setDraggingKey] = useState<SortableKey | null>(null)
  const [dragTranslateY, setDragTranslateY] = useState(0)

  const listRef = useRef<HTMLUListElement | null>(null)
  const handleRefs = useRef<Map<SortableKey, HTMLButtonElement>>(new Map())
  const itemRefs = useRef<Map<SortableKey, HTMLLIElement>>(new Map())
  const pendingFocusKeyRef = useRef<SortableKey | null>(null)
  const activeDragRef = useRef<ActiveDrag<T> | null>(null)
  const autoScrollRafRef = useRef<number | null>(null)

  const onReorderRef = useRef(onReorder)
  const getItemKeyRef = useRef(getItemKey)
  const getItemLabelRef = useRef(getItemLabel)

  useEffect(() => {
    onReorderRef.current = onReorder
    getItemKeyRef.current = getItemKey
    getItemLabelRef.current = getItemLabel
  }, [onReorder, getItemKey, getItemLabel])

  const orderedItems = previewItems ?? items

  useLayoutEffect(() => {
    const key = pendingFocusKeyRef.current
    if (key === null) return
    pendingFocusKeyRef.current = null
    const handle = handleRefs.current.get(key)
    handle?.focus({ preventScroll: true })
  }, [items])

  const syncDragTranslateY = useCallback((drag: ActiveDrag<T>, clientY: number, minDelta = 0) => {
    const el = itemRefs.current.get(drag.draggedKey)
    if (!el) return
    const rect = el.getBoundingClientRect()
    const layoutTop = rect.top - drag.translateY
    const nextTranslateY = clientY - drag.grabOffsetY - layoutTop
    if (Math.abs(nextTranslateY - drag.translateY) > minDelta) {
      drag.translateY = nextTranslateY
      setDragTranslateY(nextTranslateY)
    }
  }, [])

  // Recompute translateY after previewItems reorders so the dragged item stays under the pointer
  useLayoutEffect(() => {
    const drag = activeDragRef.current
    if (!drag) return
    syncDragTranslateY(drag, drag.lastClientY, 0.5)
  }, [previewItems, syncDragTranslateY])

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
      activeDragRef.current = null
      setDraggingKey(null)
      setPreviewItems(null)
      setDragTranslateY(0)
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

    const keyFn = getItemKeyRef.current
    let targetIndex = 0
    for (const item of drag.currentItems) {
      const k = keyFn(item)
      if (k === drag.draggedKey) continue
      const el = itemRefs.current.get(k)
      if (!el) continue
      const rect = el.getBoundingClientRect()
      const midpoint = rect.top + rect.height / 2
      if (midpoint < clientY) {
        targetIndex += 1
      }
    }

    if (targetIndex !== drag.currentIndex) {
      const movedItem = drag.currentItems[drag.currentIndex]
      const nextItems = drag.currentItems
        .toSpliced(drag.currentIndex, 1)
        .toSpliced(targetIndex, 0, movedItem)
      drag.currentItems = nextItems
      drag.currentIndex = targetIndex
      setPreviewItems(nextItems)
    } else {
      syncDragTranslateY(drag, clientY, -1)
    }
  }, [syncDragTranslateY])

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
      const finalItems = drag.currentItems
      const finalIndex = drag.currentIndex
      const initialIndex = drag.initialIndex
      const movedItem = finalItems[finalIndex]
      releaseDrag(drag)

      if (finalIndex !== initialIndex && movedItem !== undefined) {
        setStatusMessage(`${getItemLabelRef.current(movedItem)} 항목을 ${finalIndex + 1}번째로 이동했습니다.`)
        onReorderRef.current(finalItems, movedItem, finalIndex)
      }
    }

    const handlePointerCancel = (event: PointerEvent) => {
      const drag = activeDragRef.current
      if (!drag || event.pointerId !== drag.pointerId) return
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
    window.addEventListener('keydown', handleWindowKeyDown, { capture: true })
    window.addEventListener('blur', handleWindowBlur)
    return () => {
      stopAutoScroll()
      document.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('pointerup', handlePointerUp)
      document.removeEventListener('pointercancel', handlePointerCancel)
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
      const itemEl = itemRefs.current.get(draggedKey)
      const itemTop = itemEl ? itemEl.getBoundingClientRect().top : event.clientY

      try {
        event.currentTarget.setPointerCapture?.(event.pointerId)
      } catch {
        // Ignore in environments without active pointer capture
      }

      const snapshot = [...items]
      activeDragRef.current = {
        pointerId: event.pointerId,
        draggedKey,
        initialItems: snapshot,
        initialIndex: index,
        currentItems: snapshot,
        currentIndex: index,
        grabOffsetY: event.clientY - itemTop,
        lastClientY: event.clientY,
        translateY: 0,
      }
      setDraggingKey(draggedKey)
      setPreviewItems(snapshot)
      setDragTranslateY(0)
    },
    [disabled, getItemKey, items],
  )

  const handleKeyDown = useCallback(
    (index: number) => (event: React.KeyboardEvent<HTMLButtonElement>) => {
      if (disabled) return
      if (activeDragRef.current !== null) return
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return

      const delta = event.key === 'ArrowUp' ? -1 : 1
      const targetIndex = index + delta
      if (targetIndex < 0 || targetIndex >= items.length) return

      event.preventDefault()
      const movedItem = items[index]
      const nextItems = items.toSpliced(index, 1).toSpliced(targetIndex, 0, movedItem)
      const movedKey = getItemKey(movedItem)
      pendingFocusKeyRef.current = movedKey

      setStatusMessage(`${getItemLabel(movedItem)} 항목을 ${targetIndex + 1}번째로 이동했습니다.`)
      runWithViewTransition(listRef.current, () => {
        onReorder(nextItems, movedItem, targetIndex)
      })
    },
    [disabled, getItemKey, getItemLabel, items, onReorder],
  )

  return {
    listRef,
    orderedItems,
    statusMessage,
    draggingKey,
    dragTranslateY,
    registerHandle,
    registerItem,
    handlePointerDown,
    handleKeyDown,
  }
}
