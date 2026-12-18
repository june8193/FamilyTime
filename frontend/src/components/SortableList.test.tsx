import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SortableList } from './SortableList'

interface TestItem {
  id: number
  label: string
}

const INITIAL_ITEMS: TestItem[] = [
  { id: 1, label: '수면' },
  { id: 2, label: '분유' },
  { id: 3, label: '기저귀' },
]

function mockListItemRects() {
  screen.getAllByRole('listitem').forEach((row, index) => {
    const top = index * 48
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: top,
      top,
      left: 0,
      right: 300,
      bottom: top + 40,
      width: 300,
      height: 40,
      toJSON: () => ({}),
    })
  })
}

function Harness({
  onReorder = vi.fn(),
  disabled = false,
}: {
  onReorder?: (nextItems: TestItem[], movedItem: TestItem, toIndex: number) => void
  disabled?: boolean
}) {
  const [items, setItems] = useState(INITIAL_ITEMS)

  return (
    <SortableList
      items={items}
      getItemKey={(item) => item.id}
      getItemLabel={(item) => item.label}
      disabled={disabled}
      onReorder={(nextItems, movedItem, toIndex) => {
        setItems(nextItems)
        onReorder(nextItems, movedItem, toIndex)
      }}
      getItemProps={(item) => ({ 'data-testid': `item-${item.id}` })}
      renderItem={(item) => <span>{item.label}</span>}
    />
  )
}

describe('SortableList', () => {
  it('renders dedicated drag handles and supports keyboard ArrowUp/ArrowDown reordering with focus preservation and status announcement', async () => {
    const user = userEvent.setup()
    const onReorder = vi.fn()
    render(<Harness onReorder={onReorder} />)

    const handles = INITIAL_ITEMS.map((item) =>
      screen.getByRole('button', { name: new RegExp(`${item.label}.*순서 변경`) }),
    )
    expect(handles[0].className).toContain('touch-none')
    expect(handles[0].className).toContain('select-none')

    // At top boundary: ArrowUp does nothing
    handles[0].focus()
    await user.keyboard('{ArrowUp}')
    expect(onReorder).not.toHaveBeenCalled()

    // Move middle item ('분유') up to first position
    const formulaHandle = screen.getByRole('button', { name: /분유.*순서 변경/ })
    formulaHandle.focus()
    await user.keyboard('{ArrowUp}')

    expect(onReorder).toHaveBeenCalledTimes(1)
    expect(onReorder).toHaveBeenLastCalledWith(
      [INITIAL_ITEMS[1], INITIAL_ITEMS[0], INITIAL_ITEMS[2]],
      INITIAL_ITEMS[1],
      0,
    )

    const listItems = screen.getAllByRole('listitem')
    expect(listItems.map((el) => el.textContent)).toEqual(['분유', '수면', '기저귀'])

    // Focus remains on the moved item's handle
    const movedHandle = within(listItems[0]).getByRole('button', { name: /분유.*순서 변경/ })
    expect(movedHandle).toHaveFocus()

    // Status live region announces the move
    expect(screen.getByRole('status')).toHaveTextContent('분유 항목을 1번째로 이동했습니다.')

    // Move '기저귀' at bottom boundary: ArrowDown does nothing
    const diaperHandle = screen.getByRole('button', { name: /기저귀.*순서 변경/ })
    diaperHandle.focus()
    await user.keyboard('{ArrowDown}')
    expect(onReorder).toHaveBeenCalledTimes(1)

    // Move '분유' down to second position
    movedHandle.focus()
    await user.keyboard('{ArrowDown}')
    expect(onReorder).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status')).toHaveTextContent('분유 항목을 2번째로 이동했습니다.')
  })

  it('reorders items via pointer drag on handle with live displacement, ignores non-handle pointerdown, and skips no-op drops', () => {
    const onReorder = vi.fn()
    render(<Harness onReorder={onReorder} />)

    mockListItemRects()

    // Non-handle pointerdown on item body does NOT start drag
    fireEvent.pointerDown(screen.getByText('기저귀'), { pointerId: 1, button: 0, clientY: 116 })
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 1, clientY: 10 })
    expect(onReorder).not.toHaveBeenCalled()

    // Drag '기저귀' (index 2, top=96..136, midpoint=116) from handle to top (clientY=10, above item 0 midpoint=20)
    const diaperHandle = screen.getByRole('button', { name: /기저귀.*순서 변경/ })
    const setPointerCapture = vi.fn()
    diaperHandle.setPointerCapture = setPointerCapture

    fireEvent.pointerDown(diaperHandle, { pointerId: 2, button: 0, clientY: 116 })
    expect(setPointerCapture).toHaveBeenCalledWith(2)

    // Move past item 1 (midpoint=68) and item 0 (midpoint=20) -> live displacement updates DOM order immediately
    fireEvent.pointerMove(document, { pointerId: 2, clientY: 10 })
    expect(screen.getAllByRole('listitem').map((el) => el.textContent)).toEqual([
      '기저귀',
      '수면',
      '분유',
    ])
    // onReorder is only called on drop, not during move
    expect(onReorder).not.toHaveBeenCalled()

    // Drop commits the reorder
    fireEvent.pointerUp(document, { pointerId: 2, clientY: 10 })
    expect(onReorder).toHaveBeenCalledTimes(1)
    expect(onReorder).toHaveBeenLastCalledWith(
      [INITIAL_ITEMS[2], INITIAL_ITEMS[0], INITIAL_ITEMS[1]],
      INITIAL_ITEMS[2],
      0,
    )
    expect(screen.getByRole('status')).toHaveTextContent('기저귀 항목을 1번째로 이동했습니다.')

    // No-op drop (grab and release at same position) does NOT call onReorder
    mockListItemRects()
    const firstHandle = screen.getByRole('button', { name: /기저귀.*순서 변경/ })
    fireEvent.pointerDown(firstHandle, { pointerId: 3, button: 0, clientY: 20 })
    fireEvent.pointerUp(document, { pointerId: 3, clientY: 20 })
    expect(onReorder).toHaveBeenCalledTimes(1)
  })

  it('cancels drag and restores original order on pointercancel, Escape key, and window blur', () => {
    const onReorder = vi.fn()
    render(<Harness onReorder={onReorder} />)

    mockListItemRects()

    const diaperHandle = screen.getByRole('button', { name: /기저귀.*순서 변경/ })

    // 1. pointercancel restores original order
    fireEvent.pointerDown(diaperHandle, { pointerId: 10, button: 0, clientY: 116 })
    fireEvent.pointerMove(document, { pointerId: 10, clientY: 10 })
    expect(screen.getAllByRole('listitem').map((el) => el.textContent)).toEqual([
      '기저귀',
      '수면',
      '분유',
    ])
    fireEvent.pointerCancel(document, { pointerId: 10 })
    expect(screen.getAllByRole('listitem').map((el) => el.textContent)).toEqual([
      '수면',
      '분유',
      '기저귀',
    ])
    expect(onReorder).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('기저귀 순서 변경이 취소되었습니다.')

    // 2. Escape key restores original order and stops propagation
    mockListItemRects()
    fireEvent.pointerDown(diaperHandle, { pointerId: 11, button: 0, clientY: 116 })
    fireEvent.pointerMove(document, { pointerId: 11, clientY: 10 })
    const docEscapeListener = vi.fn()
    document.addEventListener('keydown', docEscapeListener)
    fireEvent.keyDown(window, { key: 'Escape' })
    document.removeEventListener('keydown', docEscapeListener)
    expect(docEscapeListener).not.toHaveBeenCalled()
    expect(screen.getAllByRole('listitem').map((el) => el.textContent)).toEqual([
      '수면',
      '분유',
      '기저귀',
    ])
    expect(onReorder).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('기저귀 순서 변경이 취소되었습니다.')

    // 3. window blur restores original order
    mockListItemRects()
    fireEvent.pointerDown(diaperHandle, { pointerId: 12, button: 0, clientY: 116 })
    fireEvent.pointerMove(document, { pointerId: 12, clientY: 10 })
    fireEvent.blur(window)
    expect(screen.getAllByRole('listitem').map((el) => el.textContent)).toEqual([
      '수면',
      '분유',
      '기저귀',
    ])
    expect(onReorder).not.toHaveBeenCalled()
  })

  it('disables pointer drag and keyboard reordering when disabled is true', async () => {
    const user = userEvent.setup()
    const onReorder = vi.fn()
    render(<Harness onReorder={onReorder} disabled={true} />)
    mockListItemRects()

    const handle = screen.getByRole('button', { name: /분유.*순서 변경/ })
    expect(handle).toBeDisabled()

    fireEvent.pointerDown(handle, { pointerId: 30, button: 0, clientY: 68 })
    fireEvent.pointerMove(document, { pointerId: 30, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 30, clientY: 10 })
    await user.keyboard('{ArrowUp}')
    expect(onReorder).not.toHaveBeenCalled()
  })

  it('auto-scrolls scrollable container when pointer is near top or bottom edge during drag', () => {
    const rafCallbacks: FrameRequestCallback[] = []
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafCallbacks.push(cb)
      return rafCallbacks.length
    })
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})

    try {
      render(<Harness />)
      const list = screen.getByRole('list')
      Object.defineProperty(list, 'clientHeight', { value: 200, configurable: true })
      Object.defineProperty(list, 'scrollHeight', { value: 500, configurable: true })
      list.scrollTop = 100
      vi.spyOn(list, 'getBoundingClientRect').mockReturnValue({
        x: 0,
        y: 100,
        top: 100,
        left: 0,
        right: 300,
        bottom: 300,
        width: 300,
        height: 200,
        toJSON: () => ({}),
      })

      const handle = screen.getByRole('button', { name: /수면.*순서 변경/ })
      fireEvent.pointerDown(handle, { pointerId: 20, button: 0, clientY: 120 })
      // Move near bottom edge (bottom = 300, clientY = 290)
      fireEvent.pointerMove(document, { pointerId: 20, clientY: 290 })

      expect(rafCallbacks.length).toBeGreaterThan(0)
      rafCallbacks[0](16)
      expect(list.scrollTop).toBeGreaterThan(100)

      fireEvent.pointerUp(document, { pointerId: 20, clientY: 290 })
      expect(cancelSpy).toHaveBeenCalled()
    } finally {
      rafSpy.mockRestore()
      cancelSpy.mockRestore()
    }
  })
})
