import { within } from '@testing-library/react'
import { expect } from 'vitest'

/**
 * Verifies the shared sticky `[취소 | 제목 | 저장]` header contract for form bottom sheets:
 * no `.ft-safe-bottom`, external `<button type="submit" form={form.id}>`, no duplicate `닫기`/`취소`/`저장`,
 * and heading/actions placed outside the independent scroll body.
 */
export function assertStickyFormModal(dialog: HTMLElement, headingName: string) {
  expect(dialog.querySelector('.ft-safe-bottom')).toBeNull()

  const form = dialog.querySelector('form')
  expect(form).not.toBeNull()
  expect(form!.id).toBeTruthy()

  const scrollContainer = form!.parentElement!
  expect(scrollContainer).toHaveClass('min-h-0', 'flex-1', 'overflow-y-auto')

  const cancelButtons = within(dialog).getAllByRole('button', { name: '취소' })
  const saveButtons = within(dialog).getAllByRole('button', { name: '저장' })
  expect(cancelButtons).toHaveLength(1)
  expect(saveButtons).toHaveLength(1)
  expect(within(dialog).queryByRole('button', { name: '닫기' })).not.toBeInTheDocument()

  const cancelBtn = cancelButtons[0]
  const saveBtn = saveButtons[0]
  expect(cancelBtn).toHaveClass('shrink-0', 'whitespace-nowrap')
  expect(saveBtn).toHaveClass('shrink-0', 'whitespace-nowrap')
  expect(saveBtn).toHaveAttribute('type', 'submit')
  expect(saveBtn).toHaveAttribute('form', form!.id)
  expect(scrollContainer).not.toContainElement(cancelBtn)
  expect(scrollContainer).not.toContainElement(saveBtn)
  expect(scrollContainer).not.toContainElement(
    within(dialog).getByRole('heading', { name: headingName }),
  )

  return { form: form!, scrollContainer, cancelBtn, saveBtn }
}

/**
 * Verifies a `role="alert"` error banner sits as the first child of the scroll body
 * and `scrollTop` was reset to `0`.
 */
export async function expectTopAlertWithResetScroll(
  dialog: HTMLElement,
  scrollContainer: HTMLElement,
  expectedText: string,
) {
  const alert = await within(dialog).findByRole('alert')
  expect(alert).toHaveTextContent(expectedText)
  expect(scrollContainer.firstElementChild).toBe(alert)
  expect(scrollContainer.scrollTop).toBe(0)
}
