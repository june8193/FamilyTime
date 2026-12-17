import { useState } from 'react'
import type { ActivityTypeItem } from '../types/tracker'
import { ActivityIcon } from './ActivityIcon'

interface QuickOrderModalProps {
  activityTypes: ActivityTypeItem[]
  onSave: (orderedCodes: string[]) => void
  onClose: () => void
}

export function QuickOrderModal({ activityTypes, onSave, onClose }: QuickOrderModalProps) {
  const [items, setItems] = useState<ActivityTypeItem[]>(activityTypes)

  const moveItem = (index: number, delta: -1 | 1) => {
    const nextIndex = index + delta
    if (nextIndex < 0 || nextIndex >= items.length) return
    const copy = [...items]
    const [removed] = copy.splice(index, 1)
    copy.splice(nextIndex, 0, removed)
    setItems(copy)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="퀵액션 순서 변경"
        className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl"
      >
        <h2 className="text-base font-bold text-slate-900">퀵액션 순서 변경</h2>
        <p className="mt-1 text-xs text-slate-500">
          자주 쓰는 활동 유형을 위쪽으로 이동해 저장하세요.
        </p>

        <ul className="mt-4 max-h-80 space-y-2 overflow-y-auto">
          {items.map((item, idx) => (
            <li
              key={item.id}
              data-testid={`reorder-item-${item.code}`}
              className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-3 py-2"
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                <ActivityIcon code={item.code} className="h-4 w-4" />
                {item.name}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 disabled:opacity-40"
                >
                  위로
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={() => moveItem(idx, 1)}
                  className="rounded-lg border border-stone-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 disabled:opacity-40"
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
            className="rounded-xl border border-stone-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-stone-50"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(items.map((item) => item.code))
              onClose()
            }}
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            저장
          </button>
        </div>
      </div>
    </div>
  )
}
