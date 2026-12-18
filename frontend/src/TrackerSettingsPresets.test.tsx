import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import { TransportError } from './transport/trackerTransport'
import type {
  ActivityTypeItem,
  EntryFieldPresetItem,
  MemberProfile,
  SubjectWithTrackers,
  TrackerDetail,
} from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'dad@family.org',
  display_name: '아빠',
  is_system_admin: false,
}

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
    id: 3,
    tracker_id: null,
    category: 'babycare',
    code: 'formula',
    name: '분유',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 3,
    field_schema: null,
  },
  {
    id: 4,
    tracker_id: null,
    category: 'babycare',
    code: 'baby_food',
    name: '이유식',
    source_type: 'built-in',
    supports_timer: false,
    display_order: 4,
    field_schema: null,
  },
  {
    id: 11,
    tracker_id: 100,
    category: 'babycare',
    code: 'custom_snack',
    name: '간식',
    source_type: 'custom',
    supports_timer: false,
    display_order: 11,
    field_schema: [
      { key: 'snack_item', label: '간식명', type: 'text', required: true },
      { key: 'kcal', label: '열량', type: 'number', unit: 'kcal', required: false },
    ],
  },
]

function makeSeed(presets: EntryFieldPresetItem[]) {
  const subjects: SubjectWithTrackers[] = [
    {
      id: 10,
      name: '장현',
      birth_date: '2026-06-15',
      trackers: [
        { id: 100, subject_id: 10, category: 'babycare', name: '장현 육아', my_role: 'Owner' },
      ],
    },
  ]
  const trackers: TrackerDetail[] = [
    {
      id: 100,
      subject_id: 10,
      category: 'babycare',
      name: '장현 육아',
      my_role: 'Owner',
      subject: { id: 10, name: '장현', birth_date: '2026-06-15' },
      created_at: '2026-06-15T00:00:00Z',
      updated_at: '2026-06-15T00:00:00Z',
      activity_types: ACTIVITY_TYPES,
    },
  ]
  return { subjects, trackers, presets }
}

function stubMemberDirectoryFetch() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/trackers/100/members' || url === '/api/members/directory') {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    throw new Error(`Unexpected fetch in transport test: ${url}`)
  })
}

function makePreset(
  overrides: Partial<EntryFieldPresetItem> & { id: number; value: string },
): EntryFieldPresetItem {
  return {
    tracker_id: 100,
    activity_type_id: 4,
    field_key: 'menu',
    display_order: 0,
    created_by: 1,
    created_at: '2026-06-20T00:00:00Z',
    updated_at: '2026-06-20T00:00:00Z',
    ...overrides,
  }
}

describe('TrackerSettingsView bulk preset management', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('adds, deletes, and reorders presets in inline settings sub-tab and reflects immediately in entry sheet', async () => {
    stubMemberDirectoryFetch()
    const transport = createInMemoryTrackerTransport(
      makeSeed([
        makePreset({ id: 1, value: '소고기미음', display_order: 0 }),
        makePreset({ id: 2, value: '단호박죽', display_order: 1 }),
        makePreset({ id: 3, value: '쌀미음', display_order: 2 }),
      ]),
    )

    const user = userEvent.setup()
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '입력 프리셋' }))

    const menuField = await within(settingsView).findByTestId('preset-field-4-menu')
    expect(within(menuField).getByText('소고기미음')).toBeInTheDocument()
    expect(within(menuField).getByText('단호박죽')).toBeInTheDocument()
    expect(within(menuField).getByText('쌀미음')).toBeInTheDocument()

    // Custom activity type supported fields are also displayed
    expect(within(settingsView).getByTestId('preset-field-11-snack_item')).toBeInTheDocument()
    expect(within(settingsView).getByTestId('preset-field-11-kcal')).toBeInTheDocument()

    // Delete "단호박죽"
    await user.click(within(menuField).getByRole('button', { name: '단호박죽 프리셋 삭제' }))
    await waitFor(() => {
      expect(within(menuField).queryByText('단호박죽')).not.toBeInTheDocument()
    })

    // Add "브로콜리죽"
    const addInput = within(menuField).getByLabelText('이유식 메뉴 프리셋 추가')
    await user.type(addInput, '브로콜리죽')
    await user.click(within(menuField).getByRole('button', { name: '추가' }))
    await within(menuField).findByText('브로콜리죽')

    // Old ▲/▼ buttons are removed and replaced with drag handles
    expect(within(menuField).queryByRole('button', { name: /위로 이동/ })).not.toBeInTheDocument()
    expect(within(menuField).queryByRole('button', { name: /아래로 이동/ })).not.toBeInTheDocument()

    // Move "브로콜리죽" up once (above "쌀미음") via drag handle keyboard reorder
    const broccoliHandle = within(menuField).getByRole('button', { name: /브로콜리죽.*순서 변경/ })
    broccoliHandle.focus()
    await user.keyboard('{ArrowUp}')
    await waitFor(() => {
      const items = within(menuField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value)
      expect(items).toEqual(['소고기미음', '브로콜리죽', '쌀미음'])
    })

    // Return to 기록 view, tap 이유식 for immediate entry creation, then open EntryDetailModal from timeline
    await user.click(within(sidebar).getByRole('button', { name: '기록' }))
    await user.click(screen.getByRole('button', { name: '이유식' }))

    const timeline = await screen.findByTestId('entries-timeline')
    const babyFoodRow = await within(timeline).findByTestId(/^entry-row-/)
    await user.click(babyFoodRow)

    const sheet = await screen.findByRole('dialog', { name: '이유식 상세' })
    const menuChips = await within(sheet).findByTestId('preset-chips-menu')
    await within(menuChips).findByRole('button', { name: '브로콜리죽' })

    const chipLabels = within(menuChips)
      .getAllByRole('button')
      .map((btn) => btn.textContent)
      .filter((txt) => txt === '소고기미음' || txt === '브로콜리죽' || txt === '쌀미음')
    expect(chipLabels).toEqual(['소고기미음', '브로콜리죽', '쌀미음'])
    expect(within(menuChips).queryByRole('button', { name: '단호박죽' })).not.toBeInTheDocument()
  })

  it('optimistically reorders, disables busy field handles, and rolls back only failing field on API error', async () => {
    stubMemberDirectoryFetch()
    const transport = createInMemoryTrackerTransport(
      makeSeed([
        makePreset({ id: 1, value: '소고기미음', display_order: 0 }),
        makePreset({ id: 2, value: '단호박죽', display_order: 1 }),
        makePreset({ id: 3, field_key: 'amount_g', value: '120', display_order: 0 }),
        makePreset({ id: 4, field_key: 'amount_g', value: '150', display_order: 1 }),
      ]),
    )
    let rejectReorder!: (err: Error) => void
    const reorderSpy = vi.spyOn(transport, 'reorderPresets').mockImplementation(
      () =>
        new Promise((_, reject) => {
          rejectReorder = reject
        }),
    )

    const user = userEvent.setup()
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '입력 프리셋' }))

    const menuField = await within(settingsView).findByTestId('preset-field-4-menu')
    const amountField = within(settingsView).getByTestId('preset-field-4-amount_g')

    const handle1 = within(menuField).getByRole('button', { name: /소고기미음.*순서 변경/ })
    handle1.focus()
    await user.keyboard('{ArrowDown}')

    // Optimistic UI updates immediately and locks only the busy field
    expect(
      within(menuField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['단호박죽', '소고기미음'])
    expect(within(menuField).getByRole('button', { name: /소고기미음.*순서 변경/ })).toBeDisabled()
    expect(within(amountField).getByRole('button', { name: /120.*순서 변경/ })).toBeEnabled()
    expect(reorderSpy).toHaveBeenCalledWith(100, {
      activity_type_id: 4,
      field_key: 'menu',
      preset_ids: [2, 1],
    })

    // Reject -> rolls back only menuField, leaves amountField intact, and shows alert
    rejectReorder(new TransportError('프리셋 순서 저장 실패', 500))

    expect(await within(settingsView).findByRole('alert')).toHaveTextContent('프리셋 순서 저장 실패')
    expect(
      within(menuField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['소고기미음', '단호박죽'])
    expect(
      within(amountField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['120', '150'])
    expect(within(menuField).getByRole('button', { name: /소고기미음.*순서 변경/ })).toBeEnabled()
  })

  it('reorders via pointer drag on handle, ignores body pointerdown, and isolates each field list', async () => {
    stubMemberDirectoryFetch()
    const transport = createInMemoryTrackerTransport(
      makeSeed([
        makePreset({ id: 1, value: '소고기미음', display_order: 0 }),
        makePreset({ id: 2, value: '단호박죽', display_order: 1 }),
        makePreset({ id: 3, value: '쌀미음', display_order: 2 }),
        makePreset({ id: 10, activity_type_id: 11, field_key: 'snack_item', value: '사과퓨레', display_order: 0 }),
      ]),
    )
    const reorderSpy = vi.spyOn(transport, 'reorderPresets')

    const user = userEvent.setup()
    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={vi.fn(async () => {})}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(await within(sidebar).findByRole('button', { name: '트래커 설정' }))
    const settingsView = await screen.findByTestId('tracker-settings-view')
    await user.click(within(settingsView).getByRole('tab', { name: '입력 프리셋' }))

    const menuField = await within(settingsView).findByTestId('preset-field-4-menu')
    const snackField = within(settingsView).getByTestId('preset-field-11-snack_item')

    within(menuField)
      .getAllByTestId('preset-manage-item')
      .forEach((row, index) => {
        const top = index * 44
        vi.spyOn(row, 'getBoundingClientRect').mockReturnValue({
          x: 0,
          y: top,
          top,
          left: 0,
          right: 300,
          bottom: top + 36,
          width: 300,
          height: 36,
          toJSON: () => ({}),
        })
      })

    // Pointerdown on item body does NOT start drag
    fireEvent.pointerDown(within(menuField).getByText('쌀미음'), { pointerId: 1, button: 0, clientY: 100 })
    fireEvent.pointerMove(document, { pointerId: 1, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 1, clientY: 10 })
    expect(reorderSpy).not.toHaveBeenCalled()

    // Pointer drag on handle of "쌀미음" to top -> [3, 1, 2], other field lists remain isolated
    const riceHandle = within(menuField).getByRole('button', { name: /쌀미음.*순서 변경/ })
    fireEvent.pointerDown(riceHandle, { pointerId: 2, button: 0, clientY: 100 })
    fireEvent.pointerMove(document, { pointerId: 2, clientY: 10 })
    fireEvent.pointerUp(document, { pointerId: 2, clientY: 10 })

    await waitFor(() => {
      expect(reorderSpy).toHaveBeenCalledWith(100, {
        activity_type_id: 4,
        field_key: 'menu',
        preset_ids: [3, 1, 2],
      })
    })
    expect(
      within(menuField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['쌀미음', '소고기미음', '단호박죽'])
    expect(
      within(snackField)
        .getAllByTestId('preset-manage-item')
        .map((el) => el.dataset.value),
    ).toEqual(['사과퓨레'])
  })
})
