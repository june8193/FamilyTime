import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastRegion } from './ToastRegion'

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
})
