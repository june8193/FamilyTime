import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem } from '../types/tracker'
import { QuickEntryModal } from './QuickEntryModal'

const SLEEP_ACTIVITY: ActivityTypeItem = {
  id: 1,
  tracker_id: null,
  category: 'babycare',
  code: 'sleep',
  name: '수면',
  source_type: 'built-in',
  supports_timer: true,
  is_active: true,
  display_order: 1,
  field_schema: null,
}

const FORMULA_ACTIVITY: ActivityTypeItem = {
  id: 3,
  tracker_id: null,
  category: 'babycare',
  code: 'formula',
  name: '분유',
  source_type: 'built-in',
  supports_timer: false,
  is_active: true,
  display_order: 3,
  field_schema: null,
}

describe('QuickEntryModal accessibility and unified lifecycle', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('exposes dynamic submit errors with role="alert"', async () => {
    const onCreateEntry = vi.fn(async () => '기록 저장에 실패했습니다.')
    const onClose = vi.fn()

    render(
      <QuickEntryModal
        activityType={FORMULA_ACTIVITY}
        onClose={onClose}
        onCreateEntry={onCreateEntry}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '저장' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('기록 저장에 실패했습니다.')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('locks duplicate in-flight submits synchronously', async () => {
    let resolveCreate!: (val: string | null) => void
    const onCreateEntry = vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          resolveCreate = resolve
        }),
    )
    const onClose = vi.fn()

    render(
      <QuickEntryModal
        activityType={FORMULA_ACTIVITY}
        onClose={onClose}
        onCreateEntry={onCreateEntry}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    const submitBtn = screen.getByRole('button', { name: '저장' })
    fireEvent.click(submitBtn)
    fireEvent.click(submitBtn)

    expect(onCreateEntry).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(submitBtn).toBeDisabled())

    resolveCreate(null)
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('defaults ended_at to started_at for timer activities, sends null for non-timer, and serializes benchmark details', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-04-10T13:00:25.000Z'))

    const onCreateSleep = vi.fn(async () => null)
    const { unmount } = render(
      <QuickEntryModal
        activityType={SLEEP_ACTIVITY}
        onClose={vi.fn()}
        onCreateEntry={onCreateSleep}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onCreateSleep).toHaveBeenCalledTimes(1))
    expect(onCreateSleep).toHaveBeenCalledWith(
      expect.objectContaining({
        activity_type_id: SLEEP_ACTIVITY.id,
        started_at: '2026-04-10T13:00:00.000Z',
        ended_at: '2026-04-10T13:00:00.000Z',
      }),
    )
    unmount()

    const onCreateFormula = vi.fn(async () => null)
    const { unmount: unmountFormula } = render(
      <QuickEntryModal
        activityType={FORMULA_ACTIVITY}
        onClose={vi.fn()}
        onCreateEntry={onCreateFormula}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onCreateFormula).toHaveBeenCalledTimes(1))
    expect(onCreateFormula).toHaveBeenCalledWith(
      expect.objectContaining({
        activity_type_id: FORMULA_ACTIVITY.id,
        started_at: '2026-04-10T13:00:00.000Z',
        ended_at: null,
      }),
    )
    unmountFormula()

    const onCreateBenchmark = vi.fn(async () => null)
    const confirmRestrictedAction = vi.fn(async () => true)
    render(
      <QuickEntryModal
        activityType={{
          id: 21,
          tracker_id: 300,
          category: 'workout',
          code: 'benchmark',
          name: '턱걸이',
          source_type: 'built-in',
          supports_timer: false,
          is_active: true,
          display_order: 1,
          field_schema: null,
        }}
        benchmarkContext={{ unit: '회', previousPr: 20, todayValue: null }}
        confirmRestrictedAction={confirmRestrictedAction}
        onClose={vi.fn()}
        onCreateEntry={onCreateBenchmark}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    await waitFor(() => expect(onCreateBenchmark).toHaveBeenCalledTimes(1))
    expect(confirmRestrictedAction).toHaveBeenCalledWith(21, {
      is_benchmark: true,
      metric_value: 20,
      unit: '회',
    })
    expect(onCreateBenchmark).toHaveBeenCalledWith(
      expect.objectContaining({
        activity_type_id: 21,
        started_at: '2026-04-10T13:00:00.000Z',
        ended_at: null,
        details: {
          is_benchmark: true,
          metric_value: 20,
          unit: '회',
        },
      }),
    )
  })

  it('pins [취소 | 제목 | 저장] header with form linking, removes duplicate buttons, and separates 타이머 시작 in scroll body', async () => {
    const onCreateEntry = vi.fn(async () => '입력값 오류')
    const { unmount } = render(
      <QuickEntryModal
        activityType={SLEEP_ACTIVITY}
        onClose={vi.fn()}
        onCreateEntry={onCreateEntry}
        onStartTimer={vi.fn(async () => null)}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '수면 기록' })
    const form = dialog.querySelector('form')!
    const heading = within(dialog).getByRole('heading', { name: '수면 기록' })
    const headerWrapper = heading.closest<HTMLElement>('.shrink-0')!
    const scrollContainer = form.parentElement!

    const cancelBtn = within(dialog).getByRole('button', { name: '취소' })
    const saveBtn = within(dialog).getByRole('button', { name: '저장' })
    const timerBtn = within(dialog).getByRole('button', { name: '타이머 시작' })

    expect(headerWrapper).toContainElement(cancelBtn)
    expect(headerWrapper).toContainElement(saveBtn)
    expect(headerWrapper).not.toContainElement(timerBtn)
    expect(scrollContainer).toContainElement(timerBtn)
    expect(saveBtn).toHaveAttribute('type', 'submit')
    expect(saveBtn).toHaveAttribute('form', form.id)
    expect(within(dialog).getAllByRole('button', { name: '취소' })).toHaveLength(1)
    expect(within(dialog).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '기록 저장' })).not.toBeInTheDocument()

    fireEvent.click(saveBtn)
    const alert = await within(dialog).findByRole('alert')
    expect(scrollContainer).toContainElement(alert)
    expect(Boolean(alert.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
      true,
    )
    unmount()

    render(
      <QuickEntryModal
        activityType={FORMULA_ACTIVITY}
        onClose={vi.fn()}
        onCreateEntry={vi.fn(async () => null)}
        onStartTimer={vi.fn(async () => null)}
      />,
    )
    expect(screen.queryByRole('button', { name: '타이머 시작' })).not.toBeInTheDocument()
  })
})
