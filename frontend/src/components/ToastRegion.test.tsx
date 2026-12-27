import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastRegion, type UndoToastItem } from './ToastRegion'

describe('ToastRegion', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('keeps role="region" aria-label="알림" with popover="manual" resident in the DOM and separates status vs alert live regions', () => {
    const showPopoverSpy = vi.spyOn(HTMLElement.prototype, 'showPopover')
    const hidePopoverSpy = vi.spyOn(HTMLElement.prototype, 'hidePopover')

    const { rerender } = render(
      <ToastRegion
        statusToast={null}
        alertToast={null}
        undoToast={null}
        onDismissStatus={vi.fn()}
        onDismissAlert={vi.fn()}
        onDismissUndo={vi.fn()}
        onUndoDelete={vi.fn()}
        onPauseUndo={vi.fn()}
        onResumeUndo={vi.fn()}
      />,
    )

    const region = screen.getByRole('region', { hidden: true })
    expect(region).toHaveAttribute('aria-label', '알림')
    expect(region).toHaveAttribute('popover', 'manual')
    expect(within(region).getByRole('status', { hidden: true })).toBeInTheDocument()
    expect(within(region).getByRole('alert', { hidden: true })).toBeInTheDocument()

    rerender(
      <ToastRegion
        statusToast="클립보드에 복사되었습니다."
        alertToast={null}
        undoToast={null}
        onDismissStatus={vi.fn()}
        onDismissAlert={vi.fn()}
        onDismissUndo={vi.fn()}
        onUndoDelete={vi.fn()}
        onPauseUndo={vi.fn()}
        onResumeUndo={vi.fn()}
      />,
    )

    expect(showPopoverSpy).toHaveBeenCalled()
    expect(within(region).getByRole('status')).toHaveTextContent('클립보드에 복사되었습니다.')
    expect(within(region).getByRole('alert')).toBeEmptyDOMElement()

    rerender(
      <ToastRegion
        statusToast={null}
        alertToast="이미 종료된 타이머입니다."
        undoToast={null}
        onDismissStatus={vi.fn()}
        onDismissAlert={vi.fn()}
        onDismissUndo={vi.fn()}
        onUndoDelete={vi.fn()}
        onPauseUndo={vi.fn()}
        onResumeUndo={vi.fn()}
      />,
    )

    expect(within(region).getByRole('alert')).toHaveTextContent('이미 종료된 타이머입니다.')

    rerender(
      <ToastRegion
        statusToast={null}
        alertToast={null}
        undoToast={null}
        onDismissStatus={vi.fn()}
        onDismissAlert={vi.fn()}
        onDismissUndo={vi.fn()}
        onUndoDelete={vi.fn()}
        onPauseUndo={vi.fn()}
        onResumeUndo={vi.fn()}
      />,
    )
    expect(hidePopoverSpy).toHaveBeenCalled()

    showPopoverSpy.mockRestore()
    hidePopoverSpy.mockRestore()
  })

  it('provides close buttons and pauses/resumes undoToast auto-dismiss on focus-within', () => {
    const onDismissStatus = vi.fn()
    const onDismissUndo = vi.fn()
    const onPauseUndo = vi.fn()
    const onResumeUndo = vi.fn()

    render(
      <ToastRegion
        statusToast="저장되었습니다."
        alertToast={null}
        undoToast={{ entryId: 10, name: '수유' }}
        onDismissStatus={onDismissStatus}
        onDismissAlert={vi.fn()}
        onDismissUndo={onDismissUndo}
        onUndoDelete={vi.fn()}
        onPauseUndo={onPauseUndo}
        onResumeUndo={onResumeUndo}
      />,
    )

    const region = screen.getByRole('region', { name: '알림' })
    const statusRegion = within(region).getByRole('status')
    const undoBtn = within(statusRegion).getByRole('button', { name: '실행 취소' })

    act(() => {
      fireEvent.focus(undoBtn)
    })
    expect(onPauseUndo).toHaveBeenCalledTimes(1)

    act(() => {
      fireEvent.blur(undoBtn, { relatedTarget: document.body })
    })
    expect(onResumeUndo).toHaveBeenCalledTimes(1)

    const closeButtons = within(statusRegion).getAllByRole('button', { name: '닫기' })
    expect(closeButtons.length).toBeGreaterThanOrEqual(2)
    fireEvent.click(closeButtons[0])
    expect(onDismissStatus).toHaveBeenCalledTimes(1)
    fireEvent.click(closeButtons[1])
    expect(onDismissUndo).toHaveBeenCalledTimes(1)
  })

  it('adds horizontal viewport padding and prevents undo/close buttons from wrapping vertically on long messages', () => {
    render(
      <ToastRegion
        statusToast="아주긴상태알림메시지테스트입니다모바일에서줄바꿈이잘되는지확인합니다"
        alertToast="아주긴오류알림메시지테스트입니다"
        undoToast={{ entryId: 10, name: '아주긴활동이름테스트' }}
        onDismissStatus={vi.fn()}
        onDismissAlert={vi.fn()}
        onDismissUndo={vi.fn()}
        onUndoDelete={vi.fn()}
        onPauseUndo={vi.fn()}
        onResumeUndo={vi.fn()}
      />,
    )

    const region = screen.getByRole('region', { name: '알림' })
    expect(region).toHaveClass('px-4')

    const statusMsg = screen.getByText(
      '아주긴상태알림메시지테스트입니다모바일에서줄바꿈이잘되는지확인합니다',
    )
    expect(statusMsg).toHaveClass('min-w-0', 'flex-1', 'break-words')

    const undoBtn = screen.getByRole('button', { name: '실행 취소' })
    expect(undoBtn).toHaveClass('shrink-0', 'whitespace-nowrap')

    for (const closeBtn of screen.getAllByRole('button', { name: '닫기' })) {
      expect(closeBtn).toHaveClass('shrink-0', 'whitespace-nowrap')
    }
  })

  it('retries showPopover() once @oddbird/popover-polyfill finishes loading when a toast is active', async () => {
    vi.resetModules()

    const originalPopover = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'popover')
    const originalShowPopover = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'showPopover',
    )
    const originalHidePopover = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'hidePopover',
    )

    let resolvePolyfill!: () => void
    const polyfillLoaded = new Promise<void>((resolve) => {
      resolvePolyfill = resolve
    })
    const showPopoverMock = vi.fn(function showPopover(this: HTMLElement) {
      this.classList.add(':popover-open')
    })

    vi.doMock('@oddbird/popover-polyfill', () =>
      polyfillLoaded.then(() => {
        Object.defineProperty(HTMLElement.prototype, 'popover', {
          configurable: true,
          get(this: HTMLElement) {
            return this.getAttribute('popover')
          },
          set(this: HTMLElement, value: string | null) {
            if (value === null) this.removeAttribute('popover')
            else this.setAttribute('popover', value)
          },
        })
        Object.defineProperty(HTMLElement.prototype, 'showPopover', {
          configurable: true,
          writable: true,
          value: showPopoverMock,
        })
        return {}
      }),
    )

    delete (HTMLElement.prototype as unknown as Record<string, unknown>).popover
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).showPopover
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).hidePopover

    try {
      const { ToastRegion: FreshToastRegion } = await import('./ToastRegion')

      render(
        <FreshToastRegion
          statusToast="첫 번째 알림"
          alertToast={null}
          undoToast={null}
          onDismissStatus={vi.fn()}
          onDismissAlert={vi.fn()}
          onDismissUndo={vi.fn()}
          onUndoDelete={vi.fn()}
          onPauseUndo={vi.fn()}
          onResumeUndo={vi.fn()}
        />,
      )

      expect(showPopoverMock).not.toHaveBeenCalled()

      await act(async () => {
        resolvePolyfill()
        await polyfillLoaded
        await Promise.resolve()
      })

      expect(showPopoverMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.doUnmock('@oddbird/popover-polyfill')
      vi.resetModules()
      if (originalPopover) {
        Object.defineProperty(HTMLElement.prototype, 'popover', originalPopover)
      }
      if (originalShowPopover) {
        Object.defineProperty(HTMLElement.prototype, 'showPopover', originalShowPopover)
      }
      if (originalHidePopover) {
        Object.defineProperty(HTMLElement.prototype, 'hidePopover', originalHidePopover)
      }
    }
  })

  it('restores focus to the next remaining toast button and then to the prior element on manual dismiss', () => {
    function Harness() {
      const [status, setStatus] = useState<string | null>('상태 알림')
      const [undo, setUndo] = useState<UndoToastItem | null>({ entryId: 1, name: '분유' })
      const [alert, setAlert] = useState<string | null>('오류 알림')

      return (
        <div>
          <button type="button">이전 버튼</button>
          <ToastRegion
            statusToast={status}
            alertToast={alert}
            undoToast={undo}
            onDismissStatus={() => setStatus(null)}
            onDismissAlert={() => setAlert(null)}
            onDismissUndo={() => setUndo(null)}
            onUndoDelete={vi.fn()}
            onPauseUndo={vi.fn()}
            onResumeUndo={vi.fn()}
          />
        </div>
      )
    }

    render(<Harness />)

    const trigger = screen.getByRole('button', { name: '이전 버튼' })
    const statusRegion = screen.getByRole('status')
    const alertRegion = screen.getByRole('alert')
    const undoBtn = within(statusRegion).getByRole('button', { name: '실행 취소' })
    const [, undoCloseBtn] = within(statusRegion).getAllByRole('button', { name: '닫기' })
    const alertCloseBtn = within(alertRegion).getByRole('button', { name: '닫기' })
    const statusCloseBtn = within(statusRegion).getAllByRole('button', { name: '닫기' })[0]

    // Focus trigger, then move into undo toast's "실행 취소", then to its "닫기"
    trigger.focus()
    expect(trigger).toHaveFocus()

    fireEvent.focus(undoBtn, { relatedTarget: trigger })
    undoBtn.focus()
    fireEvent.focus(undoCloseBtn, { relatedTarget: undoBtn })
    undoCloseBtn.focus()

    // Dismissing the middle (undo) toast should move focus forward to alert's close button
    fireEvent.click(undoCloseBtn)
    expect(alertCloseBtn).toHaveFocus()

    // Dismissing alert (no toast after it) should fall back to the remaining status toast's close button
    fireEvent.click(alertCloseBtn)
    expect(statusCloseBtn).toHaveFocus()

    // Dismissing the last remaining toast restores focus to the original trigger element
    fireEvent.click(statusCloseBtn)
    expect(trigger).toHaveFocus()
  })

  it('skips detached prior focus element and does not steal focus when dismissing from outside', () => {
    function Harness() {
      const [showTrigger, setShowTrigger] = useState(true)
      const [status, setStatus] = useState<string | null>('알림 메시지')

      return (
        <div>
          {showTrigger && <button type="button">사라질 버튼</button>}
          <button type="button" onClick={() => setShowTrigger(false)}>
            트리거 제거
          </button>
          <button type="button">유지될 외부 버튼</button>
          <ToastRegion
            statusToast={status}
            alertToast={null}
            undoToast={null}
            onDismissStatus={() => setStatus(null)}
            onDismissAlert={vi.fn()}
            onDismissUndo={vi.fn()}
            onUndoDelete={vi.fn()}
            onPauseUndo={vi.fn()}
            onResumeUndo={vi.fn()}
          />
        </div>
      )
    }

    const { rerender } = render(<Harness />)
    const vanishingBtn = screen.getByRole('button', { name: '사라질 버튼' })
    const toastCloseBtn = within(screen.getByRole('region', { name: '알림' })).getByRole(
      'button',
      { name: '닫기' },
    )

    vanishingBtn.focus()
    fireEvent.focus(toastCloseBtn, { relatedTarget: vanishingBtn })
    toastCloseBtn.focus()
    fireEvent.click(screen.getByRole('button', { name: '트리거 제거' }))

    // Re-focus close button (without changing prior ref) and dismiss while vanishingBtn is detached
    toastCloseBtn.focus()
    expect(() => fireEvent.click(toastCloseBtn)).not.toThrow()
    expect(vanishingBtn.isConnected).toBe(false)

    // Dismissing while focus is on an outside button must not steal focus
    rerender(
      <div>
        <button type="button">유지될 외부 버튼</button>
        <ToastRegion
          statusToast="두 번째 알림"
          alertToast={null}
          undoToast={null}
          onDismissStatus={vi.fn()}
          onDismissAlert={vi.fn()}
          onDismissUndo={vi.fn()}
          onUndoDelete={vi.fn()}
          onPauseUndo={vi.fn()}
          onResumeUndo={vi.fn()}
        />
      </div>,
    )
    const outsideBtn = screen.getByRole('button', { name: '유지될 외부 버튼' })
    outsideBtn.focus()
    const secondCloseBtn = within(screen.getByRole('region', { name: '알림' })).getByRole(
      'button',
      { name: '닫기' },
    )
    fireEvent.click(secondCloseBtn)
    expect(outsideBtn).toHaveFocus()
  })

  it('restores focus on undo button click and ignores detached relatedTarget during focus transitions', () => {
    function Harness() {
      const [status, setStatus] = useState<string | null>('상태 알림')
      const [undo, setUndo] = useState<UndoToastItem | null>({ entryId: 1, name: '분유' })

      return (
        <div>
          <button type="button">원래 버튼</button>
          <ToastRegion
            statusToast={status}
            alertToast={null}
            undoToast={undo}
            onDismissStatus={() => setStatus(null)}
            onDismissAlert={vi.fn()}
            onDismissUndo={() => setUndo(null)}
            onUndoDelete={() => setUndo(null)}
            onPauseUndo={vi.fn()}
            onResumeUndo={vi.fn()}
          />
        </div>
      )
    }

    render(<Harness />)
    const trigger = screen.getByRole('button', { name: '원래 버튼' })
    const statusRegion = screen.getByRole('status')
    const statusCloseBtn = within(statusRegion).getAllByRole('button', { name: '닫기' })[0]
    const undoBtn = within(statusRegion).getByRole('button', { name: '실행 취소' })

    trigger.focus()
    fireEvent.focus(undoBtn, { relatedTarget: trigger })
    undoBtn.focus()

    // Clicking 실행 취소 dismisses undoToast and moves focus to the remaining status toast
    fireEvent.click(undoBtn)
    expect(statusCloseBtn).toHaveFocus()

    // Simulate a detached node as relatedTarget -> must NOT overwrite the remembered trigger
    const detached = document.createElement('button')
    fireEvent.focus(statusCloseBtn, { relatedTarget: detached })
    statusCloseBtn.focus()

    fireEvent.click(statusCloseBtn)
    expect(trigger).toHaveFocus()
  })

  it('does not call showPopover() when @oddbird/popover-polyfill fails to load and allows retry on remount', async () => {
    vi.resetModules()

    const originalPopover = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'popover')
    const originalShowPopover = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'showPopover',
    )
    const originalHidePopover = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'hidePopover',
    )

    const showPopoverSpy = vi.fn()
    let rejectFirstLoad!: (err: Error) => void
    const firstAttempt = new Promise<void>((_, reject) => {
      rejectFirstLoad = reject
    })
    let attempt = 0

    vi.doMock('@oddbird/popover-polyfill', () => {
      attempt += 1
      if (attempt === 1) {
        return firstAttempt
      }
      return Promise.resolve().then(() => {
        Object.defineProperty(HTMLElement.prototype, 'showPopover', {
          configurable: true,
          writable: true,
          value: showPopoverSpy,
        })
        return {}
      })
    })

    delete (HTMLElement.prototype as unknown as Record<string, unknown>).popover
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).showPopover
    delete (HTMLElement.prototype as unknown as Record<string, unknown>).hidePopover

    try {
      const { ToastRegion: FreshToastRegion } = await import('./ToastRegion')

      const { unmount } = render(
        <FreshToastRegion
          statusToast="실패 시 알림"
          alertToast={null}
          undoToast={null}
          onDismissStatus={vi.fn()}
          onDismissAlert={vi.fn()}
          onDismissUndo={vi.fn()}
          onUndoDelete={vi.fn()}
          onPauseUndo={vi.fn()}
          onResumeUndo={vi.fn()}
        />,
      )

      // Define showPopover right before rejecting the import to verify failure does NOT invoke retry
      Object.defineProperty(HTMLElement.prototype, 'showPopover', {
        configurable: true,
        writable: true,
        value: showPopoverSpy,
      })
      await act(async () => {
        rejectFirstLoad(new Error('network error'))
        await firstAttempt.catch(() => {})
        await Promise.resolve()
      })
      expect(showPopoverSpy).not.toHaveBeenCalled()
      unmount()

      // Wait one tick and remount -> should retry dynamic import once more (attempt === 2)
      await act(async () => {
        render(
          <FreshToastRegion
            statusToast="재시도 알림"
            alertToast={null}
            undoToast={null}
            onDismissStatus={vi.fn()}
            onDismissAlert={vi.fn()}
            onDismissUndo={vi.fn()}
            onUndoDelete={vi.fn()}
            onPauseUndo={vi.fn()}
            onResumeUndo={vi.fn()}
          />,
        )
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(attempt).toBe(2)
    } finally {
      vi.doUnmock('@oddbird/popover-polyfill')
      vi.resetModules()
      if (originalPopover) {
        Object.defineProperty(HTMLElement.prototype, 'popover', originalPopover)
      }
      if (originalShowPopover) {
        Object.defineProperty(HTMLElement.prototype, 'showPopover', originalShowPopover)
      }
      if (originalHidePopover) {
        Object.defineProperty(HTMLElement.prototype, 'hidePopover', originalHidePopover)
      }
    }
  })
})
