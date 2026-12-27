import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import { getFallbackColorForCode } from '../utils/activityColor'
import { EntryTimeline } from './EntryTimeline'

function makeEntry(overrides: Partial<EntryItem> & { id: number; activity_type_code: string }): EntryItem {
  return {
    tracker_id: 1,
    activity_type_id: overrides.id,
    activity_type_name: overrides.activity_type_code,
    started_at: '2026-04-10T09:00:00Z',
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
    created_at: '2026-04-10T09:00:00Z',
    updated_at: '2026-04-10T09:00:00Z',
    ...overrides,
  }
}

describe('EntryTimeline activity colors', () => {
  it('assigns data-activity-color for sleep (night vs nap), built-in types, and custom types', () => {
    const activityTypes: ActivityTypeItem[] = [
      {
        id: 10,
        tracker_id: 1,
        category: 'babycare',
        code: 'custom_walk',
        name: '산책',
        source_type: 'custom',
        supports_timer: false,
        display_order: 10,
        color: 'violet',
        field_schema: null,
      },
      {
        id: 11,
        tracker_id: 1,
        category: 'babycare',
        code: 'custom_reading',
        name: '독서',
        source_type: 'custom',
        supports_timer: false,
        display_order: 11,
        color: null,
        field_schema: null,
      },
    ]

    const entries: EntryItem[] = [
      makeEntry({ id: 1, activity_type_id: 1, activity_type_code: 'sleep', details: { sleep_type: '밤잠' } }),
      makeEntry({ id: 2, activity_type_id: 1, activity_type_code: 'sleep', details: { sleep_type: '낮잠' } }),
      makeEntry({ id: 3, activity_type_id: 2, activity_type_code: 'formula' }),
      makeEntry({ id: 4, activity_type_id: 3, activity_type_code: 'breastfeeding' }),
      makeEntry({ id: 5, activity_type_id: 4, activity_type_code: 'baby_food' }),
      makeEntry({ id: 6, activity_type_id: 5, activity_type_code: 'diaper' }),
      makeEntry({ id: 7, activity_type_id: 6, activity_type_code: 'medication' }),
      makeEntry({ id: 8, activity_type_id: 7, activity_type_code: 'hospital' }),
      makeEntry({ id: 9, activity_type_id: 8, activity_type_code: 'bath' }),
      makeEntry({ id: 10, activity_type_id: 9, activity_type_code: 'memo' }),
      makeEntry({ id: 11, activity_type_id: 10, activity_type_code: 'custom_walk' }),
      makeEntry({ id: 12, activity_type_id: 11, activity_type_code: 'custom_reading' }),
    ]

    render(
      <EntryTimeline
        entries={entries}
        activityTypes={activityTypes}
        onSelectEntry={vi.fn()}
      />,
    )

    expect(screen.getByTestId('entry-row-1')).toHaveAttribute('data-activity-color', 'indigo')
    expect(screen.getByTestId('entry-row-2')).toHaveAttribute('data-activity-color', 'sky')
    expect(screen.getByTestId('entry-row-3')).toHaveAttribute('data-activity-color', 'amber')
    expect(screen.getByTestId('entry-row-4')).toHaveAttribute('data-activity-color', 'orange')
    expect(screen.getByTestId('entry-row-5')).toHaveAttribute('data-activity-color', 'emerald')
    expect(screen.getByTestId('entry-row-6')).toHaveAttribute('data-activity-color', 'teal')
    expect(screen.getByTestId('entry-row-7')).toHaveAttribute('data-activity-color', 'rose')
    expect(screen.getByTestId('entry-row-8')).toHaveAttribute('data-activity-color', 'red')
    expect(screen.getByTestId('entry-row-9')).toHaveAttribute('data-activity-color', 'cyan')
    expect(screen.getByTestId('entry-row-10')).toHaveAttribute('data-activity-color', 'slate')
    expect(screen.getByTestId('entry-row-11')).toHaveAttribute('data-activity-color', 'violet')
    expect(screen.getByTestId('entry-row-12')).toHaveAttribute(
      'data-activity-color',
      getFallbackColorForCode('custom_reading'),
    )

    const nightSleepRow = screen.getByTestId('entry-row-1')
    expect(nightSleepRow.querySelector('[data-testid="entry-color-bar"]')).toHaveClass(
      'w-1',
      'self-stretch',
      'rounded-full',
      'bg-[var(--ft-at-bar)]',
    )
    expect(nightSleepRow.querySelector('[data-testid="entry-icon-badge"]')).toHaveClass(
      'bg-[var(--ft-at-bg)]',
      'text-[var(--ft-at-fg)]',
    )
  })

  it('prioritizes subtype_colors on EntryTimeline rows and falls back to representative color or nap sky', () => {
    const activityTypes: ActivityTypeItem[] = [
      {
        id: 1,
        tracker_id: 1,
        category: 'babycare',
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 1,
        color: 'violet',
        subtype_colors: { 밤잠: 'pink' },
        field_schema: null,
      },
      {
        id: 2,
        tracker_id: 1,
        category: 'babycare',
        code: 'diaper',
        name: '기저귀',
        source_type: 'built-in',
        supports_timer: false,
        display_order: 2,
        color: 'emerald',
        subtype_colors: { 소변: 'yellow', 대변: 'brown' },
        field_schema: null,
      },
      {
        id: 3,
        tracker_id: 1,
        category: 'babycare',
        code: 'breastfeeding',
        name: '모유수유',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 3,
        color: 'rose',
        subtype_colors: { 좌: 'sky' },
        field_schema: null,
      },
    ]

    const entries: EntryItem[] = [
      makeEntry({ id: 101, activity_type_id: 1, activity_type_code: 'sleep', details: { sleep_type: '밤잠' } }),
      makeEntry({ id: 102, activity_type_id: 1, activity_type_code: 'sleep', details: { sleep_type: '낮잠' } }),
      makeEntry({ id: 103, activity_type_id: 2, activity_type_code: 'diaper', details: { diaper_type: '소변' } }),
      makeEntry({ id: 104, activity_type_id: 2, activity_type_code: 'diaper', details: { diaper_type: '대변' } }),
      makeEntry({ id: 105, activity_type_id: 2, activity_type_code: 'diaper', details: { diaper_type: '혼합' } }),
      makeEntry({ id: 106, activity_type_id: 3, activity_type_code: 'breastfeeding', details: { side: '좌' } }),
      makeEntry({ id: 107, activity_type_id: 3, activity_type_code: 'breastfeeding', details: { side: '우' } }),
    ]

    render(
      <EntryTimeline
        entries={entries}
        activityTypes={activityTypes}
        onSelectEntry={vi.fn()}
      />,
    )

    expect(screen.getByTestId('entry-row-101')).toHaveAttribute('data-activity-color', 'pink')
    expect(screen.getByTestId('entry-row-102')).toHaveAttribute('data-activity-color', 'sky')
    expect(screen.getByTestId('entry-row-103')).toHaveAttribute('data-activity-color', 'yellow')
    expect(screen.getByTestId('entry-row-104')).toHaveAttribute('data-activity-color', 'brown')
    expect(screen.getByTestId('entry-row-105')).toHaveAttribute('data-activity-color', 'emerald')
    expect(screen.getByTestId('entry-row-106')).toHaveAttribute('data-activity-color', 'sky')
    expect(screen.getByTestId('entry-row-107')).toHaveAttribute('data-activity-color', 'rose')
  })

  it('renders inline created_by_name metadata without pill border and truncates long names', () => {
    render(
      <EntryTimeline
        entries={[
          makeEntry({
            id: 201,
            activity_type_id: 1,
            activity_type_code: 'formula',
            activity_type_name: '분유',
            created_by_name: '아주긴가족구성원닉네임테스트',
          }),
        ]}
        activityTypes={[]}
        onSelectEntry={vi.fn()}
        onQuickCopy24h={vi.fn()}
        onOpenCopyModal={vi.fn()}
      />,
    )

    expect(screen.getByRole('heading', { name: '타임라인' })).not.toHaveClass(
      'uppercase',
      'tracking-wider',
    )
    const copyGroup = screen.getByRole('group', { name: '일과 복사' })
    expect(copyGroup).toHaveClass('rounded-xl', 'bg-[var(--ft-bg-subtle)]')
    expect(copyGroup).not.toHaveClass('border', 'overflow-hidden')
    const copyBtn = within(copyGroup).getByRole('button', { name: '일과 복사' })
    expect(copyBtn).toHaveClass('ft-touch-target', 'h-9')
    const periodBtn = within(copyGroup).getByRole('button', { name: '기간' })
    expect(periodBtn).toHaveClass('ft-touch-target', 'h-9')

    const row = screen.getByTestId('entry-row-201')
    const authorMeta = within(row).getByLabelText('작성자: 아주긴가족구성원닉네임테스트')
    expect(authorMeta).toHaveClass('truncate')
    expect(authorMeta).not.toHaveClass('rounded-full', 'border')
  })
})

describe('EntryTimeline author and editor badges', () => {
  it('renders author and editor badges side by side with accessible labels across activity types when updated by a different member', () => {
    const entries: EntryItem[] = [
      makeEntry({
        id: 401,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T22:00:00Z',
        ended_at: '2026-04-11T06:30:00Z',
        created_by: 1,
        created_by_name: '엄마',
        updated_by: 2,
        updated_by_name: '아빠',
      }),
      makeEntry({
        id: 402,
        activity_type_id: 2,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        created_by: 2,
        created_by_name: '아빠',
        updated_by: 1,
        updated_by_name: '엄마',
      }),
      makeEntry({
        id: 403,
        activity_type_id: 5,
        activity_type_code: 'diaper',
        activity_type_name: '기저귀',
        created_by: 1,
        created_by_name: '엄마',
        updated_by: 3,
        updated_by_name: '할머니',
      }),
      makeEntry({
        id: 404,
        activity_type_id: 6,
        activity_type_code: 'strength',
        activity_type_name: '근력 운동',
        created_by: 1,
        created_by_name: '엄마',
        updated_by: 2,
        updated_by_name: '아빠',
      }),
    ]

    render(
      <EntryTimeline
        entries={entries}
        activityTypes={[]}
        onSelectEntry={vi.fn()}
      />,
    )

    for (const [id, author, editor] of [
      [401, '엄마', '아빠'],
      [402, '아빠', '엄마'],
      [403, '엄마', '할머니'],
      [404, '엄마', '아빠'],
    ] as const) {
      const row = screen.getByTestId(`entry-row-${id}`)
      const authorBadge = within(row).getByLabelText(`작성자: ${author}`)
      const editorBadge = within(row).getByLabelText(`수정자: ${editor}`)

      expect(authorBadge).toHaveTextContent(author)
      expect(editorBadge).toHaveTextContent(editor)
      expect(authorBadge).toHaveAttribute('title', `작성자: ${author}`)
      expect(editorBadge).toHaveAttribute('title', `수정자: ${editor}`)
      expect(
        authorBadge.compareDocumentPosition(editorBadge) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
    }
  })

  it('renders only a single author badge when editor matches author, updated_by_name is null, or IDs fall back to name comparison', () => {
    const entries: EntryItem[] = [
      makeEntry({
        id: 411,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        created_by: 1,
        created_by_name: '엄마',
        updated_by: 1,
        updated_by_name: '엄마',
      }),
      makeEntry({
        id: 412,
        activity_type_id: 2,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        created_by: 1,
        created_by_name: '엄마',
        updated_by: 2,
        updated_by_name: null,
      }),
      makeEntry({
        id: 413,
        activity_type_id: 3,
        activity_type_code: 'diaper',
        activity_type_name: '기저귀',
        created_by: null,
        created_by_name: '엄마',
        updated_by: null,
        updated_by_name: '엄마',
      }),
      makeEntry({
        id: 414,
        activity_type_id: 4,
        activity_type_code: 'bath',
        activity_type_name: '목욕',
        created_by: null,
        created_by_name: '엄마',
        updated_by: null,
        updated_by_name: '아빠',
      }),
      makeEntry({
        id: 415,
        activity_type_id: 5,
        activity_type_code: 'memo',
        activity_type_name: '메모',
        created_by: null,
        created_by_name: null,
        updated_by: 2,
        updated_by_name: '아빠',
      }),
    ]

    render(
      <EntryTimeline
        entries={entries}
        activityTypes={[]}
        onSelectEntry={vi.fn()}
      />,
    )

    for (const id of [411, 412, 413]) {
      const row = screen.getByTestId(`entry-row-${id}`)
      expect(within(row).getByLabelText('작성자: 엄마')).toBeInTheDocument()
      expect(within(row).queryByLabelText(/^수정자:/)).not.toBeInTheDocument()
      expect(within(row).queryByTestId('entry-member-badges')).not.toBeInTheDocument()
    }

    const fallbackDiffRow = screen.getByTestId('entry-row-414')
    expect(within(fallbackDiffRow).getByLabelText('작성자: 엄마')).toBeInTheDocument()
    expect(within(fallbackDiffRow).getByLabelText('수정자: 아빠')).toBeInTheDocument()

    const noAuthorRow = screen.getByTestId('entry-row-415')
    expect(within(noAuthorRow).queryByLabelText(/^작성자:/)).not.toBeInTheDocument()
    expect(within(noAuthorRow).queryByLabelText(/^수정자:/)).not.toBeInTheDocument()
  })

  it('truncates long author and editor badges side by side without wrapping on narrow mobile widths', () => {
    render(
      <EntryTimeline
        entries={[
          makeEntry({
            id: 421,
            activity_type_id: 1,
            activity_type_code: 'sleep',
            activity_type_name: '수면',
            created_by: 1,
            created_by_name: '아주긴작성자닉네임테스트',
            updated_by: 2,
            updated_by_name: '아주긴수정자닉네임테스트',
          }),
        ]}
        activityTypes={[]}
        onSelectEntry={vi.fn()}
      />,
    )

    const row = screen.getByTestId('entry-row-421')
    const badgeGroup = within(row).getByTestId('entry-member-badges')
    const authorBadge = within(row).getByLabelText('작성자: 아주긴작성자닉네임테스트')
    const editorBadge = within(row).getByLabelText('수정자: 아주긴수정자닉네임테스트')

    expect(badgeGroup).toHaveClass('inline-flex', 'min-w-0', 'items-center')
    expect(authorBadge).toHaveClass('min-w-0', 'truncate')
    expect(editorBadge).toHaveClass('min-w-0', 'truncate')
    expect(authorBadge).not.toHaveClass('rounded-full', 'border')
    expect(editorBadge).not.toHaveClass('rounded-full', 'border')
  })
})

describe('EntryTimeline duration display', () => {
  it('displays formatted duration in parentheses for timer-capable entries when ended_at > started_at', () => {
    const activityTypes: ActivityTypeItem[] = [
      {
        id: 1,
        tracker_id: null,
        category: 'babycare',
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 1,
        field_schema: null,
      },
      {
        id: 2,
        tracker_id: null,
        category: 'babycare',
        code: 'formula',
        name: '분유',
        source_type: 'built-in',
        supports_timer: false,
        display_order: 2,
        field_schema: null,
      },
    ]

    const entries: EntryItem[] = [
      makeEntry({
        id: 201,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T13:00:00',
        ended_at: '2026-04-10T14:20:00',
        details: { sleep_type: '낮잠' },
      }),
      makeEntry({
        id: 202,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T11:40:00',
        ended_at: '2026-04-10T11:55:00',
      }),
      makeEntry({
        id: 203,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T10:00:00',
        ended_at: '2026-04-10T12:00:00',
      }),
      makeEntry({
        id: 204,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T22:10:00',
        ended_at: '2026-04-11T07:05:00',
      }),
      makeEntry({
        id: 205,
        activity_type_id: 2,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-04-10T09:00:00',
        ended_at: '2026-04-10T09:20:00',
      }),
      makeEntry({
        id: 206,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T09:00:00',
        ended_at: '2026-04-10T09:00:25',
      }),
      makeEntry({
        id: 207,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T09:00:00',
        ended_at: '2026-04-10T09:00:40',
      }),
      makeEntry({
        id: 208,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T09:00:00',
        ended_at: null,
      }),
      makeEntry({
        id: 209,
        activity_type_id: 2,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-04-10T09:00:00',
        ended_at: '2026-04-10T09:00:00',
      }),
      makeEntry({
        id: 210,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T09:10:00',
        ended_at: '2026-04-10T09:11:00',
      }),
      makeEntry({
        id: 211,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T09:12:00',
        ended_at: '2026-04-10T09:13:30',
      }),
      makeEntry({
        id: 212,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T09:15:00',
        ended_at: '2026-04-10T09:24:59',
      }),
      makeEntry({
        id: 213,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T09:25:00',
        ended_at: '2026-04-10T09:35:00',
      }),
      makeEntry({
        id: 214,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T09:40:00',
        ended_at: '2026-04-10T09:52:20',
      }),
    ]

    render(
      <EntryTimeline
        entries={entries}
        activityTypes={activityTypes}
        onSelectEntry={vi.fn()}
      />,
    )

    expect(within(screen.getByTestId('entry-row-201')).getByText('13:00 ~ 14:20 (1시간 20분)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-202')).getByText('11:40 ~ 11:55 (15분)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-203')).getByText('10:00 ~ 12:00 (2시간)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-204')).getByText('22:10 ~ 07:05 (8시간 55분)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-205')).getByText('09:00')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-206')).getByText('09:00 ~ 09:00 (25초)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-207')).getByText('09:00 ~ 09:00 (40초)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-208')).getByText('09:00 ~ 진행 중')).toBeInTheDocument()
    const ongoingBadge = within(screen.getByTestId('entry-row-208')).getByTestId('entry-in-progress-badge')
    expect(ongoingBadge).toHaveTextContent('진행 중')
    expect(ongoingBadge).toHaveClass('rounded-md')
    expect(ongoingBadge).not.toHaveClass('rounded-full', 'border')
    expect(within(screen.getByTestId('entry-row-209')).getByText('09:00')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-209')).queryByTestId('entry-in-progress-badge')).not.toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-210')).getByText('09:10 ~ 09:11 (1분)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-211')).getByText('09:12 ~ 09:13 (1분 30초)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-212')).getByText('09:15 ~ 09:24 (9분 59초)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-213')).getByText('09:25 ~ 09:35 (10분)')).toBeInTheDocument()
    expect(within(screen.getByTestId('entry-row-214')).getByText('09:40 ~ 09:52 (12분)')).toBeInTheDocument()
  })

  it('renders only single HH:mm for non-timer entries even when ended_at !== started_at', () => {
    const activityTypes: ActivityTypeItem[] = [
      {
        id: 1,
        tracker_id: null,
        category: 'babycare',
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 1,
        field_schema: null,
      },
      {
        id: 2,
        tracker_id: null,
        category: 'babycare',
        code: 'formula',
        name: '분유',
        source_type: 'built-in',
        supports_timer: false,
        display_order: 2,
        field_schema: null,
      },
    ]

    const entries: EntryItem[] = [
      makeEntry({
        id: 301,
        activity_type_id: 2,
        activity_type_code: 'formula',
        activity_type_name: '분유',
        started_at: '2026-04-10T06:30:00',
        ended_at: '2026-04-10T09:30:00',
      }),
      makeEntry({
        id: 302,
        activity_type_id: 1,
        activity_type_code: 'sleep',
        activity_type_name: '수면',
        started_at: '2026-04-10T13:00:00',
        ended_at: '2026-04-10T14:20:00',
      }),
    ]

    render(
      <EntryTimeline
        entries={entries}
        activityTypes={activityTypes}
        onSelectEntry={vi.fn()}
      />,
    )

    const formulaRow = screen.getByTestId('entry-row-301')
    expect(within(formulaRow).getByText('06:30')).toBeInTheDocument()
    expect(within(formulaRow).queryByText(/~/)).not.toBeInTheDocument()
    expect(within(formulaRow).queryByText(/시간/)).not.toBeInTheDocument()

    expect(
      within(screen.getByTestId('entry-row-302')).getByText('13:00 ~ 14:20 (1시간 20분)'),
    ).toBeInTheDocument()
  })

  it('disables detail click and shows subtle syncing indicator for entries in pendingEntryIds', () => {
    const onSelectEntry = vi.fn()
    render(
      <EntryTimeline
        entries={[
          makeEntry({
            id: -1,
            activity_type_id: 2,
            activity_type_code: 'formula',
            activity_type_name: '분유',
            started_at: '2026-04-10T09:00:00Z',
          }),
        ]}
        activityTypes={[]}
        pendingEntryIds={new Set([-1])}
        onSelectEntry={onSelectEntry}
      />,
    )

    const row = screen.getByTestId('entry-row--1')
    expect(row).toBeDisabled()
    expect(row).toHaveAttribute('data-pending', 'true')
    expect(within(row).getByText(/동기화 중/)).toBeInTheDocument()
  })

  it('triggers onLoadMore when bottom IntersectionObserver sentinel intersects, shows loading state, and offers retry button on error', () => {
    let observerCallback = null as IntersectionObserverCallback | null
    const observeSpy = vi.fn()
    const disconnectSpy = vi.fn()
    const originalIO = globalThis.IntersectionObserver

    class MockIntersectionObserver implements IntersectionObserver {
      readonly root = null
      readonly rootMargin = ''
      readonly scrollMargin = ''
      readonly thresholds = []
      constructor(cb: IntersectionObserverCallback) {
        observerCallback = cb
      }
      observe = observeSpy
      unobserve = vi.fn()
      disconnect = disconnectSpy
      takeRecords = () => []
    }
    globalThis.IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver

    try {
      const onLoadMore = vi.fn()
      const entries = [makeEntry({ id: 1, activity_type_id: 1, activity_type_code: 'formula' })]

      const { rerender } = render(
        <EntryTimeline
          entries={entries}
          activityTypes={[]}
          hasMore={true}
          loadingMore={false}
          loadMoreError={null}
          onLoadMore={onLoadMore}
          onSelectEntry={vi.fn()}
        />,
      )

      const sentinel = screen.getByTestId('timeline-load-more-sentinel')
      expect(observeSpy).toHaveBeenCalledWith(sentinel)

      observerCallback?.(
        [{ isIntersecting: true, target: sentinel } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      )
      expect(onLoadMore).toHaveBeenCalledTimes(1)

      rerender(
        <EntryTimeline
          entries={entries}
          activityTypes={[]}
          hasMore={true}
          loadingMore={true}
          loadMoreError={null}
          onLoadMore={onLoadMore}
          onSelectEntry={vi.fn()}
        />,
      )
      expect(screen.getByText(/이전 기록을 불러오는 중/)).toBeInTheDocument()

      rerender(
        <EntryTimeline
          entries={entries}
          activityTypes={[]}
          hasMore={true}
          loadingMore={false}
          loadMoreError="네트워크 오류"
          onLoadMore={onLoadMore}
          onSelectEntry={vi.fn()}
        />,
      )
      expect(screen.getByText('네트워크 오류')).toBeInTheDocument()
      const retryBtn = screen.getByRole('button', { name: '다시 시도' })
      retryBtn.click()
      expect(onLoadMore).toHaveBeenCalledTimes(2)
    } finally {
      globalThis.IntersectionObserver = originalIO
    }
  })

  it('renders custom workout cards with sets, total volume, and custom fields', () => {
    const workoutActivityTypes: ActivityTypeItem[] = [
      {
        id: 1,
        tracker_id: 1,
        category: 'workout',
        code: 'bench_press',
        name: '벤치프레스',
        source_type: 'custom',
        supports_timer: true,
        is_active: true,
        display_order: 1,
        color: null,
        copy_previous_entry: false,
        template_fields: { sets: true, reps: false, memo: true },
        field_schema: [
          { key: 'body_part', label: '부위', type: 'select', required: false, options: ['가슴', '등'] },
        ],
      },
      {
        id: 2,
        tracker_id: 1,
        category: 'workout',
        code: 'running',
        name: '러닝',
        source_type: 'custom',
        supports_timer: true,
        is_active: true,
        display_order: 2,
        color: null,
        copy_previous_entry: false,
        field_schema: [
          { key: 'distance_km', label: '거리', type: 'number', required: false, unit: 'km' },
          { key: 'calories_kcal', label: '칼로리', type: 'number', required: false, unit: 'kcal' },
        ],
      },
      {
        id: 3,
        tracker_id: 1,
        category: 'workout',
        code: 'foam_roller',
        name: '폼롤러',
        source_type: 'custom',
        supports_timer: true,
        is_active: true,
        display_order: 3,
        color: null,
        copy_previous_entry: false,
        template_fields: { sets: false, reps: false, memo: true },
        field_schema: null,
      },
    ]

    const entries: EntryItem[] = [
      makeEntry({
        id: 101,
        activity_type_id: 1,
        activity_type_code: 'bench_press',
        activity_type_name: '벤치프레스',
        started_at: '2026-12-19T08:00:00Z',
        ended_at: '2026-12-19T08:40:00Z',
        details: {
          body_part: '가슴',
          sets: [
            { weight_kg: 60, reps: 10 },
            { weight_kg: 80, reps: 8 },
          ],
        },
      }),
      makeEntry({
        id: 102,
        activity_type_id: 2,
        activity_type_code: 'running',
        activity_type_name: '러닝',
        started_at: '2026-12-19T09:00:00Z',
        ended_at: '2026-12-19T09:30:00Z',
        details: { distance_km: 5.2, calories_kcal: 320 },
      }),
      makeEntry({
        id: 103,
        activity_type_id: 3,
        activity_type_code: 'foam_roller',
        activity_type_name: '폼롤러',
        started_at: '2026-12-19T09:40:00Z',
        ended_at: '2026-12-19T09:50:00Z',
        memo: '하체 이완',
        details: {},
      }),
    ]

    render(
      <EntryTimeline
        entries={entries}
        activityTypes={workoutActivityTypes}
        onSelectEntry={vi.fn()}
      />,
    )

    const benchRow = screen.getByTestId('entry-row-101')
    expect(within(benchRow).getByText('벤치프레스')).toBeInTheDocument()
    expect(within(benchRow).getByText(/2세트 · 1,240kg · 가슴/)).toBeInTheDocument()

    const runningRow = screen.getByTestId('entry-row-102')
    expect(within(runningRow).getByText(/5\.2km · 320kcal/)).toBeInTheDocument()

    const stretchRow = screen.getByTestId('entry-row-103')
    expect(within(stretchRow).getByText(/하체 이완/)).toBeInTheDocument()
  })

  it('renders HH:mm ~ 진행 중 and highlighted 진행 중 badge only for ongoing timer-supporting entries', () => {
    const activityTypes: ActivityTypeItem[] = [
      {
        id: 1,
        tracker_id: null,
        category: 'babycare',
        code: 'sleep',
        name: '수면',
        source_type: 'built-in',
        supports_timer: true,
        display_order: 1,
        field_schema: null,
      },
      {
        id: 2,
        tracker_id: null,
        category: 'babycare',
        code: 'formula',
        name: '분유',
        source_type: 'built-in',
        supports_timer: false,
        display_order: 2,
        field_schema: null,
      },
    ]

    const ongoingSleep = makeEntry({
      id: 401,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-04-10T09:15:00',
      ended_at: null,
    })
    const completedSleep = makeEntry({
      id: 402,
      activity_type_id: 1,
      activity_type_code: 'sleep',
      activity_type_name: '수면',
      started_at: '2026-04-10T10:00:00',
      ended_at: '2026-04-10T11:00:00',
    })
    const pointFormula = makeEntry({
      id: 403,
      activity_type_id: 2,
      activity_type_code: 'formula',
      activity_type_name: '분유',
      started_at: '2026-04-10T12:30:00',
      ended_at: null,
    })

    const onSelectEntry = vi.fn()
    render(
      <EntryTimeline
        entries={[ongoingSleep, completedSleep, pointFormula]}
        activityTypes={activityTypes}
        onSelectEntry={onSelectEntry}
      />,
    )

    const ongoingRow = screen.getByTestId('entry-row-401')
    expect(within(ongoingRow).getByText('09:15 ~ 진행 중')).toBeInTheDocument()
    const badge = within(ongoingRow).getByTestId('entry-in-progress-badge')
    expect(badge).toHaveTextContent('진행 중')
    expect(badge.querySelector('.animate-pulse')).not.toBeNull()

    ongoingRow.click()
    expect(onSelectEntry).toHaveBeenCalledWith(ongoingSleep)

    const completedRow = screen.getByTestId('entry-row-402')
    expect(within(completedRow).queryByText(/진행 중/)).not.toBeInTheDocument()
    expect(within(completedRow).queryByTestId('entry-in-progress-badge')).not.toBeInTheDocument()

    const pointRow = screen.getByTestId('entry-row-403')
    expect(within(pointRow).getByText('12:30')).toBeInTheDocument()
    expect(within(pointRow).queryByText(/진행 중/)).not.toBeInTheDocument()
    expect(within(pointRow).queryByTestId('entry-in-progress-badge')).not.toBeInTheDocument()
  })
})
