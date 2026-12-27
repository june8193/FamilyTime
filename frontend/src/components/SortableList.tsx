import type { CSSProperties, HTMLAttributes, ReactNode } from 'react'
import { useSortableList, type SortableKey } from '../hooks/useSortableList'

export interface SortableListProps<T> {
  items: readonly T[]
  getItemKey: (item: T) => SortableKey
  getItemLabel: (item: T) => string
  onReorder: (nextItems: T[], movedItem: T, toIndex: number) => void
  renderItem: (item: T) => ReactNode
  disabled?: boolean
  listClassName?: string
  itemClassName?: string
  getItemProps?: (item: T, index: number) => HTMLAttributes<HTMLLIElement> & { [key: `data-${string}`]: unknown }
  'aria-label'?: string
}

function DragGripIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      className="h-4 w-4 shrink-0"
    >
      <circle cx="5.5" cy="3.5" r="1.25" />
      <circle cx="10.5" cy="3.5" r="1.25" />
      <circle cx="5.5" cy="8" r="1.25" />
      <circle cx="10.5" cy="8" r="1.25" />
      <circle cx="5.5" cy="12.5" r="1.25" />
      <circle cx="10.5" cy="12.5" r="1.25" />
    </svg>
  )
}

export function SortableList<T>({
  items,
  getItemKey,
  getItemLabel,
  onReorder,
  renderItem,
  disabled = false,
  listClassName = 'space-y-2',
  itemClassName = '',
  getItemProps,
  'aria-label': ariaLabel,
}: SortableListProps<T>) {
  const {
    listRef,
    orderedItems,
    statusMessage,
    draggingKey,
    dragTranslateY,
    dropMarker,
    registerHandle,
    registerItem,
    handlePointerDown,
    handleKeyDown,
  } = useSortableList({
    items,
    getItemKey,
    getItemLabel,
    onReorder,
    disabled,
  })

  const isAnyDragging = draggingKey !== null
  const dropMarkerStyle = dropMarker
    ? ({
        '--drop-x': `${dropMarker.x}px`,
        '--drop-y': `${dropMarker.y}px`,
        '--drop-w': `${dropMarker.width}px`,
        '--drop-h': `${dropMarker.height}px`,
      } as CSSProperties)
    : undefined

  return (
    <>
      <p role="status" className="visually-hidden">
        {statusMessage}
      </p>
      <ul
        ref={listRef}
        aria-label={ariaLabel}
        data-drop={dropMarker ? 'true' : undefined}
        style={dropMarkerStyle}
        className={`ft-sortable-list ${listClassName} ${isAnyDragging ? 'cursor-grabbing' : ''}`.trim()}
      >
        {orderedItems.map((item, index) => {
          const key = getItemKey(item)
          const label = getItemLabel(item)
          const isDragging = draggingKey === key
          const extraProps = getItemProps?.(item, index) ?? {}
          const { className: extraClassName, style: extraStyle, ...restProps } = extraProps

          return (
            <li
              key={key}
              ref={registerItem(key)}
              {...restProps}
              data-dragging={isDragging ? 'true' : undefined}
              style={{
                ...extraStyle,
                transform: isDragging ? `translate3d(0, ${dragTranslateY}px, 0)` : undefined,
                position: isDragging ? 'relative' : extraStyle?.position,
                zIndex: isDragging ? 20 : extraStyle?.zIndex,
              }}
              className={`flex items-center gap-2 ${
                isDragging
                  ? 'pointer-events-none shadow-lg ring-2 ring-[var(--ft-accent)]'
                  : 'motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out'
              } ${itemClassName} ${extraClassName ?? ''}`.trim()}
            >
              <button
                ref={registerHandle(key)}
                type="button"
                disabled={disabled}
                onPointerDown={handlePointerDown(index)}
                onKeyDown={handleKeyDown(index)}
                aria-label={`${label} 순서 변경, 위아래 화살표 키로 이동`}
                className="ft-sortable-handle shrink-0 whitespace-nowrap touch-none select-none cursor-grab active:cursor-grabbing rounded-lg p-1.5 text-[var(--ft-text-muted)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ft-accent)] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <DragGripIcon />
              </button>
              <div className="min-w-0 flex-1">
                {renderItem(item)}
              </div>
            </li>
          )
        })}
      </ul>
    </>
  )
}
