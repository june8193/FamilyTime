import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useEntryTimeRange, type UseEntryTimeRangeOptions } from './useEntryTimeRange'

describe('useEntryTimeRange', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T15:30:45'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('nudges startedAt, sets startedAt to now, clamps future nudges, and updates disabled states', () => {
    const onStartedAtChange = vi.fn()
    const { result, rerender } = renderHook(
      (props: UseEntryTimeRangeOptions) => useEntryTimeRange(props),
      {
        initialProps: {
          startedAt: '2026-12-18T15:25',
          onStartedAtChange,
        },
      },
    )

    expect(result.current.start.value).toBe('2026-12-18T15:25')
    expect(result.current.start.plusDisabled).toBe(false)
    expect(result.current.start.minusDisabled).toBe(false)
    expect(result.current.start.statusMessage).toBeNull()

    act(() => {
      result.current.start.onNudge(-10)
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:15')
    expect(result.current.start.statusMessage).toBeNull()

    act(() => {
      result.current.start.onNudge(10)
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(result.current.start.statusMessage).toContain('현재 시각')

    act(() => {
      result.current.start.onSetNow()
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(result.current.start.statusMessage).toBeNull()

    rerender({
      startedAt: '2026-12-18T15:30',
      onStartedAtChange,
    })
    expect(result.current.start.plusDisabled).toBe(true)
    expect(result.current.start.minusDisabled).toBe(false)

    rerender({
      startedAt: '',
      onStartedAtChange,
    })
    expect(result.current.start.plusDisabled).toBe(true)
    expect(result.current.start.minusDisabled).toBe(true)
  })

  it('auto-adjusts endedAt on reversal when supportsTimer is true and transitions linked feedback on external endedAt changes', () => {
    const onStartedAtChange = vi.fn()
    const onEndedAtChange = vi.fn()
    const { result, rerender } = renderHook(
      (props: UseEntryTimeRangeOptions) => useEntryTimeRange(props),
      {
        initialProps: {
          startedAt: '2026-12-18T15:25',
          endedAt: '2026-12-18T15:28',
          supportsTimer: true,
          onStartedAtChange,
          onEndedAtChange,
        },
      },
    )

    // +10분 clamps startedAt to 15:30 AND pulls endedAt from 15:28 -> 15:30
    act(() => {
      result.current.start.onNudge(10)
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(result.current.start.statusMessage).toContain('현재 시각')
    expect(result.current.start.statusMessage).toContain('종료 시각')

    // Parent applying the linked endedAt keeps both clamp and reversal messages
    rerender({
      startedAt: '2026-12-18T15:30',
      endedAt: '2026-12-18T15:30',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(result.current.start.statusMessage).toContain('현재 시각')
    expect(result.current.start.statusMessage).toContain('종료 시각')

    // External endedAt change drops the reversal portion and falls back to clampMessage
    rerender({
      startedAt: '2026-12-18T15:30',
      endedAt: '2026-12-18T15:35',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(result.current.start.statusMessage).toContain('현재 시각')
    expect(result.current.start.statusMessage).not.toContain('종료 시각')

    // Pure reversal without clamp clears completely on external endedAt change
    rerender({
      startedAt: '2026-12-18T14:55',
      endedAt: '2026-12-18T15:02',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    act(() => {
      result.current.start.onNudge(10)
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:05')
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:05')
    expect(result.current.start.statusMessage).toContain('종료 시각')

    rerender({
      startedAt: '2026-12-18T15:05',
      endedAt: '2026-12-18T15:05',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(result.current.start.statusMessage).toContain('종료 시각')

    rerender({
      startedAt: '2026-12-18T15:05',
      endedAt: '2026-12-18T15:10',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(result.current.start.statusMessage).toBeNull()

    // Non-linked clamp message survives external endedAt changes
    rerender({
      startedAt: '2026-12-18T15:25',
      endedAt: '2026-12-18T15:40',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    act(() => {
      result.current.start.onNudge(10)
    })
    expect(onEndedAtChange).toHaveBeenCalledTimes(2)
    expect(result.current.start.statusMessage).toContain('현재 시각')
    rerender({
      startedAt: '2026-12-18T15:30',
      endedAt: '2026-12-18T15:45',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(result.current.start.statusMessage).toContain('현재 시각')

    // supportsTimer=false ignores endedAt reversal
    onEndedAtChange.mockClear()
    rerender({
      startedAt: '2026-12-18T14:55',
      endedAt: '2026-12-18T15:02',
      supportsTimer: false,
      onStartedAtChange,
      onEndedAtChange,
    })
    act(() => {
      result.current.start.onNudge(10)
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:05')
    expect(onEndedAtChange).not.toHaveBeenCalled()
    expect(result.current.start.statusMessage).toBeNull()
  })

  it('manages end time duration nudges, now clamping, clear, and clears end status when startedAt changes', () => {
    const onStartedAtChange = vi.fn()
    const onEndedAtChange = vi.fn()
    const { result, rerender } = renderHook(
      (props: UseEntryTimeRangeOptions) => useEntryTimeRange(props),
      {
        initialProps: {
          startedAt: '2026-12-18T15:20',
          endedAt: '',
          supportsTimer: true,
          onStartedAtChange,
          onEndedAtChange,
        },
      },
    )

    // Empty endedAt disables minus, enables plus, and auto-fills from startedAt
    expect(result.current.end.value).toBe('')
    expect(result.current.end.minusDisabled).toBe(true)
    expect(result.current.end.plusDisabled).toBe(false)
    expect(result.current.end.statusMessage).toBeNull()

    act(() => {
      result.current.end.onNudge(5)
    })
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:25')
    expect(result.current.end.statusMessage).toBeNull()

    // Auto-fill past now clamps to floorToMinute(now)
    act(() => {
      result.current.end.onNudge(30)
    })
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(result.current.end.statusMessage).toContain('현재 시각')

    // Changing startedAt externally clears stale end status message
    rerender({
      startedAt: '2026-12-18T15:15',
      endedAt: '2026-12-18T15:30',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(result.current.end.statusMessage).toBeNull()
    expect(result.current.end.plusDisabled).toBe(true)
    expect(result.current.end.minusDisabled).toBe(false)

    // Lower bound floors at startedAt (0 minutes)
    rerender({
      startedAt: '2026-12-18T15:15',
      endedAt: '2026-12-18T15:20',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    act(() => {
      result.current.end.onNudge(-30)
    })
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:15')
    expect(result.current.end.statusMessage).toContain('0분')

    // Manual input clears end status message
    act(() => {
      result.current.end.onInputChange('2026-12-18T15:22')
    })
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:22')
    expect(result.current.end.statusMessage).toBeNull()

    // Non-empty endedAt nudged past now clamps to floorToMinute(now)
    rerender({
      startedAt: '2026-12-18T15:00',
      endedAt: '2026-12-18T15:25',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    act(() => {
      result.current.end.onNudge(30)
    })
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(result.current.end.statusMessage).toContain('현재 시각')

    // Rebase inverted endedAt < startedAt on positive nudge
    rerender({
      startedAt: '2026-12-18T15:20',
      endedAt: '2026-12-18T15:10',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(result.current.end.minusDisabled).toBe(true)
    expect(result.current.end.plusDisabled).toBe(false)
    act(() => {
      result.current.end.onNudge(5)
    })
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:25')
    expect(result.current.end.statusMessage).toContain('시작 시각')

    // onClear clears status message and emits empty string
    act(() => {
      result.current.end.onClear()
    })
    expect(onEndedAtChange).toHaveBeenLastCalledWith('')
    expect(result.current.end.statusMessage).toBeNull()

    // end.onSetNow clamps to startedAt when startedAt is in the future
    rerender({
      startedAt: '2026-12-18T17:00',
      endedAt: '',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    act(() => {
      result.current.end.onSetNow()
    })
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T17:00')
    expect(result.current.end.statusMessage).toContain('시작 시각')

    // supportsTimer=false suppresses end status and ignores end mutations
    onEndedAtChange.mockClear()
    rerender({
      startedAt: '2026-12-18T15:00',
      endedAt: '2026-12-18T15:10',
      supportsTimer: false,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(result.current.end.statusMessage).toBeNull()
    act(() => {
      result.current.end.onNudge(5)
      result.current.end.onSetNow()
      result.current.end.onInputChange('2026-12-18T15:20')
      result.current.end.onClear()
    })
    expect(onEndedAtChange).not.toHaveBeenCalled()
  })

  it('isolates readOnly mode, refreshes disabled states on action clock ticks, and supports injected now()', () => {
    const onStartedAtChange = vi.fn()
    const onEndedAtChange = vi.fn()
    const { result, rerender } = renderHook(
      (props: UseEntryTimeRangeOptions) => useEntryTimeRange(props),
      {
        initialProps: {
          startedAt: '2026-12-18T15:25',
          endedAt: '2026-12-18T15:28',
          supportsTimer: true,
          readOnly: false,
          onStartedAtChange,
          onEndedAtChange,
        },
      },
    )

    // Produce both start and end status messages before switching to readOnly
    act(() => {
      result.current.start.onNudge(10)
      result.current.end.onNudge(-30)
    })
    expect(result.current.start.statusMessage).not.toBeNull()
    expect(result.current.end.statusMessage).not.toBeNull()

    onStartedAtChange.mockClear()
    onEndedAtChange.mockClear()
    rerender({
      startedAt: '2026-12-18T15:30',
      endedAt: '2026-12-18T15:30',
      supportsTimer: true,
      readOnly: true,
      onStartedAtChange,
      onEndedAtChange,
    })

    expect(result.current.start.statusMessage).toBeNull()
    expect(result.current.end.statusMessage).toBeNull()
    expect(result.current.start.plusDisabled).toBe(true)
    expect(result.current.start.minusDisabled).toBe(true)
    expect(result.current.end.plusDisabled).toBe(true)
    expect(result.current.end.minusDisabled).toBe(true)

    // All mutations are no-ops in readOnly mode
    act(() => {
      result.current.start.onNudge(-10)
      result.current.start.onSetNow()
      result.current.start.onInputChange('2026-12-18T14:00')
      result.current.end.onNudge(5)
      result.current.end.onSetNow()
      result.current.end.onInputChange('2026-12-18T15:35')
      result.current.end.onClear()
    })
    expect(onStartedAtChange).not.toHaveBeenCalled()
    expect(onEndedAtChange).not.toHaveBeenCalled()

    // Clock tick does not re-enable disabled buttons while readOnly is true
    vi.setSystemTime(new Date('2026-12-18T15:35:00'))
    act(() => {
      vi.advanceTimersByTime(15_000)
    })
    expect(result.current.start.plusDisabled).toBe(true)
    expect(result.current.end.plusDisabled).toBe(true)

    // Returning to editable re-syncs clock and re-enables + after tick
    rerender({
      startedAt: '2026-12-18T15:34',
      endedAt: '2026-12-18T15:34',
      supportsTimer: true,
      readOnly: false,
      onStartedAtChange,
      onEndedAtChange,
    })
    act(() => {
      vi.advanceTimersByTime(15_000)
    })
    expect(result.current.start.plusDisabled).toBe(false)
    expect(result.current.end.plusDisabled).toBe(false)

    // Injected now() overrides Date.now() consistently for both disabled states and actions
    let fakeNowMs = new Date('2026-12-18T12:00:30').getTime()
    const injectedOnStart = vi.fn()
    const injectedOnEnd = vi.fn()
    const injected = renderHook(
      (props: UseEntryTimeRangeOptions) => useEntryTimeRange(props),
      {
        initialProps: {
          startedAt: '2026-12-18T11:55',
          endedAt: '2026-12-18T12:00',
          supportsTimer: true,
          now: () => fakeNowMs,
          onStartedAtChange: injectedOnStart,
          onEndedAtChange: injectedOnEnd,
        },
      },
    )

    expect(injected.result.current.start.plusDisabled).toBe(false)
    expect(injected.result.current.end.plusDisabled).toBe(true)

    act(() => {
      injected.result.current.start.onNudge(10)
    })
    expect(injectedOnStart).toHaveBeenLastCalledWith('2026-12-18T12:00')
    expect(injected.result.current.start.statusMessage).toContain('현재 시각')

    fakeNowMs = new Date('2026-12-18T12:10:00').getTime()
    act(() => {
      injected.result.current.end.onSetNow()
    })
    expect(injectedOnEnd).toHaveBeenLastCalledWith('2026-12-18T12:10')
    expect(injected.result.current.start.plusDisabled).toBe(false)
    expect(injected.result.current.end.plusDisabled).toBe(false)
  })

  it('clears start status on manual input and pulls endedAt forward on start 지금 reversal', () => {
    const onStartedAtChange = vi.fn()
    const onEndedAtChange = vi.fn()
    const { result, rerender } = renderHook(
      (props: UseEntryTimeRangeOptions) => useEntryTimeRange(props),
      {
        initialProps: {
          startedAt: '2026-12-18T15:25',
          endedAt: '2026-12-18T15:28',
          supportsTimer: true,
          onStartedAtChange,
          onEndedAtChange,
        },
      },
    )

    // start 지금 (15:30) pulls endedAt (15:28 -> 15:30) and shows linked reversal message
    act(() => {
      result.current.start.onSetNow()
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(onEndedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:30')
    expect(result.current.start.statusMessage).toContain('종료 시각')

    // Manual start input clears start status message immediately
    act(() => {
      result.current.start.onInputChange('2026-12-18T17:00')
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T17:00')
    expect(result.current.start.statusMessage).toBeNull()

    // Invalid/empty start or end nudges leave values and messages unchanged
    onStartedAtChange.mockClear()
    onEndedAtChange.mockClear()
    rerender({
      startedAt: '',
      endedAt: '',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    act(() => {
      result.current.start.onNudge(-10)
      result.current.end.onNudge(5)
    })
    expect(onStartedAtChange).not.toHaveBeenCalled()
    expect(onEndedAtChange).not.toHaveBeenCalled()
    expect(result.current.start.statusMessage).toBeNull()
    expect(result.current.end.statusMessage).toBeNull()
    expect(result.current.start.plusDisabled).toBe(true)
    expect(result.current.start.minusDisabled).toBe(true)
    expect(result.current.end.plusDisabled).toBe(true)
    expect(result.current.end.minusDisabled).toBe(true)
  })

  it('omits reversal notice and disables end controls when onEndedAtChange is missing, and clears stale linked/end notices across supportsTimer toggles', () => {
    const onStartedAtChange = vi.fn()
    const noEndCallback = renderHook(
      (props: UseEntryTimeRangeOptions) => useEntryTimeRange(props),
      {
        initialProps: {
          startedAt: '2026-12-18T14:55',
          endedAt: '2026-12-18T15:02',
          supportsTimer: true,
          onStartedAtChange,
        },
      },
    )

    expect(noEndCallback.result.current.end.plusDisabled).toBe(true)
    expect(noEndCallback.result.current.end.minusDisabled).toBe(true)
    act(() => {
      noEndCallback.result.current.start.onNudge(10)
      noEndCallback.result.current.end.onNudge(30)
      noEndCallback.result.current.end.onSetNow()
    })
    expect(onStartedAtChange).toHaveBeenLastCalledWith('2026-12-18T15:05')
    expect(noEndCallback.result.current.start.statusMessage).toBeNull()
    expect(noEndCallback.result.current.end.statusMessage).toBeNull()

    const onEndedAtChange = vi.fn()
    const toggled = renderHook(
      (props: UseEntryTimeRangeOptions) => useEntryTimeRange(props),
      {
        initialProps: {
          startedAt: '2026-12-18T15:25',
          endedAt: '2026-12-18T15:28',
          supportsTimer: true,
          onStartedAtChange,
          onEndedAtChange,
        } as UseEntryTimeRangeOptions,
      },
    )

    // Produce linked clamp + reversal message on start and floor message on end
    act(() => {
      toggled.result.current.start.onNudge(10)
      toggled.result.current.end.onNudge(-30)
    })
    expect(toggled.result.current.start.statusMessage).toContain('현재 시각')
    expect(toggled.result.current.start.statusMessage).toContain('종료 시각')
    expect(toggled.result.current.end.statusMessage).toContain('0분')

    // Turning supportsTimer off unlinks start reversal (keeping clamp) and clears end status
    toggled.rerender({
      startedAt: '2026-12-18T15:25',
      endedAt: '2026-12-18T15:28',
      supportsTimer: false,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(toggled.result.current.start.statusMessage).toContain('현재 시각')
    expect(toggled.result.current.start.statusMessage).not.toContain('종료 시각')
    expect(toggled.result.current.end.statusMessage).toBeNull()

    // Re-enabling supportsTimer does not resurrect either cleared message
    toggled.rerender({
      startedAt: '2026-12-18T15:25',
      endedAt: '2026-12-18T15:28',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(toggled.result.current.start.statusMessage).toContain('현재 시각')
    expect(toggled.result.current.start.statusMessage).not.toContain('종료 시각')
    expect(toggled.result.current.end.statusMessage).toBeNull()

    // Removing onEndedAtChange while supportsTimer stays true also unlinks/clears end notices
    act(() => {
      toggled.result.current.start.onNudge(10)
      toggled.result.current.end.onNudge(-30)
    })
    expect(toggled.result.current.start.statusMessage).toContain('종료 시각')
    expect(toggled.result.current.end.statusMessage).toContain('0분')

    toggled.rerender({
      startedAt: '2026-12-18T15:25',
      endedAt: '2026-12-18T15:28',
      supportsTimer: true,
      onStartedAtChange,
    })
    expect(toggled.result.current.start.statusMessage).toContain('현재 시각')
    expect(toggled.result.current.start.statusMessage).not.toContain('종료 시각')
    expect(toggled.result.current.end.statusMessage).toBeNull()

    toggled.rerender({
      startedAt: '2026-12-18T15:25',
      endedAt: '2026-12-18T15:28',
      supportsTimer: true,
      onStartedAtChange,
      onEndedAtChange,
    })
    expect(toggled.result.current.end.statusMessage).toBeNull()
  })
})
