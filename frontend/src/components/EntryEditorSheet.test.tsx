import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createInMemoryTrackerTransport } from '../transport/inMemoryTrackerTransport'
import type { ActivityTypeItem, EntryItem, TrackerDetail } from '../types/tracker'
import type { SerializedEntryDraftPayload } from '../utils/activityCatalog'
import { EntryEditorSheet, EntryEditorShellProvider } from './EntryEditorSheet'

const SLEEP_TYPE: ActivityTypeItem = {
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

const FORMULA_TYPE: ActivityTypeItem = {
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

function makeTracker(activityTypes: ActivityTypeItem[]): TrackerDetail {
  return {
    id: 100,
    name: '현이 육아',
    category: 'babycare',
    birth_date: '2026-01-01',
    my_role: 'Owner',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    activity_types: activityTypes,
  }
}

describe('EntryEditorSheet integration seam', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('creates completed entries through inMemoryTrackerTransport with effectiveTimes serialization', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-04-10T13:00:25.000Z'))

    const transport = createInMemoryTrackerTransport({
      trackers: [makeTracker([SLEEP_TYPE, FORMULA_TYPE])],
    })
    const onClose = vi.fn()
    const sleepSubmitSpy = vi.fn(async (payload: SerializedEntryDraftPayload) => {
      await transport.createEntry(100, {
        ...payload,
        activity_type_id: payload.activity_type_id ?? SLEEP_TYPE.id,
      })
      return null
    })

    const { unmount } = render(
      <EntryEditorSheet
        title="수면 기록"
        iconCode={SLEEP_TYPE.code}
        activityType={SLEEP_TYPE}
        includeActivityTypeId
        defaultEndedAtToStartedAt
        onClose={onClose}
        onSubmit={sleepSubmitSpy}
        renderFooter={({ submitting, close }) => (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button type="button" onClick={close}>
              취소
            </button>
            <button type="submit" disabled={submitting}>
              기록 저장
            </button>
          </div>
        )}
      />,
    )

    fireEvent.change(screen.getByLabelText('메모 (선택)'), { target: { value: '낮잠 기록' } })
    fireEvent.click(screen.getByRole('button', { name: '기록 저장' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(sleepSubmitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        activity_type_id: SLEEP_TYPE.id,
        started_at: '2026-04-10T13:00:00.000Z',
        ended_at: '2026-04-10T13:00:00.000Z',
        memo: '낮잠 기록',
      }),
    )
    const sleepList = await transport.listEntries(100)
    expect(sleepList.items).toHaveLength(1)
    expect(sleepList.items[0]).toMatchObject({
      activity_type_id: SLEEP_TYPE.id,
      started_at: '2026-04-10T13:00:00.000Z',
      ended_at: '2026-04-10T13:00:00.000Z',
      memo: '낮잠 기록',
    })
    unmount()

    const onCloseFormula = vi.fn()
    const formulaSubmitSpy = vi.fn(async (payload: SerializedEntryDraftPayload) => {
      await transport.createEntry(100, {
        ...payload,
        activity_type_id: payload.activity_type_id ?? FORMULA_TYPE.id,
      })
      return null
    })
    render(
      <EntryEditorSheet
        title="분유 기록"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        includeActivityTypeId
        defaultEndedAtToStartedAt
        onClose={onCloseFormula}
        onSubmit={formulaSubmitSpy}
        renderFooter={({ submitting }) => (
          <button type="submit" disabled={submitting}>
            기록 저장
          </button>
        )}
      />,
    )

    fireEvent.change(screen.getByLabelText('수유량 (ml, 선택)'), { target: { value: '180' } })
    fireEvent.click(screen.getByRole('button', { name: '기록 저장' }))

    await waitFor(() => expect(onCloseFormula).toHaveBeenCalledTimes(1))
    expect(formulaSubmitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        activity_type_id: FORMULA_TYPE.id,
        started_at: '2026-04-10T13:00:00.000Z',
        ended_at: null,
        details: { amount_ml: 180 },
      }),
    )
    const allEntries = await transport.listEntries(100)
    const formulaEntry = allEntries.items.find((e) => e.activity_type_id === FORMULA_TYPE.id)
    expect(formulaEntry).toMatchObject({
      activity_type_id: FORMULA_TYPE.id,
      details: { amount_ml: 180 },
    })
  })

  it('preserves second-level timestamps on edit and active timer stop via effectiveTimes', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const originalStart = '2026-04-10T04:00:15.000Z'
    const originalEnd = '2026-04-10T04:00:45.000Z'
    const activeStart = '2026-04-10T05:00:20.000Z'
    const stopNow = '2026-04-10T05:00:50.000Z'
    vi.setSystemTime(new Date(stopNow))

    const completedEntry: EntryItem = {
      id: 10,
      tracker_id: 100,
      activity_type_id: SLEEP_TYPE.id,
      activity_type_code: SLEEP_TYPE.code,
      activity_type_name: SLEEP_TYPE.name,
      started_at: originalStart,
      ended_at: originalEnd,
      memo: null,
      details: { sleep_type: '낮잠' },
      created_by: 1,
      created_by_name: '엄마',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: originalStart,
      updated_at: originalEnd,
    }
    const activeTimer: EntryItem = {
      ...completedEntry,
      id: 11,
      started_at: activeStart,
      ended_at: null,
      created_at: activeStart,
      updated_at: activeStart,
    }

    const transport = createInMemoryTrackerTransport({
      trackers: [makeTracker([SLEEP_TYPE])],
      entries: [completedEntry, activeTimer],
    })

    const onCloseEdit = vi.fn()
    const editSubmitSpy = vi.fn(async (payload: SerializedEntryDraftPayload) => {
      await transport.updateEntry(100, completedEntry.id, payload)
      return null
    })
    const { unmount } = render(
      <EntryEditorSheet
        title="수면 상세"
        iconCode={SLEEP_TYPE.code}
        activityType={SLEEP_TYPE}
        entry={completedEntry}
        supportsTimer
        onClose={onCloseEdit}
        onSubmit={editSubmitSpy}
        renderFooter={({ submitting }) => (
          <button type="submit" disabled={submitting}>
            저장
          </button>
        )}
      />,
    )

    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30초')
    fireEvent.change(screen.getByLabelText('메모 (선택)'), { target: { value: '숙면' } })
    fireEvent.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(onCloseEdit).toHaveBeenCalledTimes(1))
    expect(editSubmitSpy.mock.calls[0]?.[0]).not.toHaveProperty('activity_type_id')
    const afterEdit = (await transport.listEntries(100)).items.find((e) => e.id === 10)
    expect(afterEdit).toMatchObject({
      started_at: originalStart,
      ended_at: originalEnd,
      memo: '숙면',
    })
    unmount()

    const onCloseTimer = vi.fn()
    const timerSubmitSpy = vi.fn(async (payload: SerializedEntryDraftPayload) => {
      await transport.stopTimer(100, activeTimer.id, {
        ...payload,
        ended_at: payload.ended_at ?? undefined,
      })
      return null
    })
    const mountMinMs = Date.now()
    render(
      <EntryEditorSheet
        title="수면 타이머 보정"
        iconCode={SLEEP_TYPE.code}
        activityType={SLEEP_TYPE}
        entry={activeTimer}
        supportsTimer
        isActiveTimer
        allowClearEndedAt={false}
        onClose={onCloseTimer}
        onSubmit={timerSubmitSpy}
        renderFooter={({ submitting }) => (
          <button type="submit" disabled={submitting}>
            보정 후 종료
          </button>
        )}
      />,
    )
    const mountMaxMs = Date.now()

    expect(screen.getByTestId('entry-duration-display')).toHaveTextContent('소요 시간: 30초')
    fireEvent.click(screen.getByRole('button', { name: '보정 후 종료' }))

    await waitFor(() => expect(onCloseTimer).toHaveBeenCalledTimes(1))
    expect(timerSubmitSpy.mock.calls[0]?.[0]).not.toHaveProperty('activity_type_id')
    const afterStop = (await transport.listEntries(100)).items.find((e) => e.id === 11)
    expect(afterStop?.started_at).toBe(activeStart)
    const stoppedEndMs = Date.parse(afterStop?.ended_at ?? '')
    expect(stoppedEndMs).toBeGreaterThanOrEqual(mountMinMs)
    expect(stoppedEndMs).toBeLessThanOrEqual(mountMaxMs)
  })

  it('gates submit and confirmed secondary actions behind confirmRestrictedAction', async () => {
    const onSubmit = vi.fn(async () => null)
    const onStartTimer = vi.fn(async (_payload: SerializedEntryDraftPayload) => null)
    const onCancelTimer = vi.fn(async () => null)
    const onClose = vi.fn()
    const confirmRestrictedAction = vi
      .fn(async (_details: Record<string, unknown>) => false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)

    render(
      <EntryEditorSheet
        title="수면 기록"
        iconCode={SLEEP_TYPE.code}
        activityType={SLEEP_TYPE}
        defaultEndedAtToStartedAt
        confirmRestrictedAction={confirmRestrictedAction}
        onClose={onClose}
        onSubmit={onSubmit}
        renderFooter={({ submitting, runAction }) => (
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void runAction(() => onCancelTimer())}
            >
              타이머 취소
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() =>
                void runAction((payload) => onStartTimer(payload), {
                  validateForm: true,
                  confirmRestricted: true,
                })
              }
            >
              타이머 시작
            </button>
            <button type="submit" disabled={submitting}>
              기록 저장
            </button>
          </>
        )}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: '기록 저장' }))
    await waitFor(() => expect(confirmRestrictedAction).toHaveBeenCalledTimes(1))
    expect(confirmRestrictedAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ sleep_type: expect.any(String) }),
    )
    expect(onSubmit).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '타이머 시작' }))
    await waitFor(() => expect(confirmRestrictedAction).toHaveBeenCalledTimes(2))
    expect(onStartTimer).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '타이머 시작' }))
    await waitFor(() => expect(onStartTimer).toHaveBeenCalledTimes(1))
    expect(onClose).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: '타이머 취소' }))
    await waitFor(() => expect(onCancelTimer).toHaveBeenCalledTimes(1))
    expect(confirmRestrictedAction).toHaveBeenCalledTimes(3)
  })

  it('shows role="alert" on error, locks duplicate in-flight submits, and isolates readOnly viewers', async () => {
    let resolvePending!: (val: string | null) => void
    const onSubmit = vi.fn(
      () =>
        new Promise<string | null>((resolve) => {
          resolvePending = resolve
        }),
    )
    const onClose = vi.fn()
    const onUpdateCoreFieldOptions = vi.fn(async () => null)

    const { unmount } = render(
      <EntryEditorSheet
        title="분유 기록"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        defaultEndedAtToStartedAt
        onClose={onClose}
        onSubmit={onSubmit}
        onUpdateCoreFieldOptions={onUpdateCoreFieldOptions}
        renderFooter={({ submitting }) => (
          <button type="submit" disabled={submitting}>
            기록 저장
          </button>
        )}
      />,
    )

    const submitBtn = screen.getByRole('button', { name: '기록 저장' })
    fireEvent.click(submitBtn)
    fireEvent.click(submitBtn)
    expect(onSubmit).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(submitBtn).toBeDisabled())

    resolvePending('저장에 실패했습니다.')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('저장에 실패했습니다.')
    expect(onClose).not.toHaveBeenCalled()
    await waitFor(() => expect(submitBtn).not.toBeDisabled())
    unmount()

    const viewerSubmit = vi.fn(async () => null)
    const viewerAction = vi.fn(async () => null)
    const viewerPresetAdd = vi.fn(async () => ({ ok: true as const }))
    render(
      <EntryEditorSheet
        title="분유 상세"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        readOnly
        fieldPresets={{
          presetsByField: {
            amount_ml: [
              {
                id: 1,
                tracker_id: 100,
                activity_type_id: FORMULA_TYPE.id,
                field_key: 'amount_ml',
                value: '160',
                display_order: 0,
                created_by: 1,
                created_at: '',
                updated_at: '',
              },
            ],
          },
          addPreset: viewerPresetAdd,
          removePreset: vi.fn(async () => {}),
        }}
        onUpdateCoreFieldOptions={onUpdateCoreFieldOptions}
        onClose={vi.fn()}
        onSubmit={viewerSubmit}
        renderFooter={({ runAction }) => (
          <>
            <button type="submit">강제 저장</button>
            <button type="button" onClick={() => void runAction(viewerAction)}>
              강제 액션
            </button>
          </>
        )}
      />,
    )

    expect(screen.getByLabelText('수유량 (ml, 선택)')).toBeDisabled()
    expect(screen.queryByRole('button', { name: '+ 추가' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '강제 저장' }))
    fireEvent.click(screen.getByRole('button', { name: '강제 액션' }))
    expect(viewerSubmit).not.toHaveBeenCalled()
    expect(viewerAction).not.toHaveBeenCalled()
  })

  it('wires accessible form validation and blocks validateForm actions when invalid', async () => {
    const onStartTimer = vi.fn(async () => null)
    const reportValiditySpy = vi.spyOn(HTMLFormElement.prototype, 'reportValidity')

    render(
      <EntryEditorSheet
        title="분유 기록"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => null)}
        renderFooter={({ runAction }) => (
          <button
            type="button"
            onClick={() => void runAction(onStartTimer, { validateForm: true })}
          >
            타이머 시작
          </button>
        )}
      />,
    )

    const amountInput = screen.getByLabelText('수유량 (ml, 선택)')
    expect(amountInput).toHaveAttribute('aria-invalid', 'false')

    fireEvent.change(amountInput, { target: { value: '9999' } })
    fireEvent.blur(amountInput)
    expect(amountInput).toHaveAttribute('aria-invalid', 'true')
    expect(amountInput).toHaveAttribute('aria-describedby', expect.stringContaining('-error'))

    try {
      fireEvent.click(screen.getByRole('button', { name: '타이머 시작' }))
      expect(reportValiditySpy).toHaveBeenCalledTimes(1)
      expect(onStartTimer).not.toHaveBeenCalled()
    } finally {
      reportValiditySpy.mockRestore()
    }
  })

  it('supports beforeForm, renderBody with buildDetails, afterForm, and extraDialogs slots', async () => {
    const onSubmit = vi.fn(async () => null)
    const onClose = vi.fn()
    const confirmRestrictedAction = vi.fn(async () => true)

    render(
      <EntryEditorSheet
        title="벤치마크 기록"
        iconCode="benchmark"
        activityType={FORMULA_TYPE}
        includeActivityTypeId
        beforeForm={<div data-testid="slot-before">요약</div>}
        afterForm={<section data-testid="slot-after">이력</section>}
        extraDialogs={({ submitting }) => (
          <div data-testid="slot-dialog" data-submitting={String(submitting)}>
            삭제 확인
          </div>
        )}
        buildDetails={() => ({ is_benchmark: true, metric_value: 25, unit: '회' })}
        confirmRestrictedAction={confirmRestrictedAction}
        renderBody={({ draft, patchDraft }) => (
          <label>
            커스텀 메모
            <input
              value={draft.memo}
              onChange={(e) => patchDraft({ memo: e.target.value })}
            />
          </label>
        )}
        onClose={onClose}
        onSubmit={onSubmit}
        renderFooter={({ submitting }) => (
          <button type="submit" disabled={submitting}>
            기록 저장
          </button>
        )}
      />,
    )

    expect(screen.getByTestId('slot-before')).toHaveTextContent('요약')
    expect(screen.getByTestId('slot-after')).toHaveTextContent('이력')
    expect(screen.getByTestId('slot-dialog')).toHaveTextContent('삭제 확인')
    expect(screen.getByTestId('slot-dialog')).toHaveAttribute('data-submitting', 'false')

    fireEvent.change(screen.getByLabelText('커스텀 메모'), { target: { value: '신기록' } })
    fireEvent.click(screen.getByRole('button', { name: '기록 저장' }))

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(confirmRestrictedAction).toHaveBeenCalledWith({
      is_benchmark: true,
      metric_value: 25,
      unit: '회',
    })
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        activity_type_id: FORMULA_TYPE.id,
        memo: '신기록',
        ended_at: null,
        details: { is_benchmark: true, metric_value: 25, unit: '회' },
      }),
    )
  })

  it('resolves shared nightSleepWindow, presets, and core field option updater from EntryEditorShellProvider with readOnly isolation and prop overrides', () => {
    const contextPresets = {
      presetsByField: {
        amount_ml: [
          {
            id: 1,
            tracker_id: 100,
            activity_type_id: FORMULA_TYPE.id,
            field_key: 'amount_ml',
            value: '180',
            display_order: 0,
            created_by: 1,
            created_at: '',
            updated_at: '',
          },
        ],
      },
      addPreset: vi.fn(async () => ({ ok: true as const })),
      removePreset: vi.fn(async () => {}),
    }
    const resolveFieldPresets = vi.fn(() => contextPresets)
    const resolveUpdateCoreFieldOptions = vi.fn(() => vi.fn(async () => null))

    const { unmount } = render(
      <EntryEditorShellProvider
        value={{
          nightSleepWindow: { start: '19:00', end: '06:00' },
          resolveFieldPresets,
          resolveUpdateCoreFieldOptions,
        }}
      >
        <EntryEditorSheet
          title="수면 기록"
          iconCode={SLEEP_TYPE.code}
          activityType={SLEEP_TYPE}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => null)}
        />
      </EntryEditorShellProvider>,
    )

    expect(
      screen.getByRole('group', { name: '수면 구분 (19:00~06:00 밤잠 자동 제안)' }),
    ).toBeInTheDocument()
    expect(resolveFieldPresets).toHaveBeenCalledWith(SLEEP_TYPE.id)
    expect(resolveUpdateCoreFieldOptions).toHaveBeenCalledWith(SLEEP_TYPE.id)
    unmount()

    resolveFieldPresets.mockClear()
    resolveUpdateCoreFieldOptions.mockClear()

    const { unmount: unmountDisabledUpdater } = render(
      <EntryEditorShellProvider
        value={{
          nightSleepWindow: { start: '19:00', end: '06:00' },
          resolveFieldPresets,
          resolveUpdateCoreFieldOptions,
        }}
      >
        <EntryEditorSheet
          title="수면 타이머 보정"
          iconCode={SLEEP_TYPE.code}
          activityType={SLEEP_TYPE}
          allowCoreFieldOptionUpdates={false}
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => null)}
        />
      </EntryEditorShellProvider>,
    )

    expect(resolveFieldPresets).toHaveBeenCalledWith(SLEEP_TYPE.id)
    expect(resolveUpdateCoreFieldOptions).not.toHaveBeenCalled()
    unmountDisabledUpdater()

    resolveFieldPresets.mockClear()
    resolveUpdateCoreFieldOptions.mockClear()

    render(
      <EntryEditorShellProvider
        value={{
          nightSleepWindow: { start: '19:00', end: '06:00' },
          resolveFieldPresets,
          resolveUpdateCoreFieldOptions,
        }}
      >
        <EntryEditorSheet
          title="수면 상세"
          iconCode={SLEEP_TYPE.code}
          activityType={SLEEP_TYPE}
          nightSleepWindow={{ start: '20:00', end: '07:00' }}
          readOnly
          onClose={vi.fn()}
          onSubmit={vi.fn(async () => null)}
        />
      </EntryEditorShellProvider>,
    )

    expect(
      screen.getByRole('group', { name: '수면 구분 (20:00~07:00 밤잠 자동 제안)' }),
    ).toBeInTheDocument()
    expect(resolveFieldPresets).not.toHaveBeenCalled()
    expect(resolveUpdateCoreFieldOptions).not.toHaveBeenCalled()
  })

  it('pins [취소 | 제목 | 저장] header outside scroll body, submits via form attribute, and renders error alert at top of scroll body', async () => {
    const onSubmit = vi.fn(async () => '시작 시각을 확인해주세요.')
    const onClose = vi.fn()

    render(
      <EntryEditorSheet
        title="분유 기록"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        submitLabel="저장"
        beforeForm={<div data-testid="top-summary">요약</div>}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '분유 기록' })
    const form = dialog.querySelector('form')!
    expect(form.id).toBeTruthy()

    const heading = screen.getByRole('heading', { name: '분유 기록' })
    const cancelBtn = screen.getByRole('button', { name: '취소' })
    const saveBtn = screen.getByRole('button', { name: '저장' })

    expect(saveBtn).toHaveAttribute('type', 'submit')
    expect(saveBtn).toHaveAttribute('form', form.id)
    expect(form).not.toContainElement(saveBtn)

    const headerWrapper = heading.closest<HTMLElement>('.shrink-0')!
    const scrollContainer = form.parentElement!
    expect(headerWrapper).toContainElement(cancelBtn)
    expect(headerWrapper).toContainElement(saveBtn)
    expect(scrollContainer).not.toContainElement(headerWrapper)
    expect(scrollContainer).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto')

    fireEvent.click(saveBtn)
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('시작 시각을 확인해주세요.')
    expect(onSubmit).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()

    // Error alert sits at the very top of the scroll body, before summary and form
    const summary = screen.getByTestId('top-summary')
    expect(scrollContainer).toContainElement(alert)
    expect(Boolean(alert.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
      true,
    )
    expect(Boolean(alert.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(
      true,
    )
  })

  it('scrolls the body back to top when a submit error occurs after scrolling down', async () => {
    const onSubmit = vi.fn(async () => '서버 검증 오류입니다.')

    render(
      <EntryEditorSheet
        title="분유 기록"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        submitLabel="저장"
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '분유 기록' })
    const form = dialog.querySelector('form')!
    const scrollContainer = form.parentElement!
    scrollContainer.scrollTop = 240
    expect(scrollContainer.scrollTop).toBe(240)

    fireEvent.click(screen.getByRole('button', { name: '저장' }))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('서버 검증 오류입니다.')
    expect(scrollContainer.scrollTop).toBe(0)
  })

  it('wraps non-null footer content in a single top-divider container and omits it when footer returns null', () => {
    const { unmount } = render(
      <EntryEditorSheet
        title="분유 기록"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        submitLabel="저장"
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => null)}
        renderFooter={() => (
          <div className="flex justify-end">
            <button type="button">보조 액션</button>
          </div>
        )}
      />,
    )

    const form = screen.getByRole('dialog', { name: '분유 기록' }).querySelector('form')!
    const auxBtn = screen.getByRole('button', { name: '보조 액션' })
    expect(auxBtn.parentElement?.parentElement).toHaveClass(
      'border-t',
      'border-[var(--ft-border)]',
      'pt-3',
    )
    expect(form.querySelectorAll('.border-t')).toHaveLength(1)
    unmount()

    render(
      <EntryEditorSheet
        title="분유 상세"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        submitLabel="저장"
        readOnly
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => null)}
        renderFooter={({ readOnly }) => (readOnly ? null : <button type="button">삭제</button>)}
      />,
    )

    const viewerForm = screen.getByRole('dialog', { name: '분유 상세' }).querySelector('form')!
    expect(viewerForm.querySelector('.border-t')).toBeNull()
  })

  it('hides header submit button in readOnly mode and respects custom dismissLabel', () => {
    const { unmount } = render(
      <EntryEditorSheet
        title="분유 상세"
        iconCode={FORMULA_TYPE.code}
        activityType={FORMULA_TYPE}
        submitLabel="저장"
        readOnly
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => null)}
      />,
    )

    expect(screen.getByRole('button', { name: '닫기' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '취소' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '저장' })).not.toBeInTheDocument()
    unmount()

    render(
      <EntryEditorSheet
        title="수면 타이머 보정"
        iconCode={SLEEP_TYPE.code}
        activityType={SLEEP_TYPE}
        dismissLabel="닫기"
        submitLabel="종료"
        onClose={vi.fn()}
        onSubmit={vi.fn(async () => null)}
      />,
    )

    expect(screen.getByRole('button', { name: '닫기' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '종료' })).toHaveAttribute('type', 'submit')
  })
})
