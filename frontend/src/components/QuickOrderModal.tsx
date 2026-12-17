import { useId, useRef, useState } from 'react'
import type { ActivityTypeItem } from '../types/tracker'
import { ActivityIcon } from './ActivityIcon'
import { NativeDialog } from './NativeDialog'

interface QuickOrderModalProps {
  activityTypes: ActivityTypeItem[]
  onSave: (orderedCodes: string[]) => void
  onClose: () => void
}

type ViewTransitionElement = HTMLUListElement & {
  startViewTransition?: (callback: () => void) => void
}

export function QuickOrderModal({ activityTypes, onSave, onClose }: QuickOrderModalProps) {
  const titleId = useId()
  const listRef = useRef<HTMLUListElement | null>(null)
  const [items, setItems] = useState<ActivityTypeItem[]>(activityTypes)
  const [statusMessage, setStatusMessage] = useState('')

  const moveItem = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta
    if (nextIndex < 0 || nextIndex >= items.length) return
    const moved = items[index]
    const nextItems = items.toSpliced(index, 1).toSpliced(nextIndex, 0, moved)

    const applyOrder = () => {
      setItems(nextItems)
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const scopedList = listRef.current as ViewTransitionElement | null
    const doc = document as Document & { startViewTransition?: (callback: () => void) => void }

    if (!prefersReducedMotion) {
      if (scopedList && typeof scopedList.startViewTransition === 'function') {
        scopedList.startViewTransition(applyOrder)
      } else if (typeof doc.startViewTransition === 'function') {
        doc.startViewTransition(applyOrder)
      } else {
        applyOrder()
      }
    } else {
      applyOrder()
    }

    setStatusMessage(`${moved.name} 항목을 ${nextIndex + 1}번째로 이동했습니다.`)
  }

  return (
    <NativeDialog
      open={true}
      onClose={onClose}
      labelledBy={titleId}
      lightDismiss
      className="w-full max-w-sm"
    >
      <div className="w-full rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-5 text-[var(--ft-text-primary)] shadow-xl">
        <h2 id={titleId} className="text-base font-bold text-[var(--ft-text-primary)]">
          퀵액션 순서 변경
        </h2>
        <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
          자주 쓰는 활동 유형을 위쪽으로 이동해 저장하세요.
        </p>

        <p role="status" className="visually-hidden">
          {statusMessage}
        </p>

        <ul ref={listRef} className="mt-4 max-h-80 space-y-2 overflow-y-auto">
          {items.map((item, idx) => (
            <li
              key={item.id}
              data-testid={`reorder-item-${item.code}`}
              className="ft-reorder-item flex items-center justify-between rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-[var(--ft-text-primary)]">
                <ActivityIcon code={item.code} className="h-4 w-4" />
                {item.name}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                  className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs font-medium text-[var(--ft-text-secondary)] disabled:opacity-40"
                >
                  위로
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={() => moveItem(idx, 1)}
                  className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs font-medium text-[var(--ft-text-secondary)] disabled:opacity-40"
                >
                  아래로
                </button>
              </div>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--ft-border-strong)] px-4 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)]"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(items.map((item) => item.code))
              onClose()
            }}
            className="rounded-xl bg-[var(--ft-accent)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            저장
          </button>
        </div>
      </div>
    </NativeDialog>
  )
}
