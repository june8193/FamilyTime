import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RestrictedRuleConfirmModal } from './RestrictedRuleConfirmModal'
import type { RestrictedRuleWarningItem } from '../utils/routineRules'

const SAMPLE_RULES: RestrictedRuleWarningItem[] = [
  {
    ruleId: 10,
    name: '스테로이드 연고 휴약',
    timing: '휴약 1/2일차 · 12/20부터 사용 가능',
    referenceSubtitle: '기준: 연고 (어제 21:00)',
    message: '이틀간 휴약이 필요합니다.',
  },
  {
    ruleId: 11,
    name: '야간 사용 제한',
    timing: '21:00 ~ 07:00',
    referenceSubtitle: null,
    message: null,
  },
]

describe('RestrictedRuleConfirmModal', () => {
  it('renders an accessible dialog with matched rule names, timings, reference subtitles, and messages', () => {
    render(
      <RestrictedRuleConfirmModal
        activityName="연고"
        rules={SAMPLE_RULES}
        onCancel={vi.fn()}
        onConfirm={vi.fn()}
      />,
    )

    const dialog = screen.getByRole('dialog', { name: /연고 제한 규칙 확인/i })
    expect(dialog).toBeInTheDocument()
    expect(dialog.tagName).toBe('DIALOG')

    expect(screen.getByText('스테로이드 연고 휴약')).toBeInTheDocument()
    expect(screen.getByText('휴약 1/2일차 · 12/20부터 사용 가능')).toBeInTheDocument()
    expect(screen.getByText('기준: 연고 (어제 21:00)')).toBeInTheDocument()
    expect(screen.getByText('이틀간 휴약이 필요합니다.')).toBeInTheDocument()

    expect(screen.getByText('야간 사용 제한')).toBeInTheDocument()
    expect(screen.getByText('21:00 ~ 07:00')).toBeInTheDocument()
  })

  it('calls onCancel on 취소 and onConfirm on 그래도 기록하기', async () => {
    const user = userEvent.setup()
    const onCancel = vi.fn()
    const onConfirm = vi.fn()

    render(
      <RestrictedRuleConfirmModal
        activityName="연고"
        rules={SAMPLE_RULES}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    await user.click(screen.getByRole('button', { name: '취소' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(onConfirm).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '그래도 기록하기' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })
})
