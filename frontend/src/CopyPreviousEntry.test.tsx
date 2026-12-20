import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type { ActivityTypeItem, EntryItem, MemberProfile, TrackerDetail } from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'member@family.org',
  display_name: '가족',
  is_system_admin: false,
}

function makeBabycareTypes(): ActivityTypeItem[] {
  return [
    {
      id: 1,
      tracker_id: null,
      category: 'babycare',
      code: 'sleep',
      name: '수면',
      source_type: 'built-in',
      supports_timer: true,
      is_active: true,
      copy_previous_entry: false,
      display_order: 1,
      color: 'indigo',
      subtype_colors: {},
      field_schema: null,
    },
    {
      id: 2,
      tracker_id: null,
      category: 'babycare',
      code: 'breastfeeding',
      name: '모유수유',
      source_type: 'built-in',
      supports_timer: true,
      is_active: true,
      copy_previous_entry: true,
      display_order: 2,
      color: 'orange',
      subtype_colors: {},
      field_schema: null,
    },
    {
      id: 6,
      tracker_id: null,
      category: 'babycare',
      code: 'medication',
      name: '투약',
      source_type: 'built-in',
      supports_timer: false,
      is_active: true,
      copy_previous_entry: true,
      display_order: 3,
      color: 'rose',
      subtype_colors: {},
      field_schema: null,
    },
  ]
}

function makeEntry(overrides: Partial<EntryItem>): EntryItem {
  return {
    id: 1,
    tracker_id: 100,
    activity_type_id: 6,
    activity_type_code: 'medication',
    activity_type_name: '투약',
    started_at: '2026-12-10T08:00:00Z',
    ended_at: '2026-12-10T08:00:00Z',
    memo: null,
    details: {},
    created_by: 1,
    created_by_name: '가족',
    updated_by: 1,
    updated_by_name: '가족',
    deleted_at: null,
    deleted_by: null,
    deleted_by_name: null,
    created_at: '2026-12-10T08:00:00Z',
    updated_at: '2026-12-10T08:00:00Z',
    ...overrides,
  }
}

describe('Copy previous entry on add', () => {
  it('copies details and memo on direct entry create and direct timer start when copy_previous_entry is true, and preserves default behavior when false', async () => {
    const user = userEvent.setup()
    const trackers: TrackerDetail[] = [
      {
        id: 100,
        category: 'babycare',
        name: '장현 육아',
        birth_date: '2026-06-15',
        my_role: 'Owner',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
        activity_types: makeBabycareTypes(),
      },
    ]
    const entries: EntryItem[] = [
      makeEntry({
        id: 10,
        activity_type_id: 6,
        activity_type_code: 'medication',
        activity_type_name: '투약',
        started_at: '2026-12-18T08:00:00Z',
        ended_at: '2026-12-18T08:00:00Z',
        details: { medicine_name: '토피솔', dosage: '얇게 도포' },
        memo: '아침 도포',
      }),
      makeEntry({
        id: 11,
        activity_type_id: 2,
        activity_type_code: 'breastfeeding',
        activity_type_name: '모유수유',
        started_at: '2026-12-18T09:00:00Z',
        ended_at: '2026-12-18T09:20:00Z',
        details: { side: '좌' },
        memo: '잘 먹음',
      }),
      makeEntry({
        id: 12,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-12-18T10:00:00Z',
        ended_at: '2026-12-18T11:00:00Z',
        details: { sleep_type: '낮잠' },
        memo: '복사되면 안 되는 메모',
      }),
    ]

    const transport = createInMemoryTrackerTransport({ trackers, entries })
    const createEntrySpy = vi.spyOn(transport, 'createEntry')
    const startTimerSpy = vi.spyOn(transport, 'startTimer')

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={vi.fn()}
      />,
    )

    const quickBar = await screen.findByTestId('quick-action-bar')

    // 1. Direct non-timer entry with copy_previous_entry=true
    await user.click(within(quickBar).getByRole('button', { name: '투약' }))
    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(1)
    })
    const createdMedPayload = createEntrySpy.mock.calls[0][1]
    expect(createdMedPayload.details).toEqual({ medicine_name: '토피솔', dosage: '얇게 도포' })
    expect(createdMedPayload.memo).toBe('아침 도포')
    expect(new Date(createdMedPayload.started_at).getTime()).toBeGreaterThan(
      new Date('2026-12-19T00:00:00Z').getTime(),
    )

    // 2. Direct timer start with copy_previous_entry=true (overrides opposite-side breastfeeding recommendation)
    await user.click(within(quickBar).getByRole('button', { name: '모유수유' }))
    await waitFor(() => {
      expect(startTimerSpy).toHaveBeenCalledTimes(1)
    })
    const startedBfPayload = startTimerSpy.mock.calls[0][1]
    expect(startedBfPayload.details).toEqual({ side: '좌' })
    expect(startedBfPayload.memo).toBe('잘 먹음')

    // 3. Direct timer start with copy_previous_entry=false preserves default (no memo copied)
    await user.click(within(quickBar).getByRole('button', { name: '수면' }))
    await waitFor(() => {
      expect(startTimerSpy).toHaveBeenCalledTimes(2)
    })
    const startedSleepPayload = startTimerSpy.mock.calls[1][1]
    expect(startedSleepPayload.memo).toBeNull()
  })

  it('prefills QuickEntryModal details and memo from latest entry when copy_previous_entry is true and leaves empty when false', async () => {
    const user = userEvent.setup()
    const workoutTypes: ActivityTypeItem[] = [
      {
        id: 10,
        tracker_id: 200,
        category: 'workout',
        code: 'squat_custom',
        name: '근력 운동',
        source_type: 'custom',
        supports_timer: true,
        is_active: true,
        standalone: true,
        copy_previous_entry: true,
        display_order: 1,
        color: 'orange',
        subtype_colors: {},
        template_fields: { sets: true, reps: false, memo: true },
        field_schema: [
          { key: 'exercise_name', label: '종목명', type: 'text', required: false },
        ],
      },
      {
        id: 11,
        tracker_id: 200,
        category: 'workout',
        code: 'running_custom',
        name: '유산소',
        source_type: 'custom',
        supports_timer: true,
        is_active: true,
        standalone: true,
        copy_previous_entry: false,
        display_order: 2,
        color: 'emerald',
        subtype_colors: {},
        field_schema: [
          { key: 'cardio_type', label: '유산소 종목', type: 'text', required: false },
        ],
      },
    ]
    const trackers: TrackerDetail[] = [
      {
        id: 200,
        category: 'workout',
        name: '내 운동',
        birth_date: null,
        my_role: 'Owner',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
        activity_types: workoutTypes,
      },
    ]
    const entries: EntryItem[] = [
      makeEntry({
        id: 20,
        tracker_id: 200,
        activity_type_id: 10,
        activity_type_code: 'squat_custom',
        activity_type_name: '근력 운동',
        started_at: '2026-12-18T08:00:00Z',
        ended_at: '2026-12-18T09:00:00Z',
        details: {
          exercise_name: '스쿼트',
          sets: [
            { weight_kg: 80, reps: 8 },
            { weight_kg: 80, reps: 8 },
          ],
          removed_field: 'should_be_ignored',
        },
        memo: '무릎 보호대 착용',
      }),
      makeEntry({
        id: 21,
        tracker_id: 200,
        activity_type_id: 11,
        activity_type_code: 'running_custom',
        activity_type_name: '유산소',
        started_at: '2026-12-18T09:30:00Z',
        ended_at: '2026-12-18T10:00:00Z',
        details: { cardio_type: '러닝' },
        memo: '복사되면 안 됨',
      }),
    ]

    const transport = createInMemoryTrackerTransport({ trackers, entries })
    const createEntrySpy = vi.spyOn(transport, 'createEntry')

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={vi.fn()}
      />,
    )

    const quickBar = await screen.findByTestId('workout-today-top-bar')

    // 1. Open QuickEntryModal for strength (copy_previous_entry=true)
    await user.click(within(quickBar).getByRole('button', { name: '근력 운동' }))
    const dialog = await screen.findByRole('dialog', { name: '근력 운동 기록' })
    expect(within(dialog).getByDisplayValue('스쿼트')).toBeInTheDocument()
    expect(within(dialog).getByDisplayValue('무릎 보호대 착용')).toBeInTheDocument()
    expect(within(dialog).getAllByDisplayValue('80')).toHaveLength(2)

    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(1)
    })
    expect(createEntrySpy.mock.calls[0][1].details).toEqual({
      exercise_name: '스쿼트',
      sets: [
        { weight_kg: 80, reps: 8 },
        { weight_kg: 80, reps: 8 },
      ],
    })
    expect(createEntrySpy.mock.calls[0][1].memo).toBe('무릎 보호대 착용')

    // 2. Open QuickEntryModal for cardio (copy_previous_entry=false) -> empty memo
    await user.click(within(quickBar).getByRole('button', { name: '유산소' }))
    const cardioDialog = await screen.findByRole('dialog', { name: '유산소 기록' })
    expect(within(cardioDialog).queryByDisplayValue('복사되면 안 됨')).not.toBeInTheDocument()
  })

  it('safely filters out removed or type-changed fields when copying previous entry after schema change', async () => {
    const user = userEvent.setup()
    const customTypes: ActivityTypeItem[] = [
      {
        id: 50,
        tracker_id: 100,
        category: 'babycare',
        code: 'custom_50',
        name: '연고 도포',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        standalone: true,
        copy_previous_entry: true,
        display_order: 1,
        color: 'rose',
        subtype_colors: {},
        field_schema: [
          // dose changed from text ("소량") to number -> incompatible!
          { key: 'dose', label: '용량', type: 'number', required: false },
          // site kept as select with updated options -> "팔꿈치" removed, "무릎" kept
          { key: 'site', label: '부위', type: 'select', required: false, options: ['무릎', '손목'] },
          // valid text field kept
          { key: 'ointment', label: '연고명', type: 'text', required: false },
        ],
      },
    ]
    const trackers: TrackerDetail[] = [
      {
        id: 100,
        category: 'babycare',
        name: '장현 육아',
        birth_date: '2026-06-15',
        my_role: 'Owner',
        created_at: '2026-12-01T00:00:00Z',
        updated_at: '2026-12-01T00:00:00Z',
        activity_types: customTypes,
      },
    ]
    const entries: EntryItem[] = [
      makeEntry({
        id: 500,
        activity_type_id: 50,
        activity_type_code: 'custom_50',
        activity_type_name: '연고 도포',
        details: {
          removed_field: '지워진 값',
          dose: '소량',
          site: '팔꿈치',
          ointment: '토피솔',
        },
        memo: '취침 전',
      }),
    ]

    const transport = createInMemoryTrackerTransport({ trackers, entries })
    const createEntrySpy = vi.spyOn(transport, 'createEntry')

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={vi.fn()}
      />,
    )

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: '연고 도포' }))

    await waitFor(() => {
      expect(createEntrySpy).toHaveBeenCalledTimes(1)
    })
    expect(createEntrySpy.mock.calls[0][1].details).toEqual({ ointment: '토피솔' })
    expect(createEntrySpy.mock.calls[0][1].memo).toBe('취침 전')
  })
})
