import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { getOpenModalCount, subscribeOpenModals } from '../controllers/openModalRegistry'
import { NativeDialog } from './NativeDialog'

describe('NativeDialog', () => {
  it('opens via showModal() with aria-labelledby and without redundant role="dialog" or aria-modal', () => {
    const showModalSpy = vi.spyOn(HTMLDialogElement.prototype, 'showModal')
    render(
      <NativeDialog open={true} onClose={vi.fn()} labelledBy="test-dialog-title">
        <h2 id="test-dialog-title">테스트 모달</h2>
        <p>내용</p>
      </NativeDialog>,
    )

    const dialog = screen.getByRole('dialog', { name: '테스트 모달' })
    expect(dialog.tagName).toBe('DIALOG')
    expect(dialog).not.toHaveAttribute('role')
    expect(dialog).not.toHaveAttribute('aria-modal')
    expect(dialog).toHaveAttribute('aria-labelledby', 'test-dialog-title')
    expect(showModalSpy).toHaveBeenCalledTimes(1)
    showModalSpy.mockRestore()
  })

  it('closes on Escape and resets dialog.returnValue', () => {
    const onClose = vi.fn()
    render(
      <NativeDialog open={true} onClose={onClose} labelledBy="esc-title">
        <h2 id="esc-title">Esc 테스트</h2>
      </NativeDialog>,
    )

    const dialog = screen.getByRole('dialog', { name: 'Esc 테스트' }) as HTMLDialogElement
    dialog.returnValue = 'stale'
    fireEvent.keyDown(dialog, { key: 'Escape' })

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(dialog.returnValue).toBe('')
  })

  it('supports closedby="any" and pointerdown+pointerup coordinate backdrop fallback when closedBy is unsupported', () => {
    const hadClosedBy = 'closedBy' in HTMLDialogElement.prototype
    const originalDescriptor = Object.getOwnPropertyDescriptor(
      HTMLDialogElement.prototype,
      'closedBy',
    )
    if (hadClosedBy) {
      // Simulate browser without closedBy support
      delete (HTMLDialogElement.prototype as unknown as Record<string, unknown>).closedBy
    }

    try {
      const onClose = vi.fn()
      render(
        <NativeDialog open={true} onClose={onClose} labelledBy="ld-title" lightDismiss>
          <h2 id="ld-title">라이트 디스미스</h2>
          <button type="button">내부 버튼</button>
        </NativeDialog>,
      )

      const dialog = screen.getByRole('dialog', { name: '라이트 디스미스' }) as HTMLDialogElement
      expect(dialog).toHaveAttribute('closedby', 'any')

      vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
        left: 100,
        right: 300,
        top: 100,
        bottom: 300,
        width: 200,
        height: 200,
        x: 100,
        y: 100,
        toJSON: () => ({}),
      })

      // Drag from inside to outside -> must NOT close
      fireEvent.pointerDown(dialog, { clientX: 150, clientY: 150 })
      fireEvent.pointerUp(dialog, { clientX: 50, clientY: 50 })
      expect(onClose).not.toHaveBeenCalled()

      // Press and release inside -> must NOT close
      fireEvent.pointerDown(dialog, { clientX: 150, clientY: 150 })
      fireEvent.pointerUp(dialog, { clientX: 200, clientY: 200 })
      expect(onClose).not.toHaveBeenCalled()

      // Press and release outside -> MUST close
      fireEvent.pointerDown(dialog, { clientX: 50, clientY: 50 })
      fireEvent.pointerUp(dialog, { clientX: 60, clientY: 60 })
      expect(onClose).toHaveBeenCalledTimes(1)
    } finally {
      if (hadClosedBy && originalDescriptor) {
        Object.defineProperty(HTMLDialogElement.prototype, 'closedBy', originalDescriptor)
      }
    }
  })

  it('tracks open modal count and notifies subscribers across nested opens, Escape close, prop close, and unmount', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeOpenModals(listener)

    try {
      expect(getOpenModalCount()).toBe(0)

      const { rerender, unmount } = render(
        <>
          <NativeDialog open={true} onClose={vi.fn()} labelledBy="outer-title">
            <h2 id="outer-title">바깥 모달</h2>
          </NativeDialog>
          <NativeDialog open={false} onClose={vi.fn()} labelledBy="inner-title">
            <h2 id="inner-title">안쪽 모달</h2>
          </NativeDialog>
        </>,
      )

      expect(getOpenModalCount()).toBe(1)
      expect(listener).toHaveBeenCalledTimes(1)

      rerender(
        <>
          <NativeDialog open={true} onClose={vi.fn()} labelledBy="outer-title">
            <h2 id="outer-title">바깥 모달</h2>
          </NativeDialog>
          <NativeDialog open={true} onClose={vi.fn()} labelledBy="inner-title">
            <h2 id="inner-title">안쪽 모달</h2>
          </NativeDialog>
        </>,
      )

      expect(getOpenModalCount()).toBe(2)
      expect(listener).toHaveBeenCalledTimes(2)

      // Escape closes the topmost (inner) dialog immediately
      const innerDialog = screen.getByRole('dialog', { name: '안쪽 모달' })
      fireEvent.keyDown(innerDialog, { key: 'Escape' })
      expect(getOpenModalCount()).toBe(1)

      // Closing the outer dialog via prop drops count to 0
      rerender(
        <>
          <NativeDialog open={false} onClose={vi.fn()} labelledBy="outer-title">
            <h2 id="outer-title">바깥 모달</h2>
          </NativeDialog>
          <NativeDialog open={false} onClose={vi.fn()} labelledBy="inner-title">
            <h2 id="inner-title">안쪽 모달</h2>
          </NativeDialog>
        </>,
      )
      expect(getOpenModalCount()).toBe(0)

      // Re-open and unmount directly -> count returns to 0
      rerender(
        <NativeDialog open={true} onClose={vi.fn()} labelledBy="outer-title">
          <h2 id="outer-title">바깥 모달</h2>
        </NativeDialog>,
      )
      expect(getOpenModalCount()).toBe(1)
      unmount()
      expect(getOpenModalCount()).toBe(0)

      const countBeforeUnsub = listener.mock.calls.length
      unsubscribe()
      const { unmount: unmountAfter } = render(
        <NativeDialog open={true} onClose={vi.fn()} labelledBy="after-title">
          <h2 id="after-title">구독 해제 후 모달</h2>
        </NativeDialog>,
      )
      expect(listener.mock.calls.length).toBe(countBeforeUnsub)
      unmountAfter()
    } finally {
      unsubscribe()
    }
  })
})
