import { describe, expect, it, vi } from 'vitest'
import type {
  ActivityTypeItem,
  EntryFieldPresetItem,
  RoutineRuleItem,
  TrackerDetail,
  TrackerNoticeItem,
} from '../types/tracker'
import { createInMemoryTrackerTransport } from './inMemoryTrackerTransport'
import { TransportError } from './trackerTransport'

function makeBaseActivityTypes(): ActivityTypeItem[] {
  return [
    {
      id: 10,
      tracker_id: null,
      category: 'babycare',
      code: 'formula',
      name: '분유',
      source_type: 'built-in',
      supports_timer: false,
      is_active: true,
      display_order: 1,
      color: null,
      subtype_colors: null,
      field_schema: null,
    },
    {
      id: 11,
      tracker_id: null,
      category: 'babycare',
      code: 'sleep',
      name: '수면',
      source_type: 'built-in',
      supports_timer: true,
      is_active: true,
      display_order: 2,
      color: null,
      subtype_colors: null,
      field_schema: null,
    },
    {
      id: 12,
      tracker_id: null,
      category: 'babycare',
      code: 'breastfeeding',
      name: '모유',
      source_type: 'built-in',
      supports_timer: true,
      is_active: true,
      display_order: 3,
      color: null,
      subtype_colors: null,
      field_schema: null,
    },
  ]
}

function makeSeedTracker(): {
  trackers: TrackerDetail[]
} {
  const activityTypes = makeBaseActivityTypes()
  return {
    trackers: [
      {
        id: 1,
        category: 'babycare',
        name: '장현 육아',
        birth_date: '2025-01-01',
        my_role: 'Owner',
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
        activity_types: activityTypes,
      },
    ],
  }
}

describe('InMemoryTrackerTransport', () => {
  it('queries trackers, tracker detail, and manages activity types & colors', async () => {
    const transport = createInMemoryTrackerTransport(makeSeedTracker())

    const trackers = await transport.listTrackers()
    expect(trackers).toHaveLength(1)
    expect(trackers[0].name).toBe('장현 육아')
    expect(trackers[0].category).toBe('babycare')

    const created = await transport.createActivityType(1, {
      name: '체온 측정',
      supports_timer: false,
      color: 'amber',
      field_schema: null,
    })
    expect(created.source_type).toBe('custom')
    expect(created.name).toBe('체온 측정')

    await transport.deactivateActivityType(1, created.id)
    const activeOnly = await transport.listActivityTypes(1)
    const withInactive = await transport.listActivityTypes(1, { includeInactive: true })
    expect(activeOnly.some((a) => a.id === created.id)).toBe(false)
    expect(withInactive.some((a) => a.id === created.id && a.is_active === false)).toBe(true)

    await transport.updateActivityColors(1, 11, {
      color: 'indigo',
      subtype_colors: { 낮잠: 'sky' },
    })
    const detail = await transport.getTracker(1)
    const sleep = detail.activity_types.find((a) => a.id === 11)
    expect(sleep?.color).toBe('indigo')
    expect(sleep?.subtype_colors).toEqual({ 낮잠: 'sky' })
  })

  it('creates, updates, soft-deletes, and restores entries and computes prefill hints', async () => {
    const transport = createInMemoryTrackerTransport(makeSeedTracker())

    const formula = await transport.createEntry(1, {
      activity_type_id: 10,
      started_at: '2026-05-01T08:00:00Z',
      ended_at: null,
      memo: '잘 먹음',
      details: { amount_ml: 140 },
    })
    await transport.createEntry(1, {
      activity_type_id: 12,
      started_at: '2026-05-01T09:00:00Z',
      ended_at: '2026-05-01T09:15:00Z',
      memo: null,
      details: { side: '우' },
    })

    const prefill = await transport.getPrefill(1)
    expect(prefill).toEqual({
      breastfeeding_last_side: '우',
      formula_last_amount_ml: 140,
      latest_by_activity: {
        '10': { details: { amount_ml: 140 }, memo: '잘 먹음' },
        '12': { details: { side: '우' }, memo: null },
      },
    })

    const updated = await transport.updateEntry(1, formula.id, { memo: '완분' })
    expect(updated.memo).toBe('완분')

    await transport.deleteEntry(1, formula.id)
    expect((await transport.listEntries(1)).items.some((e) => e.id === formula.id)).toBe(false)

    const restored = await transport.restoreEntry(1, formula.id)
    expect(restored.deleted_at).toBeNull()
    expect((await transport.listEntries(1)).items.some((e) => e.id === formula.id)).toBe(true)
  })

  it('paginates entries with (started_at, id) keyset cursor and default limit 50', async () => {
    const transport = createInMemoryTrackerTransport(makeSeedTracker())
    const baseMs = Date.parse('2026-05-01T00:00:00Z')
    for (let i = 0; i < 55; i += 1) {
      const minuteOffset = i >= 25 && i <= 27 ? 30 : i
      await transport.createEntry(1, {
        activity_type_id: 10,
        started_at: new Date(baseMs + minuteOffset * 60_000).toISOString(),
        ended_at: null,
        memo: null,
        details: { amount_ml: 100 + i },
      })
    }

    const page1 = await transport.listEntries(1)
    expect(page1.items).toHaveLength(50)
    expect(page1.has_more).toBe(true)
    expect(page1.next_cursor).toBeTruthy()

    const page2 = await transport.listEntries(1, { cursor: page1.next_cursor })
    expect(page2.items).toHaveLength(5)
    expect(page2.has_more).toBe(false)
    expect(page2.next_cursor).toBeNull()

    const allIds = [...page1.items, ...page2.items].map((e) => e.id)
    expect(new Set(allIds).size).toBe(55)
  })

  it('normalizes ended_at = started_at for non-timer activity types on createEntry and updateEntry', async () => {
    const transport = createInMemoryTrackerTransport(makeSeedTracker())

    const createdNull = await transport.createEntry(1, {
      activity_type_id: 10,
      started_at: '2026-05-01T08:00:00Z',
      ended_at: null,
      memo: null,
      details: { amount_ml: 120 },
    })
    expect(createdNull.ended_at).toBe('2026-05-01T08:00:00Z')

    const createdDirty = await transport.createEntry(1, {
      activity_type_id: 10,
      started_at: '2026-05-01T08:30:00Z',
      ended_at: '2026-05-01T09:30:00Z',
      memo: null,
      details: { amount_ml: 150 },
    })
    expect(createdDirty.ended_at).toBe('2026-05-01T08:30:00Z')

    const updatedEarlier = await transport.updateEntry(1, createdDirty.id, {
      started_at: '2026-05-01T07:15:00Z',
      ended_at: null,
    })
    expect(updatedEarlier.ended_at).toBe('2026-05-01T07:15:00Z')

    const updatedWithDirtyEnd = await transport.updateEntry(1, createdDirty.id, {
      started_at: '2026-05-01T10:00:00Z',
      ended_at: '2026-05-01T11:00:00Z',
    })
    expect(updatedWithDirtyEnd.ended_at).toBe('2026-05-01T10:00:00Z')

    const sleep = await transport.createEntry(1, {
      activity_type_id: 11,
      started_at: '2026-05-01T13:00:00Z',
      ended_at: '2026-05-01T14:20:00Z',
      memo: null,
      details: { sleep_type: '낮잠' },
    })
    expect(sleep.ended_at).toBe('2026-05-01T14:20:00Z')
  })

  it('enforces 409 conflict on duplicate active timer and on restoring conflicting timer', async () => {
    const transport = createInMemoryTrackerTransport(makeSeedTracker())

    const timer1 = await transport.startTimer(1, {
      activity_type_id: 11,
      started_at: '2026-05-01T10:00:00Z',
      memo: null,
      details: { sleep_type: '낮잠' },
    })

    await expect(
      transport.startTimer(1, {
        activity_type_id: 11,
        started_at: '2026-05-01T10:05:00Z',
        memo: null,
        details: { sleep_type: '낮잠' },
      }),
    ).rejects.toMatchObject({ name: 'TransportError', status: 409 })

    // Soft-delete timer1, start timer2 for same activity type, then try restoring timer1 -> 409
    await transport.deleteEntry(1, timer1.id)
    await transport.startTimer(1, {
      activity_type_id: 11,
      started_at: '2026-05-01T10:10:00Z',
      memo: null,
      details: { sleep_type: '낮잠' },
    })

    let conflictErr: unknown
    try {
      await transport.restoreEntry(1, timer1.id)
    } catch (err) {
      conflictErr = err
    }
    expect(conflictErr).toBeInstanceOf(TransportError)
    expect((conflictErr as TransportError).status).toBe(409)
  })

  it('supports timer update, stop, and cancel lifecycle', async () => {
    const transport = createInMemoryTrackerTransport(makeSeedTracker())

    const timer = await transport.startTimer(1, {
      activity_type_id: 11,
      started_at: '2026-05-01T10:00:00Z',
      memo: null,
      details: { sleep_type: '낮잠' },
    })
    expect(await transport.listTimers(1)).toHaveLength(1)

    const patched = await transport.updateTimer(1, timer.id, { memo: '코골이' })
    expect(patched.memo).toBe('코골이')

    const stopped = await transport.stopTimer(1, timer.id, {
      ended_at: '2026-05-01T11:00:00Z',
    })
    expect(stopped.ended_at).toBe('2026-05-01T11:00:00Z')
    expect(await transport.listTimers(1)).toHaveLength(0)

    const timer2 = await transport.startTimer(1, {
      activity_type_id: 11,
      started_at: '2026-05-01T12:00:00Z',
      memo: null,
      details: {},
    })
    await transport.cancelTimer(1, timer2.id)
    expect(await transport.listTimers(1)).toHaveLength(0)
    expect((await transport.listEntries(1)).items.some((e) => e.id === timer2.id)).toBe(false)
  })

  it('manages presets, routine rules, and notices including reorder', async () => {
    const initialPresets: EntryFieldPresetItem[] = []
    const initialRules: RoutineRuleItem[] = []
    const initialNotices: TrackerNoticeItem[] = []
    const transport = createInMemoryTrackerTransport({
      ...makeSeedTracker(),
      presets: initialPresets,
      routineRules: initialRules,
      notices: initialNotices,
    })

    const p1 = await transport.createPreset(1, {
      activity_type_id: 10,
      field_key: 'amount_ml',
      value: '120',
    })
    const p2 = await transport.createPreset(1, {
      activity_type_id: 10,
      field_key: 'amount_ml',
      value: '160',
    })
    const reorderedPresets = await transport.reorderPresets(1, {
      activity_type_id: 10,
      field_key: 'amount_ml',
      preset_ids: [p2.id, p1.id],
    })
    expect(reorderedPresets.map((p) => p.id)).toEqual([p2.id, p1.id])
    await transport.deletePreset(1, p1.id)
    expect((await transport.listPresets(1, 10)).map((p) => p.id)).toEqual([p2.id])

    const r1 = await transport.createRoutineRule(1, {
      name: '수유 간격',
      intent: 'recommended',
      rule_type: 'elapsed_interval',
      source_activity_type_ids: [10],
      target_activity_type_ids: [10],
      anchor: 'start',
      min_minutes: 150,
      max_minutes: 210,
      active_window_start: null,
      active_window_end: null,
      daily_start: null,
      daily_end: null,
      message: null,
      is_enabled: true,
    })
    const r2 = await transport.createRoutineRule(1, {
      name: '밤잠 시간',
      intent: 'recommended',
      rule_type: 'daily_window',
      source_activity_type_ids: [],
      target_activity_type_ids: [11],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: null,
      active_window_end: null,
      daily_start: '20:00',
      daily_end: '21:00',
      message: null,
      is_enabled: true,
    })
    const reorderedRules = await transport.reorderRoutineRules(1, [r2.id, r1.id])
    expect(reorderedRules.map((r) => r.id)).toEqual([r2.id, r1.id])
    await transport.updateRoutineRule(1, r1.id, { is_enabled: false })
    expect((await transport.listRoutineRules(1)).find((r) => r.id === r1.id)?.is_enabled).toBe(false)
    await transport.deleteRoutineRule(1, r2.id)
    expect(await transport.listRoutineRules(1)).toHaveLength(1)

    const r3 = await transport.createRoutineRule(1, {
      name: '거품목욕 주기',
      intent: 'recommended',
      rule_type: 'count_interval',
      source_activity_type_ids: [10],
      source_activity_filters: { '10': { bath_type: ['물목욕'] } },
      target_activity_type_ids: [10],
      target_activity_filters: { '10': { bath_type: ['거품목욕'] } },
      target_count: 3,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: '09:00',
      active_window_end: '21:00',
      daily_start: null,
      daily_end: null,
      message: '거품목욕 날이에요',
      is_enabled: true,
    })
    expect(r3.rule_type).toBe('count_interval')
    expect(r3.target_activity_filters).toEqual({ '10': { bath_type: ['거품목욕'] } })
    expect(r3.target_count).toBe(3)
    await transport.updateRoutineRule(1, r3.id, { target_count: 4 })
    expect((await transport.listRoutineRules(1)).find((r) => r.id === r3.id)?.target_count).toBe(4)

    const r4 = await transport.createRoutineRule(1, {
      name: '푸시업 GTG',
      intent: 'recommended',
      rule_type: 'daily_goal',
      source_activity_type_ids: [10],
      source_activity_filters: {},
      target_activity_type_ids: [],
      target_activity_filters: {},
      target_count: 6,
      target_unit: 'sets',
      activated_date: null,
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: null,
      active_window_end: null,
      daily_start: null,
      daily_end: null,
      message: null,
      is_enabled: true,
    })
    expect(r4.target_unit).toBe('sets')
    expect(r4.activated_date).toBeNull()
    await transport.updateRoutineRule(1, r4.id, { activated_date: '2026-12-20' })
    expect((await transport.listRoutineRules(1)).find((r) => r.id === r4.id)?.activated_date).toBe(
      '2026-12-20',
    )

    const n1 = await transport.createNotice(1, { content: '손 씻기', level: 'normal' })
    const n2 = await transport.createNotice(1, { content: '약 복용 주의', level: 'warn' })
    const reorderedNotices = await transport.reorderNotices(1, [n2.id, n1.id])
    expect(reorderedNotices.map((n) => n.id)).toEqual([n2.id, n1.id])
    await transport.updateNotice(1, n1.id, { content: '외출 후 손 씻기' })
    expect((await transport.listNotices(1)).find((n) => n.id === n1.id)?.content).toBe(
      '외출 후 손 씻기',
    )
    await transport.deleteNotice(1, n2.id)
    expect(await transport.listNotices(1)).toHaveLength(1)
  })

  it('supports failure injection and SSE push simulation', async () => {
    const transport = createInMemoryTrackerTransport(makeSeedTracker())

    transport.failNext('listNotices', new TransportError('일시적 서버 오류', 503))
    await expect(transport.listNotices(1)).rejects.toMatchObject({
      status: 503,
      message: '일시적 서버 오류',
    })
    // Next call succeeds after one-shot failure
    expect(await transport.listNotices(1)).toEqual([])

    const tracker1Listener = vi.fn()
    const tracker2Listener = vi.fn()
    const unsub1 = transport.subscribeTrackerEvents(1, tracker1Listener)
    const unsub2 = transport.subscribeTrackerEvents(2, tracker2Listener)

    transport.emitEvent(1, 'notices_updated')
    expect(tracker1Listener).toHaveBeenCalledWith('notices_updated')
    expect(tracker2Listener).not.toHaveBeenCalled()

    unsub1()
    transport.emitEvent(1, 'tracker_updated')
    expect(tracker1Listener).toHaveBeenCalledTimes(1)

    unsub2()
  })

  it('lists routine rule history only for enabled consecutive_days rules within lookback window', async () => {
    const seed = makeSeedTracker()
    const now = new Date()
    const isoDaysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()

    const transport = createInMemoryTrackerTransport({
      ...seed,
      entries: [
        {
          id: 1,
          tracker_id: 1,
          activity_type_id: 10,
          activity_type_code: 'formula',
          activity_type_name: '분유',
          started_at: isoDaysAgo(5),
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
          created_at: isoDaysAgo(5),
          updated_at: isoDaysAgo(5),
        },
        {
          id: 2,
          tracker_id: 1,
          activity_type_id: 10,
          activity_type_code: 'formula',
          activity_type_name: '분유',
          started_at: isoDaysAgo(30),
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
          created_at: isoDaysAgo(30),
          updated_at: isoDaysAgo(30),
        },
        {
          id: 3,
          tracker_id: 1,
          activity_type_id: 11,
          activity_type_code: 'sleep',
          activity_type_name: '수면',
          started_at: isoDaysAgo(2),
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
          created_at: isoDaysAgo(2),
          updated_at: isoDaysAgo(2),
        },
      ],
    })

    expect(await transport.listRoutineRuleHistory(1)).toEqual([])

    const rule = await transport.createRoutineRule(1, {
      name: '연속 사용 제한',
      intent: 'restricted',
      rule_type: 'consecutive_days',
      source_activity_type_ids: [10],
      target_activity_type_ids: [],
      anchor: null,
      min_minutes: null,
      max_minutes: null,
      active_window_start: null,
      active_window_end: null,
      daily_start: null,
      daily_end: null,
      max_consecutive_days: 5,
      rest_days: 2,
      message: '휴약이 필요해요',
      is_enabled: true,
    })

    const history = await transport.listRoutineRuleHistory(1)
    expect(history.map((e) => e.id)).toEqual([1])

    await transport.deleteEntry(1, 1)
    expect(await transport.listRoutineRuleHistory(1)).toEqual([])

    await transport.updateRoutineRule(1, rule.id, { is_enabled: false })
    expect(await transport.listRoutineRuleHistory(1)).toEqual([])
  })

  it('supports workout routines CRUD, reorder, activate/deactivate, and Viewer RBAC', async () => {
    const baseTracker = makeSeedTracker().trackers![0]
    const workoutTracker: TrackerDetail = {
      ...baseTracker,
      id: 1,
      category: 'workout',
      name: '내 운동',
      birth_date: null,
      activity_types: [
        {
          id: 201,
          tracker_id: 1,
          category: 'workout',
          code: 'pushup',
          name: '푸시업',
          source_type: 'custom',
          supports_timer: false,
          is_active: true,
          copy_previous_entry: true,
          standalone: false,
          template_fields: { sets: false, reps: true, memo: true },
          display_order: 1,
          color: 'indigo',
          subtype_colors: null,
          field_schema: [],
        },
      ],
    }
    const transport = createInMemoryTrackerTransport({ trackers: [workoutTracker] })

    expect(await transport.listWorkoutRoutines(1)).toEqual([])
    const r1 = await transport.createWorkoutRoutine(1, {
      name: '홈트 GTG',
      routine_type: 'regular',
      color: 'indigo',
      memo: '매일 누적',
      items: [{ activity_type_id: 201, goal_type: 'reps', goal_value: 100, note: '정자세' }],
    })
    const r2 = await transport.createWorkoutRoutine(1, {
      name: '체력 측정',
      routine_type: 'benchmark',
      color: 'amber',
      items: [{ activity_type_id: 201, metric_unit: '회', note: '1세트 최대' }],
    })

    expect(r1.display_order).toBe(0)
    expect(r2.display_order).toBe(1)

    const reordered = await transport.reorderWorkoutRoutines(1, [r2.id, r1.id])
    expect(reordered.map((r) => r.id)).toEqual([r2.id, r1.id])

    const activated = await transport.activateWorkoutRoutine(1, r1.id, '2026-12-20')
    expect(activated.activated_date).toBe('2026-12-20')

    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 11, 27, 0, 30, 0))
      const defaultActivated = await transport.activateWorkoutRoutine(1, r1.id)
      expect(defaultActivated.activated_date).toBe('2026-12-27')
    } finally {
      vi.useRealTimers()
    }

    const deactivated = await transport.deactivateWorkoutRoutine(1, r1.id)
    expect(deactivated.activated_date).toBeNull()

    await transport.updateWorkoutRoutine(1, r1.id, { name: '홈트 GTG v2' })
    expect((await transport.listWorkoutRoutines(1)).find((r) => r.id === r1.id)?.name).toBe(
      '홈트 GTG v2',
    )

    await transport.deleteWorkoutRoutine(1, r2.id)
    expect((await transport.listWorkoutRoutines(1)).map((r) => r.id)).toEqual([r1.id])

    const viewerTransport = createInMemoryTrackerTransport({
      trackers: [{ ...workoutTracker, my_role: 'Viewer' }],
    })
    await expect(
      viewerTransport.createWorkoutRoutine(1, {
        name: '차단',
        routine_type: 'regular',
        items: [],
      }),
    ).rejects.toMatchObject({ status: 403 })
  })

  it('enforces backend-aligned workout routine goal_per_side and item validation rules', async () => {
    const baseTracker = makeSeedTracker().trackers![0]
    const workoutTracker: TrackerDetail = {
      ...baseTracker,
      id: 1,
      category: 'workout',
      name: '내 운동',
      birth_date: null,
      activity_types: [
        {
          id: 201,
          tracker_id: 1,
          category: 'workout',
          code: 'ankle_stretch',
          name: '발목 스트레칭',
          source_type: 'custom',
          supports_timer: true,
          is_active: true,
          copy_previous_entry: true,
          standalone: false,
          template_fields: {
            sets: false,
            reps: false,
            duration_seconds: true,
            side: true,
            memo: true,
          },
          display_order: 1,
          color: 'teal',
          subtype_colors: null,
          field_schema: [],
        },
        {
          id: 202,
          tracker_id: 1,
          category: 'workout',
          code: 'pushup',
          name: '푸시업',
          source_type: 'custom',
          supports_timer: false,
          is_active: true,
          copy_previous_entry: true,
          standalone: false,
          template_fields: { sets: false, reps: true, memo: true },
          display_order: 2,
          color: 'indigo',
          subtype_colors: null,
          field_schema: [],
        },
      ],
    }
    const transport = createInMemoryTrackerTransport({ trackers: [workoutTracker] })
    const [muscleGroup] = await transport.listMuscleGroups(1)

    const valid = await transport.createWorkoutRoutine(1, {
      name: '좌우 스트레칭',
      routine_type: 'regular',
      items: [
        {
          activity_type_id: 201,
          goal_type: 'seconds',
          goal_value: 30,
          goal_per_side: true,
        },
      ],
    })
    expect(valid.items[0].goal_per_side).toBe(true)

    await expect(
      transport.updateWorkoutRoutine(1, valid.id, { routine_type: 'benchmark' }),
    ).rejects.toMatchObject({ status: 422 })

    const rejectedPayloads = [
      {
        name: 'none 좌우',
        routine_type: 'regular' as const,
        items: [{ activity_type_id: 201, goal_type: 'none' as const, goal_per_side: true }],
      },
      {
        name: '비방향 좌우',
        routine_type: 'regular' as const,
        items: [
          { activity_type_id: 202, goal_type: 'reps' as const, goal_value: 20, goal_per_side: true },
        ],
      },
      {
        name: '부위 좌우',
        routine_type: 'regular' as const,
        items: [
          {
            muscle_group_id: muscleGroup.id,
            goal_type: 'sets' as const,
            goal_value: 5,
            goal_per_side: true,
          },
        ],
      },
      {
        name: '측정 좌우',
        routine_type: 'benchmark' as const,
        items: [{ activity_type_id: 201, metric_unit: '초' as const, goal_per_side: true }],
      },
      {
        name: '일반 metric_unit',
        routine_type: 'regular' as const,
        items: [
          { activity_type_id: 202, goal_type: 'reps' as const, goal_value: 10, metric_unit: '회' as const },
        ],
      },
      {
        name: 'none goal_value',
        routine_type: 'regular' as const,
        items: [{ activity_type_id: 202, goal_type: 'none' as const, goal_value: 10 }],
      },
      {
        name: 'goal_value 누락',
        routine_type: 'regular' as const,
        items: [{ activity_type_id: 202, goal_type: 'reps' as const }],
      },
      {
        name: 'goal_value 0',
        routine_type: 'regular' as const,
        items: [{ activity_type_id: 202, goal_type: 'reps' as const, goal_value: 0 }],
      },
      {
        name: 'goal_value 상한 초과',
        routine_type: 'regular' as const,
        items: [{ activity_type_id: 202, goal_type: 'reps' as const, goal_value: 100001 }],
      },
      {
        name: '측정 단위 누락',
        routine_type: 'benchmark' as const,
        items: [{ activity_type_id: 202 }],
      },
      {
        name: '측정 단위 오류',
        routine_type: 'benchmark' as const,
        items: [{ activity_type_id: 202, metric_unit: 'lb' as unknown as '회' }],
      },
      {
        name: '측정 목표 필드',
        routine_type: 'benchmark' as const,
        items: [
          {
            activity_type_id: 202,
            goal_type: 'reps' as const,
            goal_value: 10,
            metric_unit: '회' as const,
          },
        ],
      },
    ]

    for (const payload of rejectedPayloads) {
      await expect(transport.createWorkoutRoutine(1, payload)).rejects.toMatchObject({ status: 422 })
    }
  })
})
