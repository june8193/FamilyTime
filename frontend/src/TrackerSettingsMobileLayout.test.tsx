import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrackerSettingsView, type TrackerSettingsSubTab } from './components/TrackerSettingsView'
import { createToastController } from './controllers/toastController'
import { createTrackerLiveStore } from './stores/trackerLiveStore'
import {
  createInMemoryTrackerTransport,
  type InMemoryTrackerSeed,
} from './transport/inMemoryTrackerTransport'
import type { ActivityTypeItem, TrackerDetail, TrackerMemberItem } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubMemberFetch(members: TrackerMemberItem[] = []) {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = String(input)
    if (url === '/api/trackers/100/members') return jsonResponse(members)
    if (url === '/api/members/directory') return jsonResponse([])
    throw new Error(`Unexpected fetch in transport test: ${url}`)
  })
}

async function renderSettingsWithSeed(
  seed: InMemoryTrackerSeed,
  initialSubTab?: TrackerSettingsSubTab,
  members: TrackerMemberItem[] = [],
) {
  stubMemberFetch(members)
  const transport = createInMemoryTrackerTransport({
    trackers: [TRACKER],
    ...seed,
  })
  const store = createTrackerLiveStore(transport, createToastController())
  await store.selectTracker(TRACKER.id)
  return render(
    <TrackerSettingsView
      store={store}
      tracker={TRACKER}
      initialSubTab={initialSubTab}
      onUpdated={async () => {}}
    />,
  )
}

const ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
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
  },
  {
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
  },
]

const TRACKER: TrackerDetail = {
  id: 100,
  category: 'babycare',
  name: '장현 육아',
  birth_date: '2026-06-15',
  my_role: 'Owner',
  created_at: '2026-12-17T00:00:00Z',
  updated_at: '2026-12-17T00:00:00Z',
  activity_types: ACTIVITY_TYPES,
}

describe('TrackerSettingsView mobile responsive forms & 2-tier management cards', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses compact mobile padding, stacks subject/birth inputs on mobile, and renders 2-tier member rows with nowrap actions', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url === '/api/trackers/100/members') {
        return jsonResponse([
          {
            tracker_id: 100,
            member_id: 1,
            email: 'dad@family.org',
            display_name: '아빠',
            role: 'Owner',
          },
        ])
      }
      if (url === '/api/members/directory') {
        return jsonResponse([
          { id: 2, email: 'mom@family.org', display_name: '엄마' },
        ])
      }
      return jsonResponse([])
    })

    render(<TrackerSettingsView tracker={TRACKER} onUpdated={async () => {}} />)

    const settingsView = screen.getByTestId('tracker-settings-view')
    expect(settingsView).not.toHaveClass('rounded-2xl', 'border', 'shadow-sm')
    expect(settingsView).toHaveClass('lg:rounded-2xl', 'lg:border', 'lg:p-6', 'lg:shadow-sm')

    const heading = within(settingsView).getByRole('heading', { level: 1, name: '트래커 설정' })
    expect(heading.parentElement).toHaveClass('max-lg:sr-only', 'border-b', 'pb-3')
    expect(heading.parentElement).not.toHaveClass('hidden')

    const trackerInput = screen.getByLabelText('트래커 이름')
    const birthInput = screen.getByLabelText('생년월일 (선택)')
    expect(trackerInput).toBeInTheDocument()
    expect(birthInput.className).toContain('min-w-0')
    expect(birthInput.className).toContain('max-w-full')

    const saveBtn = screen.getByRole('button', { name: '트래커 저장' })
    expect(saveBtn.className).toContain('shrink-0')
    expect(saveBtn.className).toContain('whitespace-nowrap')

    const assignBtn = screen.getByRole('button', { name: '권한 부여' })
    expect(assignBtn.className).toContain('shrink-0')
    expect(assignBtn.className).toContain('whitespace-nowrap')

    const memberRow = await screen.findByTestId('tracker-member-row-1')
    expect(memberRow.className).toContain('flex-col')
    expect(memberRow.className).toContain('sm:flex-row')
    expect(memberRow).not.toHaveClass('rounded-xl', 'border')
    expect(memberRow).toHaveClass('lg:rounded-xl', 'lg:border', 'lg:px-3')
    expect(memberRow).not.toHaveClass('lg:bg-[var(--ft-bg-subtle)]')
    expect(memberRow.parentElement).toHaveClass('divide-y', 'lg:divide-y-0', 'lg:space-y-2')
    const removeBtn = within(memberRow).getByRole('button', { name: '제거' })
    expect(removeBtn.className).toContain('shrink-0')
    expect(removeBtn.className).toContain('whitespace-nowrap')
  })

  it('protects built-in color header/summary, stacks custom activity field grids, and renders 2-tier custom activity rows', async () => {
    const user = userEvent.setup()
    await renderSettingsWithSeed(
      {
        trackers: [
          {
            ...TRACKER,
            activity_types: [
              ...ACTIVITY_TYPES,
              {
                id: 201,
                tracker_id: 100,
                category: 'babycare',
                code: 'custom_temp',
                name: '체온 측정',
                source_type: 'custom',
                supports_timer: false,
                is_active: true,
                display_order: 10,
                field_schema: [{ key: 'temp', label: '체온', type: 'number', required: true, unit: '℃' }],
              },
            ],
          },
        ],
      },
      'activities',
    )

    const addActivityBtn = screen.getByRole('button', { name: '+ 새 활동 추가' })
    const recommendedBtn = screen.getByRole('button', { name: '추천 색상' })
    const resetAllBtn = screen.getByRole('button', { name: '색상 초기화' })
    expect(addActivityBtn.className).toContain('shrink-0')
    expect(addActivityBtn.className).toContain('whitespace-nowrap')
    expect(recommendedBtn.className).toContain('shrink-0')
    expect(recommendedBtn.className).toContain('whitespace-nowrap')
    expect(resetAllBtn.className).toContain('shrink-0')
    expect(resetAllBtn.className).toContain('whitespace-nowrap')

    const sleepSummary = screen.getByText('수면').closest('summary')!
    expect(within(sleepSummary).getByText('수면').className).toContain('truncate')
    const colorText = sleepSummary.querySelector('span.ml-auto')
    expect(colorText?.className).toContain('shrink-0')
    expect(colorText?.className).toContain('whitespace-nowrap')

    await user.click(addActivityBtn)
    const createForm = screen.getByLabelText('활동 유형 이름').closest('form')!

    const timerLabel = within(createForm).getByText('타이머 지원').closest('label')!
    expect(timerLabel.className).toContain('shrink-0')
    expect(timerLabel.className).toContain('whitespace-nowrap')

    const addFieldBtn = within(createForm).getByRole('button', { name: '+ 필드 추가' })
    expect(addFieldBtn.className).toContain('shrink-0')
    expect(addFieldBtn.className).toContain('whitespace-nowrap')
    await user.click(addFieldBtn)

    const fieldLabelInput = within(createForm).getByLabelText('필드 1 이름')
    const fieldGrid = fieldLabelInput.closest('div.grid')
    expect(fieldGrid?.className).toContain('grid-cols-1')
    expect(fieldGrid?.className).toContain('sm:grid-cols-2')

    const requiredLabel = within(createForm).getByText('필드 1 필수').closest('label')!
    expect(requiredLabel.className).toContain('shrink-0')
    expect(requiredLabel.className).toContain('whitespace-nowrap')

    const saveCustomBtn = within(createForm).getByRole('button', { name: '활동 추가' })
    expect(saveCustomBtn.className).toContain('shrink-0')
    expect(saveCustomBtn.className).toContain('whitespace-nowrap')

    const customNameEl = await screen.findByText('체온 측정')
    const customDetails = customNameEl.closest('details')!
    await user.click(customDetails.querySelector('summary')!)
    const toggleBtn = within(customDetails).getByRole('button', { name: '숨기기' })
    const saveItemBtn = within(customDetails).getByRole('button', { name: '저장' })
    expect(toggleBtn.className).toContain('shrink-0')
    expect(toggleBtn.className).toContain('whitespace-nowrap')
    expect(saveItemBtn.className).toContain('shrink-0')
    expect(saveItemBtn.className).toContain('whitespace-nowrap')
  })

  it('wraps long preset values cleanly and keeps preset action/add buttons non-shrinking', async () => {
    await renderSettingsWithSeed(
      {
        presets: [
          {
            id: 301,
            tracker_id: 100,
            activity_type_id: 3,
            field_key: 'amount_ml',
            value: '아주 긴 분유 프리셋 설명 텍스트가 모바일에서도 잘리지 않고 줄바꿈되어야 합니다',
            display_order: 0,
            created_by: 1,
            created_at: '2026-12-18T00:00:00Z',
            updated_at: '2026-12-18T00:00:00Z',
          },
        ],
      },
      'presets',
    )

    const item = await screen.findByTestId('preset-manage-item')
    const valueSpan = within(item).getByText('아주 긴 분유 프리셋 설명 텍스트가 모바일에서도 잘리지 않고 줄바꿈되어야 합니다')
    expect(valueSpan.className).toContain('min-w-0')
    expect(valueSpan.className).toContain('break-words')
    expect(valueSpan.className).not.toContain('truncate')

    const deleteBtn = within(item).getByRole('button', { name: /프리셋 삭제/ })
    expect(deleteBtn.className).toContain('shrink-0')
    expect(deleteBtn.className).toContain('whitespace-nowrap')

    const addBtns = screen.getAllByRole('button', { name: '추가' })
    expect(addBtns[0].className).toContain('shrink-0')
    expect(addBtns[0].className).toContain('whitespace-nowrap')
  })

  it('renders 2-tier routine rule cards with divider action bar and responsive modal time/radio/duration grids', async () => {
    const user = userEvent.setup()
    await renderSettingsWithSeed(
      {
        routineRules: [
          {
            id: 401,
            tracker_id: 100,
            name: '권장 수유 간격',
            intent: 'recommended',
            rule_type: 'elapsed_interval',
            source_activity_type_ids: [3],
            target_activity_type_ids: [],
            anchor: 'start',
            min_minutes: 180,
            max_minutes: 240,
            active_window_start: '07:00',
            active_window_end: '21:00',
            daily_start: null,
            daily_end: null,
            message: null,
            is_enabled: true,
            display_order: 0,
            created_by: 1,
            updated_by: 1,
            created_at: '2026-12-18T00:00:00Z',
            updated_at: '2026-12-18T00:00:00Z',
          },
        ],
      },
      'routine-rules',
    )

    const ruleRow = await screen.findByTestId('routine-rule-row-401')
    const switchBtn = within(ruleRow).getByRole('switch', { name: '권장 수유 간격 활성화' })
    const actionBar = switchBtn.parentElement as HTMLElement
    const cardLayout = actionBar.parentElement as HTMLElement
    expect(cardLayout.className).toContain('flex-col')
    expect(cardLayout.className).toContain('sm:flex-row')
    expect(actionBar.className).toContain('border-t')
    expect(actionBar.className).toContain('sm:border-t-0')
    expect(actionBar.className).toContain('justify-end')

    for (const btn of within(actionBar).getAllByRole('button')) {
      expect(btn.className).toContain('shrink-0')
      expect(btn.className).toContain('whitespace-nowrap')
    }
    expect(switchBtn.className).toContain('shrink-0')
    expect(switchBtn.className).toContain('whitespace-nowrap')

    // Open modal and verify radio wrap, duration wrap, and 1-col -> 2-col time grids
    await user.click(screen.getByRole('button', { name: '규칙 추가' }))
    const dialog = await screen.findByRole('dialog')

    const intentGroup = within(dialog).getByText('규칙 성격').closest('fieldset')!
    expect(intentGroup.querySelector('div')?.className).toContain('flex-wrap')
    const typeGroup = within(dialog).getByText('규칙 유형').closest('fieldset')!
    expect(typeGroup.querySelector('div')?.className).toContain('flex-wrap')

    const minDurationGroup = within(dialog).getByText('최소 경과').closest('fieldset')!
    expect(minDurationGroup.querySelector('div')?.className).toContain('flex-wrap')

    await user.click(within(dialog).getByLabelText('특정 시간대만 적용'))
    const activeStartInput = within(dialog).getByLabelText('적용 시작')
    const activeTimeGrid = activeStartInput.closest('div.grid')!
    expect(activeTimeGrid.className).toContain('grid-cols-1')
    expect(activeTimeGrid.className).toContain('sm:grid-cols-2')
    expect(activeStartInput.className).toContain('min-w-0')
    expect(activeStartInput.className).toContain('max-w-full')

    await user.click(within(dialog).getByLabelText('하루 고정 시간대'))
    const dailyStartInput = within(dialog).getByLabelText('시작 시각')
    const dailyTimeGrid = dailyStartInput.closest('div.grid')!
    expect(dailyTimeGrid.className).toContain('grid-cols-1')
    expect(dailyTimeGrid.className).toContain('sm:grid-cols-2')
    expect(dailyStartInput.className).toContain('min-w-0')
    expect(dailyStartInput.className).toContain('max-w-full')
  })

  it('protects notice count, radio labels, and notice action buttons from vertical wrapping', async () => {
    const user = userEvent.setup()
    await renderSettingsWithSeed(
      {
        notices: [
          {
            id: 501,
            tracker_id: 100,
            content: '수유 후 15분 세워 안아주세요.',
            level: 'warn',
            display_order: 0,
            created_by: 1,
            updated_by: 1,
            created_at: '2026-12-18T00:00:00Z',
            updated_at: '2026-12-18T00:00:00Z',
          },
        ],
      },
      'notices',
    )

    const countSpan = await screen.findByText('1 / 20건')
    expect(countSpan.className).toContain('shrink-0')
    expect(countSpan.className).toContain('whitespace-nowrap')

    const normalLabel = screen.getByRole('radio', { name: '안내' }).closest('label')!
    const warnLabel = screen.getByRole('radio', { name: '주의' }).closest('label')!
    expect(normalLabel.className).toContain('shrink-0')
    expect(normalLabel.className).toContain('whitespace-nowrap')
    expect(warnLabel.className).toContain('shrink-0')
    expect(warnLabel.className).toContain('whitespace-nowrap')

    const addNoticeBtn = screen.getByRole('button', { name: '공지 추가' })
    expect(addNoticeBtn.className).toContain('shrink-0')
    expect(addNoticeBtn.className).toContain('whitespace-nowrap')

    const noticeRow = await screen.findByTestId('manage-notice-row-501')
    for (const btn of within(noticeRow).getAllByRole('button')) {
      expect(btn.className).toContain('shrink-0')
      expect(btn.className).toContain('whitespace-nowrap')
    }

    await user.click(within(noticeRow).getByRole('button', { name: '수정' }))
    const cancelBtn = within(noticeRow).getByRole('button', { name: '취소' })
    const saveBtn = within(noticeRow).getByRole('button', { name: '저장' })
    expect(cancelBtn.className).toContain('shrink-0')
    expect(cancelBtn.className).toContain('whitespace-nowrap')
    expect(saveBtn.className).toContain('shrink-0')
    expect(saveBtn.className).toContain('whitespace-nowrap')
  })
})
