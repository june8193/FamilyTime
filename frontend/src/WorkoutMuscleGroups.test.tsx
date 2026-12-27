import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
    // Default collapsed state: borderless summary bar with count, names, and 부위 편집 toggle
    const toggleBtn = within(mgSection).getByRole('button', { name: '부위 편집' })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')
    expect(toggleBtn).not.toHaveAttribute('aria-controls')
    expect(toggleBtn.parentElement).toHaveClass('bg-[var(--ft-bg-subtle)]')
    expect(toggleBtn.parentElement).not.toHaveClass('border')
    expect(within(mgSection).getByText('7개')).toBeInTheDocument()
    expect(within(mgSection).getByText(/가슴 · 등 · 하체 · 어깨 · 팔 · 코어 · 유산소/)).toBeInTheDocument()
    expect(within(mgSection).queryByRole('list', { name: '운동 부위 목록' })).not.toBeInTheDocument()
    expect(within(mgSection).queryByRole('button', { name: '+ 부위 추가' })).not.toBeInTheDocument()

    // Expand to manage muscle groups
    await user.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
    expect(toggleBtn).toHaveAttribute('aria-controls')
    const mgList = within(mgSection).getByRole('list', { name: '운동 부위 목록' })
    expect(within(mgList).getByText('가슴')).toBeInTheDocument()
    expect(within(mgList).getByText('유산소')).toBeInTheDocument()

    // Add muscle group
    await user.click(within(mgSection).getByRole('button', { name: '+ 부위 추가' }))
    await user.type(within(mgSection).getByLabelText('부위 이름'), '전완근')
    await user.click(within(mgSection).getByRole('button', { name: '부위 저장' }))
    expect(await within(mgList).findByText('전완근')).toBeInTheDocument()

    // Edit newly added muscle group
    const addedItem = within(mgList).getByText('전완근').closest('li')!
    await user.click(within(addedItem).getByRole('button', { name: '수정' }))
    const editInput = within(mgSection).getByLabelText('부위 이름')
    await user.clear(editInput)
    await user.type(editInput, '종아리')
    await user.click(within(mgSection).getByRole('button', { name: '저장' }))
    expect(await within(mgList).findByText('종아리')).toBeInTheDocument()

    // Reorder: move first group ('가슴') down via keyboard ArrowDown on SortableList handle
    const dragHandle = within(mgList).getByRole('button', {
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
    const chestItem = within(mgList).getByText('가슴').closest('li')!
    await user.click(within(chestItem).getByRole('button', { name: '삭제' }))
    await waitFor(() => {
      expect(within(mgList).queryByText('가슴')).not.toBeInTheDocument()
    })
    await waitFor(async () => {
      const activities = await transport.listActivityTypes(1)
      const created = activities.find((a) => a.name === '인클라인 프레스')
      expect(created?.muscle_group_id).toBeNull()
    })
  })

  it('keeps empty state and + 부위 추가 visible and hides filter chip bar when 0 muscle groups exist', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeWorkoutTracker()],
    })
    const existing = await transport.listMuscleGroups(1)
    for (const group of existing) {
      await transport.deleteMuscleGroup(1, group.id)
    }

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
    expect(within(mgSection).getByText('등록된 운동 부위가 없습니다.')).toBeInTheDocument()
    expect(within(mgSection).getByRole('button', { name: '+ 부위 추가' })).toBeInTheDocument()
    expect(within(mgSection).queryByRole('button', { name: '부위 편집' })).not.toBeInTheDocument()

    const actSection = screen.getByRole('region', { name: '활동 유형 관리' })
    expect(within(actSection).queryByRole('group', { name: '운동 부위 필터' })).not.toBeInTheDocument()
    expect(within(actSection).getByRole('searchbox', { name: '활동 이름 검색' })).toBeInTheDocument()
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
    expect(within(actSection).queryByRole('group', { name: '운동 부위 필터' })).not.toBeInTheDocument()
    expect(within(actSection).queryByRole('searchbox', { name: '활동 이름 검색' })).not.toBeInTheDocument()
  })

  it('filters workout activities by muscle group chips and case-insensitive name search including hidden items, resets empty state, and falls back to all on group delete', async () => {
    const user = userEvent.setup()
    const baseTracker = makeWorkoutTracker()
    const transport = createInMemoryTrackerTransport({
      trackers: [baseTracker],
    })
    const groups = await transport.listMuscleGroups(1)
    const chest = groups.find((g) => g.name === '가슴')!
    const back = groups.find((g) => g.name === '등')!

    // Assign 벤치프레스 to 가슴 and add more activities (including inactive & English name)
    await transport.updateActivityType(1, 101, { muscle_group_id: chest.id })
    await transport.createActivityType(1, {
      name: 'Incline DB Press',
      supports_timer: false,
      muscle_group_id: chest.id,
      color: null,
      field_schema: [],
    })
    const hiddenChest = await transport.createActivityType(1, {
      name: '케이블 크로스오버',
      supports_timer: false,
      muscle_group_id: chest.id,
      color: null,
      field_schema: [],
    })
    await transport.updateActivityType(1, hiddenChest.id, { is_active: false })
    await transport.createActivityType(1, {
      name: '풀업',
      supports_timer: false,
      muscle_group_id: back.id,
      color: null,
      field_schema: [],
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

    const actSection = await screen.findByRole('region', { name: '활동 유형 관리' })
    const filterBar = within(actSection).getByRole('group', { name: '운동 부위 필터' })

    // All 4 items assigned -> 미지정 chip must be hidden
    expect(within(filterBar).getByRole('button', { name: /전체\s*4/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(filterBar).queryByRole('button', { name: /미지정/ })).not.toBeInTheDocument()

    // Muscle group chips preserve order and include color dot + count
    const chipButtons = within(filterBar).getAllByRole('button')
    expect(chipButtons.map((b) => b.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      '전체 4',
      '가슴 3',
      '등 1',
      '하체 0',
      '어깨 0',
      '팔 0',
      '코어 0',
      '유산소 0',
    ])
    const chestChip = within(filterBar).getByRole('button', { name: /가슴\s*3/ })
    expect(chestChip.querySelector('[data-activity-color]')).not.toBeNull()

    // Filter by 가슴 -> includes hidden 케이블 크로스오버, hides 풀업
    await user.click(chestChip)
    expect(chestChip).toHaveAttribute('aria-pressed', 'true')
    expect(within(actSection).getByText('벤치프레스')).toBeInTheDocument()
    expect(within(actSection).getByText('Incline DB Press')).toBeInTheDocument()
    expect(within(actSection).getByText('케이블 크로스오버')).toBeInTheDocument()
    expect(within(actSection).queryByText('풀업')).not.toBeInTheDocument()

    // Case-insensitive search combined with AND condition
    const searchInput = within(actSection).getByRole('searchbox', { name: '활동 이름 검색' })
    await user.type(searchInput, 'incline')
    expect(within(actSection).getByText('Incline DB Press')).toBeInTheDocument()
    expect(within(actSection).queryByText('벤치프레스')).not.toBeInTheDocument()
    expect(within(actSection).queryByText('케이블 크로스오버')).not.toBeInTheDocument()

    // Search hidden activity name while filtered
    await user.clear(searchInput)
    await user.type(searchInput, '크로스오버')
    expect(within(actSection).getByText('케이블 크로스오버')).toBeInTheDocument()
    expect(within(actSection).queryByText('Incline DB Press')).not.toBeInTheDocument()

    // 0-match empty state + 필터 초기화 button
    await user.clear(searchInput)
    await user.type(searchInput, '존재하지않는운동')
    expect(within(actSection).getByText('조건에 맞는 활동 유형이 없습니다.')).toBeInTheDocument()
    await user.click(within(actSection).getByRole('button', { name: '필터 초기화' }))
    expect(searchInput).toHaveValue('')
    expect(within(filterBar).getByRole('button', { name: /전체\s*4/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(actSection).getByText('풀업')).toBeInTheDocument()

    // Korean IME composition keeps search input focused and stable
    searchInput.focus()
    fireEvent.compositionStart(searchInput)
    fireEvent.change(searchInput, { target: { value: '벤' } })
    fireEvent.change(searchInput, { target: { value: '벤치' } })
    fireEvent.compositionEnd(searchInput)
    expect(searchInput).toHaveFocus()
    expect(searchInput).toHaveValue('벤치')
    expect(within(actSection).getByText('벤치프레스')).toBeInTheDocument()
    expect(within(actSection).queryByText('풀업')).not.toBeInTheDocument()

    await user.clear(searchInput)

    // Delete filtered muscle group ('가슴') -> filter normalizes to 'all' and 미지정 3 appears
    await user.click(within(filterBar).getByRole('button', { name: /가슴\s*3/ }))
    const mgSection = screen.getByRole('region', { name: '운동 부위 관리' })
    await user.click(within(mgSection).getByRole('button', { name: '부위 편집' }))
    const chestRow = within(mgSection).getByText('가슴').closest('li')!
    await user.click(within(chestRow).getByRole('button', { name: '삭제' }))

    await waitFor(() => {
      expect(within(filterBar).getByRole('button', { name: /전체\s*4/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })
    expect(within(filterBar).getByRole('button', { name: /미지정\s*3/ })).toBeInTheDocument()
    expect(within(actSection).getByText('풀업')).toBeInTheDocument()
    expect(within(actSection).getByText('벤치프레스')).toBeInTheDocument()
  })

  it('pre-selects filtered muscle group when opening + 새 활동 추가 and resets on cancel or save', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeWorkoutTracker()],
    })
    const groups = await transport.listMuscleGroups(1)
    const back = groups.find((g) => g.name === '등')!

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

    const actSection = await screen.findByRole('region', { name: '활동 유형 관리' })
    const filterBar = within(actSection).getByRole('group', { name: '운동 부위 필터' })

    // Select '등' filter -> open create form -> auto-selected to '등'
    await user.click(within(filterBar).getByRole('button', { name: /등\s*0/ }))
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    const createForm = within(actSection).getByLabelText('활동 유형 이름').closest('form')!
    const mgSelect = within(createForm).getByLabelText('운동 부위')
    expect(mgSelect).toHaveValue(String(back.id))

    // Cancel -> resets form back to default (when reopened under 'all', value is '')
    await user.click(within(createForm).getByRole('button', { name: '취소' }))
    await user.click(within(filterBar).getByRole('button', { name: /전체\s*1/ }))
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    const reopenedForm = within(actSection).getByLabelText('활동 유형 이름').closest('form')!
    expect(within(reopenedForm).getByLabelText('운동 부위')).toHaveValue('')
    await user.click(within(reopenedForm).getByRole('button', { name: '취소' }))

    // Open under '등', save new activity with auto-selected '등', verify saved and reset
    await user.click(within(filterBar).getByRole('button', { name: /등\s*0/ }))
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    const saveForm = within(actSection).getByLabelText('활동 유형 이름').closest('form')!
    expect(within(saveForm).getByLabelText('운동 부위')).toHaveValue(String(back.id))
    await user.type(within(saveForm).getByLabelText('활동 유형 이름'), '바벨 로우')
    await user.click(within(saveForm).getByRole('button', { name: '활동 추가' }))

    await waitFor(async () => {
      const list = await transport.listActivityTypes(1)
      expect(list.find((a) => a.name === '바벨 로우')?.muscle_group_id).toBe(back.id)
    })

    // After save, switch to 'all' and reopen -> reset to '' (미지정)
    await user.click(within(filterBar).getByRole('button', { name: /전체\s*2/ }))
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    const afterSaveForm = within(actSection).getByLabelText('활동 유형 이름').closest('form')!
    expect(within(afterSaveForm).getByLabelText('운동 부위')).toHaveValue('')
    await user.click(within(afterSaveForm).getByRole('button', { name: '취소' }))

    // Manual override while auto-selected from filter
    const chest = groups.find((g) => g.name === '가슴')!
    await user.click(within(filterBar).getByRole('button', { name: /등\s*1/ }))
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    const overrideForm = within(actSection).getByLabelText('활동 유형 이름').closest('form')!
    expect(within(overrideForm).getByLabelText('운동 부위')).toHaveValue(String(back.id))
    await user.selectOptions(within(overrideForm).getByLabelText('운동 부위'), String(chest.id))
    await user.type(within(overrideForm).getByLabelText('활동 유형 이름'), '딥스')
    await user.click(within(overrideForm).getByRole('button', { name: '활동 추가' }))
    await waitFor(async () => {
      const list = await transport.listActivityTypes(1)
      expect(list.find((a) => a.name === '딥스')?.muscle_group_id).toBe(chest.id)
    })

    // Filter by '미지정' (only 벤치프레스 is unassigned) -> assign 벤치프레스 to '가슴'
    // -> filter auto-normalizes to 'all' and 미지정 chip disappears
    await user.click(within(filterBar).getByRole('button', { name: /미지정\s*1/ }))
    const benchDetails = within(actSection).getByText('벤치프레스').closest('details')!
    await user.click(benchDetails.querySelector('summary')!)
    await user.selectOptions(within(benchDetails).getByLabelText('운동 부위'), String(chest.id))
    await user.click(within(benchDetails).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(within(filterBar).queryByRole('button', { name: /미지정/ })).not.toBeInTheDocument()
      expect(within(filterBar).getByRole('button', { name: /전체\s*3/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })

    // Adding a new unassigned activity keeps filter on 'all' (does not jump back to 'unassigned')
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    const newUnassignedForm = within(actSection).getByLabelText('활동 유형 이름').closest('form')!
    await user.type(within(newUnassignedForm).getByLabelText('활동 유형 이름'), '플랭크')
    await user.click(within(newUnassignedForm).getByRole('button', { name: '활동 추가' }))
    await waitFor(() => {
      expect(within(filterBar).getByRole('button', { name: /미지정\s*1/ })).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      expect(within(filterBar).getByRole('button', { name: /전체\s*4/ })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })

    // Deleting a muscle group while create form has it pre-selected resets select to '' (미지정)
    await user.click(within(filterBar).getByRole('button', { name: /등\s*1/ }))
    await user.click(within(actSection).getByRole('button', { name: '+ 새 활동 추가' }))
    const staleCreateForm = within(actSection).getByLabelText('활동 유형 이름').closest('form')!
    expect(within(staleCreateForm).getByLabelText('운동 부위')).toHaveValue(String(back.id))

    const mgSection = screen.getByRole('region', { name: '운동 부위 관리' })
    await user.click(within(mgSection).getByRole('button', { name: '부위 편집' }))
    const backRow = within(mgSection).getByText('등').closest('li')!
    await user.click(within(backRow).getByRole('button', { name: '삭제' }))

    await waitFor(() => {
      expect(within(staleCreateForm).getByLabelText('운동 부위')).toHaveValue('')
    })
    await user.type(within(staleCreateForm).getByLabelText('활동 유형 이름'), '런지')
    await user.click(within(staleCreateForm).getByRole('button', { name: '활동 추가' }))
    await waitFor(async () => {
      const list = await transport.listActivityTypes(1)
      expect(list.find((a) => a.name === '런지')?.muscle_group_id).toBeNull()
    })
  })

  it('normalizes unassigned filter to all when the last muscle group is deleted', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [makeWorkoutTracker()],
    })
    const initial = await transport.listMuscleGroups(1)
    // Leave only 1 muscle group so we can delete the last remaining one via UI
    for (const g of initial.slice(1)) {
      await transport.deleteMuscleGroup(1, g.id)
    }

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

    const actSection = await screen.findByRole('region', { name: '활동 유형 관리' })
    const filterBar = within(actSection).getByRole('group', { name: '운동 부위 필터' })
    await user.click(within(filterBar).getByRole('button', { name: /미지정\s*1/ }))

    // Delete the only remaining muscle group -> filter bar hides
    const mgSection = screen.getByRole('region', { name: '운동 부위 관리' })
    await user.click(within(mgSection).getByRole('button', { name: '부위 편집' }))
    const mgList = within(mgSection).getByRole('list', { name: '운동 부위 목록' })
    const onlyRow = within(mgList).getByText(initial[0].name).closest('li')!
    await user.click(within(onlyRow).getByRole('button', { name: '삭제' }))
    await waitFor(() => {
      expect(within(actSection).queryByRole('group', { name: '운동 부위 필터' })).not.toBeInTheDocument()
    })

    // Add a new muscle group -> chip bar reappears with '전체' selected (NOT '미지정')
    await user.click(within(mgSection).getByRole('button', { name: '+ 부위 추가' }))
    await user.type(within(mgSection).getByLabelText('부위 이름'), '코어')
    await user.click(within(mgSection).getByRole('button', { name: '부위 저장' }))

    const restoredFilterBar = await within(actSection).findByRole('group', {
      name: '운동 부위 필터',
    })
    expect(within(restoredFilterBar).getByRole('button', { name: /전체\s*1/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(restoredFilterBar).getByRole('button', { name: /미지정\s*1/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('does not render muscle group filter or search input for diet and general trackers', async () => {
    const user = userEvent.setup()
    const dietTracker: TrackerDetail = {
      id: 3,
      category: 'diet',
      name: '내 식단',
      birth_date: null,
      my_role: 'Owner',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      activity_types: [
        {
          id: 301,
          tracker_id: null,
          category: 'diet',
          code: 'meal',
          name: '식사',
          source_type: 'built-in',
          supports_timer: false,
          is_active: true,
          display_order: 1,
          field_schema: null,
        },
      ],
    }
    const generalTracker: TrackerDetail = {
      id: 4,
      category: 'general',
      name: '일상 기록',
      birth_date: null,
      my_role: 'Owner',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
      activity_types: [
        {
          id: 401,
          tracker_id: 4,
          category: 'general',
          code: 'reading',
          name: '독서',
          source_type: 'custom',
          supports_timer: true,
          is_active: true,
          display_order: 1,
          field_schema: [],
        },
      ],
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [dietTracker, generalTracker],
    })

    render(
      <TrackerShell
        member={MEMBER}
        transport={transport}
        isAdminRoute={false}
        onLogout={async () => {}}
      />,
    )

    await screen.findByText('내 식단')
    const sidebar = screen.getByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '트래커 설정' }))
    await user.click(screen.getByRole('tab', { name: '활동 관리' }))

    expect(screen.queryByRole('region', { name: '운동 부위 관리' })).not.toBeInTheDocument()
    let actSection = screen.getByRole('region', { name: '활동 유형 관리' })
    expect(within(actSection).queryByRole('group', { name: '운동 부위 필터' })).not.toBeInTheDocument()
    expect(within(actSection).queryByRole('searchbox', { name: '활동 이름 검색' })).not.toBeInTheDocument()

    // Switch to general tracker
    await user.click(within(sidebar).getByRole('button', { name: /일상 기록/ }))
    await user.click(await screen.findByRole('tab', { name: '활동 관리' }))
    await screen.findByText('독서')
    expect(screen.queryByRole('region', { name: '운동 부위 관리' })).not.toBeInTheDocument()
    actSection = screen.getByRole('region', { name: '활동 유형 관리' })
    expect(within(actSection).queryByRole('group', { name: '운동 부위 필터' })).not.toBeInTheDocument()
    expect(within(actSection).queryByRole('searchbox', { name: '활동 이름 검색' })).not.toBeInTheDocument()
  })
})
