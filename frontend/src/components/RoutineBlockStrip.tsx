import { useState } from 'react'
import type { RoutineBlockItem } from '../types/stats'
import type { ActivityTypeItem } from '../types/tracker'
import { resolveRoutineBlockColor } from '../utils/activityColor'
import { formatRoutineBlockTimeRange } from '../utils/stats'

export function RoutineHourAxis({ className = '' }: { className?: string }) {
  return (
    <div className={`flex w-full justify-between ft-text-2xs font-medium text-[var(--ft-text-muted)] tabular-nums ${className}`}>
      <span>00</span>
      <span>06</span>
      <span>12</span>
      <span>18</span>
      <span>24</span>
    </div>
  )
}

interface RoutineBlockStripProps {
  blocks: RoutineBlockItem[]
  activityTypes?: ActivityTypeItem[]
  heightClass?: string
  showAxis?: boolean
}

export function RoutineBlockStrip({
  blocks,
  activityTypes,
  heightClass = 'h-5',
  showAxis = false,
}: RoutineBlockStripProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)
  const selectedBlock = selectedIdx !== null ? blocks[selectedIdx] ?? null : null

  return (
    <div className="w-full">
      <div
        className={`relative w-full overflow-hidden rounded-md bg-[var(--ft-bg-muted)] ${heightClass}`}
        role="group"
        aria-label="24시간 일과 블록"
      >
        {[6, 12, 18].map((hour) => (
          <div
            key={hour}
            aria-hidden="true"
            className="absolute top-0 bottom-0 w-px bg-[var(--ft-border)]"
            style={{ left: `${(hour / 24) * 100}%` }}
          />
        ))}
        {blocks.map((block, idx) => {
          const leftPct = Math.max(0, Math.min(100, (block.start_minute / 1440) * 100))
          const rawWidthPct = ((block.end_minute - block.start_minute) / 1440) * 100
          const widthPct = Math.max(
            block.is_point ? 1.4 : 0.8,
            Math.min(100 - leftPct, rawWidthPct),
          )
          const timeRange = formatRoutineBlockTimeRange(block)
          const isSelected = selectedIdx === idx
          const colorKey = resolveRoutineBlockColor(block, activityTypes)
          return (
            <button
              key={`${block.kind}-${block.start_minute}-${idx}`}
              type="button"
              aria-label={`${block.label} (${timeRange})`}
              aria-pressed={isSelected}
              data-activity-color={colorKey}
              onClick={() => setSelectedIdx((prev) => (prev === idx ? null : idx))}
              className={`absolute top-0.5 bottom-0.5 min-h-0 min-w-0 cursor-pointer rounded-sm bg-[var(--ft-at-bar)] focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ft-accent)] ${
                isSelected ? 'ring-2 ring-[var(--ft-text-primary)]/70' : ''
              }`}
              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
            />
          )
        })}
      </div>
      {showAxis && <RoutineHourAxis className="mt-1" />}
      {selectedBlock && (
        <p aria-live="polite" className="mt-1 ft-text-xs font-medium text-[var(--ft-text-secondary)] tabular-nums">
          {selectedBlock.label} · {formatRoutineBlockTimeRange(selectedBlock)}
        </p>
      )}
    </div>
  )
}
