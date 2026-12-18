import { useId, useState } from 'react'
import type { ActivityTypeItem } from '../types/tracker'
import { ActivityIcon } from './ActivityIcon'
import { NativeDialog } from './NativeDialog'
import { SortableList } from './SortableList'

interface QuickOrderModalProps {
  activityTypes: ActivityTypeItem[]
  onSave: (orderedCodes: string[]) => void
  onClose: () => void
}

export function QuickOrderModal({ activityTypes, onSave, onClose }: QuickOrderModalProps) {
  const titleId = useId()
  const [items, setItems] = useState<ActivityTypeItem[]>(activityTypes)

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
          기록 순서 변경
        </h2>
        <p className="mt-1 text-xs text-[var(--ft-text-muted)]">
          드래그 핸들을 끌어 자주 쓰는 활동 유형을 위쪽으로 이동하세요.
        </p>

        <SortableList
          items={items}
          getItemKey={(item) => item.id}
          getItemLabel={(item) => item.name}
          onReorder={(nextItems) => {
            setItems(nextItems)
            onSave(nextItems.map((item) => item.code))
          }}
          listClassName="mt-4 max-h-80 space-y-2 overflow-y-auto p-1"
          itemClassName="ft-reorder-item rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2"
          getItemProps={(item) => ({ 'data-testid': `reorder-item-${item.code}` })}
          renderItem={(item) => (
            <span className="flex items-center gap-2 text-sm font-semibold text-[var(--ft-text-primary)]">
              <ActivityIcon code={item.code} className="h-4 w-4" />
              {item.name}
            </span>
          )}
        />

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--ft-border-strong)] px-4 py-2 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-subtle)]"
          >
            닫기
          </button>
        </div>
      </div>
    </NativeDialog>
  )
}
