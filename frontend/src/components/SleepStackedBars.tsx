import type { ActivityColorKey } from '../utils/activityColor'

interface SleepStackedBarsProps {
  nightMinutes: number
  napMinutes: number
  maxMinutes: number
  nightColor: ActivityColorKey
  napColor: ActivityColorKey
  nightTestId: string
  napTestId: string
}

export function SleepStackedBars({
  nightMinutes,
  napMinutes,
  maxMinutes,
  nightColor,
  napColor,
  nightTestId,
  napTestId,
}: SleepStackedBarsProps) {
  return (
    <>
      <div
        data-testid={nightTestId}
        data-activity-color={nightColor}
        className="bg-[var(--ft-at-bar)]"
        style={{ width: `${(nightMinutes / maxMinutes) * 100}%` }}
      />
      <div
        data-testid={napTestId}
        data-activity-color={napColor}
        className="bg-[var(--ft-at-bar)]"
        style={{ width: `${(napMinutes / maxMinutes) * 100}%` }}
      />
    </>
  )
}
