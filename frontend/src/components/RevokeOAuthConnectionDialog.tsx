import { useId } from 'react'
import { setAutofocusAttribute } from '../utils/autofocus'
import { NativeDialog } from './NativeDialog'

interface RevokeOAuthConnectionDialogProps {
  open: boolean
  clientName: string
  ownerLabel?: string
  confirmLabel?: string
  submitting: boolean
  onConfirm: () => void
  onClose: () => void
}

export function RevokeOAuthConnectionDialog({
  open,
  clientName,
  ownerLabel,
  confirmLabel = '연결 해제 확인',
  submitting,
  onConfirm,
  onClose,
}: RevokeOAuthConnectionDialogProps) {
  const titleId = useId()

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      labelledBy={titleId}
      lightDismiss={!submitting}
      className="w-full max-w-sm"
    >
      <div className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-xl">
        <h1 id={titleId} className="text-sm font-semibold text-[var(--ft-text-primary)]">
          OAuth 연결을 해제할까요?
        </h1>
        <p className="mt-2 text-xs text-[var(--ft-text-secondary)]">
          {ownerLabel ? `${ownerLabel}의 ` : ''}
          <strong className="font-semibold text-[var(--ft-text-primary)]">{clientName}</strong>{' '}
          연결을 해제하면 발급된 Access/Refresh 토큰이 즉시 폐기되어 MCP 접근이 차단됩니다.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            ref={setAutofocusAttribute}
            disabled={submitting}
            onClick={onClose}
            className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
          >
            취소
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className="rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-danger-text)] hover:opacity-90 disabled:opacity-50"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </NativeDialog>
  )
}
