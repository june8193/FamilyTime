import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrackerShell } from './components/TrackerShell'
import { createInMemoryTrackerTransport } from './transport/inMemoryTrackerTransport'
import type { TrackerStatsResponse } from './types/stats'
import type { TrackerDetail } from './types/tracker'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const WORKOUT_TRACKER: TrackerDetail = {
  id: 200,
  category: 'workout',
  name: '내 운동',
  birth_date: null,
  my_role: 'Owner',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  activity_types: [
    {
      id: 201,
      tracker_id: 200,
      category: 'workout',
      code: 'custom_pushup',
      name: '푸시업',
      source_type: 'custom',
      supports_timer: false,
      standalone: true,
      color: 'rose',
      display_order: 1,
      field_schema: null,
    },
    {
      id: 202,
      tracker_id: 200,
      category: 'workout',
      code: 'custom_swim',
      name: '수영',
      source_type: 'custom',
      supports_timer: true,
      standalone: true,
      color: 'sky',
      display_order: 2,
      field_schema: null,
    },
  ],
}

function makeDailyItems(dates: string[]): NonNullable<TrackerStatsResponse['workout']>['daily'] {
  return dates.map((d) => {
    if (d === '2026-12-17') {
      return {
        date: d,
        label: '12/17',
        workout_count: 2,
        total_sets: 3,
        total_volume_kg: 0,
        activities: [
          { activity_type_id: 201, code: 'custom_pushup', name: '푸시업', color: 'rose', count: 1 },
          { activity_type_id: 202, code: 'custom_swim', name: '수영', color: 'sky', count: 1 },
        ],
        entries: [
          {
            id: 1,
            activity_type_id: 201,
            code: 'custom_pushup',
            name: '푸시업',
            color: 'rose',
            started_at: '2026-12-17T08:00:00+09:00',
            ended_at: '2026-12-17T08:00:00+09:00',
            duration_minutes: 0,
            details: { sets: [{ reps: 15 }, { reps: 15 }, { reps: 15 }] },
            memo: '아침 루틴',
          },
          {
            id: 2,
            activity_type_id: 202,
            code: 'custom_swim',
            name: '수영',
            color: 'sky',
            started_at: '2026-12-17T19:00:00+09:00',
            ended_at: '2026-12-17T19:30:00+09:00',
            duration_minutes: 30,
            details: { laps: 20 },
            memo: null,
          },
        ],
      }
    }
    if (d === '2026-12-18') {
      return {
        date: d,
        label: '12/18',
        workout_count: 1,
        total_sets: 0,
        total_volume_kg: 0,
        activities: [
          { activity_type_id: 201, code: 'custom_pushup', name: '푸시업', color: 'rose', count: 1 },
        ],
        entries: [
          {
            id: 3,
            activity_type_id: 201,
            code: 'custom_pushup',
            name: '푸시업',
            color: 'rose',
            started_at: '2026-12-18T09:00:00+09:00',
            ended_at: '2026-12-18T09:00:00+09:00',
            duration_minutes: 0,
            details: { is_benchmark: true, metric_value: 35, unit: '회' },
            memo: '신기록',
          },
        ],
      }
    }
    return {
      date: d,
      label: d.slice(5).replace('-', '/'),
      workout_count: 0,
      total_sets: 0,
      total_volume_kg: 0,
      activities: [],
      entries: [],
    }
  })
}

const WEEK_DATES = [
  '2026-12-14',
  '2026-12-15',
  '2026-12-16',
  '2026-12-17',
  '2026-12-18',
  '2026-12-19',
  '2026-12-20',
]

function makeWorkoutStatsResponse(
  startDate = '2026-12-14',
  endDate = '2026-12-20',
  dates = WEEK_DATES,
): TrackerStatsResponse {
  return {
    tracker_id: 200,
    category: 'workout',
    start_date: startDate,
    end_date: endDate,
    days: dates.length,
    daily: [],
    routine_days: [],
    workout: {
      kpi: {
        active_days: 2,
        streak_days: 2,
        weekly_frequency: 2.0,
        total_workouts: 3,
        total_sets: 3,
        total_volume_kg: 0,
      },
      weekly: [],
      daily: makeDailyItems(dates),
      by_activity_type: [
        {
          activity_type_id: 201,
          code: 'custom_pushup',
          name: '푸시업',
          color: 'rose',
          count: 2,
          total_sets: 3,
          total_reps: 45,
          total_volume_kg: 0,
          total_duration_minutes: 0,
          share_pct: 66.7,
        },
        {
          activity_type_id: 202,
          code: 'custom_swim',
          name: '수영',
          color: 'sky',
          count: 1,
          total_sets: 0,
          total_reps: 0,
          total_volume_kg: 0,
          total_duration_minutes: 30,
          share_pct: 33.3,
        },
      ],
      benchmarks: [
        {
          exercise_name: '푸시업',
          unit: '회',
          best_value: 35,
          best_date: '2026-12-18',
          latest_value: 35,
          latest_date: '2026-12-18',
          previous_value: 25,
          delta: 10,
          test_count: 2,
        },
      ],
    },
  }
}

describe('Workout tracker calendar summary, stats dashboard, and AI copy', () => {
  afterEach(() => {
    localStorage.clear()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('renders weekly/monthly calendar, selected-day entries, period KPIs, activity breakdown, and PR cards while removing old bar charts', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T12:00:00+09:00'))

    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })
    const requestedUrls: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      requestedUrls.push(url)
      if (url.includes('/api/trackers/200/stats?')) {
        const parsed = new URL(url, 'http://localhost')
        const days = parsed.searchParams.get('days')
        if (days === '1') {
          return jsonResponse(makeWorkoutStatsResponse('2026-12-18', '2026-12-18', ['2026-12-18']))
        }
        const startDate = parsed.searchParams.get('start_date') ?? '2026-12-14'
        const endDate = parsed.searchParams.get('end_date') ?? '2026-12-20'
        if (startDate === '2026-11-01') {
          const novDates = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`)
          return jsonResponse(makeWorkoutStatsResponse('2026-11-01', '2026-11-30', novDates))
        }
        if (startDate === '2026-12-01') {
          const decDates = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`)
          return jsonResponse(makeWorkoutStatsResponse('2026-12-01', '2026-12-31', decDates))
        }
        return jsonResponse(makeWorkoutStatsResponse(startDate, endDate, WEEK_DATES))
      }
      return jsonResponse({ detail: 'Not found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const todayCard = await screen.findByTestId('today-summary-card')
    await waitFor(() => {
      expect(within(todayCard).getByText('오늘 운동 요약')).toBeInTheDocument()
    })
    expect(within(todayCard).getByText('오늘 기록')).toBeInTheDocument()
    expect(within(todayCard).getByText('1건')).toBeInTheDocument()
    expect(within(todayCard).getByText('활동 유형')).toBeInTheDocument()
    expect(within(todayCard).getByText('1종')).toBeInTheDocument()
    expect(within(todayCard).getByText('오늘 세트')).toBeInTheDocument()
    expect(within(todayCard).getByText('0세트')).toBeInTheDocument()
    expect(within(todayCard).queryByText('오늘 볼륨')).not.toBeInTheDocument()
    expect(within(todayCard).queryByText('유산소')).not.toBeInTheDocument()

    const dashboard = await screen.findByTestId('stats-dashboard')
    await waitFor(() => {
      expect(within(dashboard).getByTestId('workout-calendar-grid')).toBeInTheDocument()
    })

    // Weekly / Monthly toggle instead of 7일/14일/30일
    expect(within(dashboard).getByRole('button', { name: '주간' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dashboard).getByRole('button', { name: '월간' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(dashboard).queryByRole('button', { name: '14일' })).not.toBeInTheDocument()

    // Old fixed bar charts are removed
    expect(within(dashboard).queryByText('주별 운동 빈도')).not.toBeInTheDocument()
    expect(within(dashboard).queryByText('일별 볼륨 · 세트 추이')).not.toBeInTheDocument()
    expect(within(dashboard).queryByText('부위별 세트 · 볼륨 분포')).not.toBeInTheDocument()
    expect(within(dashboard).queryByText('유산소 · 회복 요약')).not.toBeInTheDocument()

    // Calendar shows activity color dots on active days (12-17, 12-18) and empty on rest days (12-15)
    const calendar = within(dashboard).getByTestId('workout-calendar-grid')
    const day17Btn = within(calendar).getByRole('button', { name: /2026-12-17/ })
    expect(day17Btn.querySelectorAll('[data-activity-color]').length).toBe(2)
    const day15Btn = within(calendar).getByRole('button', { name: /2026-12-15/ })
    expect(day15Btn.querySelectorAll('[data-activity-color]').length).toBe(0)

    // Click 2026-12-17 -> displays selected-day workout entries
    await user.click(day17Btn)
    const dayDetails = within(dashboard).getByTestId('workout-selected-day-entries')
    expect(within(dayDetails).getByText('2026-12-17 운동 내역')).toBeInTheDocument()
    expect(within(dayDetails).getByText('푸시업')).toBeInTheDocument()
    expect(within(dayDetails).getByText('아침 루틴')).toBeInTheDocument()
    expect(within(dayDetails).getByText('수영')).toBeInTheDocument()

    // Click 2026-12-15 (rest day) -> displays rest day notice
    await user.click(day15Btn)
    expect(within(dayDetails).getByText(/휴식일/)).toBeInTheDocument()

    // Period summary KPIs
    expect(within(dashboard).getByText('운동 일수')).toBeInTheDocument()
    expect(within(dashboard).getByText('연속 달성')).toBeInTheDocument()
    expect(within(dashboard).getByText('총 기록')).toBeInTheDocument()
    expect(within(dashboard).getByText('3건')).toBeInTheDocument()

    // Activity breakdown
    const activitySection = within(dashboard).getByTestId('workout-activity-summary')
    expect(within(activitySection).getByText('푸시업')).toBeInTheDocument()
    expect(within(activitySection).getByText('수영')).toBeInTheDocument()
    expect(within(activitySection).getByText(/2회/)).toBeInTheDocument()

    // Consolidated PR card
    const prSection = within(dashboard).getByTestId('workout-benchmark-pr-card')
    expect(within(prSection).getByText('푸시업')).toBeInTheDocument()
    expect(within(prSection).getByText('+10회')).toBeInTheDocument()
    expect(within(prSection).getAllByText('35회')).toHaveLength(2)

    // Switch to 월간 and navigate to previous month
    await user.click(within(dashboard).getByRole('button', { name: '월간' }))
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('start_date=2026-12-01') && u.includes('end_date=2026-12-31'))).toBe(true)
    })
    await user.click(within(dashboard).getByRole('button', { name: '이전 기간' }))
    await waitFor(() => {
      expect(requestedUrls.some((u) => u.includes('start_date=2026-11-01') && u.includes('end_date=2026-11-30'))).toBe(true)
    })
  })

  it('opens AI workout diary modal from workout summary, switches preset, and copies markdown', async () => {
    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })
    const requestedPresets: string[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/200/stats/ai-copy?')) {
        const parsed = new URL(url, 'http://localhost')
        const preset = parsed.searchParams.get('preset') ?? 'last_24h'
        requestedPresets.push(preset)
        return jsonResponse({
          tracker_id: 200,
          preset,
          start_at: '2026-12-14 00:00',
          end_at: '2026-12-20 21:00',
          markdown:
            preset === 'last_7d'
              ? '# 내 운동 운동 일지\n## 요약\n- 운동 일수: 3일 (주 3.0회)'
              : '# 내 운동 운동 일지\n## 요약\n- 운동 일수: 1일 (주 1.0회)',
        })
      }
      if (url.includes('/api/trackers/200/stats?')) {
        return jsonResponse(makeWorkoutStatsResponse())
      }
      return jsonResponse({ detail: 'Not found' }, 404)
    })

    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const todayCard = await screen.findByTestId('today-summary-card')
    const aiCopyBtn = await within(todayCard).findByRole('button', { name: 'AI 운동 복사' })
    await user.click(aiCopyBtn)

    const dialog = await screen.findByRole('dialog', { name: 'AI 상담용 일과 복사' })
    expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('운동 일수: 1일')

    await user.click(within(dialog).getByRole('button', { name: '최근 7일' }))
    await waitFor(() => {
      expect(within(dialog).getByTestId('ai-copy-preview')).toHaveTextContent('운동 일수: 3일')
    })
    expect(requestedPresets).toContain('last_7d')

    await user.click(within(dialog).getByRole('button', { name: '클립보드 복사' }))
    expect(writeText).toHaveBeenCalledWith('# 내 운동 운동 일지\n## 요약\n- 운동 일수: 3일 (주 3.0회)')
  })

  it('renders custom-activity 3-tile today workout summary with sets or duration fallback', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-17T12:00:00+09:00'))

    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })
    let todayScenario: 'sets' | 'duration_only' = 'sets'
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/200/stats?')) {
        const parsed = new URL(url, 'http://localhost')
        const days = parsed.searchParams.get('days')
        if (days === '1' && todayScenario === 'duration_only') {
          return jsonResponse({
            ...makeWorkoutStatsResponse('2026-12-17', '2026-12-17', ['2026-12-17']),
            workout: {
              ...makeWorkoutStatsResponse('2026-12-17', '2026-12-17', ['2026-12-17']).workout!,
              daily: [
                {
                  date: '2026-12-17',
                  label: '12/17',
                  workout_count: 1,
                  total_sets: 0,
                  total_volume_kg: 0,
                  activities: [
                    { activity_type_id: 202, code: 'custom_swim', name: '수영', color: 'sky', count: 1 },
                  ],
                  entries: [
                    {
                      id: 2,
                      activity_type_id: 202,
                      code: 'custom_swim',
                      name: '수영',
                      color: 'sky',
                      started_at: '2026-12-17T19:00:00+09:00',
                      ended_at: '2026-12-17T19:30:00+09:00',
                      duration_minutes: 30,
                      details: { laps: 20 },
                      memo: null,
                    },
                  ],
                },
              ],
            },
          })
        }
        return jsonResponse(makeWorkoutStatsResponse('2026-12-17', '2026-12-17', ['2026-12-17']))
      }
      return jsonResponse({ detail: 'Not found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const todayCard = await screen.findByTestId('today-summary-card')
    await waitFor(() => {
      expect(within(todayCard).getByText('2건')).toBeInTheDocument()
    })
    expect(within(todayCard).getByText('2종')).toBeInTheDocument()
    expect(within(todayCard).getByText('3세트')).toBeInTheDocument()

    todayScenario = 'duration_only'
    await user.click(within(sidebar).getByRole('button', { name: '트래커 설정' }))
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const updatedTodayCard = await screen.findByTestId('today-summary-card')
    await waitFor(() => {
      expect(within(updatedTodayCard).getByText('소요 시간')).toBeInTheDocument()
    })
    expect(within(updatedTodayCard).getByText('30분')).toBeInTheDocument()
    expect(within(updatedTodayCard).getByText('1건')).toBeInTheDocument()
    expect(within(updatedTodayCard).getByText('1종')).toBeInTheDocument()
  })

  it('renders muscle-group set distribution bars, set counts, volume, and share percentage', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-20T12:00:00+09:00'))

    const transport = createInMemoryTrackerTransport({
      trackers: [WORKOUT_TRACKER],
    })
    const baseStats = makeWorkoutStatsResponse()
    const statsWithMuscleGroups = {
      ...baseStats,
      workout: {
        ...baseStats.workout!,
        by_muscle_group: [
          {
            muscle_group_id: 1,
            name: '가슴',
            color: 'rose',
            workout_count: 2,
            total_sets: 8,
            total_volume_kg: 1200,
            share_pct: 80,
          },
          {
            muscle_group_id: 2,
            name: '등',
            color: 'indigo',
            workout_count: 1,
            total_sets: 2,
            total_volume_kg: 0,
            share_pct: 20,
          },
          {
            muscle_group_id: null,
            name: '미지정',
            color: null,
            workout_count: 1,
            total_sets: 0,
            total_volume_kg: 0,
            share_pct: 0,
          },
        ],
      },
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/200/stats?')) {
        return jsonResponse(statsWithMuscleGroups)
      }
      return jsonResponse({ detail: 'Not found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const mgSection = await screen.findByTestId('workout-muscle-group-summary')
    expect(within(mgSection).getByText('부위별 세트 분포')).toBeInTheDocument()
    expect(within(mgSection).getByText('가슴')).toBeInTheDocument()
    expect(within(mgSection).getByText('8세트 · 1,200kg (80%)')).toBeInTheDocument()
    expect(within(mgSection).getByText('등')).toBeInTheDocument()
    expect(within(mgSection).getByText('2세트 (20%)')).toBeInTheDocument()
    expect(within(mgSection).getByText('미지정')).toBeInTheDocument()
    expect(within(mgSection).getByText('0세트 (0%)')).toBeInTheDocument()

    const bars = mgSection.querySelectorAll<HTMLElement>('[data-activity-color="rose"]')
    expect(bars.length).toBeGreaterThanOrEqual(2)
    expect(Array.from(bars).some((el) => el.style.width === '80%')).toBe(true)
    expect(mgSection.querySelector('[data-activity-color="slate"]')).toBeInTheDocument()
  })

  it('formats side and duration_seconds cleanly in daily workout entries without exposing raw keys', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-18T12:00:00+09:00'))

    const ankleTracker: TrackerDetail = {
      ...WORKOUT_TRACKER,
      activity_types: [
        ...WORKOUT_TRACKER.activity_types,
        {
          id: 203,
          tracker_id: 200,
          category: 'workout',
          code: 'custom_ankle',
          name: '발목 스트레칭',
          source_type: 'custom',
          supports_timer: true,
          standalone: true,
          color: 'emerald',
          display_order: 3,
          template_fields: {
            sets: false,
            reps: false,
            duration_seconds: true,
            side: true,
            memo: true,
          },
          field_schema: null,
        },
      ],
    }

    const transport = createInMemoryTrackerTransport({
      trackers: [ankleTracker],
    })
    const statsWithSideAndSeconds: TrackerStatsResponse = {
      tracker_id: 200,
      category: 'workout',
      start_date: '2026-12-14',
      end_date: '2026-12-20',
      days: 7,
      daily: [],
      routine_days: [],
      workout: {
        kpi: {
          active_days: 1,
          streak_days: 1,
          weekly_frequency: 1.0,
          total_workouts: 3,
          total_sets: 0,
          total_volume_kg: 0,
        },
        weekly: [],
        daily: WEEK_DATES.map((d) =>
          d === '2026-12-18'
            ? {
                date: d,
                label: '12/18',
                workout_count: 3,
                total_sets: 0,
                total_volume_kg: 0,
                activities: [
                  {
                    activity_type_id: 203,
                    code: 'custom_ankle',
                    name: '발목 스트레칭',
                    color: 'emerald',
                    count: 3,
                  },
                ],
                entries: [
                  {
                    id: 11,
                    activity_type_id: 203,
                    code: 'custom_ankle',
                    name: '발목 스트레칭',
                    color: 'emerald',
                    started_at: '2026-12-18T08:00:00+09:00',
                    ended_at: '2026-12-18T08:00:00+09:00',
                    duration_minutes: 0,
                    details: { side: '좌', duration_seconds: 30 },
                    memo: null,
                  },
                  {
                    id: 12,
                    activity_type_id: 203,
                    code: 'custom_ankle',
                    name: '발목 스트레칭',
                    color: 'emerald',
                    started_at: '2026-12-18T08:05:00+09:00',
                    ended_at: '2026-12-18T08:05:00+09:00',
                    duration_minutes: 0,
                    details: { side: '우', duration_seconds: 60 },
                    memo: null,
                  },
                  {
                    id: 13,
                    activity_type_id: 203,
                    code: 'custom_ankle',
                    name: '발목 스트레칭',
                    color: 'emerald',
                    started_at: '2026-12-18T08:20:00+09:00',
                    ended_at: '2026-12-18T08:25:00+09:00',
                    duration_minutes: 5,
                    details: { side: '우', duration_seconds: 90 },
                    memo: null,
                  },
                ],
              }
            : {
                date: d,
                label: d.slice(5).replace('-', '/'),
                workout_count: 0,
                total_sets: 0,
                total_volume_kg: 0,
                activities: [],
                entries: [],
              },
        ),
        by_activity_type: [
          {
            activity_type_id: 203,
            code: 'custom_ankle',
            name: '발목 스트레칭',
            color: 'emerald',
            count: 3,
            total_sets: 0,
            total_reps: 0,
            total_volume_kg: 0,
            total_duration_minutes: 3,
            share_pct: 100,
          },
        ],
        benchmarks: [],
      },
    }

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      if (url.includes('/api/trackers/200/stats?')) {
        return jsonResponse(statsWithSideAndSeconds)
      }
      return jsonResponse({ detail: 'Not found' }, 404)
    })

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(
      <TrackerShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        isAdminRoute={false}
        onLogout={vi.fn().mockResolvedValue(undefined)}
        transport={transport}
      />,
    )

    const sidebar = await screen.findByTestId('desktop-sidebar')
    await user.click(within(sidebar).getByRole('button', { name: '요약·통계' }))

    const dayDetails = await screen.findByTestId('workout-selected-day-entries')
    expect(within(dayDetails).getByText('좌측 · 30초')).toBeInTheDocument()
    expect(within(dayDetails).getByText('우측 · 1분')).toBeInTheDocument()
    expect(within(dayDetails).getByText('우측 · 1분 30초')).toBeInTheDocument()
    expect(within(dayDetails).getByText('08:20 ~ 08:25')).toBeInTheDocument()
    expect(within(dayDetails).queryByText(/\(5분\)/)).not.toBeInTheDocument()
    expect(dayDetails.textContent).not.toContain('duration_seconds')
    expect(dayDetails.textContent).not.toContain('side')

    const activitySection = within(await screen.findByTestId('stats-dashboard')).getByTestId(
      'workout-activity-summary',
    )
    expect(within(activitySection).getByText('3회 · 3분 (100%)')).toBeInTheDocument()
    expect(activitySection.textContent).not.toContain('duration_seconds')
    expect(activitySection.textContent).not.toContain('side')
  })
})
