import { ActivityIcon } from './ActivityIcon'

export interface BottomSheetSubmitAction {
  formId: string
  label: string
  submitting?: boolean
}

export interface BottomSheetActionHeaderProps {
  titleId: string
  title: string
  iconCode?: string
  dismissLabel: string
  onClose: () => void
  submitAction?: BottomSheetSubmitAction
}

/**
 * Shared pinned bottom-sheet header with `[dismiss | title | submit]` layout.
 * Links the submit button to an external `<form id={submitAction.formId}>` via the HTML5 `form` attribute.
 */
export function BottomSheetActionHeader({
  titleId,
  title,
  iconCode,
  dismissLabel,
  onClose,
  submitAction,
}: BottomSheetActionHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onClose}
        className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)]"
      >
        {dismissLabel}
      </button>
      <div className="flex min-w-0 flex-1 items-center justify-center gap-1.5 text-[var(--ft-text-primary)]">
        {iconCode ? <ActivityIcon code={iconCode} className="h-4 w-4 shrink-0" /> : null}
        <h2 id={titleId} className="truncate text-base font-bold text-[var(--ft-text-primary)]">
          {title}
        </h2>
      </div>
      {submitAction ? (
        <button
          type="submit"
          form={submitAction.formId}
          disabled={submitAction.submitting ?? false}
          className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
        >
          {submitAction.label}
        </button>
      ) : (
        <span aria-hidden="true" className="w-10 shrink-0" />
      )}
    </div>
  )
}
