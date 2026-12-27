import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import { AdminOAuthClientsSection } from './AdminOAuthClientsSection'
import { AiCopyModal } from './AiCopyModal'
import { BottomSheetActionHeader } from './BottomSheetActionHeader'
import { CreateTrackerModal } from './CreateTrackerModal'
import { ElapsedSummaryConfigModal } from './ElapsedSummaryConfigModal'
import { EntryDetailModal } from './EntryDetailModal'
import { NavigationShell } from './NavigationChrome'
import { QuickOrderModal } from './QuickOrderModal'
import { RestrictedRuleConfirmModal } from './RestrictedRuleConfirmModal'
import { RevokeApiKeyDialog } from './RevokeApiKeyDialog'
import { RevokeOAuthConnectionDialog } from './RevokeOAuthConnectionDialog'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const SAMPLE_ENTRY: EntryItem = {
  id: 10,
  tracker_id: 1,
  activity_type_id: 1,
  activity_type_code: 'sleep',
  activity_type_name: '수면',
  started_at: '2026-04-10T13:00:00',
  ended_at: '2026-04-10T14:00:00',
  memo: null,
  details: { sleep_type: '낮잠' },
  created_by: 1,
  created_by_name: '엄마',
  updated_by: null,
  updated_by_name: null,
  deleted_at: null,
  deleted_by: null,
  deleted_by_name: null,
  created_at: '2026-04-10T13:00:00',
  updated_at: '2026-04-10T14:00:00',
}

const SAMPLE_TYPES: ActivityTypeItem[] = [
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
]

function expectDialogH1(name: string): HTMLElement {
  const dialog = screen.getByRole('dialog', { name })
  expect(within(dialog).getByRole('heading', { level: 1, name })).toBeInTheDocument()
  return dialog
}

function expectDestructiveDialogContract(name: string): void {
  const dialog = expectDialogH1(name)
  const cancelBtn = within(dialog).getByRole('button', { name: '취소' })
  expect(cancelBtn).toHaveAttribute('autofocus')
  expect(cancelBtn).toHaveFocus()
}

function expectNoFieldAutofocus(name: string): void {
  const dialog = expectDialogH1(name)
  expect(
    dialog.querySelector('input[autofocus], select[autofocus], textarea[autofocus]'),
  ).toBeNull()
}

describe('Dialog heading level 1 & safe cancel autofocus contract', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('uses h1 in BottomSheetActionHeader for bottom-sheet dialog titles', () => {
    render(
      <BottomSheetActionHeader
        titleId="sheet-h1"
        title="공지 관리"
        dismissLabel="닫기"
        onClose={vi.fn()}
      />,
    )

    expect(screen.getByRole('heading', { level: 1, name: '공지 관리' })).toBeInTheDocument()
  })

  it('uses h1 in mobile tracker switcher bottom sheet dialog', async () => {
    const user = userEvent.setup()
    render(
      <NavigationShell
        member={{ id: 1, email: 'dad@family.org', display_name: '아빠', is_system_admin: false }}
        trackers={[]}
        loadingTrackers={false}
        selectedTrackerId={null}
        activeTracker={null}
        effectiveView="log"
        trackerNavItems={[]}
        mobileNavItems={[]}
        onSelectTracker={vi.fn()}
        onSelectView={vi.fn()}
        onOpenCreateTracker={vi.fn()}
        onLogout={vi.fn(async () => {})}
      >
        <div>본문</div>
      </NavigationShell>,
    )

    await user.click(screen.getByTestId('mobile-tracker-trigger'))
    const dialog = await screen.findByRole('dialog', { name: '트래커 선택' })
    expect(within(dialog).getByRole('heading', { level: 1, name: '트래커 선택' })).toBeInTheDocument()
  })

  it('uses h1 and avoids field autofocus in CreateTrackerModal', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([]))
    render(
      <CreateTrackerModal
        currentMemberId={1}
        onClose={vi.fn()}
        onCreated={vi.fn(async () => {})}
      />,
    )

    expectNoFieldAutofocus('새 트래커 만들기')
  })

  it('uses h1 in AiCopyModal', () => {
    render(
      <AiCopyModal
        trackerId={1}
        initialResult={{
          tracker_id: 1,
          preset: 'last_24h',
          start_at: '2026-04-09T00:00:00Z',
          end_at: '2026-04-10T00:00:00Z',
          markdown: '# 일과',
        }}
        onClose={vi.fn()}
        onCopied={vi.fn()}
      />,
    )

    expectDialogH1('AI 상담용 일과 복사')
  })

  it('uses h1 in QuickOrderModal', () => {
    render(
      <QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={vi.fn()} onClose={vi.fn()} />,
    )

    expectDialogH1('기록 순서 변경')
  })

  it('uses h1 and avoids field autofocus in ElapsedSummaryConfigModal', () => {
    render(
      <ElapsedSummaryConfigModal
        open={true}
        options={[{ key: 'sleep', label: '수면' }]}
        initialSelectedKeys={['sleep']}
        onClose={vi.fn()}
        onSaveKeys={vi.fn(async () => null)}
      />,
    )

    expectNoFieldAutofocus('경과 요약 항목 설정')
  })

  it('uses h1 and autofocuses 취소 in RestrictedRuleConfirmModal', () => {
    render(
      <RestrictedRuleConfirmModal
        activityName="연고"
        rules={[{ ruleId: 1, name: '휴약', timing: null, referenceSubtitle: null, message: null }]}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )

    expectDestructiveDialogContract('연고 제한 규칙 확인')
  })

  it('avoids field autofocus in EntryDetailModal and uses h1 + safe cancel autofocus on delete confirm', async () => {
    const user = userEvent.setup()
    render(
      <EntryDetailModal
        entry={SAMPLE_ENTRY}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )

    expectNoFieldAutofocus('수면 상세')
    await user.click(screen.getByRole('button', { name: '삭제' }))
    expectDestructiveDialogContract('기록을 삭제할까요?')
  })

  it('uses h1 and autofocuses 취소 in RevokeApiKeyDialog', () => {
    render(
      <RevokeApiKeyDialog
        open={true}
        keyName="맥북 MCP"
        keyPrefix="ft_live_abc"
        submitting={false}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    expectDestructiveDialogContract('API 키를 폐기할까요?')
  })

  it('uses h1 and autofocuses 취소 in RevokeOAuthConnectionDialog', () => {
    render(
      <RevokeOAuthConnectionDialog
        open={true}
        clientName="Claude Desktop"
        submitting={false}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )

    expectDestructiveDialogContract('OAuth 연결을 해제할까요?')
  })

  it('uses h1 and autofocuses 취소 in AdminOAuthClientsSection delete dialog', async () => {
    const user = userEvent.setup()
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse([
        {
          id: 7,
          client_id: 'oauth-client-7',
          client_name: 'ChatGPT Connector',
          redirect_uris: ['https://example.com/callback'],
          created_by_member_id: 1,
          created_at: '2026-04-10T00:00:00Z',
        },
      ]),
    )
    render(<AdminOAuthClientsSection />)
    await user.click(await screen.findByRole('button', { name: '삭제' }))
    expectDestructiveDialogContract('사전 등록 클라이언트를 삭제할까요?')
  })
})
