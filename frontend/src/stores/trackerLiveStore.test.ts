import { describe, expect, it, vi } from 'vitest'
import { createToastController } from '../controllers/toastController'
import { createInMemoryTrackerTransport } from '../transport/inMemoryTrackerTransport'
import { TransportError, type EntryPageResponse } from '../transport/trackerTransport'
import type {
  ActivityTypeItem,
  EntryItem,
  RoutineRuleItem,
  TrackerDetail,
  TrackerNoticeItem,
} from '../types/tracker'
import { createTrackerLiveStore } from './trackerLiveStore'

const SLEEP_TYPE: ActivityTypeItem = {
  id: 1,
  tracker_id: null,
  category: 'babycare',
  code: 'sleep',
  name: '수면',
  source_type: 'built-in',
  supports_timer: true,
  display_order: 1,
  field_schema: null,
}

const FORMULA_TYPE: ActivityTypeItem = {
  id: 2,
  tracker_id: null,
  category: 'babycare',
  code: 'formula',
  name: '분유',
  source_type: 'built-in',
  supports_timer: false,
  display_order: 2,
  field_schema: null,
}

function makeEntry(overrides: Partial<EntryItem> = {}): EntryItem {
  return {
    id: 1,
    tracker_id: 100,
    activity_type_id: 2,
    activity_type_code: 'formula',
    activity_type_name: '분유',
    started_at: '2026-12-18T09:00:00Z',
    ended_at: '2026-12-18T09:00:00Z',
    memo: null,
    details: { amount_ml: 140 },
    created_by: 1,
    created_by_name: '엄마',
    updated_by: null,
    updated_by_name: null,
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-18T09:00:00Z',
    updated_at: '2026-12-18T09:00:00Z',
    ...overrides,
  }
}

function makeSeed() {
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      category: 'babycare',
      name: '장현 육아',
      birth_date: '2026-06-15',
      my_role: 'Owner',
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: [SLEEP_TYPE, FORMULA_TYPE],
    },
    {
      id: 101,
      category: 'babycare',
      name: '장현 수면',
      birth_date: '2026-06-15',
      my_role: 'Viewer',
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: [SLEEP_TYPE],
    },
  ]
  const entries: EntryItem[] = [
    {
      id: 500,
      tracker_id: 100,
      activity_type_id: 2,
      activity_type_code: 'formula',
      activity_type_name: '분유',
      started_at: '2026-12-18T08:00:00Z',
      ended_at: '2026-12-18T08:15:00Z',
      memo: null,
      details: { amount_ml: 140 },
      created_by: 1,
      created_by_name: '엄마',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-18T08:00:00Z',
      updated_at: '2026-12-18T08:15:00Z',
    },
    {
      id: 501,
      tracker_id: 101,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-18T09:00:00Z',
      ended_at: null,
      memo: null,
      details: {},
      created_by: 1,
      created_by_name: '엄마',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-18T09:00:00Z',
      updated_at: '2026-12-18T09:00:00Z',
    },
  ]
  const routineRules: RoutineRuleItem[] = [
    {
      id: 200,
      tracker_id: 100,
      name: '수유 간격',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [2],
      target_activity_type_ids: [2],
      anchor: 'end_or_start',
      min_minutes: 180,
      max_minutes: 240,
      active_window_start: null,
      active_window_end: null,
      daily_start: null,
      daily_end: null,
      message: null,
      is_enabled: true,
      display_order: 1,
      created_by: 1,
      updated_by: null,
      created_at: '2026-12-18T00:00:00Z',
      updated_at: '2026-12-18T00:00:00Z',
    },
  ]
  const notices: TrackerNoticeItem[] = [
    {
      id: 300,
      tracker_id: 100,
      content: '비타민D 챙기기',
      level: 'normal',
      display_order: 1,
      created_by: 1,
      updated_by: null,
      created_at: '2026-12-18T00:00:00Z',
      updated_at: '2026-12-18T00:00:00Z',
    },
  ]
  return { trackers, entries, routineRules, notices }
}

describe('TrackerLiveStore', () => {
  it('loads trackers, selects the first tracker, and populates all tracker slices', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    expect(store.getSnapshot().loadingTrackers).toBe(true)
    await store.loadTrackers()

    const snap = store.getSnapshot()
    expect(snap.loadingTrackers).toBe(false)
    expect(snap.trackers).toHaveLength(2)
    expect(snap.selectedTrackerId).toBe(100)
    expect(snap.activeTracker?.name).toBe('장현 육아')
    expect(snap.entries.map((e) => e.id)).toEqual([500])
    expect(snap.activeTimers).toEqual([])
    expect(snap.routineRules.map((r) => r.id)).toEqual([200])
    expect(snap.notices.map((n) => n.id)).toEqual([300])
    expect(snap.prefill.formula_last_amount_ml).toBe(140)
    expect(snap.error).toBeNull()

    await store.selectTracker(101)
    const nextSnap = store.getSnapshot()
    expect(nextSnap.selectedTrackerId).toBe(101)
    expect(nextSnap.activeTracker?.name).toBe('장현 수면')
    expect(nextSnap.activeTimers.map((t) => t.id)).toEqual([501])
    expect(nextSnap.routineRules).toEqual([])
    expect(nextSnap.notices).toEqual([])

    toast.dispose()
  })

  it('records transport error in snapshot without discarding existing state', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()
    transport.failNext('listEntries', new TransportError('기록 조회 실패', 500))
    await store.refreshTrackerData()

    const snap = store.getSnapshot()
    expect(snap.error).toBe('기록 조회 실패')
    expect(snap.entries.map((e) => e.id)).toEqual([500])

    toast.dispose()
  })

  it('selectively refreshes slices per SSE event type and fully resyncs on visibilitychange/online', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()
    const disconnect = store.connect()

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const getPrefillSpy = vi.spyOn(transport, 'getPrefill')
    const listTimersSpy = vi.spyOn(transport, 'listTimers')
    const listRulesSpy = vi.spyOn(transport, 'listRoutineRules')
    const listNoticesSpy = vi.spyOn(transport, 'listNotices')

    const clearSpies = () => {
      getTrackerSpy.mockClear()
      listEntriesSpy.mockClear()
      getPrefillSpy.mockClear()
      listTimersSpy.mockClear()
      listRulesSpy.mockClear()
      listNoticesSpy.mockClear()
    }

    // 1. tracker_updated from another device -> refreshes entries, prefill, timers only (lightweight)
    await transport.createEntry(100, {
      activity_type_id: 2,
      started_at: '2026-12-18T11:00:00Z',
      ended_at: '2026-12-18T11:10:00Z',
      memo: 'remote',
      details: { amount_ml: 160 },
    })
    transport.emitEvent(100, 'tracker_updated', {
      tracker_id: 100,
      reason: 'entry_created',
      entry_id: 1001,
      origin_client_id: 'other-device',
    })
    await vi.waitFor(() => {
      expect(store.getSnapshot().entries).toHaveLength(2)
    })
    expect(listEntriesSpy).toHaveBeenCalledWith(100)
    expect(getPrefillSpy).toHaveBeenCalledWith(100)
    expect(listTimersSpy).toHaveBeenCalledWith(100)
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listRulesSpy).not.toHaveBeenCalled()
    expect(listNoticesSpy).not.toHaveBeenCalled()
    clearSpies()

    // 2. routine_rules_updated -> refreshes routineRules only
    await transport.createRoutineRule(100, {
      name: '수면 간격',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [1],
      target_activity_type_ids: [1],
      anchor: 'end_or_start',
      min_minutes: 60,
      max_minutes: 120,
      active_window_start: null,
      active_window_end: null,
      daily_start: null,
      daily_end: null,
      message: null,
      is_enabled: true,
    })
    transport.emitEvent(100, 'routine_rules_updated')
    await vi.waitFor(() => {
      expect(store.getSnapshot().routineRules).toHaveLength(2)
    })
    expect(listRulesSpy).toHaveBeenCalledTimes(1)
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(listNoticesSpy).not.toHaveBeenCalled()
    clearSpies()

    // 3. notices_updated -> refreshes notices only
    await transport.createNotice(100, { content: '외출 시 모자 챙기기', level: 'warn' })
    transport.emitEvent(100, 'notices_updated')
    await vi.waitFor(() => {
      expect(store.getSnapshot().notices).toHaveLength(2)
    })
    expect(listNoticesSpy).toHaveBeenCalledTimes(1)
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(listRulesSpy).not.toHaveBeenCalled()
    clearSpies()

    // 4. visibilitychange (visible) -> full resync
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => {
      expect(getTrackerSpy).toHaveBeenCalledWith(100)
      expect(listRulesSpy).toHaveBeenCalledWith(100)
      expect(listNoticesSpy).toHaveBeenCalledWith(100)
    })
    clearSpies()

    // 5. online -> full resync
    window.dispatchEvent(new Event('online'))
    await vi.waitFor(() => {
      expect(getTrackerSpy).toHaveBeenCalledWith(100)
      expect(listEntriesSpy).toHaveBeenCalledWith(100)
      expect(listRulesSpy).toHaveBeenCalledWith(100)
      expect(listNoticesSpy).toHaveBeenCalledWith(100)
    })

    disconnect()
    toast.dispose()
  })

  it('creates direct entries, starts/stops timers, and surfaces 409 timer conflicts via alertToast', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    await store.createDirectEntry(FORMULA_TYPE)
    expect(store.getSnapshot().entries.length).toBe(2)

    await store.startDirectTimer(SLEEP_TYPE)
    expect(store.getSnapshot().activeTimers).toHaveLength(1)
    const runningTimer = store.getSnapshot().activeTimers[0]

    // 409 conflict when starting duplicate timer
    await store.startDirectTimer(SLEEP_TYPE)
    expect(toast.getSnapshot().alertToast).toMatch(/진행 중/)
    expect(store.getSnapshot().error).toMatch(/진행 중/)

    await store.stopTimer(runningTimer)
    expect(store.getSnapshot().activeTimers).toHaveLength(0)

    // Failure on stopTimer surfaces alertToast
    transport.failNext('stopTimer', new TransportError('이미 종료된 타이머입니다.', 409))
    await store.stopTimer(runningTimer)
    expect(toast.getSnapshot().alertToast).toBe('이미 종료된 타이머입니다.')

    toast.dispose()
  })

  it('restores soft-deleted entry on undo and surfaces 409 Active Timer conflict instead of ignoring', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    // Create an ongoing sleep timer entry, then optimistically soft-delete it
    const sleepEntry = await transport.createEntry(100, {
      activity_type_id: 1,
      started_at: '2026-12-18T10:00:00Z',
      ended_at: null,
      memo: null,
      details: {},
    })
    await store.refreshTrackerData()
    await store.deleteEntry(sleepEntry)

    expect(toast.getSnapshot().undoToast).toEqual({
      entryId: sleepEntry.id,
      name: '수면',
    })

    // Start an active sleep timer before undo -> restore should fail with 409
    await store.startDirectTimer(SLEEP_TYPE)
    expect(store.getSnapshot().activeTimers).toHaveLength(1)

    await store.undoDelete()

    expect(toast.getSnapshot().undoToast).toBeNull()
    expect(toast.getSnapshot().alertToast).toBeTruthy()
    expect(store.getSnapshot().error).toBeTruthy()
    expect(store.getSnapshot().activeTimers).toHaveLength(1)

    // Stop timer, soft-delete a new entry, and verify successful undo restore
    await store.stopTimer(store.getSnapshot().activeTimers[0])
    const formulaEntry = await transport.createEntry(100, {
      activity_type_id: 2,
      started_at: '2026-12-18T11:00:00Z',
      ended_at: '2026-12-18T11:15:00Z',
      memo: null,
      details: { amount_ml: 120 },
    })
    await store.refreshTrackerData()
    await store.deleteEntry(formulaEntry)
    await store.undoDelete()

    expect(store.getSnapshot().entries.some((e) => e.id === formulaEntry.id)).toBe(true)

    toast.dispose()
  })

  it('manages notices and routineRules CRUD with optimistic reorder and rollback on failure', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    // Notices: create, update, reorder (success + rollback), delete
    const noticeErr = await store.createNotice({ content: '손 씻기', level: 'warn' })
    expect(noticeErr).toBeNull()
    expect(store.getSnapshot().notices).toHaveLength(2)
    const createdNotice = store.getSnapshot().notices[1]

    const updateNoticeErr = await store.updateNotice(createdNotice.id, {
      content: '외출 후 손 씻기',
      level: 'normal',
    })
    expect(updateNoticeErr).toBeNull()
    expect(store.getSnapshot().notices.find((n) => n.id === createdNotice.id)?.content).toBe(
      '외출 후 손 씻기',
    )

    const reversedNotices = [...store.getSnapshot().notices].reverse()
    transport.failNext('reorderNotices', new TransportError('공지 순서 변경 실패', 500))
    const reorderNoticeErr = await store.reorderNotices(reversedNotices)
    expect(reorderNoticeErr).toBe('공지 순서 변경 실패')
    expect(store.getSnapshot().notices.map((n) => n.id)).toEqual([300, createdNotice.id])

    const deleteNoticeErr = await store.deleteNotice(createdNotice.id)
    expect(deleteNoticeErr).toBeNull()
    expect(store.getSnapshot().notices.map((n) => n.id)).toEqual([300])

    // RoutineRules: create, update, reorder (success + rollback), delete
    const ruleErr = await store.createRoutineRule({
      name: '수면 간격',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [1],
      target_activity_type_ids: [1],
      anchor: 'end_or_start',
      min_minutes: 60,
      max_minutes: 120,
      active_window_start: null,
      active_window_end: null,
      daily_start: null,
      daily_end: null,
      message: null,
      is_enabled: true,
    })
    expect(ruleErr).toBeNull()
    expect(store.getSnapshot().routineRules).toHaveLength(2)
    const createdRule = store.getSnapshot().routineRules[1]

    const updateRuleErr = await store.updateRoutineRule(createdRule.id, { is_enabled: false })
    expect(updateRuleErr).toBeNull()
    expect(store.getSnapshot().routineRules.find((r) => r.id === createdRule.id)?.is_enabled).toBe(
      false,
    )

    const reversedRules = [...store.getSnapshot().routineRules].reverse()
    transport.failNext('reorderRoutineRules', new TransportError('규칙 순서 변경 실패', 500))
    const reorderRuleErr = await store.reorderRoutineRules(reversedRules)
    expect(reorderRuleErr).toBe('규칙 순서 변경 실패')
    expect(store.getSnapshot().routineRules.map((r) => r.id)).toEqual([200, createdRule.id])

    const deleteRuleErr = await store.deleteRoutineRule(createdRule.id)
    expect(deleteRuleErr).toBeNull()
    expect(store.getSnapshot().routineRules.map((r) => r.id)).toEqual([200])

    toast.dispose()
  })

  it('manages presets, custom activity types, and built-in colors through transport and updates tracker state', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    // Presets: create, reorder (with rollback), delete
    expect(await store.createPreset({ activity_type_id: 2, field_key: 'amount_ml', value: '120' })).toBeNull()
    expect(await store.createPreset({ activity_type_id: 2, field_key: 'amount_ml', value: '160' })).toBeNull()
    expect(store.getSnapshot().presets.map((p) => p.value)).toEqual(['120', '160'])

    const reversedPresets = [...store.getSnapshot().presets].reverse()
    transport.failNext('reorderPresets', new TransportError('프리셋 순서 실패', 500))
    expect(await store.reorderPresets(2, 'amount_ml', reversedPresets)).toBe('프리셋 순서 실패')
    expect(store.getSnapshot().presets.map((p) => p.value)).toEqual(['120', '160'])

    const firstPreset = store.getSnapshot().presets[0]
    expect(await store.deletePreset(firstPreset.id)).toBeNull()
    expect(store.getSnapshot().presets.map((p) => p.value)).toEqual(['160'])

    // Custom Activity Types: create, update, deactivate, reactivate
    expect(
      await store.createActivityType({
        name: '체온',
        supports_timer: false,
        color: 'teal',
        field_schema: null,
      }),
    ).toBeNull()
    const customAt = store.getSnapshot().allActivityTypes.find((a) => a.name === '체온')
    expect(customAt).toBeDefined()
    expect(store.getSnapshot().activeTracker?.activity_types.some((a) => a.name === '체온')).toBe(true)

    expect(await store.deactivateActivityType(customAt!.id)).toBeNull()
    expect(
      store.getSnapshot().activeTracker?.activity_types.some((a) => a.id === customAt!.id),
    ).toBe(false)
    expect(
      store.getSnapshot().allActivityTypes.find((a) => a.id === customAt!.id)?.is_active,
    ).toBe(false)

    expect(await store.updateActivityType(customAt!.id, { is_active: true })).toBeNull()
    expect(
      store.getSnapshot().activeTracker?.activity_types.find((a) => a.id === customAt!.id)?.is_active,
    ).toBe(true)

    // Built-in Activity Colors: updateActivityColors
    expect(
      await store.updateActivityColors([{ activityTypeId: 1, payload: { color: 'indigo' } }]),
    ).toBeNull()
    expect(
      store.getSnapshot().activeTracker?.activity_types.find((a) => a.id === 1)?.color,
    ).toBe('indigo')

    toast.dispose()
  })

  it('ignores self-echo tracker_updated events matching transport.clientId with zero extra GETs', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()
    const disconnect = store.connect()

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const getPrefillSpy = vi.spyOn(transport, 'getPrefill')
    const listTimersSpy = vi.spyOn(transport, 'listTimers')
    const listRulesSpy = vi.spyOn(transport, 'listRoutineRules')
    const listNoticesSpy = vi.spyOn(transport, 'listNotices')
    const listPresetsSpy = vi.spyOn(transport, 'listPresets')
    const listActivityTypesSpy = vi.spyOn(transport, 'listActivityTypes')

    transport.emitEvent(100, 'tracker_updated', {
      tracker_id: 100,
      reason: 'entry_created',
      entry_id: 999,
      origin_client_id: transport.clientId,
    })

    await new Promise((resolve) => setTimeout(resolve, 150))

    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(getPrefillSpy).not.toHaveBeenCalled()
    expect(listTimersSpy).not.toHaveBeenCalled()
    expect(listRulesSpy).not.toHaveBeenCalled()
    expect(listNoticesSpy).not.toHaveBeenCalled()
    expect(listPresetsSpy).not.toHaveBeenCalled()
    expect(listActivityTypesSpy).not.toHaveBeenCalled()

    disconnect()
    toast.dispose()
  })

  it('debounces rapid remote tracker_updated events and coalesces events arriving while sync is in flight', async () => {
    vi.useFakeTimers()
    try {
      const transport = createInMemoryTrackerTransport(makeSeed())
      const toast = createToastController()
      const store = createTrackerLiveStore(transport, toast)

      await store.loadTrackers()
      const disconnect = store.connect()

      let resolveFirstEntries!: (page: EntryPageResponse) => void
      const listEntriesSpy = vi.spyOn(transport, 'listEntries').mockImplementation(
        () =>
          new Promise<EntryPageResponse>((resolve) => {
            resolveFirstEntries = resolve
          }),
      )
      const listTimersSpy = vi.spyOn(transport, 'listTimers')
      const getPrefillSpy = vi.spyOn(transport, 'getPrefill')

      // Burst of 3 rapid events within debounce window -> coalesced into 1 sync
      transport.emitEvent(100, 'tracker_updated', { origin_client_id: 'other-1', reason: 'entry_created', entry_id: 1 })
      transport.emitEvent(100, 'tracker_updated', { origin_client_id: 'other-1', reason: 'entry_updated', entry_id: 1 })
      transport.emitEvent(100, 'tracker_updated', { origin_client_id: 'other-1', reason: 'timer_started', entry_id: 2 })

      await vi.advanceTimersByTimeAsync(150)
      expect(listEntriesSpy).toHaveBeenCalledTimes(1)
      expect(listTimersSpy).toHaveBeenCalledTimes(1)
      expect(getPrefillSpy).toHaveBeenCalledTimes(1)

      // Another event arrives while first sync is still in flight
      transport.emitEvent(100, 'tracker_updated', { origin_client_id: 'other-2', reason: 'timer_stopped', entry_id: 2 })
      await vi.advanceTimersByTimeAsync(150)
      // Must NOT start a concurrent overlapping fetch while in flight
      expect(listEntriesSpy).toHaveBeenCalledTimes(1)

      // Finish first in-flight sync -> triggers 1 coalesced follow-up sync
      const firstResolver = resolveFirstEntries
      const emptyPage: EntryPageResponse = { items: [], next_cursor: null, has_more: false }
      listEntriesSpy.mockResolvedValueOnce(emptyPage)
      firstResolver(emptyPage)
      await vi.advanceTimersByTimeAsync(10)

      expect(listEntriesSpy).toHaveBeenCalledTimes(2)

      disconnect()
      toast.dispose()
    } finally {
      vi.useRealTimers()
    }
  })

  it('optimistically inserts negative-ID entries on createDirectEntry, allows consecutive clicks, replaces with server ID without 8-API refresh, and rolls back on failure', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const getPrefillSpy = vi.spyOn(transport, 'getPrefill')
    const listTimersSpy = vi.spyOn(transport, 'listTimers')
    const listRulesSpy = vi.spyOn(transport, 'listRoutineRules')
    const listNoticesSpy = vi.spyOn(transport, 'listNotices')
    const listPresetsSpy = vi.spyOn(transport, 'listPresets')
    const listActivityTypesSpy = vi.spyOn(transport, 'listActivityTypes')

    let resolveFirst!: (entry: EntryItem) => void
    let resolveSecond!: (entry: EntryItem) => void
    const origCreateEntry = transport.createEntry.bind(transport)
    const createEntrySpy = vi
      .spyOn(transport, 'createEntry')
      .mockImplementationOnce(
        (trackerId, payload) =>
          new Promise<EntryItem>((resolve) => {
            resolveFirst = async (item) => resolve(item)
            void origCreateEntry(trackerId, payload).then(() => {})
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<EntryItem>((resolve) => {
            resolveSecond = resolve
          }),
      )

    // Consecutive clicks on non-timer activity type
    const p1 = store.createDirectEntry(FORMULA_TYPE)
    const p2 = store.createDirectEntry(FORMULA_TYPE)

    const immediateSnap = store.getSnapshot()
    expect(createEntrySpy).toHaveBeenCalledTimes(2)
    expect(immediateSnap.entries).toHaveLength(3)
    const temp2 = immediateSnap.entries[0]
    const temp1 = immediateSnap.entries[1]
    expect(temp2.id).toBeLessThan(0)
    expect(temp1.id).toBeLessThan(0)
    expect(temp2.id).not.toBe(temp1.id)
    expect(immediateSnap.pendingEntryIds.has(temp1.id)).toBe(true)
    expect(immediateSnap.pendingEntryIds.has(temp2.id)).toBe(true)

    // Resolve first POST with server ID
    const confirmed1: EntryItem = {
      ...temp1,
      id: 901,
      created_by: 1,
      created_by_name: '엄마',
    }
    resolveFirst(confirmed1)
    await p1

    const afterFirstSnap = store.getSnapshot()
    expect(afterFirstSnap.entries.some((e) => e.id === 901)).toBe(true)
    expect(afterFirstSnap.entries.some((e) => e.id === temp1.id)).toBe(false)
    expect(afterFirstSnap.pendingEntryIds.has(temp1.id)).toBe(false)
    expect(afterFirstSnap.pendingEntryIds.has(temp2.id)).toBe(true)

    // Reject/fail second via failNext on third call, first resolve second
    const confirmed2: EntryItem = {
      ...temp2,
      id: 902,
      created_by: 1,
      created_by_name: '엄마',
    }
    resolveSecond(confirmed2)
    await p2

    const afterSecondSnap = store.getSnapshot()
    expect(afterSecondSnap.entries.map((e) => e.id)).toEqual([902, 901, 500])
    expect(afterSecondSnap.pendingEntryIds.size).toBe(0)

    // Zero extra GETs (no 8-API refresh)
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(getPrefillSpy).not.toHaveBeenCalled()
    expect(listTimersSpy).not.toHaveBeenCalled()
    expect(listRulesSpy).not.toHaveBeenCalled()
    expect(listNoticesSpy).not.toHaveBeenCalled()
    expect(listPresetsSpy).not.toHaveBeenCalled()
    expect(listActivityTypesSpy).not.toHaveBeenCalled()

    // Failure rolls back optimistic entry and shows alert toast
    transport.failNext('createEntry', new TransportError('네트워크 오류', 500))
    await store.createDirectEntry(FORMULA_TYPE)
    const afterFailSnap = store.getSnapshot()
    expect(afterFailSnap.entries.map((e) => e.id)).toEqual([902, 901, 500])
    expect(afterFailSnap.pendingEntryIds.size).toBe(0)
    expect(afterFailSnap.error).toBe('네트워크 오류')
    expect(toast.getSnapshot().alertToast).toBe('네트워크 오류')

    toast.dispose()
  })

  it('optimistically inserts active timer into banner and timeline on startDirectTimer, blocks only duplicate timer type, updates breastfeeding prefill, and rolls back/syncs on 409', async () => {
    const breastfeedingType: ActivityTypeItem = {
      id: 3,
      tracker_id: null,
      category: 'babycare',
      code: 'breastfeeding',
      name: '모유수유',
      source_type: 'built-in',
      supports_timer: true,
      display_order: 3,
      field_schema: null,
    }
    const seed = makeSeed()
    seed.trackers[0].activity_types.push(breastfeedingType)
    const transport = createInMemoryTrackerTransport(seed)
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const getPrefillSpy = vi.spyOn(transport, 'getPrefill')
    const listTimersSpy = vi.spyOn(transport, 'listTimers')
    const listRulesSpy = vi.spyOn(transport, 'listRoutineRules')
    const listNoticesSpy = vi.spyOn(transport, 'listNotices')

    let resolveSleep!: (entry: EntryItem) => void
    let resolveBf!: (entry: EntryItem) => void
    const startTimerSpy = vi
      .spyOn(transport, 'startTimer')
      .mockImplementationOnce(
        () =>
          new Promise<EntryItem>((resolve) => {
            resolveSleep = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<EntryItem>((resolve) => {
            resolveBf = resolve
          }),
      )

    // Start sleep timer -> immediate optimistic timer in activeTimers and entries
    const sleepPromise = store.startDirectTimer(SLEEP_TYPE)
    const snap1 = store.getSnapshot()
    expect(snap1.activeTimers).toHaveLength(1)
    const sleepTempId = snap1.activeTimers[0].id
    expect(sleepTempId).toBeLessThan(0)
    expect(snap1.entries[0].id).toBe(sleepTempId)
    expect(snap1.pendingEntryIds.has(sleepTempId)).toBe(true)
    expect(snap1.pendingTimerActivityTypeIds.has(SLEEP_TYPE.id)).toBe(true)

    // Duplicate start for SAME timer activity type is prevented while in-flight
    await store.startDirectTimer(SLEEP_TYPE)
    expect(startTimerSpy).toHaveBeenCalledTimes(1)

    // Starting DIFFERENT timer activity type concurrently is allowed & updates breastfeeding prefill immediately
    const bfPromise = store.startDirectTimer(breastfeedingType)
    expect(startTimerSpy).toHaveBeenCalledTimes(2)
    const snap2 = store.getSnapshot()
    expect(snap2.activeTimers).toHaveLength(2)
    expect(snap2.pendingTimerActivityTypeIds.has(SLEEP_TYPE.id)).toBe(true)
    expect(snap2.pendingTimerActivityTypeIds.has(breastfeedingType.id)).toBe(true)
    expect(snap2.prefill.breastfeeding_last_side).toBe('좌')

    // Confirm both with server responses -> 0 extra GETs
    const sleepTemp = snap2.activeTimers.find((t) => t.id === sleepTempId)!
    const bfTemp = snap2.activeTimers.find((t) => t.id !== sleepTempId)!
    resolveSleep({ ...sleepTemp, id: 1001, created_by: 1, created_by_name: '엄마' })
    resolveBf({ ...bfTemp, id: 1002, created_by: 1, created_by_name: '엄마' })
    await Promise.all([sleepPromise, bfPromise])

    const confirmedSnap = store.getSnapshot()
    expect(confirmedSnap.activeTimers.map((t) => t.id).sort()).toEqual([1001, 1002])
    expect(confirmedSnap.entries.some((e) => e.id === 1001)).toBe(true)
    expect(confirmedSnap.entries.some((e) => e.id === 1002)).toBe(true)
    expect(confirmedSnap.pendingEntryIds.size).toBe(0)
    expect(confirmedSnap.pendingTimerActivityTypeIds.size).toBe(0)
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(getPrefillSpy).not.toHaveBeenCalled()
    expect(listTimersSpy).not.toHaveBeenCalled()

    // 409 conflict rolls back optimistic timer, restores prefill, and triggers lightweight sync (3 slices only)
    const origStart = transport.startTimer.bind(transport)
    startTimerSpy.mockImplementationOnce(async (trackerId, payload) => {
      await origStart(trackerId, payload)
      throw new TransportError('이미 진행 중인 타이머가 있습니다.', 409)
    })
    await store.startDirectTimer(breastfeedingType)

    const conflictSnap = store.getSnapshot()
    expect(conflictSnap.pendingEntryIds.size).toBe(0)
    expect(conflictSnap.pendingTimerActivityTypeIds.size).toBe(0)
    expect(toast.getSnapshot().alertToast).toBe('이미 진행 중인 타이머가 있습니다.')
    expect(listEntriesSpy).toHaveBeenCalledTimes(1)
    expect(getPrefillSpy).toHaveBeenCalledTimes(1)
    expect(listTimersSpy).toHaveBeenCalledTimes(1)
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listRulesSpy).not.toHaveBeenCalled()
    expect(listNoticesSpy).not.toHaveBeenCalled()

    toast.dispose()
  })

  it('merges detailsOverride in startDirectTimer without letting copy_previous_entry clobber side, blocks duplicate in-flight taps, and rolls back on 409', async () => {
    const sideWorkoutType: ActivityTypeItem = {
      id: 42,
      tracker_id: 100,
      category: 'workout',
      code: 'ankle_stretch',
      name: '발목 스트레칭',
      source_type: 'custom',
      supports_timer: true,
      copy_previous_entry: true,
      template_fields: {
        sets: false,
        reps: false,
        duration_seconds: true,
        side: true,
        memo: true,
      },
      display_order: 5,
      field_schema: null,
    }
    const seed = makeSeed()
    seed.trackers[0].activity_types.push(sideWorkoutType)
    seed.entries = [
      {
        id: 1999,
        tracker_id: 100,
        activity_type_id: 42,
        activity_type_code: 'ankle_stretch',
        activity_type_name: '발목 스트레칭',
        started_at: '2026-12-20T09:00:00Z',
        ended_at: '2026-12-20T09:00:30Z',
        memo: '이전 발목 메모',
        details: { side: '좌', duration_seconds: 30 },
        created_by: 1,
        created_by_name: '장준',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T09:00:00Z',
        updated_at: '2026-12-20T09:00:30Z',
      },
    ]
    const transport = createInMemoryTrackerTransport(seed)
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    const origStart = transport.startTimer.bind(transport)
    let resolveStart!: (entry: EntryItem) => void
    const startTimerSpy = vi.spyOn(transport, 'startTimer').mockImplementationOnce(
      async (trackerId, payload) => {
        const created = await origStart(trackerId, payload)
        return new Promise<EntryItem>((resolve) => {
          resolveStart = () => resolve(created)
        })
      },
    )

    const p1 = store.startDirectTimer(sideWorkoutType, { side: '우' })
    await vi.waitFor(() => {
      expect(startTimerSpy).toHaveBeenCalledTimes(1)
      expect(typeof resolveStart).toBe('function')
    })
    const optSnap = store.getSnapshot()
    expect(optSnap.activeTimers).toHaveLength(1)
    expect(optSnap.activeTimers[0].details).toEqual({ duration_seconds: 30, side: '우' })
    expect(optSnap.activeTimers[0].memo).toBe('이전 발목 메모')
    expect(startTimerSpy.mock.calls[0][1].details).toEqual({ duration_seconds: 30, side: '우' })
    expect(startTimerSpy.mock.calls[0][1].memo).toBe('이전 발목 메모')

    // Duplicate tap while in-flight is ignored even with a different side override
    await store.startDirectTimer(sideWorkoutType, { side: '좌' })
    expect(startTimerSpy).toHaveBeenCalledTimes(1)

    const tempTimer = optSnap.activeTimers[0]
    resolveStart(tempTimer)
    await p1

    const serverTimerId = store.getSnapshot().activeTimers[0].id
    expect(serverTimerId).toBeGreaterThan(0)
    expect(store.getSnapshot().activeTimers[0].details.side).toBe('우')

    // 409 rollback restores previous state cleanly and resyncs real server timer
    const origPrefill = store.getSnapshot().prefill
    startTimerSpy.mockRejectedValueOnce(new TransportError('이미 진행 중인 타이머가 있습니다.', 409))
    await store.startDirectTimer(sideWorkoutType, { side: '좌' })
    expect(store.getSnapshot().activeTimers).toHaveLength(1)
    expect(store.getSnapshot().activeTimers[0].id).toBe(serverTimerId)
    expect(store.getSnapshot().prefill.latest_by_activity?.['42']?.details.side).toBe(
      origPrefill.latest_by_activity?.['42']?.details.side,
    )
    expect(toast.getSnapshot().alertToast).toBe('이미 진행 중인 타이머가 있습니다.')

    toast.dispose()
  })

  it('optimistically removes timer from banner and sets ended_at in timeline on stopTimer, confirms without 8-API refresh, and rolls back/syncs on failure or 409', async () => {
    const seed = makeSeed()
    const runningTimer: EntryItem = {
      id: 600,
      tracker_id: 100,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-18T10:00:00Z',
      ended_at: null,
      memo: null,
      details: { sleep_type: '낮잠' },
      created_by: 1,
      created_by_name: '엄마',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: '2026-12-18T10:00:00Z',
      updated_at: '2026-12-18T10:00:00Z',
    }
    seed.entries.unshift(runningTimer)
    const transport = createInMemoryTrackerTransport(seed)
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()
    expect(store.getSnapshot().activeTimers.map((t) => t.id)).toEqual([600])

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const getPrefillSpy = vi.spyOn(transport, 'getPrefill')
    const listTimersSpy = vi.spyOn(transport, 'listTimers')

    let resolveStop!: (entry: EntryItem) => void
    const origStop = transport.stopTimer.bind(transport)
    const stopTimerSpy = vi.spyOn(transport, 'stopTimer').mockImplementationOnce(
      (trackerId, timerId, payload) =>
        new Promise<EntryItem>((resolve) => {
          resolveStop = async (item) => {
            await origStop(trackerId, timerId, payload)
            resolve(item)
          }
        }),
    )

    const stopPromise = store.stopTimer(runningTimer)
    const immediateSnap = store.getSnapshot()
    expect(stopTimerSpy).toHaveBeenCalledTimes(1)
    expect(immediateSnap.activeTimers).toHaveLength(0)
    expect(immediateSnap.entries.find((e) => e.id === 600)?.ended_at).not.toBeNull()
    expect(immediateSnap.pendingEntryIds.has(600)).toBe(true)

    const confirmedStopped: EntryItem = {
      ...runningTimer,
      ended_at: '2026-12-18T10:45:00Z',
      updated_at: '2026-12-18T10:45:00Z',
    }
    resolveStop(confirmedStopped)
    await stopPromise

    const confirmedSnap = store.getSnapshot()
    expect(confirmedSnap.activeTimers).toHaveLength(0)
    expect(confirmedSnap.entries.find((e) => e.id === 600)?.ended_at).toBe('2026-12-18T10:45:00Z')
    expect(confirmedSnap.pendingEntryIds.has(600)).toBe(false)
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(getPrefillSpy).not.toHaveBeenCalled()
    expect(listTimersSpy).not.toHaveBeenCalled()

    // Start a new timer to test rollback on network error & 409
    await store.startDirectTimer(SLEEP_TYPE)
    const activeTimer = store.getSnapshot().activeTimers[0]
    transport.failNext('stopTimer', new TransportError('네트워크 오류', 500))
    await store.stopTimer(activeTimer)

    const rollbackSnap = store.getSnapshot()
    expect(rollbackSnap.activeTimers.map((t) => t.id)).toEqual([activeTimer.id])
    expect(rollbackSnap.entries.find((e) => e.id === activeTimer.id)?.ended_at).toBeNull()
    expect(rollbackSnap.pendingEntryIds.size).toBe(0)
    expect(toast.getSnapshot().alertToast).toBe('네트워크 오류')

    // 409 conflict triggers lightweight sync
    const origCancel = transport.cancelTimer.bind(transport)
    stopTimerSpy.mockImplementationOnce(async (trackerId, timerId) => {
      await origCancel(trackerId, timerId)
      throw new TransportError('이미 종료된 기록입니다', 409)
    })
    await store.stopTimer(activeTimer)

    const conflictSnap = store.getSnapshot()
    expect(conflictSnap.activeTimers).toHaveLength(0)
    expect(conflictSnap.error).toBe('이미 종료된 기록입니다')
    expect(listEntriesSpy).toHaveBeenCalledTimes(1)
    expect(getPrefillSpy).toHaveBeenCalledTimes(1)
    expect(listTimersSpy).toHaveBeenCalledTimes(1)
    expect(getTrackerSpy).not.toHaveBeenCalled()

    toast.dispose()
  })

  it('patches entries, activeTimers, and prefill directly on updateEntry without 8-API refresh, keeping inline error on 422 and syncing 3 slices on 409/404', async () => {
    const seed = makeSeed()
    const formulaEntry = makeEntry({ id: 700 })
    const sleepEntry = makeEntry({
      id: 701,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-18T08:00:00Z',
      ended_at: '2026-12-18T08:30:00Z',
      details: { sleep_type: '낮잠' },
      created_at: '2026-12-18T08:00:00Z',
      updated_at: '2026-12-18T08:30:00Z',
    })
    seed.entries.unshift(formulaEntry, sleepEntry)
    const transport = createInMemoryTrackerTransport(seed)
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const getPrefillSpy = vi.spyOn(transport, 'getPrefill')
    const listTimersSpy = vi.spyOn(transport, 'listTimers')

    // 1. Successful updateEntry patches entries and prefill without 8-API refresh
    const err1 = await store.updateEntry(700, {
      memo: '잘 먹음',
      details: { amount_ml: 200 },
    })
    expect(err1).toBeNull()
    expect(store.getSnapshot().entries.find((e) => e.id === 700)?.memo).toBe('잘 먹음')
    expect(store.getSnapshot().entries.find((e) => e.id === 700)?.details).toEqual({ amount_ml: 200 })
    expect(store.getSnapshot().prefill.formula_last_amount_ml).toBe(200)
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(getPrefillSpy).not.toHaveBeenCalled()
    expect(listTimersSpy).not.toHaveBeenCalled()

    // 2. Clearing ended_at on a timer-capable entry promotes it to activeTimers
    const err2 = await store.updateEntry(701, { ended_at: null })
    expect(err2).toBeNull()
    expect(store.getSnapshot().activeTimers.map((t) => t.id)).toEqual([701])

    // 3. 422 validation error returns inline error without toast or sync
    transport.failNext('updateEntry', new TransportError('종료 시각은 시작 시각 이후여야 합니다.', 422))
    const err422 = await store.updateEntry(700, { memo: '실패' })
    expect(err422).toBe('종료 시각은 시작 시각 이후여야 합니다.')
    expect(toast.getSnapshot().alertToast).toBeNull()
    expect(listEntriesSpy).not.toHaveBeenCalled()

    // 4. 409 conflict returns inline error, shows alert toast, and runs lightweight 3-slice sync
    transport.failNext('updateEntry', new TransportError('다른 가족이 먼저 수정했습니다.', 409))
    const err409 = await store.updateEntry(700, { memo: '충돌' })
    expect(err409).toBe('다른 가족이 먼저 수정했습니다.')
    expect(toast.getSnapshot().alertToast).toBe('다른 가족이 먼저 수정했습니다.')
    expect(listEntriesSpy).toHaveBeenCalledTimes(1)
    expect(getPrefillSpy).toHaveBeenCalledTimes(1)
    expect(listTimersSpy).toHaveBeenCalledTimes(1)
    expect(getTrackerSpy).not.toHaveBeenCalled()

    toast.dispose()
  })

  it('patches activeTimers and entries directly on updateTimer, stopTimerWithCorrection, and cancelTimer without 8-API refresh', async () => {
    const seed = makeSeed()
    const bfTimer = makeEntry({
      id: 710,
      activity_type_id: 3,
      activity_type_code: 'breastfeeding',
      activity_type_name: '모유수유',
      started_at: '2026-12-18T10:00:00Z',
      ended_at: null,
      details: { side: '좌' },
      created_at: '2026-12-18T10:00:00Z',
      updated_at: '2026-12-18T10:00:00Z',
    })
    const sleepTimer = makeEntry({
      id: 711,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-12-18T09:00:00Z',
      ended_at: null,
      details: { sleep_type: '낮잠' },
      created_at: '2026-12-18T09:00:00Z',
      updated_at: '2026-12-18T09:00:00Z',
    })
    seed.entries.unshift(bfTimer, sleepTimer)
    const transport = createInMemoryTrackerTransport(seed)
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const getPrefillSpy = vi.spyOn(transport, 'getPrefill')
    const listTimersSpy = vi.spyOn(transport, 'listTimers')

    // updateTimer patches activeTimers, entries, and prefill
    const updateErr = await store.updateTimer(710, {
      memo: '수유 중',
      details: { side: '우' },
    })
    expect(updateErr).toBeNull()
    expect(store.getSnapshot().activeTimers.find((t) => t.id === 710)?.details).toEqual({ side: '우' })
    expect(store.getSnapshot().entries.find((e) => e.id === 710)?.memo).toBe('수유 중')
    expect(store.getSnapshot().prefill.breastfeeding_last_side).toBe('우')

    // stopTimerWithCorrection removes from activeTimers and updates entries
    const stopErr = await store.stopTimerWithCorrection(710, {
      ended_at: '2026-12-18T10:25:00Z',
      details: { side: '우' },
    })
    expect(stopErr).toBeNull()
    expect(store.getSnapshot().activeTimers.some((t) => t.id === 710)).toBe(false)
    expect(store.getSnapshot().entries.find((e) => e.id === 710)?.ended_at).toBe('2026-12-18T10:25:00Z')

    // cancelTimer removes from activeTimers and entries
    const cancelErr = await store.cancelTimer(711)
    expect(cancelErr).toBeNull()
    expect(store.getSnapshot().activeTimers.some((t) => t.id === 711)).toBe(false)
    expect(store.getSnapshot().entries.some((e) => e.id === 711)).toBe(false)

    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(getPrefillSpy).not.toHaveBeenCalled()
    expect(listTimersSpy).not.toHaveBeenCalled()

    // 404/409 on stopTimerWithCorrection returns error, shows toast, and syncs 3 slices
    transport.failNext('stopTimer', new TransportError('이미 종료된 타이머입니다.', 404))
    const err404 = await store.stopTimerWithCorrection(710, { ended_at: '2026-12-18T10:30:00Z' })
    expect(err404).toBe('이미 종료된 타이머입니다.')
    expect(toast.getSnapshot().alertToast).toBe('이미 종료된 타이머입니다.')
    expect(listEntriesSpy).toHaveBeenCalledTimes(1)
    expect(getPrefillSpy).toHaveBeenCalledTimes(1)
    expect(listTimersSpy).toHaveBeenCalledTimes(1)
    expect(getTrackerSpy).not.toHaveBeenCalled()

    toast.dispose()
  })

  it('optimistically removes on deleteEntry, restores on failure, and optimistically restores on undoDelete with rollback on failure', async () => {
    const seed = makeSeed()
    const formulaEntry = makeEntry({
      id: 720,
      started_at: '2026-12-18T12:00:00Z',
      ended_at: '2026-12-18T12:00:00Z',
      details: { amount_ml: 160 },
      created_at: '2026-12-18T12:00:00Z',
      updated_at: '2026-12-18T12:00:00Z',
    })
    seed.entries.unshift(formulaEntry)
    const transport = createInMemoryTrackerTransport(seed)
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()

    const getTrackerSpy = vi.spyOn(transport, 'getTracker')
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const getPrefillSpy = vi.spyOn(transport, 'getPrefill')
    const listTimersSpy = vi.spyOn(transport, 'listTimers')

    // 1. Deferred deleteEntry: removes immediately and shows undoToast before server responds
    let resolveDelete!: () => void
    const origDelete = transport.deleteEntry.bind(transport)
    vi.spyOn(transport, 'deleteEntry').mockImplementationOnce(
      (trackerId, entryId) =>
        new Promise<void>((resolve) => {
          resolveDelete = async () => {
            await origDelete(trackerId, entryId)
            resolve()
          }
        }),
    )

    const deletePromise = store.deleteEntry(formulaEntry)
    expect(store.getSnapshot().entries.some((e) => e.id === 720)).toBe(false)
    expect(toast.getSnapshot().undoToast).toEqual({ entryId: 720, name: '분유' })

    resolveDelete()
    await deletePromise
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()

    // 2. Deferred undoDelete: restores immediately into entries (with pendingEntryIds), confirms on restoreEntry
    let resolveRestore!: (entry: EntryItem) => void
    const origRestore = transport.restoreEntry.bind(transport)
    vi.spyOn(transport, 'restoreEntry').mockImplementationOnce(
      (trackerId, entryId) =>
        new Promise<EntryItem>((resolve) => {
          resolveRestore = async (item) => {
            await origRestore(trackerId, entryId)
            resolve(item)
          }
        }),
    )

    const undoPromise = store.undoDelete()
    expect(toast.getSnapshot().undoToast).toBeNull()
    expect(store.getSnapshot().entries.some((e) => e.id === 720)).toBe(true)
    expect(store.getSnapshot().pendingEntryIds.has(720)).toBe(true)

    resolveRestore({ ...formulaEntry, updated_at: '2026-12-18T12:05:00Z' })
    await undoPromise
    expect(store.getSnapshot().pendingEntryIds.has(720)).toBe(false)
    expect(store.getSnapshot().entries.find((e) => e.id === 720)?.updated_at).toBe('2026-12-18T12:05:00Z')
    expect(getTrackerSpy).not.toHaveBeenCalled()
    expect(listEntriesSpy).not.toHaveBeenCalled()

    // 3. Delete failure rolls back entry, dismisses undoToast, and shows alertToast
    transport.failNext('deleteEntry', new TransportError('삭제 권한이 없습니다.', 403))
    await store.deleteEntry(formulaEntry)
    expect(store.getSnapshot().entries.some((e) => e.id === 720)).toBe(true)
    expect(toast.getSnapshot().undoToast).toBeNull()
    expect(toast.getSnapshot().alertToast).toBe('삭제 권한이 없습니다.')

    // 4. Undo failure rolls back optimistically restored entry and shows alertToast
    await store.deleteEntry(formulaEntry)
    expect(store.getSnapshot().entries.some((e) => e.id === 720)).toBe(false)
    transport.failNext('restoreEntry', new TransportError('복구 실패', 500))
    await store.undoDelete()
    expect(store.getSnapshot().entries.some((e) => e.id === 720)).toBe(false)
    expect(store.getSnapshot().pendingEntryIds.size).toBe(0)
    expect(toast.getSnapshot().alertToast).toBe('복구 실패')
    expect(listEntriesSpy).not.toHaveBeenCalled()
    expect(getPrefillSpy).not.toHaveBeenCalled()
    expect(listTimersSpy).not.toHaveBeenCalled()

    toast.dispose()
  })

  it('loads next pages via loadMoreEntries with ID deduplication, loading guard, and error retry', async () => {
    const seed = makeSeed()
    const baseMs = Date.parse('2026-12-01T00:00:00Z')
    seed.entries = Array.from({ length: 65 }, (_, idx) => ({
      id: 1000 + idx,
      tracker_id: 100,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: new Date(baseMs + idx * 60_000).toISOString(),
      ended_at: new Date(baseMs + idx * 60_000 + 30_000).toISOString(),
      memo: null,
      details: { sleep_type: '낮잠' },
      created_by: 1,
      created_by_name: '엄마',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: new Date(baseMs + idx * 60_000).toISOString(),
      updated_at: new Date(baseMs + idx * 60_000).toISOString(),
    }))

    const transport = createInMemoryTrackerTransport(seed)
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)

    await store.loadTrackers()
    const snap1 = store.getSnapshot()
    expect(snap1.entries).toHaveLength(50)
    expect(snap1.entriesHasMore).toBe(true)
    expect(snap1.entriesNextCursor).toBeTruthy()
    expect(snap1.loadingMoreEntries).toBe(false)
    expect(snap1.loadMoreEntriesError).toBeNull()

    // Error on loadMoreEntries preserves existing entries & cursor
    transport.failNext('listEntries', new TransportError('페이지 로드 실패', 500))
    await store.loadMoreEntries()
    const errSnap = store.getSnapshot()
    expect(errSnap.entries).toHaveLength(50)
    expect(errSnap.entriesHasMore).toBe(true)
    expect(errSnap.entriesNextCursor).toBe(snap1.entriesNextCursor)
    expect(errSnap.loadingMoreEntries).toBe(false)
    expect(errSnap.loadMoreEntriesError).toBe('페이지 로드 실패')

    // Retry succeeds and guards concurrent duplicate calls
    const listEntriesSpy = vi.spyOn(transport, 'listEntries')
    const p1 = store.loadMoreEntries()
    const p2 = store.loadMoreEntries()
    expect(store.getSnapshot().loadingMoreEntries).toBe(true)
    await Promise.all([p1, p2])
    expect(listEntriesSpy).toHaveBeenCalledTimes(1)

    const snap2 = store.getSnapshot()
    expect(snap2.entries).toHaveLength(65)
    expect(new Set(snap2.entries.map((e) => e.id)).size).toBe(65)
    expect(snap2.entriesHasMore).toBe(false)
    expect(snap2.entriesNextCursor).toBeNull()
    expect(snap2.loadingMoreEntries).toBe(false)
    expect(snap2.loadMoreEntriesError).toBeNull()

    toast.dispose()
  })

  it('merges latest page 1 on other-member SSE tracker_updated while preserving scrolled older pages and sort order', async () => {
    const seed = makeSeed()
    const baseMs = Date.parse('2026-12-01T00:00:00Z')
    seed.entries = Array.from({ length: 120 }, (_, idx) => ({
      id: 2000 + idx,
      tracker_id: 100,
      activity_type_id: 2,
      activity_type_code: 'formula',
      activity_type_name: '분유',
      started_at: new Date(baseMs + idx * 60_000).toISOString(),
      ended_at: new Date(baseMs + idx * 60_000).toISOString(),
      memo: null,
      details: { amount_ml: 120 },
      created_by: 1,
      created_by_name: '엄마',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: new Date(baseMs + idx * 60_000).toISOString(),
      updated_at: new Date(baseMs + idx * 60_000).toISOString(),
    }))

    const transport = createInMemoryTrackerTransport(seed)
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)
    const disconnect = store.connect()

    await store.loadTrackers()
    // Scroll to load page 2 (items 50..99, leaving 20 items on page 3)
    await store.loadMoreEntries()
    expect(store.getSnapshot().entries).toHaveLength(100)
    expect(store.getSnapshot().entriesHasMore).toBe(true)
    const cursorAfterPage2 = store.getSnapshot().entriesNextCursor

    // Another member adds a newer entry and deletes an entry from page 1 (id 2118)
    const createdByOther = await transport.createEntry(100, {
      activity_type_id: 2,
      started_at: new Date(baseMs + 200 * 60_000).toISOString(),
      ended_at: null,
      memo: '다른 기기 기록',
      details: { amount_ml: 180 },
    })
    await transport.deleteEntry(100, 2118)

    transport.emitEvent(100, 'tracker_updated', {
      tracker_id: 100,
      reason: 'entry_created',
      entry_id: createdByOther.id,
      origin_client_id: 'other-device-client',
    })

    await new Promise((r) => setTimeout(r, 120))

    const mergedSnap = store.getSnapshot()
    // New entry present, deleted page-1 entry removed, older page-2 entry (id 2020) preserved!
    expect(mergedSnap.entries[0].id).toBe(createdByOther.id)
    expect(mergedSnap.entries.some((e) => e.id === 2118)).toBe(false)
    expect(mergedSnap.entries.some((e) => e.id === 2020)).toBe(true)
    expect(mergedSnap.entriesHasMore).toBe(true)
    expect(mergedSnap.entriesNextCursor).toBe(cursorAfterPage2)
    // Verify descending order (started_at DESC, id DESC)
    for (let i = 1; i < mergedSnap.entries.length; i += 1) {
      const prev = mergedSnap.entries[i - 1]
      const curr = mergedSnap.entries[i]
      const prevMs = Date.parse(prev.started_at)
      const currMs = Date.parse(curr.started_at)
      expect(prevMs > currMs || (prevMs === currMs && prev.id > curr.id)).toBe(true)
    }

    disconnect()
    toast.dispose()
  })

  it('updates elapsed_summary_keys via store.updateElapsedSummarySettings and refreshes activeTracker immediately', async () => {
    const transport = createInMemoryTrackerTransport(makeSeed())
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)
    const disconnect = store.connect()

    try {
      await store.loadTrackers()
      expect(store.getSnapshot().activeTracker?.elapsed_summary_keys ?? null).toBeNull()

      const err1 = await store.updateElapsedSummarySettings({
        elapsed_summary_keys: ['sleep', '__meal__', 'sleep'],
      })
      expect(err1).toBeNull()
      expect(store.getSnapshot().activeTracker?.elapsed_summary_keys).toEqual(['sleep', '__meal__'])

      const err2 = await store.updateElapsedSummarySettings({ elapsed_summary_keys: [] })
      expect(err2).toBeNull()
      expect(store.getSnapshot().activeTracker?.elapsed_summary_keys).toEqual([])

      const err3 = await store.updateElapsedSummarySettings({ elapsed_summary_keys: null })
      expect(err3).toBeNull()
      expect(store.getSnapshot().activeTracker?.elapsed_summary_keys).toEqual(null)
    } finally {
      disconnect()
      toast.dispose()
    }
  })

  it('fetches routine rule history, deduplicates/merges with loaded & optimistic entries, and refreshes on rule/SSE updates', async () => {
    const seed = makeSeed()
    const nowMs = Date.now()
    const oldHistoryEntry = makeEntry({
      id: 9001,
      tracker_id: 100,
      activity_type_id: 2,
      started_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
      ended_at: new Date(nowMs - 4 * 86_400_000).toISOString(),
    })
    const fillerSleepEntries = Array.from({ length: 55 }, (_, idx) =>
      makeEntry({
        id: 9100 + idx,
        tracker_id: 100,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: new Date(nowMs - (idx + 1) * 60_000).toISOString(),
        ended_at: new Date(nowMs - idx * 60_000).toISOString(),
        details: {},
      }),
    )
    const rule: RoutineRuleItem = {
      id: 301,
      tracker_id: 100,
      name: '분유 연속 제한',
      intent: 'restricted',
      rule_type: 'consecutive_days',
      source_activity_type_ids: [2],
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: null,
      active_window_end: null,
      daily_start: null,
      daily_end: null,
      max_consecutive_days: 3,
      rest_days: 2,
      message: null,
      is_enabled: true,
      display_order: 0,
      created_by: 1,
      updated_by: 1,
      created_at: new Date(nowMs).toISOString(),
      updated_at: new Date(nowMs).toISOString(),
    }

    const transport = createInMemoryTrackerTransport({
      ...seed,
      entries: [oldHistoryEntry, ...fillerSleepEntries, ...seed.entries],
      routineRules: [rule],
    })
    const historySpy = vi.spyOn(transport, 'listRoutineRuleHistory')
    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)
    const disconnect = store.connect()

    try {
      await store.loadTrackers()
      expect(historySpy).toHaveBeenCalledWith(100)

      const snap1 = store.getSnapshot()
      // Page 1 has 50 items (does not include oldHistoryEntry id 9001)
      expect(snap1.entries.some((e) => e.id === 9001)).toBe(false)
      // routineEvaluationEntries includes oldHistoryEntry AND deduplicates by entry.id
      expect(snap1.routineEvaluationEntries.some((e) => e.id === 9001)).toBe(true)
      const uniqueIds = new Set(snap1.routineEvaluationEntries.map((e) => e.id))
      expect(uniqueIds.size).toBe(snap1.routineEvaluationEntries.length)

      // Optimistic create adds negative-id entry to routineEvaluationEntries immediately
      const createPromise = store.createDirectEntry(FORMULA_TYPE)
      expect(store.getSnapshot().routineEvaluationEntries.some((e) => e.id < 0)).toBe(true)
      await createPromise
      expect(store.getSnapshot().routineEvaluationEntries.some((e) => e.id < 0)).toBe(false)

      // Deleting oldHistoryEntry removes it from routineEvaluationEntries; undo restores it
      await store.deleteEntry(oldHistoryEntry)
      expect(store.getSnapshot().routineEvaluationEntries.some((e) => e.id === 9001)).toBe(false)
      await store.undoDelete()
      expect(store.getSnapshot().routineEvaluationEntries.some((e) => e.id === 9001)).toBe(true)

      // SSE routine_rules_updated refreshes routineRuleHistory
      const callsBeforeSse = historySpy.mock.calls.length
      transport.emitEvent(100, 'routine_rules_updated', { tracker_id: 100, reason: 'rule_updated' })
      await vi.waitFor(() => {
        expect(historySpy.mock.calls.length).toBeGreaterThan(callsBeforeSse)
      })
    } finally {
      disconnect()
      toast.dispose()
    }
  })

  it('sorts loaded entries descending without mutating the source page items array', async () => {
    const seed = makeSeed()
    const transport = createInMemoryTrackerTransport(seed)
    const unsortedItems: EntryItem[] = [
      {
        id: 11,
        tracker_id: 100,
        activity_type_id: FORMULA_TYPE.id,
        activity_type_code: FORMULA_TYPE.code,
        activity_type_name: FORMULA_TYPE.name,
        started_at: '2026-12-20T08:00:00Z',
        ended_at: '2026-12-20T08:15:00Z',
        memo: null,
        details: { amount_ml: 120 },
        created_by: 1,
        created_by_name: '엄마',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T08:00:00Z',
        updated_at: '2026-12-20T08:15:00Z',
      },
      {
        id: 12,
        tracker_id: 100,
        activity_type_id: FORMULA_TYPE.id,
        activity_type_code: FORMULA_TYPE.code,
        activity_type_name: FORMULA_TYPE.name,
        started_at: '2026-12-20T10:00:00Z',
        ended_at: '2026-12-20T10:15:00Z',
        memo: null,
        details: { amount_ml: 140 },
        created_by: 1,
        created_by_name: '엄마',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T10:00:00Z',
        updated_at: '2026-12-20T10:15:00Z',
      },
      {
        id: 13,
        tracker_id: 100,
        activity_type_id: FORMULA_TYPE.id,
        activity_type_code: FORMULA_TYPE.code,
        activity_type_name: FORMULA_TYPE.name,
        started_at: '2026-12-20T10:00:00Z',
        ended_at: '2026-12-20T10:20:00Z',
        memo: null,
        details: { amount_ml: 150 },
        created_by: 1,
        created_by_name: '엄마',
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-12-20T10:00:00Z',
        updated_at: '2026-12-20T10:20:00Z',
      },
    ]
    const originalOrder = unsortedItems.map((e) => e.id)
    vi.spyOn(transport, 'listEntries').mockResolvedValue({
      items: unsortedItems,
      has_more: false,
      next_cursor: null,
    })

    const toast = createToastController()
    const store = createTrackerLiveStore(transport, toast)
    await store.loadTrackers()

    expect(store.getSnapshot().entries.map((e) => e.id)).toEqual([13, 12, 11])
    expect(unsortedItems.map((e) => e.id)).toEqual(originalOrder)
    toast.dispose()
  })
})
