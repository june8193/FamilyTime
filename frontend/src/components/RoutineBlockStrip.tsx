import type { RoutineBlockItem } from '../types/stats'
import { ROUTINE_BLOCK_META } from '../utils/stats'

export function RoutineHourAxis({ className = '' }: { className?: string }) {
  return (
    <div className={`flex w-full justify-between text-[10px] font-medium text-slate-400 ${className}`}>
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
  heightClass?: string
  showAxis?: boolean
}

export function RoutineBlockStrip({
  blocks,
  heightClass = 'h-5',
  showAxis = false,
}: RoutineBlockStripProps) {
  return (
    <div className="w-full">
      <div
        className={`relative w-full overflow-hidden rounded-md bg-stone-100 ${heightClass}`}
        role="img"
        aria-label="24시간 일과 블록"
      >
        {[6, 12, 18].map((hour) => (
          <div
            key={hour}
            aria-hidden="true"
            className="absolute top-0 bottom-0 w-px bg-stone-200/80"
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
          return (
            <div
              key={`${block.kind}-${block.start_minute}-${idx}`}
              title={block.label}
              className={`absolute top-0.5 bottom-0.5 rounded-sm ${ROUTINE_BLOCK_META[block.kind].colorClass}`}
              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
            />
          )
        })}
      </div>
      {showAxis && <RoutineHourAxis className="mt-1" />}
    </div>
  )
}
