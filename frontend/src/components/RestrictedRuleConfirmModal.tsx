import { useId } from 'react'
import { setAutofocusAttribute } from '../utils/autofocus'
import { ROUTINE_BADGE_META } from '../utils/routineBadgeMeta'
import type { RestrictedRuleWarningItem } from '../utils/routineRules'
import { NativeDialog } from './NativeDialog'

interface RestrictedRuleConfirmModalProps {
  activityName: string
  rules: readonly RestrictedRuleWarningItem[]
  onCancel: () => void
  onConfirm: () => void
}

/** Confirmation warning dialog shown before logging an Entry or starting an Active Timer that matches restricted routine rules. */
export function RestrictedRuleConfirmModal({
  activityName,
  rules,
  onCancel,
  onConfirm,
}: RestrictedRuleConfirmModalProps) {
  const titleId = useId()
  const restrictedMeta = ROUTINE_BADGE_META.restricted

  return (
    <NativeDialog open={true} onClose={onCancel} labelledBy={titleId} className="w-full max-w-md">
      <div className="w-full rounded-2xl border border-[var(--ft-danger-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 ft-text-xs font-bold ${restrictedMeta.badgeClass}`}
            >
              {restrictedMeta.label}
            </span>
            <h1 id={titleId} className="text-base font-bold text-[var(--ft-text-primary)]">
              {activityName} 제한 규칙 확인
            </h1>
          </div>
        </div>

        <p className="mt-2 text-xs text-[var(--ft-text-secondary)]">
          현재 적용 중인 제한 규칙이 있습니다. 내용을 확인한 뒤 기록을 계속할지 선택하세요.
        </p>

        <ul className="mt-4 max-h-72 space-y-2.5 overflow-y-auto">
          {rules.map((rule) => (
            <li
              key={rule.ruleId}
              className={`rounded-xl border px-3.5 py-2.5 ${restrictedMeta.cardContainerClass}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className={`text-sm font-bold ${restrictedMeta.cardTextClass}`}>
                  {rule.name}
                </span>
                {rule.timing && (
                  <span
                    className={`text-xs font-semibold tabular-nums ${restrictedMeta.cardTextClass}`}
                  >
                    {rule.timing}
                  </span>
                )}
              </div>
              {rule.referenceSubtitle && (
                <p className="mt-1 ft-text-xs tabular-nums text-[var(--ft-text-secondary)]">
                  {rule.referenceSubtitle}
                </p>
              )}
              {rule.message && (
                <p className="mt-1 text-xs text-[var(--ft-text-primary)]">{rule.message}</p>
              )}
            </li>
          ))}
        </ul>

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            ref={setAutofocusAttribute}
            onClick={onCancel}
            className="shrink-0 whitespace-nowrap rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-4 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
          >
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--ft-danger-text)] px-4 py-2 text-xs font-bold text-[var(--ft-danger-fg)] hover:opacity-90"
          >
            그래도 기록하기
          </button>
        </div>
      </div>
    </NativeDialog>
  )
}
