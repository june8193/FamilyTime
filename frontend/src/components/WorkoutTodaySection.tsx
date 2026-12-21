import { useState, type ReactNode } from 'react'
import type {
  ActivityTypeItem,
  LatestEntryTemplate,
  TrackerRole,
  WorkoutRoutine,
} from '../types/tracker'
import { isActivityColorKey, resolveActivityTypeColor } from '../utils/activityColor'
import {
  getWorkoutQuickLogLabel,
  WORKOUT_GOAL_UNIT_LABEL,
  type WorkoutBenchmarkModalContext,
  type WorkoutElapsedBadgeState,
  type WorkoutTodayProjection,
} from '../utils/workoutToday'
import { ActivityIcon } from './ActivityIcon'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

export interface WorkoutBenchmarkSelection {
  activityType: ActivityTypeItem
  context: WorkoutBenchmarkModalContext
}

interface WorkoutTodaySectionProps {
  projection: WorkoutTodayProjection
  myRole: TrackerRole
  largeTextMode: boolean
  pendingTimerActivityTypeIds?: ReadonlySet<number>
  latestByActivity?: Record<string, LatestEntryTemplate>
  onActivateRoutine: (routineId: number) => Promise<unknown> | void
  onDeactivateRoutine: (routineId: number) => Promise<unknown> | void
  onSelectActivityType: (activityType: ActivityTypeItem) => void
  onQuickLogActivityType?: (activityType: ActivityTypeItem) => Promise<unknown> | void
  onSelectBenchmarkItem: (selection: WorkoutBenchmarkSelection) => void
  onOpenSettings: () => void
}

function WorkoutElapsedBadge({ badge }: { badge: WorkoutElapsedBadgeState | null }) {
  if (!badge) return null
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
        badge.isRunning
          ? 'border border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]'
          : 'bg-[var(--ft-bg-muted)] text-[var(--ft-text-secondary)]'
      }`}
    >
      {badge.label}
    </span>
  )
}

function WorkoutRoutineCardShell({
  routine,
  largeTextMode,
  canEdit,
  isPending,
  badge,
  elapsedBadge,
  onDeactivate,
  children,
}: {
  routine: WorkoutRoutine
  largeTextMode: boolean
  canEdit: boolean
  isPending: boolean
  badge?: ReactNode
  elapsedBadge?: ReactNode
  onDeactivate: () => void
  children: ReactNode
}) {
  const colorKey = routine.color && isActivityColorKey(routine.color) ? routine.color : undefined
  return (
    <article
      data-testid={`workout-routine-card-${routine.id}`}
      data-activity-color={colorKey}
      className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3
              className={`font-bold text-[var(--ft-text-primary)] ${
                largeTextMode ? 'text-sm' : 'text-xs'
              }`}
            >
              {routine.name}
            </h3>
            {badge}
            {elapsedBadge}
          </div>
          {routine.memo && (
            <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">{routine.memo}</p>
          )}
        </div>
        {canEdit && (
          <button
            type="button"
            disabled={isPending}
            aria-busy={isPending || undefined}
            onClick={onDeactivate}
            className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-60"
          >
            오늘 해제
          </button>
        )}
      </div>
      {children}
    </article>
  )
}

function WorkoutRoutineItemRow({
  activityName,
  note,
  largeTextMode,
  rightContent,
  actionsContent,
  footerContent,
}: {
  activityName: string
  note: string | null
  largeTextMode: boolean
  rightContent: ReactNode
  actionsContent: ReactNode
  footerContent?: ReactNode
}) {
  return (
    <li className="rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span
            className={`font-semibold text-[var(--ft-text-primary)] ${
              largeTextMode ? 'text-sm' : 'text-xs'
            }`}
          >
            {activityName}
          </span>
          {note && <span className="ml-1.5 ft-text-xs text-[var(--ft-text-muted)]">{note}</span>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {rightContent}
          {actionsContent}
        </div>
      </div>
      {footerContent}
    </li>
  )
}

const ROUTINE_ITEM_ACTION_BUTTON_CLASS =
  'shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2 py-1 font-semibold text-[var(--ft-text-primary)] transition hover:border-[var(--ft-accent)] hover:bg-[var(--ft-accent-soft)] hover:text-[var(--ft-accent-text)] disabled:cursor-not-allowed disabled:opacity-60'

function usePendingIds() {
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(() => new Set())

  const runWithPending = async (id: number, action: () => Promise<unknown> | void) => {
    if (pendingIds.has(id)) return
    setPendingIds((prev) => new Set(prev).add(id))
    try {
      await action()
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }
  }

  return { pendingIds, runWithPending }
}

export function WorkoutTodaySection({
  projection,
  myRole,
  largeTextMode,
  pendingTimerActivityTypeIds,
  latestByActivity,
  onActivateRoutine,
  onDeactivateRoutine,
  onSelectActivityType,
  onQuickLogActivityType,
  onSelectBenchmarkItem,
  onOpenSettings,
}: WorkoutTodaySectionProps) {
  const { pendingIds: pendingRoutineIds, runWithPending: runRoutineWithPending } = usePendingIds()
  const { pendingIds: pendingQuickLogActivityTypeIds, runWithPending: runQuickLogWithPending } =
    usePendingIds()
  const canEdit = myRole !== 'Viewer'

  const runRoutineAction = (routineId: number, action: (id: number) => Promise<unknown> | void) =>
    runRoutineWithPending(routineId, () => action(routineId))

  const runQuickLogAction = (activityType: ActivityTypeItem) => {
    if (!onQuickLogActivityType) return Promise.resolve()
    return runQuickLogWithPending(activityType.id, () => onQuickLogActivityType(activityType))
  }

  const visibleStandbyRoutines = canEdit ? projection.standbyRoutines : []
  const hasTopBarItems = visibleStandbyRoutines.length > 0 || projection.standaloneActivities.length > 0
  const hasActiveCards =
    projection.activeRegularRoutines.length > 0 || projection.activeBenchmarkRoutines.length > 0

  return (
    <section
      data-testid="workout-today-section"
      aria-label="오늘의 운동"
      className={`${EDGE_CARD_SECTION_CLASS} space-y-3 py-3.5 lg:p-4`}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ft-text-muted)]">
          오늘의 운동
        </h2>
        {canEdit && (
          <button
            type="button"
            onClick={onOpenSettings}
            className={`shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-2.5 py-1 font-semibold text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] ${
              largeTextMode ? 'text-xs' : 'text-[11px]'
            }`}
          >
            루틴 관리
          </button>
        )}
      </div>

      {hasTopBarItems && (
        <div
          data-testid="workout-today-top-bar"
          className="flex flex-wrap items-center gap-2"
        >
          {visibleStandbyRoutines.map((routine) => {
            const isPending = pendingRoutineIds.has(routine.id)
            return (
              <button
                key={`standby-${routine.id}`}
                type="button"
                disabled={isPending}
                aria-busy={isPending || undefined}
                onClick={() => void runRoutineAction(routine.id, onActivateRoutine)}
                className={`rounded-full border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-3 py-1.5 font-semibold text-[var(--ft-text-primary)] transition hover:border-[var(--ft-accent)] hover:bg-[var(--ft-accent-soft)] hover:text-[var(--ft-accent-text)] disabled:cursor-not-allowed disabled:opacity-60 ${
                  largeTextMode ? 'text-xs' : 'text-[11px]'
                }`}
              >
                + {routine.name}
              </button>
            )
          })}

          {projection.standaloneActivities.map((at) => {
            const colorKey = resolveActivityTypeColor(at)
            const isPendingTimer = pendingTimerActivityTypeIds?.has(at.id) ?? false
            return (
              <button
                key={`standalone-${at.id}`}
                type="button"
                data-activity-color={colorKey}
                disabled={!canEdit || isPendingTimer}
                aria-busy={isPendingTimer || undefined}
                onClick={() => onSelectActivityType(at)}
                className={`inline-flex items-center gap-1.5 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-1.5 font-semibold text-[var(--ft-text-primary)] transition hover:border-[var(--ft-at-bar)] hover:bg-[var(--ft-at-bg)] disabled:cursor-not-allowed disabled:opacity-60 ${
                  largeTextMode ? 'text-xs' : 'text-[11px]'
                }`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ft-at-bg)] text-[var(--ft-at-fg)]">
                  <ActivityIcon code={at.code} className="h-3.5 w-3.5" />
                </span>
                <span>{at.name}</span>
              </button>
            )
          })}
        </div>
      )}

      {projection.activeRegularRoutines.length > 0 && (
        <div className="space-y-2.5">
          {projection.activeRegularRoutines.map(
            ({ routine, items, allGoalsAchieved, lastSetElapsedBadge }) => (
              <WorkoutRoutineCardShell
                key={routine.id}
                routine={routine}
                largeTextMode={largeTextMode}
                canEdit={canEdit}
                isPending={pendingRoutineIds.has(routine.id)}
                onDeactivate={() => void runRoutineAction(routine.id, onDeactivateRoutine)}
                badge={
                  allGoalsAchieved ? (
                    <span className="rounded-full bg-[var(--ft-accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--ft-accent-text)]">
                      목표 달성
                    </span>
                  ) : undefined
                }
                elapsedBadge={<WorkoutElapsedBadge badge={lastSetElapsedBadge} />}
              >
                <ul className="mt-2.5 space-y-1.5">
                  {items.map((itemProgress) => {
                    const {
                      item,
                      activityType,
                      activityName,
                      goalType,
                      goalValue,
                      hasGoal,
                      currentValue,
                      todayEntryCount,
                      achieved,
                      elapsedBadge,
                    } = itemProgress
                    const ratio = hasGoal && goalValue ? Math.min(100, Math.round((currentValue / goalValue) * 100)) : 0
                    const isPendingTimer = activityType
                      ? (pendingTimerActivityTypeIds?.has(activityType.id) ?? false)
                      : false
                    const isPendingQuickLog = activityType
                      ? pendingQuickLogActivityTypeIds.has(activityType.id)
                      : false
                    const isActionPending = isPendingTimer || isPendingQuickLog
                    const latestTemplate =
                      canEdit && activityType && !activityType.supports_timer
                        ? latestByActivity?.[String(activityType.id)]
                        : undefined
                    const quickLogLabel = latestTemplate
                      ? getWorkoutQuickLogLabel(latestTemplate.details)
                      : null

                    return (
                      <WorkoutRoutineItemRow
                        key={item.id}
                        activityName={activityName}
                        note={item.note}
                        largeTextMode={largeTextMode}
                        rightContent={
                          <>
                            <WorkoutElapsedBadge badge={elapsedBadge} />
                            {hasGoal ? (
                              <span
                                className={`font-bold tabular-nums ${
                                  achieved
                                    ? 'text-[var(--ft-accent-text)]'
                                    : 'text-[var(--ft-text-secondary)]'
                                } ${largeTextMode ? 'text-xs' : 'text-[11px]'}`}
                              >
                                {currentValue} / {goalValue}
                                {WORKOUT_GOAL_UNIT_LABEL[goalType]}
                              </span>
                            ) : (
                              <span className="ft-text-xs font-semibold text-[var(--ft-text-secondary)]">
                                오늘 {todayEntryCount}건
                              </span>
                            )}
                          </>
                        }
                      actionsContent={
                        <>
                          {quickLogLabel && activityType && (
                            <button
                              type="button"
                              disabled={isActionPending}
                              aria-busy={isPendingQuickLog || undefined}
                              onClick={() => void runQuickLogAction(activityType)}
                              className={`shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] px-2 py-1 font-bold text-[var(--ft-accent-text)] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 ${
                                largeTextMode ? 'text-xs' : 'text-[11px]'
                              }`}
                            >
                              {quickLogLabel}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={!canEdit || !activityType || isActionPending}
                            onClick={() => {
                              if (activityType) onSelectActivityType(activityType)
                            }}
                            className={`${ROUTINE_ITEM_ACTION_BUTTON_CLASS} ${
                              largeTextMode ? 'text-xs' : 'text-[11px]'
                            }`}
                          >
                            + 기록
                          </button>
                        </>
                      }
                      footerContent={
                        hasGoal ? (
                          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ft-bg-muted)]">
                            <div
                              className="h-full rounded-full bg-[var(--ft-accent)] transition-all"
                              style={{ width: `${ratio}%` }}
                            />
                          </div>
                        ) : undefined
                      }
                    />
                  )
                })}
              </ul>
            </WorkoutRoutineCardShell>
          ))}
        </div>
      )}

      {projection.activeBenchmarkRoutines.length > 0 && (
        <div className="space-y-2.5">
          {projection.activeBenchmarkRoutines.map(
            ({ routine, items, lastSetElapsedBadge }) => (
              <WorkoutRoutineCardShell
                key={routine.id}
                routine={routine}
                largeTextMode={largeTextMode}
                canEdit={canEdit}
                isPending={pendingRoutineIds.has(routine.id)}
                onDeactivate={() => void runRoutineAction(routine.id, onDeactivateRoutine)}
                badge={
                  <span className="rounded-full border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ft-text-secondary)]">
                    기록 측정
                  </span>
                }
                elapsedBadge={<WorkoutElapsedBadge badge={lastSetElapsedBadge} />}
              >
                <ul className="mt-2.5 space-y-1.5">
                  {items.map((benchItem) => {
                    const {
                      item,
                      activityType,
                      activityName,
                      unit,
                      bestValue,
                      todayValue,
                      elapsedBadge,
                    } = benchItem
                    return (
                      <WorkoutRoutineItemRow
                        key={item.id}
                        activityName={activityName}
                        note={item.note}
                        largeTextMode={largeTextMode}
                        rightContent={
                          <>
                            <WorkoutElapsedBadge badge={elapsedBadge} />
                            <span className="rounded-full bg-[var(--ft-bg-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ft-text-secondary)] tabular-nums">
                              {bestValue !== null ? `PR ${bestValue}${unit}` : 'PR 없음'}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                                todayValue !== null
                                  ? 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                                  : 'text-[var(--ft-text-muted)]'
                              }`}
                            >
                              {todayValue !== null ? `오늘 ${todayValue}${unit}` : '오늘 미측정'}
                            </span>
                          </>
                        }
                      actionsContent={
                        <button
                          type="button"
                          disabled={!canEdit || !activityType}
                          onClick={() => {
                            if (activityType) {
                              onSelectBenchmarkItem({
                                activityType,
                                context: {
                                  unit,
                                  previousPr: bestValue,
                                  todayValue,
                                },
                              })
                            }
                          }}
                          className={`${ROUTINE_ITEM_ACTION_BUTTON_CLASS} ${
                            largeTextMode ? 'text-xs' : 'text-[11px]'
                          }`}
                        >
                          + 측정
                        </button>
                      }
                    />
                  )
                })}
              </ul>
            </WorkoutRoutineCardShell>
          ))}
        </div>
      )}

      {!hasTopBarItems && !hasActiveCards && (
        <div className="rounded-xl border border-dashed border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-4 py-5 text-center">
          <p className="text-xs font-semibold text-[var(--ft-text-primary)]">
            오늘 등록된 운동 루틴이나 바로 기록 활동이 없습니다.
          </p>
          <p className="mt-1 ft-text-xs text-[var(--ft-text-muted)]">
            트래커 설정에서 운동 루틴을 만들거나 활동의 &apos;바로 기록 노출&apos;을 켜보세요.
          </p>
        </div>
      )}
    </section>
  )
}
