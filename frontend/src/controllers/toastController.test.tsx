import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NativeDialog } from '../components/NativeDialog'
import { createToastController } from './toastController'

describe('ToastController', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows status and alert toasts and auto-dismisses after 4500ms', () => {
    const controller = createToastController()
    const listener = vi.fn()
    const unsubscribe = controller.subscribe(listener)

    controller.showToast('저장되었습니다.', 'status')
    expect(controller.getSnapshot().statusToast).toBe('저장되었습니다.')

    // Repeated identical message appends NBSP so live regions re-announce
    controller.showToast('저장되었습니다.', 'status')
    expect(controller.getSnapshot().statusToast).toBe('저장되었습니다.\u00A0')

    controller.showToast('충돌이 발생했습니다.', 'alert')
    expect(controller.getSnapshot().alertToast).toBe('충돌이 발생했습니다.')

    vi.advanceTimersByTime(4499)
    expect(controller.getSnapshot().statusToast).not.toBeNull()
    expect(controller.getSnapshot().alertToast).not.toBeNull()

    vi.advanceTimersByTime(1)
    expect(controller.getSnapshot().statusToast).toBeNull()
    expect(controller.getSnapshot().alertToast).toBeNull()
    expect(listener).toHaveBeenCalled()

    unsubscribe()
    controller.dispose()
  })

  it('dismisses status and alert toasts immediately when requested', () => {
    const controller = createToastController()
    controller.showToast('안내', 'status')
    controller.showToast('경고', 'alert')

    controller.dismissStatusToast()
    expect(controller.getSnapshot().statusToast).toBeNull()
    expect(controller.getSnapshot().alertToast).toBe('경고')

    controller.dismissAlertToast()
    expect(controller.getSnapshot().alertToast).toBeNull()

    controller.dispose()
  })

  it('manages undo toast timer with pause, resume, and dismiss', () => {
    const controller = createToastController()
    controller.showUndoToast({ entryId: 42, name: '분유' })
    expect(controller.getSnapshot().undoToast).toEqual({ entryId: 42, name: '분유' })

    // Advance 3s, then pause — should not expire even after another 5s
    vi.advanceTimersByTime(3000)
    controller.pauseUndoTimer()
    vi.advanceTimersByTime(5000)
    expect(controller.getSnapshot().undoToast).toEqual({ entryId: 42, name: '분유' })

    // Resume starts a fresh 5000ms timer; calling resume twice does not reset it
    controller.resumeUndoTimer()
    vi.advanceTimersByTime(3000)
    controller.resumeUndoTimer()
    vi.advanceTimersByTime(1999)
    expect(controller.getSnapshot().undoToast).toEqual({ entryId: 42, name: '분유' })

    vi.advanceTimersByTime(1)
    expect(controller.getSnapshot().undoToast).toBeNull()

    // Dismiss clears immediately
    controller.showUndoToast({ entryId: 43, name: '수면' })
    controller.dismissUndoToast()
    expect(controller.getSnapshot().undoToast).toBeNull()

    controller.dispose()
  })

  it('clears all timers on dispose', () => {
    const controller = createToastController()
    const listener = vi.fn()
    controller.subscribe(listener)

    controller.showToast('상태', 'status')
    controller.showToast('오류', 'alert')
    controller.showUndoToast({ entryId: 1, name: '목욕' })
    listener.mockClear()

    controller.dispose()
    vi.advanceTimersByTime(10000)

    expect(listener).not.toHaveBeenCalled()
  })

  it('queues status, alert, and undo toasts with paused timers while any NativeDialog is open and flushes once all close', () => {
    const controller = createToastController()
    const listener = vi.fn()
    controller.subscribe(listener)

    const { rerender, unmount } = render(
      <div>
        <NativeDialog open={true} onClose={vi.fn()} labelledBy="m1-title">
          <h2 id="m1-title">모달 1</h2>
        </NativeDialog>
        <NativeDialog open={true} onClose={vi.fn()} labelledBy="m2-title">
          <h2 id="m2-title">모달 2</h2>
        </NativeDialog>
      </div>,
    )

    controller.showToast('백그라운드 안내', 'status')
    controller.showToast('백그라운드 오류', 'alert')
    controller.showUndoToast({ entryId: 99, name: '분유' })

    expect(controller.getSnapshot()).toEqual({
      statusToast: null,
      alertToast: null,
      undoToast: null,
    })
    expect(listener).not.toHaveBeenCalled()

    // Timers must not expire while modals remain open
    vi.advanceTimersByTime(10000)

    // Closing one of two nested modals must keep toasts queued
    rerender(
      <div>
        <NativeDialog open={true} onClose={vi.fn()} labelledBy="m1-title">
          <h2 id="m1-title">모달 1</h2>
        </NativeDialog>
        <NativeDialog open={false} onClose={vi.fn()} labelledBy="m2-title">
          <h2 id="m2-title">모달 2</h2>
        </NativeDialog>
      </div>,
    )
    expect(controller.getSnapshot()).toEqual({
      statusToast: null,
      alertToast: null,
      undoToast: null,
    })

    // Closing the last modal flushes all queued toasts together and starts fresh timers
    unmount()
    expect(controller.getSnapshot()).toEqual({
      statusToast: '백그라운드 안내',
      alertToast: '백그라운드 오류',
      undoToast: { entryId: 99, name: '분유' },
    })
    expect(listener).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(4499)
    expect(controller.getSnapshot().statusToast).toBe('백그라운드 안내')
    expect(controller.getSnapshot().alertToast).toBe('백그라운드 오류')
    expect(controller.getSnapshot().undoToast).toEqual({ entryId: 99, name: '분유' })

    vi.advanceTimersByTime(1)
    expect(controller.getSnapshot().statusToast).toBeNull()
    expect(controller.getSnapshot().alertToast).toBeNull()
    expect(controller.getSnapshot().undoToast).toEqual({ entryId: 99, name: '분유' })

    vi.advanceTimersByTime(500)
    expect(controller.getSnapshot().undoToast).toBeNull()

    controller.dispose()
  })

  it('discards dismissed queued toasts while a modal is open and stops reacting after dispose', () => {
    const controller = createToastController()
    const listener = vi.fn()
    controller.subscribe(listener)

    const { unmount } = render(
      <NativeDialog open={true} onClose={vi.fn()} labelledBy="m-dismiss-title">
        <h2 id="m-dismiss-title">모달</h2>
      </NativeDialog>,
    )

    controller.showToast('취소될 안내', 'status')
    controller.showUndoToast({ entryId: 50, name: '수면' })
    controller.dismissUndoToast()
    controller.showToast('유지될 오류', 'alert')

    unmount()

    expect(controller.getSnapshot()).toEqual({
      statusToast: '취소될 안내',
      alertToast: '유지될 오류',
      undoToast: null,
    })

    // Re-open modal, queue toast, dispose before closing modal -> must not flush
    const { unmount: unmount2 } = render(
      <NativeDialog open={true} onClose={vi.fn()} labelledBy="m-dispose-title">
        <h2 id="m-dispose-title">모달 2</h2>
      </NativeDialog>,
    )
    controller.showToast('폐기될 안내', 'status')
    listener.mockClear()
    controller.dispose()
    unmount2()
    vi.advanceTimersByTime(10000)

    expect(listener).not.toHaveBeenCalled()
  })
})
