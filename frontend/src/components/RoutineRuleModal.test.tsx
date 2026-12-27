import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  assertStickyFormModal,
  expectTopAlertWithResetScroll,
} from '../test/assertStickyFormModal'
import type { ActivityTypeItem, RoutineRuleItem } from '../types/tracker'
import { RoutineRuleModal } from './RoutineRuleModal'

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
    display_order: 2,
    field_schema: null,
  },
  {
    id: 6,
    tracker_id: null,
    category: 'babycare',
    code: 'bath',
    name: '목욕',
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    display_order: 3,
    field_schema: null,
  },
  {
    id: 101,
    tracker_id: 100,
    category: 'babycare',
    code: 'custom_snack',
    name: '간식',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    display_order: 3,
    field_schema: [],
  },
  {
    id: 102,
    tracker_id: 100,
    category: 'babycare',
    code: 'custom_play',
    name: '놀이',
    source_type: 'custom',
    supports_timer: false,
    is_active: true,
    display_order: 4,
    field_schema: [
      { key: 'place', label: '장소', type: 'select', required: false, options: ['실내', '야외'] },
    ],
  },
  {
    id: 99,
    tracker_id: 100,
    category: 'babycare',
    code: 'old_activity',
    name: '구활동',
    source_type: 'custom',
    supports_timer: false,
    is_active: false,
    display_order: 5,
    field_schema: null,
  },
]

function makeRule(overrides: Partial<RoutineRuleItem> = {}): RoutineRuleItem {
  return {
    id: 7,
    tracker_id: 100,
    name: '밤잠 후 첫 낮잠',
    intent: 'recommended',
    rule_type: 'elapsed_interval',
    source_activity_type_ids: [1, 102],
    source_activity_filters: {
      '1': { sleep_type: ['밤잠'] },
      '102': { place: ['삭제된옵션', '실내'] },
    },
    target_activity_type_ids: [],
    anchor: 'end_or_start',
    min_minutes: 120,
    max_minutes: 180,
    active_window_start: null,
    active_window_end: null,
    daily_start: null,
    daily_end: null,
    message: '낮잠 시간이에요',
    is_enabled: true,
    display_order: 0,
    created_by: 2,
    updated_by: 2,
    created_at: '2026-12-18T00:00:00Z',
    updated_at: '2026-12-18T00:00:00Z',
    ...overrides,
  }
}

describe('RoutineRuleModal', () => {
  it('binds user inputs, rule-type toggles, and live preview card to compiled create submission', async () => {
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineRuleModal
        open
        initialRule={null}
        activityTypes={ACTIVITY_TYPES}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 추가' })

    // Inactive activity is excluded from checkbox groups
    expect(within(dialog).queryByRole('checkbox', { name: '구활동' })).not.toBeInTheDocument()

    await user.type(within(dialog).getByLabelText('규칙 이름'), '식사 후 간식 제한')
    await user.click(within(dialog).getByRole('radio', { name: '제한' }))
    await user.type(within(dialog).getByLabelText('안내 문구 (선택)'), '조금만 기다려요')

    // Live preview updates via shared RoutineGuideCard
    const preview = within(dialog).getByTestId('routine-rule-preview')
    expect(within(preview).getByText('제한')).toBeInTheDocument()
    expect(within(preview).getByText('식사 후 간식 제한')).toBeInTheDocument()
    expect(within(preview).getByText('조금만 기다려요')).toBeInTheDocument()

    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '분유' }))
    expect(within(preview).getByText('13:00부터')).toBeInTheDocument()
    expect(within(preview).getByText('기준: 분유 (예시 10:00) · 3시간 이후')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('checkbox', { name: '대상 활동 따로 지정' }))
    const targetGroup = within(dialog).getByRole('group', { name: '대상 활동' })
    await user.click(within(targetGroup).getByRole('checkbox', { name: '간식' }))
    expect(
      within(dialog).queryByText('권장 규칙에서는 선택한 대상 활동이 기록되면 안내가 자동으로 해제됩니다.'),
    ).not.toBeInTheDocument()

    await user.click(within(dialog).getByRole('radio', { name: '권장' }))
    expect(
      within(dialog).getByText('권장 규칙에서는 선택한 대상 활동이 기록되면 안내가 자동으로 해제됩니다.'),
    ).toBeInTheDocument()
    await user.click(within(dialog).getByRole('radio', { name: '제한' }))

    // Toggle ruleType to daily_window and back, ensuring elapsed inputs persist
    const minGroup = within(dialog).getByRole('group', { name: '최소 경과' })
    await user.clear(within(minGroup).getByLabelText('시간'))
    await user.type(within(minGroup).getByLabelText('시간'), '2')
    await user.clear(within(minGroup).getByLabelText('분'))
    await user.type(within(minGroup).getByLabelText('분'), '15')

    await user.click(within(dialog).getByRole('radio', { name: '하루 고정 시간대' }))
    expect(within(dialog).queryByRole('group', { name: '최소 경과' })).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText('시작 시각')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('radio', { name: '경과 시간 기반' }))
    const minGroupAgain = within(dialog).getByRole('group', { name: '최소 경과' })
    expect(within(minGroupAgain).getByLabelText('시간')).toHaveValue(2)
    expect(within(minGroupAgain).getByLabelText('분')).toHaveValue(15)

    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1)
    })
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '식사 후 간식 제한',
        intent: 'restricted',
        rule_type: 'elapsed_interval',
        source_activity_type_ids: [3],
        target_activity_type_ids: [101],
        min_minutes: 135,
        message: '조금만 기다려요',
      }),
      null,
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('shows sanitization notices, restores detail filter aria-pressed state, and submits edit payload', async () => {
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineRuleModal
        open
        initialRule={makeRule({
          source_activity_type_ids: [1, 102, 99],
          target_activity_type_ids: [99],
        })}
        activityTypes={ACTIVITY_TYPES}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 편집' })
    expect(within(dialog).getByText(/비활성화된 활동 유형은 선택에서 제외되었습니다/)).toBeInTheDocument()
    expect(
      within(dialog).getByText(/변경되거나 삭제된 세부 옵션 필터는 선택에서 제외되었습니다/),
    ).toBeInTheDocument()

    const sleepFilters = within(dialog).getByRole('group', { name: '수면 세부 필터' })
    expect(within(sleepFilters).getByRole('button', { name: '밤잠' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(sleepFilters).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'false')

    const playFilters = within(dialog).getByRole('group', { name: '놀이 · 장소 세부 필터' })
    expect(within(playFilters).getByRole('button', { name: '실내' })).toHaveAttribute('aria-pressed', 'true')

    // Switch play filter to '전체'
    await user.click(within(playFilters).getByRole('button', { name: '전체' }))
    expect(within(playFilters).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          source_activity_type_ids: [1, 102],
          source_activity_filters: { '1': { sleep_type: ['밤잠'] } },
          target_activity_type_ids: [],
        }),
        7,
      )
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('announces validation and server errors via role="alert" and supports cancel/close', async () => {
    const onSave = vi.fn(async () => '서버 저장 오류')
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineRuleModal
        open
        initialRule={null}
        activityTypes={ACTIVITY_TYPES}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 추가' })

    // Client validation error blocks onSave
    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('규칙 이름을 입력해 주세요.')
    expect(onSave).not.toHaveBeenCalled()

    // Valid inputs -> server error displays role="alert" and keeps dialog open
    await user.type(within(dialog).getByLabelText('규칙 이름'), '수유 권장')
    await user.click(
      within(within(dialog).getByRole('group', { name: '기준 활동' })).getByRole('checkbox', { name: '분유' }),
    )
    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('서버 저장 오류')
    expect(onClose).not.toHaveBeenCalled()

    await user.click(within(dialog).getByRole('button', { name: '취소' }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('supports count_interval creation with 2-stage source/target detail filters, validation, and live preview', async () => {
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineRuleModal
        open
        initialRule={null}
        activityTypes={ACTIVITY_TYPES}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 추가' })
    await user.type(within(dialog).getByLabelText('규칙 이름'), '거품목욕 권장')
    await user.click(within(dialog).getByRole('radio', { name: '횟수 누적 기반' }))

    // Elapsed / daily / separate-target controls are hidden; count_interval controls are visible
    expect(within(dialog).queryByRole('group', { name: '최소 경과' })).not.toBeInTheDocument()
    expect(within(dialog).queryByLabelText('시작 시각')).not.toBeInTheDocument()
    expect(within(dialog).queryByRole('checkbox', { name: '대상 활동 따로 지정' })).not.toBeInTheDocument()
    expect(within(dialog).getByLabelText(/누적 횟수/)).toHaveValue(3)

    // Missing source -> blocked with role="alert"
    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('기준 활동을 1개 이상 선택해 주세요.')

    // Select source 목욕 -> missing target -> blocked
    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '목욕' }))
    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('대상/리셋 활동을 1개 이상 선택해 주세요.')

    // Select target 목욕 (both 전체) -> identical condition blocked
    const targetGroup = within(dialog).getByRole('group', { name: '대상/리셋 활동' })
    await user.click(within(targetGroup).getByRole('checkbox', { name: '목욕' }))
    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '기준 활동과 대상/리셋 활동 조건이 완전히 동일할 수 없습니다.',
    )

    // Select detail filters: source 물목욕, target 거품목욕
    const sourceBathFilters = within(dialog).getByRole('group', { name: '목욕 세부 필터' })
    await user.click(within(sourceBathFilters).getByRole('button', { name: '물목욕' }))
    const targetBathFilters = within(dialog).getByRole('group', { name: '대상 목욕 세부 필터' })
    await user.click(within(targetBathFilters).getByRole('button', { name: '거품목욕' }))

    // Uncheck & re-check target 목욕 clears its previous filter
    await user.click(within(targetGroup).getByRole('checkbox', { name: '목욕' }))
    expect(within(dialog).queryByRole('group', { name: '대상 목욕 세부 필터' })).not.toBeInTheDocument()
    await user.click(within(targetGroup).getByRole('checkbox', { name: '목욕' }))
    const targetBathFiltersAgain = within(dialog).getByRole('group', { name: '대상 목욕 세부 필터' })
    expect(within(targetBathFiltersAgain).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true')

    // Clicking both options (물목욕 + 거품목욕) normalizes to 전체
    await user.click(within(targetBathFiltersAgain).getByRole('button', { name: '거품목욕' }))
    await user.click(within(targetBathFiltersAgain).getByRole('button', { name: '물목욕' }))
    expect(within(targetBathFiltersAgain).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true')

    // Pick 거품목욕 only
    await user.click(within(targetBathFiltersAgain).getByRole('button', { name: '거품목욕' }))

    // Invalid count -> blocked
    const countInput = within(dialog).getByLabelText(/누적 횟수/)
    await user.clear(countInput)
    await user.type(countInput, '100')
    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '누적 횟수는 1~99 사이의 정수로 입력해 주세요.',
    )

    // Valid count 3 + optional active_window + message + preview check
    await user.clear(countInput)
    await user.type(countInput, '3')
    await user.click(within(dialog).getByRole('checkbox', { name: '특정 시간대만 적용' }))
    await user.type(within(dialog).getByLabelText('안내 문구 (선택)'), '거품목욕을 할 시간이에요')

    const preview = within(dialog).getByTestId('routine-rule-preview')
    expect(within(preview).getByText('권장')).toBeInTheDocument()
    expect(within(preview).getByText('3/3회')).toBeInTheDocument()
    expect(within(preview).getByText('목욕(물목욕) 3회 누적 → 목욕(거품목욕)')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '거품목욕 권장',
          intent: 'recommended',
          rule_type: 'count_interval',
          source_activity_type_ids: [6],
          source_activity_filters: { '6': { bath_type: ['물목욕'] } },
          target_activity_type_ids: [6],
          target_activity_filters: { '6': { bath_type: ['거품목욕'] } },
          target_count: 3,
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          active_window_start: '07:00',
          active_window_end: '21:00',
          message: '거품목욕을 할 시간이에요',
        }),
        null,
      )
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('restores target_activity_filters and target_count on count_interval edit and warns on stale custom filters', async () => {
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineRuleModal
        open
        initialRule={makeRule({
          id: 19,
          name: '목욕 후 야외놀이',
          rule_type: 'count_interval',
          source_activity_type_ids: [6],
          source_activity_filters: { '6': { bath_type: ['물목욕'] } },
          target_activity_type_ids: [102],
          target_activity_filters: { '102': { place: ['삭제된장소', '야외'] } },
          target_count: 4,
          anchor: null,
          min_minutes: null,
          max_minutes: null,
        })}
        activityTypes={ACTIVITY_TYPES}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 편집' })
    expect(
      within(dialog).getByText(/변경되거나 삭제된 세부 옵션 필터는 선택에서 제외되었습니다/),
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText(/누적 횟수/)).toHaveValue(4)

    const targetPlayFilters = within(dialog).getByRole('group', { name: '대상 놀이 · 장소 세부 필터' })
    expect(within(targetPlayFilters).getByRole('button', { name: '야외' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          rule_type: 'count_interval',
          target_activity_type_ids: [102],
          target_activity_filters: { '102': { place: ['야외'] } },
          target_count: 4,
        }),
        19,
      )
    })
  })

  it('supports consecutive_days creation with restricted intent lock, validation, detail filters, and rest-card preview', async () => {
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineRuleModal
        open
        initialRule={null}
        activityTypes={ACTIVITY_TYPES}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 추가' })

    await user.type(within(dialog).getByLabelText('규칙 이름'), '야외 놀이 연속 제한')
    await user.click(within(dialog).getByRole('radio', { name: '연속 사용일' }))

    // Intent is locked to 'restricted' and '권장' is disabled with guidance
    expect(within(dialog).getByRole('radio', { name: '제한' })).toBeChecked()
    expect(within(dialog).getByRole('radio', { name: '권장' })).toBeDisabled()
    expect(
      within(dialog).getByText('연속 사용일 규칙은 제한 성격으로만 설정할 수 있습니다.'),
    ).toBeInTheDocument()
    expect(within(dialog).queryByRole('checkbox', { name: '특정 시간대만 적용' })).not.toBeInTheDocument()

    // Select source activity and 2-stage detail filter
    const sourceGroup = within(dialog).getByRole('group', { name: '기준 활동' })
    await user.click(within(sourceGroup).getByRole('checkbox', { name: '놀이' }))
    const playFilters = within(dialog).getByRole('group', { name: '놀이 · 장소 세부 필터' })
    await user.click(within(playFilters).getByRole('button', { name: '야외' }))

    // Invalid max_consecutive_days -> blocked
    const maxDaysInput = within(dialog).getByLabelText('최대 연속 사용 일수')
    const restDaysInput = within(dialog).getByLabelText('필요 휴약 일수')
    await user.clear(maxDaysInput)
    await user.type(maxDaysInput, '91')
    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '최대 연속 사용 일수는 1~90 사이의 정수로 입력해 주세요.',
    )

    await user.clear(maxDaysInput)
    await user.type(maxDaysInput, '5')
    await user.clear(restDaysInput)
    await user.type(restDaysInput, '2')

    // Optional target activity
    await user.click(within(dialog).getByRole('checkbox', { name: '대상 활동 따로 지정' }))
    const targetGroup = within(dialog).getByRole('group', { name: '대상 활동' })
    await user.click(within(targetGroup).getByRole('checkbox', { name: '간식' }))

    await user.type(within(dialog).getByLabelText('안내 문구 (선택)'), '이틀 동안 쉬어가요')

    // Live preview reflects restricted rest-card shape
    const preview = within(dialog).getByTestId('routine-rule-preview')
    expect(within(preview).getByText('제한')).toBeInTheDocument()
    expect(within(preview).getByText('야외 놀이 연속 제한')).toBeInTheDocument()
    expect(within(preview).getByText('휴약 1/2일차')).toBeInTheDocument()
    expect(within(preview).getByText('기준: 놀이(야외) · 최대 5일 연속 → 2일 휴약')).toBeInTheDocument()
    expect(within(preview).getByText('이틀 동안 쉬어가요')).toBeInTheDocument()

    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '야외 놀이 연속 제한',
          intent: 'restricted',
          rule_type: 'consecutive_days',
          source_activity_type_ids: [102],
          source_activity_filters: { '102': { place: ['야외'] } },
          target_activity_type_ids: [101],
          target_activity_filters: {},
          max_consecutive_days: 5,
          rest_days: 2,
          active_window_start: null,
          active_window_end: null,
          message: '이틀 동안 쉬어가요',
        }),
        null,
      )
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('restores consecutive_days fields on edit and submits updated payload', async () => {
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineRuleModal
        open
        initialRule={makeRule({
          id: 31,
          name: '스테로이드 연고',
          intent: 'restricted',
          rule_type: 'consecutive_days',
          source_activity_type_ids: [102],
          source_activity_filters: { '102': { place: ['실내'] } },
          target_activity_type_ids: [],
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          max_consecutive_days: 5,
          rest_days: 2,
          message: '휴약 필요',
        })}
        activityTypes={ACTIVITY_TYPES}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 편집' })
    expect(within(dialog).getByRole('radio', { name: '연속 사용일' })).toBeChecked()
    expect(within(dialog).getByRole('radio', { name: '제한' })).toBeChecked()
    expect(within(dialog).getByRole('radio', { name: '권장' })).toBeDisabled()
    expect(within(dialog).getByLabelText('최대 연속 사용 일수')).toHaveValue(5)
    expect(within(dialog).getByLabelText('필요 휴약 일수')).toHaveValue(2)

    const restDaysInput = within(dialog).getByLabelText('필요 휴약 일수')
    await user.clear(restDaysInput)
    await user.type(restDaysInput, '3')
    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          intent: 'restricted',
          rule_type: 'consecutive_days',
          max_consecutive_days: 5,
          rest_days: 3,
        }),
        31,
      )
    })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('displays Tracker custom drink_type options for alcohol and submits multi_select filter', async () => {
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()
    const user = userEvent.setup()

    const dietActivities: ActivityTypeItem[] = [
      {
        id: 21,
        tracker_id: null,
        category: 'diet',
        code: 'alcohol',
        name: '음주',
        source_type: 'built-in',
        supports_timer: false,
        is_active: true,
        display_order: 3,
        field_schema: null,
        core_field_options: { drink_type: ['소주', '하이볼', '사케'] },
      },
    ]

    render(
      <RoutineRuleModal
        open
        initialRule={null}
        activityTypes={dietActivities}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 추가' })
    await user.type(within(dialog).getByLabelText('규칙 이름'), '하이볼·소주 주의')
    await user.click(within(dialog).getByRole('checkbox', { name: '음주' }))

    const filterGroup = within(dialog).getByRole('group', { name: '음주 세부 필터' })
    expect(within(filterGroup).getByRole('button', { name: '전체' })).toBeInTheDocument()
    expect(within(filterGroup).getByRole('button', { name: '소주' })).toBeInTheDocument()
    expect(within(filterGroup).getByRole('button', { name: '하이볼' })).toBeInTheDocument()
    expect(within(filterGroup).getByRole('button', { name: '사케' })).toBeInTheDocument()
    expect(within(filterGroup).queryByRole('button', { name: '맥주' })).not.toBeInTheDocument()

    await user.click(within(filterGroup).getByRole('button', { name: '하이볼' }))
    await user.click(within(filterGroup).getByRole('button', { name: '사케' }))
    await user.click(within(dialog).getByRole('button', { name: '저장' }))

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          name: '하이볼·소주 주의',
          source_activity_type_ids: [21],
          source_activity_filters: { '21': { drink_type: ['하이볼', '사케'] } },
        }),
        null,
      )
    })
  })

  it('exposes target select, multi_select, and text detail filters for daily_window, clears them on uncheck, and sanitizes stale options on edit', async () => {
    const onSave = vi.fn(async () => null)
    const onClose = vi.fn()
    const user = userEvent.setup()

    const dietActivities: ActivityTypeItem[] = [
      {
        id: 305,
        tracker_id: null,
        category: 'diet',
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        is_active: true,
        display_order: 1,
        field_schema: null,
      },
      {
        id: 304,
        tracker_id: null,
        category: 'diet',
        code: 'alcohol',
        name: '음주',
        source_type: 'built-in',
        supports_timer: false,
        is_active: true,
        display_order: 2,
        field_schema: null,
        core_field_options: { drink_type: ['소주', '맥주', '하이볼'] },
      },
      {
        id: 310,
        tracker_id: 30,
        category: 'diet',
        code: 'custom_drink',
        name: '음료',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        display_order: 3,
        field_schema: [
          { key: 'drink_name', label: '음료명', type: 'text', required: false },
          { key: 'temp', label: '온도', type: 'select', required: false, options: ['아이스', '따뜻함'] },
        ],
      },
    ]

    const { unmount } = render(
      <RoutineRuleModal
        open
        initialRule={null}
        activityTypes={dietActivities}
        presets={[
          {
            id: 1,
            tracker_id: 30,
            activity_type_id: 310,
            field_key: 'drink_name',
            value: '아메리카노',
            display_order: 0,
            created_by: 1,
            created_at: '2026-12-20T00:00:00Z',
            updated_at: '2026-12-20T00:00:00Z',
          },
        ]}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 추가' })
    await user.type(within(dialog).getByLabelText('규칙 이름'), '오후 카페인·낮잠 제한')
    await user.click(within(dialog).getByRole('radio', { name: '제한' }))
    await user.click(within(dialog).getByRole('radio', { name: '하루 고정 시간대' }))
    await user.click(within(dialog).getByRole('checkbox', { name: '대상 활동 따로 지정' }))

    const targetGroup = within(dialog).getByRole('group', { name: '대상 활동' })
    await user.click(within(targetGroup).getByRole('checkbox', { name: '수면' }))
    await user.click(within(targetGroup).getByRole('checkbox', { name: '음주' }))
    await user.click(within(targetGroup).getByRole('checkbox', { name: '음료' }))

    // Select filter
    const sleepFilter = within(dialog).getByRole('group', { name: '대상 수면 세부 필터' })
    expect(within(sleepFilter).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(sleepFilter).getByRole('button', { name: '낮잠' }))
    expect(within(sleepFilter).getByRole('button', { name: '낮잠' })).toHaveAttribute('aria-pressed', 'true')

    // Multi-select filter
    const alcoholFilter = within(dialog).getByRole('group', { name: '대상 음주 세부 필터' })
    await user.click(within(alcoholFilter).getByRole('button', { name: '소주' }))
    await user.click(within(alcoholFilter).getByRole('button', { name: '하이볼' }))

    // Text filter + preset chip
    const drinkNameFilter = within(dialog).getByRole('group', { name: '대상 음료 · 음료명 세부 필터' })
    await user.click(within(drinkNameFilter).getByRole('button', { name: '아메리카노' }))
    expect(within(drinkNameFilter).getByRole('button', { name: '아메리카노' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // Unchecking target activity clears its filter
    await user.click(within(targetGroup).getByRole('checkbox', { name: '음주' }))
    expect(within(dialog).queryByRole('group', { name: '대상 음주 세부 필터' })).not.toBeInTheDocument()

    // Unchecking separate targets hides filter UI and clears filters
    await user.click(within(dialog).getByRole('checkbox', { name: '대상 활동 따로 지정' }))
    expect(within(dialog).queryByRole('group', { name: '대상 수면 세부 필터' })).not.toBeInTheDocument()

    // Re-checking separate targets shows filters reset to '전체'
    await user.click(within(dialog).getByRole('checkbox', { name: '대상 활동 따로 지정' }))
    const sleepFilterReset = within(dialog).getByRole('group', { name: '대상 수면 세부 필터' })
    expect(within(sleepFilterReset).getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(sleepFilterReset).getByRole('button', { name: '낮잠' }))

    await user.click(within(dialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          rule_type: 'daily_window',
          target_activity_type_ids: [305, 310],
          target_activity_filters: {
            '305': { sleep_type: ['낮잠'] },
          },
        }),
        null,
      )
    })
    unmount()

    // Edit mode sanitizes deleted custom option and displays warning notice
    const onSaveEdit = vi.fn(async () => null)
    render(
      <RoutineRuleModal
        open
        initialRule={makeRule({
          id: 55,
          name: '음료 제한',
          intent: 'restricted',
          rule_type: 'daily_window',
          source_activity_type_ids: [],
          source_activity_filters: {},
          target_activity_type_ids: [310],
          target_activity_filters: { '310': { temp: ['삭제된온도', '아이스'] } },
          anchor: null,
          min_minutes: null,
          max_minutes: null,
          daily_start: '14:00',
          daily_end: '21:00',
        })}
        activityTypes={dietActivities}
        onClose={onClose}
        onSave={onSaveEdit}
      />,
    )

    const editDialog = screen.getByRole('dialog', { name: '일과 규칙 편집' })
    expect(
      within(editDialog).getByText(/변경되거나 삭제된 세부 옵션 필터는 선택에서 제외되었습니다/),
    ).toBeInTheDocument()
    const tempFilter = within(editDialog).getByRole('group', { name: '대상 음료 · 온도 세부 필터' })
    expect(within(tempFilter).getByRole('button', { name: '아이스' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(within(editDialog).getByRole('button', { name: '저장' }))
    await waitFor(() => {
      expect(onSaveEdit).toHaveBeenCalledWith(
        expect.objectContaining({
          rule_type: 'daily_window',
          target_activity_type_ids: [310],
          target_activity_filters: { '310': { temp: ['아이스'] } },
        }),
        55,
      )
    })
  })

  it('uses pinned [취소 | 제목 | 저장] header with form association, removes duplicate buttons and ft-safe-bottom, and scrolls alert banner to top on error', async () => {
    const onSave = vi.fn(async () => '일과 규칙 서버 오류')
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <RoutineRuleModal
        open
        initialRule={makeRule({
          source_activity_type_ids: [1, 99],
          target_activity_type_ids: [],
        })}
        activityTypes={ACTIVITY_TYPES}
        onClose={onClose}
        onSave={onSave}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 편집' })
    const { scrollContainer, saveBtn } = assertStickyFormModal(dialog, '일과 규칙 편집')

    // Client validation error places alert first (above warning banners & form) and resets scrollTop to 0
    await user.clear(within(dialog).getByLabelText('규칙 이름'))
    scrollContainer.scrollTop = 260
    await user.click(saveBtn)
    await expectTopAlertWithResetScroll(dialog, scrollContainer, '규칙 이름을 입력해 주세요.')
    expect(onSave).not.toHaveBeenCalled()

    // Server error also places alert first and resets scrollTop to 0
    await user.type(within(dialog).getByLabelText('규칙 이름'), '유효한 규칙')
    scrollContainer.scrollTop = 340
    await user.click(saveBtn)

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledTimes(1)
    })
    await expectTopAlertWithResetScroll(dialog, scrollContainer, '일과 규칙 서버 오류')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('uses borderless subtle fieldsets and compact borderless rounded-lg chips with .ft-touch-target', async () => {
    const user = userEvent.setup()
    render(
      <RoutineRuleModal
        open
        initialRule={null}
        activityTypes={ACTIVITY_TYPES}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: '일과 규칙 추가' })

    const intentFieldset = within(dialog).getByRole('group', { name: '규칙 성격' })
    const typeFieldset = within(dialog).getByRole('group', { name: '규칙 유형' })
    const sourceFieldset = within(dialog).getByRole('group', { name: '기준 활동' })
    const minFieldset = within(dialog).getByRole('group', { name: '최소 경과' })
    for (const fs of [intentFieldset, typeFieldset, sourceFieldset, minFieldset]) {
      expect(fs).toHaveClass('bg-[var(--ft-bg-subtle)]')
      expect(fs).not.toHaveClass('border')
    }

    const sleepCheckbox = within(sourceFieldset).getByRole('checkbox', { name: '수면' })
    const sleepChipLabel = sleepCheckbox.closest('label')!
    expect(sleepChipLabel).toHaveClass('rounded-lg', 'ft-touch-target')
    expect(sleepChipLabel).not.toHaveClass('border', 'rounded-full')

    await user.click(sleepCheckbox)
    const sleepFilterGroup = within(dialog).getByRole('group', { name: '수면 세부 필터' })
    const allChip = within(sleepFilterGroup).getByRole('button', { name: '전체' })
    expect(allChip).toHaveClass('rounded-lg', 'ft-touch-target')
    expect(allChip).not.toHaveClass('rounded-full', 'border')
  })
})
