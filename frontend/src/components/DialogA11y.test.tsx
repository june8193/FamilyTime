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

describe('Dialog heading level 1 contract', () => {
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

  it('uses h1 in CreateTrackerModal, AiCopyModal, QuickOrderModal, and ElapsedSummaryConfigModal', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([]))

    const { unmount: u1 } = render(
      <CreateTrackerModal
        currentMemberId={1}
        onClose={vi.fn()}
        onCreated={vi.fn(async () => {})}
      />,
    )
    expect(
      within(screen.getByRole('dialog', { name: '새 트래커 만들기' })).getByRole('heading', {
        level: 1,
        name: '새 트래커 만들기',
      }),
    ).toBeInTheDocument()
    u1()

    const { unmount: u2 } = render(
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
    expect(
      within(screen.getByRole('dialog', { name: 'AI 상담용 일과 복사' })).getByRole('heading', {
        level: 1,
        name: 'AI 상담용 일과 복사',
      }),
    ).toBeInTheDocument()
    u2()

    const { unmount: u3 } = render(
      <QuickOrderModal activityTypes={SAMPLE_TYPES} onSave={vi.fn()} onClose={vi.fn()} />,
    )
    expect(
      within(screen.getByRole('dialog', { name: '기록 순서 변경' })).getByRole('heading', {
        level: 1,
        name: '기록 순서 변경',
      }),
    ).toBeInTheDocument()
    u3()

    render(
      <ElapsedSummaryConfigModal
        open={true}
        options={[{ key: 'sleep', label: '수면' }]}
        initialSelectedKeys={['sleep']}
        onClose={vi.fn()}
        onSaveKeys={vi.fn(async () => null)}
      />,
    )
    expect(
      within(screen.getByRole('dialog', { name: '경과 요약 항목 설정' })).getByRole('heading', {
        level: 1,
        name: '경과 요약 항목 설정',
      }),
    ).toBeInTheDocument()
  })

  it('uses h1 in all 5 destructive confirmation dialogs', async () => {
    const user = userEvent.setup()

    const { unmount: u1 } = render(
      <RestrictedRuleConfirmModal
        activityName="연고"
        rules={[{ ruleId: 1, name: '휴약', timing: null, referenceSubtitle: null, message: null }]}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )
    expect(
      within(screen.getByRole('dialog', { name: '연고 제한 규칙 확인' })).getByRole('heading', {
        level: 1,
        name: '연고 제한 규칙 확인',
      }),
    ).toBeInTheDocument()
    u1()

    const { unmount: u2 } = render(
      <EntryDetailModal
        entry={SAMPLE_ENTRY}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: '삭제' }))
    expect(
      within(screen.getByRole('dialog', { name: '기록을 삭제할까요?' })).getByRole('heading', {
        level: 1,
        name: '기록을 삭제할까요?',
      }),
    ).toBeInTheDocument()
    u2()

    const { unmount: u3 } = render(
      <RevokeApiKeyDialog
        open={true}
        keyName="맥북 MCP"
        keyPrefix="ft_live_abc"
        submitting={false}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(
      within(screen.getByRole('dialog', { name: 'API 키를 폐기할까요?' })).getByRole('heading', {
        level: 1,
        name: 'API 키를 폐기할까요?',
      }),
    ).toBeInTheDocument()
    u3()

    const { unmount: u4 } = render(
      <RevokeOAuthConnectionDialog
        open={true}
        clientName="Claude Desktop"
        submitting={false}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(
      within(screen.getByRole('dialog', { name: 'OAuth 연결을 해제할까요?' })).getByRole('heading', {
        level: 1,
        name: 'OAuth 연결을 해제할까요?',
      }),
    ).toBeInTheDocument()
    u4()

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
    expect(
      within(
        screen.getByRole('dialog', { name: '사전 등록 클라이언트를 삭제할까요?' }),
      ).getByRole('heading', {
        level: 1,
        name: '사전 등록 클라이언트를 삭제할까요?',
      }),
    ).toBeInTheDocument()
  })
})

describe('Destructive confirmation safe cancel autofocus contract', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sets autofocus and focuses the 취소 button in all 5 destructive confirmation dialogs', async () => {
    const user = userEvent.setup()

    const { unmount: u1 } = render(
      <RestrictedRuleConfirmModal
        activityName="연고"
        rules={[{ ruleId: 1, name: '휴약', timing: null, referenceSubtitle: null, message: null }]}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )
    const restrictedCancel = within(
      screen.getByRole('dialog', { name: '연고 제한 규칙 확인' }),
    ).getByRole('button', { name: '취소' })
    expect(restrictedCancel).toHaveAttribute('autofocus')
    expect(restrictedCancel).toHaveFocus()
    u1()

    const { unmount: u2 } = render(
      <EntryDetailModal
        entry={SAMPLE_ENTRY}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )
    await user.click(screen.getByRole('button', { name: '삭제' }))
    const deleteEntryCancel = within(
      screen.getByRole('dialog', { name: '기록을 삭제할까요?' }),
    ).getByRole('button', { name: '취소' })
    expect(deleteEntryCancel).toHaveAttribute('autofocus')
    expect(deleteEntryCancel).toHaveFocus()
    u2()

    const { unmount: u3 } = render(
      <RevokeApiKeyDialog
        open={true}
        keyName="맥북 MCP"
        keyPrefix="ft_live_abc"
        submitting={false}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    const revokeKeyCancel = within(
      screen.getByRole('dialog', { name: 'API 키를 폐기할까요?' }),
    ).getByRole('button', { name: '취소' })
    expect(revokeKeyCancel).toHaveAttribute('autofocus')
    expect(revokeKeyCancel).toHaveFocus()
    u3()

    const { unmount: u4 } = render(
      <RevokeOAuthConnectionDialog
        open={true}
        clientName="Claude Desktop"
        submitting={false}
        onConfirm={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    const revokeOAuthCancel = within(
      screen.getByRole('dialog', { name: 'OAuth 연결을 해제할까요?' }),
    ).getByRole('button', { name: '취소' })
    expect(revokeOAuthCancel).toHaveAttribute('autofocus')
    expect(revokeOAuthCancel).toHaveFocus()
    u4()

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
    const deleteClientCancel = within(
      screen.getByRole('dialog', { name: '사전 등록 클라이언트를 삭제할까요?' }),
    ).getByRole('button', { name: '취소' })
    expect(deleteClientCancel).toHaveAttribute('autofocus')
    expect(deleteClientCancel).toHaveFocus()
  })

  it('does not autofocus input fields inside input/edit dialogs', () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse([]))

    const { unmount: u1 } = render(
      <CreateTrackerModal
        currentMemberId={1}
        onClose={vi.fn()}
        onCreated={vi.fn(async () => {})}
      />,
    )
    const createDialog = screen.getByRole('dialog', { name: '새 트래커 만들기' })
    expect(createDialog.querySelector('input[autofocus], select[autofocus], textarea[autofocus]')).toBeNull()
    u1()

    const { unmount: u2 } = render(
      <EntryDetailModal
        entry={SAMPLE_ENTRY}
        canEdit={true}
        supportsTimer={true}
        onClose={vi.fn()}
        onSave={vi.fn(async () => null)}
        onDelete={vi.fn()}
      />,
    )
    const detailDialog = screen.getByRole('dialog', { name: '수면 상세' })
    expect(detailDialog.querySelector('input[autofocus], select[autofocus], textarea[autofocus]')).toBeNull()
    u2()

    render(
      <ElapsedSummaryConfigModal
        open={true}
        options={[{ key: 'sleep', label: '수면' }]}
        initialSelectedKeys={['sleep']}
        onClose={vi.fn()}
        onSaveKeys={vi.fn(async () => null)}
      />,
    )
    const configDialog = screen.getByRole('dialog', { name: '경과 요약 항목 설정' })
    expect(configDialog.querySelector('input[autofocus], select[autofocus], textarea[autofocus]')).toBeNull()
  })
})
