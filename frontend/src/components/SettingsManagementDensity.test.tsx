import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createToastController } from '../controllers/toastController'
import { createTrackerLiveStore } from '../stores/trackerLiveStore'
import { createInMemoryTrackerTransport } from '../transport/inMemoryTrackerTransport'
import type { ActivityTypeItem, TrackerDetail } from '../types/tracker'
import { TrackerElapsedSummarySettingsSection } from './TrackerElapsedSummarySettingsSection'
import { TrackerMuscleGroupsSection } from './TrackerMuscleGroupsSection'
import { TrackerNoticesManager } from './TrackerNoticesManager'
import { TrackerRoutineRulesSection } from './TrackerRoutineRulesSection'
import { TrackerWorkoutRoutinesSection } from './TrackerWorkoutRoutinesSection'

const BABYCARE_ACTIVITIES: ActivityTypeItem[] = [
  {
    id: 1,
    tracker_id: null,
    category: 'babycare',
    code: 'formula',
    name: '분유',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 1,
    field_schema: null,
  },
]

const BABYCARE_TRACKER: TrackerDetail = {
  id: 10,
  category: 'babycare',
  name: '장현 육아',
  birth_date: '2026-06-15',
  my_role: 'Owner',
  created_at: '2026-06-15T00:00:00Z',
  updated_at: '2026-06-15T00:00:00Z',
  activity_types: BABYCARE_ACTIVITIES,
}

const WORKOUT_TRACKER: TrackerDetail = {
  id: 20,
  category: 'workout',
  name: '운동',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-06-15T00:00:00Z',
  updated_at: '2026-06-15T00:00:00Z',
  activity_types: [],
}

describe('Settings and management sections density cleanup', () => {
  it('renders borderless empty states, borderless cards, rounded-md badges, and Ghost row buttons in TrackerRoutineRulesSection', async () => {
    const emptyStore = createTrackerLiveStore(
      createInMemoryTrackerTransport({ trackers: [BABYCARE_TRACKER] }),
      createToastController(),
    )
    await emptyStore.selectTracker(10)
    const { unmount } = render(
      <TrackerRoutineRulesSection store={emptyStore} activityTypes={BABYCARE_ACTIVITIES} onError={vi.fn()} />,
    )
    const emptyState = screen.getByText('아직 등록된 일과 규칙이 없습니다.').parentElement!
    expect(emptyState).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(emptyState).not.toHaveClass('border', 'border-dashed')
    unmount()

    const store = createTrackerLiveStore(
      createInMemoryTrackerTransport({
        trackers: [BABYCARE_TRACKER],
        routineRules: [
          {
            id: 1,
            tracker_id: 10,
            name: '분유 3시간',
            intent: 'recommended',
            rule_type: 'elapsed_interval',
            source_activity_type_ids: [1],
            target_activity_type_ids: [],
            anchor: 'start',
            min_minutes: 180,
            max_minutes: null,
            active_window_start: null,
            active_window_end: null,
            daily_start: null,
            daily_end: null,
            message: null,
            is_enabled: true,
            display_order: 0,
            created_by: 1,
            updated_by: 1,
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-01T00:00:00Z',
          },
        ],
      }),
      createToastController(),
    )
    await store.selectTracker(10)
    render(<TrackerRoutineRulesSection store={store} activityTypes={BABYCARE_ACTIVITIES} onError={vi.fn()} />)

    const row = screen.getByTestId('routine-rule-row-1')
    expect(row).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(row).not.toHaveClass('border')

    const badge = within(row).getByText('권장')
    expect(badge).toHaveClass('rounded-md')
    expect(badge).not.toHaveClass('rounded-full', 'border')

    const editBtn = within(row).getByRole('button', { name: '분유 3시간 편집' })
    const deleteBtn = within(row).getByRole('button', { name: '분유 3시간 삭제' })
    for (const btn of [editBtn, deleteBtn]) {
      expect(btn).toHaveClass('rounded-lg', 'ft-touch-target')
      expect(btn).not.toHaveClass('border')
    }
  })

  it('renders borderless empty state, borderless rows, rounded-md badges, and Ghost buttons in TrackerWorkoutRoutinesSection', async () => {
    const emptyStore = createTrackerLiveStore(
      createInMemoryTrackerTransport({ trackers: [WORKOUT_TRACKER] }),
      createToastController(),
    )
    await emptyStore.selectTracker(20)
    const { unmount } = render(
      <TrackerWorkoutRoutinesSection store={emptyStore} activityTypes={[]} canEdit onError={vi.fn()} />,
    )
    const emptyState = screen.getByText('아직 등록된 운동 루틴이 없습니다.').parentElement!
    expect(emptyState).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(emptyState).not.toHaveClass('border', 'border-dashed')
    unmount()

    const store = createTrackerLiveStore(
      createInMemoryTrackerTransport({
        trackers: [WORKOUT_TRACKER],
        workoutRoutines: [
          {
            id: 5,
            tracker_id: 20,
            name: '상체 루틴',
            routine_type: 'regular',
            color: 'indigo',
            memo: null,
            display_order: 0,
            activated_date: null,
            items: [],
            created_by: 1,
            updated_by: 1,
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-01T00:00:00Z',
          },
        ],
      }),
      createToastController(),
    )
    await store.selectTracker(20)
    render(<TrackerWorkoutRoutinesSection store={store} activityTypes={[]} canEdit onError={vi.fn()} />)

    const row = screen.getByTestId('workout-routine-row-5')
    expect(row).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(row).not.toHaveClass('border')

    const badge = within(row).getByText('일반 운동')
    expect(badge).toHaveClass('rounded-md')
    expect(badge).not.toHaveClass('rounded-full', 'border')

    for (const btn of [
      within(row).getByRole('button', { name: '상체 루틴 수정' }),
      within(row).getByRole('button', { name: '상체 루틴 삭제' }),
    ]) {
      expect(btn).toHaveClass('rounded-lg', 'ft-touch-target')
      expect(btn).not.toHaveClass('border')
    }
  })

  it('removes border-dashed from TrackerMuscleGroupsSection, TrackerElapsedSummarySettingsSection, and TrackerNoticesManager', async () => {
    const workoutStore = createTrackerLiveStore(
      createInMemoryTrackerTransport({ trackers: [WORKOUT_TRACKER], muscleGroups: [] }),
      createToastController(),
    )
    await workoutStore.selectTracker(20)
    const { unmount: unmountMg } = render(
      <TrackerMuscleGroupsSection store={workoutStore} canEdit onError={vi.fn()} />,
    )
    const mgEmpty = screen.getByText('등록된 운동 부위가 없습니다.')
    expect(mgEmpty).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(mgEmpty).not.toHaveClass('border', 'border-dashed')
    unmountMg()

    const babyStore = createTrackerLiveStore(
      createInMemoryTrackerTransport({ trackers: [BABYCARE_TRACKER] }),
      createToastController(),
    )
    await babyStore.selectTracker(10)
    const { unmount: unmountSummary } = render(
      <TrackerElapsedSummarySettingsSection store={babyStore} tracker={BABYCARE_TRACKER} />,
    )
    const editSummaryBtn = screen.getByRole('button', { name: '항목 편집' })
    expect(editSummaryBtn).toHaveClass('rounded-lg', 'ft-touch-target')
    expect(editSummaryBtn).not.toHaveClass('border')
    const summaryBox = editSummaryBtn.closest('div.rounded-xl')!
    expect(summaryBox).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(summaryBox).not.toHaveClass('border')
    const summaryChip = screen.getByText('마지막 식사')
    expect(summaryChip).toHaveClass('rounded-md')
    expect(summaryChip).not.toHaveClass('rounded-full', 'border')
    unmountSummary()

    render(<TrackerNoticesManager store={babyStore} />)
    const noticeEmpty = screen.getByText(/등록된 공지가 없습니다/)
    expect(noticeEmpty).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(noticeEmpty).not.toHaveClass('border', 'border-dashed')
  })
})
