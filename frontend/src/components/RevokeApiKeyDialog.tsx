import { useId } from 'react'
import { setAutofocusAttribute } from '../utils/autofocus'
import { NativeDialog } from './NativeDialog'

interface RevokeApiKeyDialogProps {
  open: boolean
  keyName: string
  keyPrefix: string
  ownerLabel?: string
  confirmLabel?: string
  submitting: boolean
  onConfirm: () => void
  onClose: () => void
}

export function RevokeApiKeyDialog({
  open,
  keyName,
  keyPrefix,
  ownerLabel,
  confirmLabel = '폐기 확인',
  submitting,
  onConfirm,
  onClose,
}: RevokeApiKeyDialogProps) {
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
          API 키를 폐기할까요?
        </h1>
        <p className="mt-2 text-xs text-[var(--ft-text-secondary)]">
          {ownerLabel ? `${ownerLabel}의 ` : ''}
          <strong className="font-semibold text-[var(--ft-text-primary)]">{keyName}</strong> (
          <code className="font-mono">{keyPrefix}</code>) 키를 폐기하면 이 키로 연결된 MCP 클라이언트는 즉시 인증이 거부됩니다.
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
