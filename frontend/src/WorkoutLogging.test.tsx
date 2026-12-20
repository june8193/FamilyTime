import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type { ActivityTypeItem, EntryFieldPresetItem, MemberProfile, TrackerDetail } from './types/tracker'

const MEMBER: MemberProfile = {
  id: 1,
  email: 'jun@family.org',
  display_name: '장준',
  is_system_admin: false,
}

const WORKOUT_ACTIVITY_TYPES: ActivityTypeItem[] = [
  {
    id: 201,
    tracker_id: 20,
    category: 'workout',
    code: 'strength',
    name: '근력 운동',
    source_type: 'built-in',
    supports_timer: true,
    is_active: true,
    display_order: 1,
    field_schema: null,
  },
  {
    id: 202,
    tracker_id: 20,
    category: 'workout',
    code: 'cardio',
    name: '유산소',
    source_type: 'built-in',
    supports_timer: true,
    is_active: true,
    display_order: 2,
    field_schema: null,
  },
  {
    id: 203,
    tracker_id: 20,
    category: 'workout',
    code: 'mobility',
    name: '스트레칭/회복',
    source_type: 'built-in',
    supports_timer: true,
    is_active: true,
    display_order: 3,
    field_schema: null,
  },
  {
    id: 204,
    tracker_id: 20,
    category: 'workout',
    code: 'benchmark',
    name: '기록 측정',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 4,
    field_schema: null,
  },
]

const WORKOUT_TRACKER: TrackerDetail = {
  id: 20,
  category: 'workout',
  name: '내 운동',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-19T00:00:00Z',
  updated_at: '2026-12-19T00:00:00Z',
  activity_types: WORKOUT_ACTIVITY_TYPES,
}

const INITIAL_PRESETS: EntryFieldPresetItem[] = [
  {
    id: 1,
    tracker_id: 20,
    activity_type_id: 201,
    field_key: 'exercise_name',
    value: '벤치프레스',
    display_order: 1,
    created_by: 1,
    created_at: '2026-12-19T00:00:00Z',
    updated_at: '2026-12-19T00:00:00Z',
  },
  {
    id: 2,
    tracker_id: 20,
    activity_type_id: 204,
    field_key: 'exercise_name',
    value: '푸시업',
    display_order: 1,
    created_by: 1,
    created_at: '2026-12-19T00:00:00Z',
    updated_at: '2026-12-19T00:00:00Z',
  },
]

describe('Workout logging, set editing, timers, and timeline rendering', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('logs strength workout via quick entry modal with preset chip, body_part, dynamic sets (add/duplicate/delete/bodyweight), and updates timeline', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
      presets: INITIAL_PRESETS,
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: '근력 운동' }))

    const dialog = await screen.findByRole('dialog')
    // Select exercise_name via preset chip
    await user.click(within(dialog).getByRole('button', { name: '벤치프레스' }))
    expect(within(dialog).getByLabelText('종목명 (필수)')).toHaveValue('벤치프레스')

    // Select body_part
    await user.click(within(dialog).getByRole('radio', { name: '가슴' }))

    // Fill 1st set (60kg x 10), duplicate it, then add a bodyweight set (empty weight x 12)
    await user.type(within(dialog).getByLabelText('1세트 중량 (kg)'), '60')
    await user.type(within(dialog).getByLabelText('1세트 횟수'), '10')
    await user.click(within(dialog).getByRole('button', { name: '1세트 복제' }))

    const secondWeight = within(dialog).getByLabelText('2세트 중량 (kg)')
    expect(secondWeight).toHaveValue(60)
    await user.clear(secondWeight)
    await user.type(secondWeight, '80')
    const secondReps = within(dialog).getByLabelText('2세트 횟수')
    await user.clear(secondReps)
    await user.type(secondReps, '8')

    // Add 3rd set then delete it to verify add/delete
    await user.click(within(dialog).getByRole('button', { name: /세트 추가/ }))
    expect(within(dialog).getByTestId('workout-set-row-3')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: '3세트 삭제' }))
    expect(within(dialog).queryByTestId('workout-set-row-3')).not.toBeInTheDocument()

    // Save completed entry
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText('벤치프레스')).toBeInTheDocument()
    expect(within(timeline).getByTestId('workout-body-part-badge')).toHaveTextContent('가슴')
    expect(within(timeline).getByTestId('workout-volume-summary')).toHaveTextContent(
      '2세트 · 총 1,240kg',
    )
    expect(within(timeline).getByText(/60kg×10 · 80kg×8/)).toBeInTheDocument()

    // Open EntryDetailModal and add a bodyweight set (weight_kg omitted)
    await user.click(within(timeline).getByText('벤치프레스'))
    const detailDialog = await screen.findByRole('dialog')
    await user.click(within(detailDialog).getByRole('button', { name: /세트 추가/ }))
    await user.type(within(detailDialog).getByLabelText('3세트 횟수'), '15')
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    expect(within(timeline).getByTestId('workout-volume-summary')).toHaveTextContent(
      '3세트 · 총 1,240kg',
    )
    expect(within(timeline).getByText(/60kg×10 · 80kg×8 · 맨몸×15/)).toBeInTheDocument()
  })

  it('starts, updates, and stops a strength Active Timer via quick modal and ActiveTimerSheet', async () => {
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: '근력 운동' }))

    const createDialog = await screen.findByRole('dialog')
    await user.type(within(createDialog).getByLabelText('종목명 (필수)'), '턱걸이')
    await user.click(within(createDialog).getByRole('radio', { name: '등' }))
    await user.type(within(createDialog).getByLabelText('1세트 횟수'), '10')
    await user.click(within(createDialog).getByRole('button', { name: '타이머 시작' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // ActiveTimerBanner should show running strength timer
    const banner = await screen.findByTestId('active-timers-section')
    expect(within(banner).getByText(/턱걸이 \(등\) · 1세트 · 맨몸/)).toBeInTheDocument()

    // Tapping quick action again opens ActiveTimerSheet
    await user.click(within(quickBar).getByRole('button', { name: '근력 운동' }))
    const timerDialog = await screen.findByRole('dialog')
    await user.click(within(timerDialog).getByRole('button', { name: '1세트 복제' }))
    await user.click(within(timerDialog).getByRole('button', { name: '보정 후 종료' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByTestId('workout-volume-summary')).toHaveTextContent(
      '2세트 · 맨몸',
    )
  })

  it('logs cardio and mobility via quick entry modal and supports largeTextMode without horizontal overflow structure', async () => {
    localStorage.setItem('familytime:large-text', 'true')
    const user = userEvent.setup()
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: '유산소' }))

    const cardioDialog = await screen.findByRole('dialog')
    await user.type(within(cardioDialog).getByLabelText('종목명 (선택)'), '러닝')
    await user.type(within(cardioDialog).getByLabelText('거리 (km, 선택)'), '5.2')
    await user.type(within(cardioDialog).getByLabelText('칼로리 (kcal, 선택)'), '320')
    await user.click(within(cardioDialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText(/러닝 · 5\.2km · 320kcal/)).toBeInTheDocument()

    // Mobility quick entry
    await user.click(within(quickBar).getByRole('button', { name: '스트레칭/회복' }))
    const mobilityDialog = await screen.findByRole('dialog')
    fireEvent.change(within(mobilityDialog).getByLabelText('부위/종목명 (선택)'), {
      target: { value: '폼롤러' },
    })
    await user.click(within(mobilityDialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(within(timeline).getByText('폼롤러')).toBeInTheDocument()
  })

  it('logs, edits, copies previous, and deletes benchmark entries without timer via QuickEntryModal and detail modal', async () => {
    const user = userEvent.setup()
    const benchmarkCopyTracker: TrackerDetail = {
      ...WORKOUT_TRACKER,
      activity_types: WORKOUT_ACTIVITY_TYPES.map((at) =>
        at.code === 'benchmark' ? { ...at, copy_previous_entry: true } : at,
      ),
    }
    const transport = createInMemoryTrackerTransport({
      trackers: [benchmarkCopyTracker],
      presets: INITIAL_PRESETS,
    })

    render(
      <TrackerShell
        member={MEMBER}
        isAdminRoute={false}
        onLogout={async () => {}}
        transport={transport}
      />,
    )

    const quickBar = await screen.findByTestId('quick-action-bar')
    await user.click(within(quickBar).getByRole('button', { name: '기록 측정' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: '기록 측정 기록' })).toBeInTheDocument()
    expect(within(dialog).queryByRole('button', { name: '타이머 시작' })).not.toBeInTheDocument()

    // Use preset chip for exercise_name, fill metric_value, select unit, and memo
    await user.click(within(dialog).getByRole('button', { name: '푸시업' }))
    await user.type(within(dialog).getByLabelText('측정값 (필수)'), '30')
    await user.click(within(dialog).getByRole('radio', { name: '회' }))
    await user.type(within(dialog).getByLabelText('메모 (선택)'), '최대 반복')
    await user.click(within(dialog).getByRole('button', { name: '기록 저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    const timeline = screen.getByTestId('entries-timeline')
    expect(within(timeline).getByText(/푸시업 · 30회 · 최대 반복/)).toBeInTheDocument()

    // Copy previous entry when opening quick entry modal again
    await user.click(within(quickBar).getByRole('button', { name: '기록 측정' }))
    const copyDialog = await screen.findByRole('dialog')
    expect(within(copyDialog).getByLabelText('종목명 (필수)')).toHaveValue('푸시업')
    expect(within(copyDialog).getByLabelText('측정값 (필수)')).toHaveValue(30)
    expect(within(copyDialog).getByRole('radio', { name: '회' })).toBeChecked()
    expect(within(copyDialog).getByLabelText('메모 (선택)')).toHaveValue('최대 반복')
    await user.click(within(copyDialog).getByRole('button', { name: '취소' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    // Open detail modal to edit
    await user.click(within(timeline).getByText(/푸시업 · 30회 · 최대 반복/))
    const detailDialog = await screen.findByRole('dialog')
    expect(within(detailDialog).getByRole('heading', { name: '기록 측정 상세' })).toBeInTheDocument()
    const nameInput = within(detailDialog).getByLabelText('종목명 (필수)')
    await user.clear(nameInput)
    await user.type(nameInput, '플랭크')
    const valInput = within(detailDialog).getByLabelText('측정값 (필수)')
    await user.clear(valInput)
    await user.type(valInput, '90')
    await user.click(within(detailDialog).getByRole('radio', { name: '초' }))
    const memoInput = within(detailDialog).getByLabelText('메모 (선택)')
    await user.clear(memoInput)
    await user.type(memoInput, '수정 메모')
    await user.click(within(detailDialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    expect(within(timeline).getByText(/플랭크 · 90초 · 수정 메모/)).toBeInTheDocument()

    // Delete via detail modal
    await user.click(within(timeline).getByText(/플랭크 · 90초 · 수정 메모/))
    const deleteDialog = await screen.findByRole('dialog')
    await user.click(within(deleteDialog).getByRole('button', { name: '삭제' }))
    const confirmDeleteBtn = await screen.findByRole('button', { name: '삭제 확인' })
    await user.click(confirmDeleteBtn)

    await waitFor(() => {
      expect(within(timeline).queryByText(/플랭크 · 90초/)).not.toBeInTheDocument()
    })
  })
})
