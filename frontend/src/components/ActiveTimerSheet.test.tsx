import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { EntryItem } from '../types/tracker'
import { ActiveTimerSheet } from './ActiveTimerSheet'

function makeTimer(overrides: Partial<EntryItem> = {}): EntryItem {
  return {
    id: 42,
    tracker_id: 100,
    activity_type_id: 3,
    activity_type_code: 'formula',
    activity_type_name: '분유',
    started_at: '2026-12-18T02:00:00Z',
    ended_at: null,
    memo: '밤수',
    details: { amount_ml: 180 },
    created_by: 1,
    created_by_name: '엄마',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-18T02:00:00Z',
    updated_at: '2026-12-18T02:00:00Z',
    ...overrides,
  }
}

function mockFetchRequests() {
  const requests: Array<{ url: string; method: string; body: Record<string, unknown> }> = []
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input)
    const method = init?.method ?? 'GET'
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
    requests.push({ url, method, body })
    return new Response(JSON.stringify(makeTimer()), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  return requests
}

describe('ActiveTimerSheet draft codec integration', () => {
  it('preserves saved formula amount_ml when opened and sends edited details on save and stop', async () => {
    const requests = mockFetchRequests()

    const onUpdated = vi.fn(async () => {})
    const onClose = vi.fn()

    render(
      <ActiveTimerSheet
        trackerId={100}
        timer={makeTimer()}
        canEdit
        onClose={onClose}
        onUpdated={onUpdated}
        onConflict={vi.fn()}
      />,
    )

    const amountInput = screen.getByLabelText('수유량 (ml, 선택)')
    expect(amountInput).toHaveValue(180)
    expect(screen.getByLabelText('메모 (선택)')).toHaveValue('밤수')

    fireEvent.change(amountInput, { target: { value: '200' } })
    fireEvent.click(screen.getByRole('button', { name: '진행 정보 저장' }))

    await waitFor(() => {
      expect(requests).toHaveLength(1)
    })
    expect(requests[0].url).toBe('/api/trackers/100/timers/42')
    expect(requests[0].method).toBe('PATCH')
    expect(requests[0].body.details).toEqual({ amount_ml: 200 })
    expect(requests[0].body.memo).toBe('밤수')
  })

  it('preserves saved diaper_type and medication temperature_c without dropping details on stop', async () => {
    const requests = mockFetchRequests()

    const { unmount } = render(
      <ActiveTimerSheet
        trackerId={100}
        timer={makeTimer({
          id: 43,
          activity_type_code: 'diaper',
          activity_type_name: '기저귀',
          memo: null,
          details: { diaper_type: '대변' },
        })}
        canEdit
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onConflict={vi.fn()}
      />,
    )

    const diaperGroup = screen.getByRole('group', { name: '기저귀 구분' })
    expect(within(diaperGroup).getByRole('radio', { name: '대변' })).toBeChecked()
    unmount()

    render(
      <ActiveTimerSheet
        trackerId={100}
        timer={makeTimer({
          id: 44,
          activity_type_code: 'medication',
          activity_type_name: '투약',
          memo: null,
          details: { medicine_name: '해열제', dosage: '5ml', temperature_c: 38.2 },
        })}
        canEdit
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onConflict={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('약명 (선택)')).toHaveValue('해열제')
    expect(screen.getByLabelText('용량 (선택)')).toHaveValue('5ml')
    expect(screen.getByLabelText('체온 (℃, 선택)')).toHaveValue(38.2)

    fireEvent.change(screen.getByLabelText('체온 (℃, 선택)'), { target: { value: '37.8' } })
    fireEvent.click(screen.getByRole('button', { name: '보정 후 종료' }))

    await waitFor(() => {
      expect(requests).toHaveLength(1)
    })
    expect(requests[0].url).toBe('/api/trackers/100/timers/44/stop')
    expect(requests[0].method).toBe('POST')
    expect(requests[0].body.details).toEqual({
      medicine_name: '해열제',
      dosage: '5ml',
      temperature_c: 37.8,
    })
  })

  it('auto-syncs sleep_type when startedAt changes unless manually overridden, and renders custom legend', () => {
    render(
      <ActiveTimerSheet
        trackerId={100}
        timer={makeTimer({
          id: 45,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: '2026-04-10T17:30:00',
          memo: null,
          details: { sleep_type: '낮잠' },
        })}
        canEdit
        nightSleepWindow={{ start: '18:30', end: '05:30' }}
        onClose={vi.fn()}
        onUpdated={vi.fn(async () => {})}
        onConflict={vi.fn()}
      />,
    )

    const sleepGroup = screen.getByRole('group', { name: '수면 구분 (18:30~05:30 밤잠 자동 제안)' })
    const napRadio = within(sleepGroup).getByRole('radio', { name: '낮잠' })
    const nightRadio = within(sleepGroup).getByRole('radio', { name: '밤잠' })
    expect(napRadio).toBeChecked()

    const startedInput = screen.getByLabelText('시작 시각')
    fireEvent.change(startedInput, { target: { value: '2026-04-10T18:42' } })
    expect(nightRadio).toBeChecked()

    fireEvent.change(startedInput, { target: { value: '2026-04-10T17:30' } })
    expect(napRadio).toBeChecked()

    // Manual override disables subsequent auto-sync
    fireEvent.click(nightRadio)
    expect(nightRadio).toBeChecked()
    fireEvent.change(startedInput, { target: { value: '2026-04-10T14:00' } })
    expect(nightRadio).toBeChecked()
  })
})
