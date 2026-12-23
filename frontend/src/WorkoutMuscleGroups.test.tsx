import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createToastController } from './controllers/toastController'
import { createTrackerLiveStore } from './stores/trackerLiveStore'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type { MemberProfile, TrackerDetail } from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'jun@family.org',
  display_name: '장준',
  is_system_admin: false,
}

function makeWorkoutTracker(): TrackerDetail {
  return {
    id: 1,
    category: 'workout',
    name: '내 운동',
    birth_date: null,
    my_role: 'Owner',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    activity_types: [
      {
        id: 101,
        tracker_id: 1,
        category: 'workout',
        code: 'bench_press',
        name: '벤치프레스',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        copy_previous_entry: true,
        standalone: false,
        template_fields: { sets: true, reps: false, memo: true },
        display_order: 1,
        color: 'rose',
        subtype_colors: null,
        muscle_group_id: null,
        field_schema: [],
      },
    ],
  }
}

describe('Workout muscle groups store & transport', () => {
  it('seeds default muscle groups for workout trackers, supports CRUD/reorder, and clears ActivityType.muscle_group_id on delete', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [makeWorkoutTracker()],
    })
    const store = createTrackerLiveStore(transport, createToastController())
    await store.selectTracker(1)

    const initialGroups = store.getSnapshot().muscleGroups
    expect(initialGroups.map((g) => g.name)).toEqual([
      '가슴',
      '등',
      '하체',
      '어깨',
      '팔',
      '코어',
      '유산소',
    ])

    const chest = initialGroups[0]
    const updateAtErr = await store.updateActivityType(101, { muscle_group_id: chest.id })
    expect(updateAtErr).toBeNull()
    expect(store.getSnapshot().allActivityTypes[0].muscle_group_id).toBe(chest.id)

    const createErr = await store.createMuscleGroup({ name: '전완근', color: 'cyan' })
    expect(createErr).toBeNull()
    const created = store.getSnapshot().muscleGroups.find((g) => g.name === '전완근')
    expect(created).toBeDefined()

    const patchErr = await store.updateMuscleGroup(created!.id, {
      name: '종아리',
      color: 'indigo',
    })
    expect(patchErr).toBeNull()
    expect(store.getSnapshot().muscleGroups.find((g) => g.id === created!.id)?.name).toBe('종아리')

    const reordered = [...store.getSnapshot().muscleGroups].reverse()
    const reorderErr = await store.reorderMuscleGroups(reordered)
    expect(reorderErr).toBeNull()
    expect(store.getSnapshot().muscleGroups.map((g) => g.id)).toEqual(reordered.map((g) => g.id))

    const delErr = await store.deleteMuscleGroup(chest.id)
    expect(delErr).toBeNull()
    expect(store.getSnapshot().muscleGroups.some((g) => g.id === chest.id)).toBe(false)
    expect(store.getSnapshot().allActivityTypes[0].muscle_group_id).toBeNull()
  })
})

function makeBabycareTracker(): TrackerDetail {
  return {
    id: 2,
    category: 'babycare',
    name: '장현 육아',
    birth_date: '2026-06-15',
    my_role: 'Owner',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    activity_types: [
      {
        id: 201,
        tracker_id: null,
        category: 'babycare',
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        is_active: true,
        display_order: 1,
        field_schema: null,
      },
    ],
  }
}

describe('Workout muscle groups settings UI (TrackerShell integration)', () => {
  beforeEach(() => {
    window.localStorage.clear()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('[]', { status: 200 })),
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.localStorage.clear()
  })

  it('manages muscle groups and assigns single muscle group to workout activities in TrackerShell', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeWorkoutTracker()],
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    await screen.findByText('내 운동')
    await user.click(
      within(screen.getByTestId('desktop-sidebar')).getByRole('button', { name: '트래커 설정' }),
    )
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))

    const mgSection = await screen.findByRole('region', { name: '운동 부위 관리' })
    expect(within(mgSection).getByText('가슴')).toBeInTheDocument()
    expect(within(mgSection).getByText('유산소')).toBeInTheDocument()

    // Add muscle group
    await user.click(within(mgSection).getByRole('button', { name: '+ 부위 추가' }))
    await user.type(within(mgSection).getByLabelText('부위 이름'), '전완근')
    await user.click(within(mgSection).getByRole('button', { name: '부위 저장' }))
    expect(await within(mgSection).findByText('전완근')).toBeInTheDocument()

    // Edit newly added muscle group
    const addedItem = within(mgSection).getByText('전완근').closest('li')!
    await user.click(within(addedItem).getByRole('button', { name: '수정' }))
    const editInput = within(mgSection).getByLabelText('부위 이름')
    await user.clear(editInput)
    await user.type(editInput, '종아리')
    await user.click(within(mgSection).getByRole('button', { name: '저장' }))
    expect(await within(mgSection).findByText('종아리')).toBeInTheDocument()

    // Reorder: move first group ('가슴') down via keyboard ArrowDown on SortableList handle
    const dragHandle = within(mgSection).getByRole('button', {
      name: /가슴 순서 변경/,
    })
    dragHandle.focus()
    await user.keyboard('{ArrowDown}')
    await waitFor(async () => {
      const list = await transport.listMuscleGroups(1)
      expect(list[0].name).toBe('등')
      expect(list[1].name).toBe('가슴')
    })

    // Assign muscle group when creating a new workout activity
    const actSection = screen.getByRole('region', { name: '활동 유형 관리' })
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    const createNameInput = within(actSection).getByLabelText('활동 유형 이름')
    await user.type(createNameInput, '인클라인 프레스')
    const createForm = createNameInput.closest('form')!
    const createSelect = within(createForm).getByLabelText('운동 부위')
    const chestOption = within(createSelect).getByRole('option', { name: '가슴' }) as HTMLOptionElement
    await user.selectOptions(createSelect, chestOption.value)
    await user.click(within(actSection).getByRole('button', { name: '활동 추가' }))

    await waitFor(async () => {
      const activities = await transport.listActivityTypes(1)
      const created = activities.find((a) => a.name === '인클라인 프레스')
      expect(created?.muscle_group_id).toBe(Number(chestOption.value))
    })

    // Delete '가슴' muscle group -> linked activity resets to 미지정 (null)
    const chestItem = within(mgSection).getByText('가슴').closest('li')!
    await user.click(within(chestItem).getByRole('button', { name: '삭제' }))
    await waitFor(() => {
      expect(within(mgSection).queryByText('가슴')).not.toBeInTheDocument()
    })
    await waitFor(async () => {
      const activities = await transport.listActivityTypes(1)
      const created = activities.find((a) => a.name === '인클라인 프레스')
      expect(created?.muscle_group_id).toBeNull()
    })
  })

  it('does not render muscle group management or dropdown for non-workout trackers', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeBabycareTracker()],
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    await screen.findByText('장현 육아')
    await user.click(
      within(screen.getByTestId('desktop-sidebar')).getByRole('button', { name: '트래커 설정' }),
    )
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))

    expect(screen.queryByRole('region', { name: '운동 부위 관리' })).not.toBeInTheDocument()
    const actSection = screen.getByRole('region', { name: '활동 유형 관리' })
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    expect(within(actSection).queryByLabelText('운동 부위')).not.toBeInTheDocument()
  })
})
