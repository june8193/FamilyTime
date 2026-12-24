import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CreateTrackerModal } from './CreateTrackerModal'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('CreateTrackerModal', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows category selector without Subject UI and toggles birth_date only for babycare', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input) === '/api/members/directory') {
        return jsonResponse([
          { id: 1, email: 'dad@family.org', display_name: '아빠' },
          { id: 2, email: 'mom@family.org', display_name: '엄마' },
        ])
      }
      return jsonResponse({}, 404)
    })

    const user = userEvent.setup()
    render(
      <CreateTrackerModal
        currentMemberId={1}
        onClose={vi.fn()}
        onCreated={vi.fn().mockResolvedValue(undefined)}
      />,
    )

    expect(screen.getByRole('heading', { name: '새 트래커 만들기' })).toBeInTheDocument()
    expect(screen.queryByLabelText('대상자 이름')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '기존 대상자 선택' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '새 대상자 만들기' })).not.toBeInTheDocument()

    // Default babycare shows birth_date
    const babycareBtn = screen.getByRole('button', { name: /육아/ })
    const workoutBtn = screen.getByRole('button', { name: /운동/ })
    const generalBtn = screen.getByRole('button', { name: /일반/ })
    expect(babycareBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('생년월일 (선택)')).toBeInTheDocument()

    // Switch to workout -> birth_date hidden
    await user.click(workoutBtn)
    expect(workoutBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByLabelText('생년월일 (선택)')).not.toBeInTheDocument()

    // Switch to general -> birth_date hidden
    await user.click(generalBtn)
    expect(generalBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByLabelText('생년월일 (선택)')).not.toBeInTheDocument()

    // Switch to diet -> birth_date hidden, label is 식단/수면
    const dietBtn = screen.getByRole('button', { name: '식단/수면' })
    await user.click(dietBtn)
    expect(dietBtn).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByLabelText('생년월일 (선택)')).not.toBeInTheDocument()
    expect(screen.getByLabelText('트래커 이름')).toHaveAttribute('placeholder', '예: 내 식단/수면')

    // Switch back to babycare -> birth_date visible
    await user.click(babycareBtn)
    expect(screen.getByLabelText('생년월일 (선택)')).toBeInTheDocument()
  })

  it('submits POST /api/trackers with category, name, conditional birth_date, and shared members', async () => {
    const postPayloads: unknown[] = []
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input)
      if (url === '/api/members/directory') {
        return jsonResponse([
          { id: 1, email: 'dad@family.org', display_name: '아빠' },
          { id: 2, email: 'mom@family.org', display_name: '엄마' },
        ])
      }
      if (url === '/api/trackers' && init?.method === 'POST') {
        postPayloads.push(JSON.parse(String(init.body)))
        return jsonResponse(
          {
            id: 201,
            category: 'workout',
            name: '내 운동',
            birth_date: null,
            my_role: 'Owner',
          },
          201,
        )
      }
      return jsonResponse({}, 404)
    })

    const onCreated = vi.fn().mockResolvedValue(undefined)
    const onClose = vi.fn()
    const user = userEvent.setup()

    render(
      <CreateTrackerModal
        currentMemberId={1}
        onClose={onClose}
        onCreated={onCreated}
      />,
    )

    // Type birth_date while on babycare, then switch to workout -> birth_date must be sent as null
    await user.type(screen.getByLabelText('생년월일 (선택)'), '2026-10-01')
    await user.click(screen.getByRole('button', { name: /운동/ }))
    await user.type(screen.getByLabelText('트래커 이름'), '내 운동')

    const momRoleSelect = await screen.findByLabelText('엄마 역할')
    await user.selectOptions(momRoleSelect, 'Editor')

    await user.click(screen.getByRole('button', { name: '트래커 만들기' }))

    await waitFor(() => {
      expect(postPayloads).toEqual([
        {
          category: 'workout',
          name: '내 운동',
          birth_date: null,
          members: [{ member_id: 2, role: 'Editor' }],
        },
      ])
    })
    expect(onCreated).toHaveBeenCalledWith(201)
    expect(onClose).toHaveBeenCalled()
  })
})
