import { useState, type ReactNode } from 'react'
import { useVisibilityNow } from '../hooks/useVisibilityNow'
import {
  getBenchmarkItemCompletionSnapshot,
  getRegularItemCompletionSnapshot,
  useWorkoutDisclosureState,
  type ItemCompletionSnapshot,
  type WorkoutRoutineDisclosure,
} from '../hooks/useWorkoutDisclosureState'
import type {
  ActivityTypeItem,
  EntryItem,
  EntrySide,
  LatestEntryTemplate,
  TrackerRole,
  WorkoutRoutine,
} from '../types/tracker'
import { isTimerOverdue } from '../utils/activityCatalog'
import { isActivityColorKey, resolveActivityTypeColor, type ActivityColorKey } from '../utils/activityColor'
import {
  computeRecommendedSide,
  computeWorkoutSideBadge,
  formatInlineTimerLabel,
  getWorkoutQuickLogLabel,
  hasWorkoutItemActiveTimer,
  isBenchmarkItemCompleted,
  WORKOUT_GOAL_UNIT_LABEL,
  type WorkoutBenchmarkModalContext,
  type WorkoutElapsedBadgeState,
  type WorkoutRegularMuscleGroupItemProgress,
  type WorkoutSideBadgeState,
  type WorkoutTodayProjection,
} from '../utils/workoutToday'
import { ActivityIcon } from './ActivityIcon'
import { EDGE_CARD_SECTION_CLASS } from './layoutStyles'

export interface WorkoutBenchmarkSelection {
  activityType: ActivityTypeItem
  context: WorkoutBenchmarkModalContext
}

interface WorkoutTodaySectionProps {
  trackerId?: number
  projection: WorkoutTodayProjection
  myRole: TrackerRole
  largeTextMode: boolean
  pendingTimerActivityTypeIds?: ReadonlySet<number>
  pendingEntryIds?: ReadonlySet<number>
  latestByActivity?: Record<string, LatestEntryTemplate>
  onActivateRoutine: (routineId: number) => Promise<unknown> | void
  onDeactivateRoutine: (routineId: number) => Promise<unknown> | void
  onSelectActivityType: (activityType: ActivityTypeItem) => void
  onQuickLogActivityType?: (activityType: ActivityTypeItem) => Promise<unknown> | void
  onStartDirectTimer?: (
    activityType: ActivityTypeItem,
    side?: EntrySide,
  ) => Promise<unknown> | void
  onStopTimer?: (timer: EntryItem) => Promise<void> | void
  onSelectTimer?: (timer: EntryItem) => void
  onSelectBenchmarkItem: (selection: WorkoutBenchmarkSelection) => void
  onOpenSettings: () => void
}

function getMuscleGroupPendingStorageKey(trackerId: number, todayKey: string): string {
  return `familytime:workout-mg-pending:${trackerId}:${todayKey}`
}

function readMuscleGroupPendingMap(storageKey: string): Record<string, number[]> {
  try {
    const raw = localStorage.getItem(storageKey)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {}
    const result: Record<string, number[]> = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (Array.isArray(value)) {
        const ids = value.filter((id): id is number => typeof id === 'number' && Number.isInteger(id))
        if (ids.length > 0) {
          result[key] = ids
        }
      }
    }
    return result
  } catch {
    return {}
  }
}

function writeMuscleGroupPendingMap(storageKey: string, map: Record<string, number[]>): void {
  try {
    if (Object.keys(map).length === 0) {
      localStorage.removeItem(storageKey)
    } else {
      localStorage.setItem(storageKey, JSON.stringify(map))
    }
  } catch {
    // ignore storage errors
  }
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

const SIDE_BADGE_BASE_CLASS =
  'whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums'
const SIDE_BADGE_COMPLETE_CLASS =
  'border border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
const SIDE_BADGE_PENDING_CLASS = 'bg-[var(--ft-bg-muted)] text-[var(--ft-text-secondary)]'

function WorkoutSideBadge({ badge }: { badge: WorkoutSideBadgeState | null }) {
  if (!badge) return null
  if (badge.perSideGoal) {
    const { leftLabel, rightLabel, leftAchieved, rightAchieved } = badge.perSideGoal
    const pills = [
      { key: 'left', label: leftLabel, achieved: leftAchieved },
      { key: 'right', label: rightLabel, achieved: rightAchieved },
    ]
    return (
      <span className="inline-flex max-w-full flex-wrap items-center gap-1">
        {pills.map((pill) => (
          <span
            key={pill.key}
            data-side-complete={pill.achieved ? 'true' : undefined}
            className={`${SIDE_BADGE_BASE_CLASS} ${
              pill.achieved ? SIDE_BADGE_COMPLETE_CLASS : SIDE_BADGE_PENDING_CLASS
            }`}
          >
            {pill.label}
          </span>
        ))}
      </span>
    )
  }
  return (
    <span
      data-side-complete={badge.bothDone ? 'true' : undefined}
      className={`${SIDE_BADGE_BASE_CLASS} ${
        badge.bothDone ? SIDE_BADGE_COMPLETE_CLASS : SIDE_BADGE_PENDING_CLASS
      }`}
    >
      {badge.label}
    </span>
  )
}

function WorkoutCollapsedSummaryContent({
  label,
  summaryText,
  dotColor,
  labelClassName,
  summaryClassName,
}: {
  label: string
  summaryText: string
  dotColor?: ActivityColorKey
  labelClassName: string
  summaryClassName: string
}) {
  return (
    <>
      <span className="flex min-w-0 items-center gap-1.5">
        <span aria-hidden="true" className="shrink-0 font-bold text-[var(--ft-accent-text)]">
          ✓
        </span>
        {dotColor && (
          <span
            aria-hidden="true"
            data-activity-color={dotColor}
            className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)]"
          />
        )}
        <span className={`min-w-0 truncate ${labelClassName}`}>{label}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        <span className={summaryClassName}>{summaryText}</span>
        <span aria-hidden="true" className="text-[11px] text-[var(--ft-text-muted)]">
          ▾
        </span>
      </span>
    </>
  )
}

function WorkoutRoutineCardShell({
  routine,
  largeTextMode,
  canEdit,
  isPending,
  badge,
  elapsedBadge,
  disclosure,
  onDeactivate,
  children,
}: {
  routine: WorkoutRoutine
  largeTextMode: boolean
  canEdit: boolean
  isPending: boolean
  badge?: ReactNode
  elapsedBadge?: ReactNode
  disclosure: WorkoutRoutineDisclosure
  onDeactivate: () => void
  children: ReactNode
}) {
  const colorKey = routine.color && isActivityColorKey(routine.color) ? routine.color : undefined
  const { isCollapsed, canToggle: canToggleCollapse } = disclosure
  return (
    <article
      data-testid={`workout-routine-card-${routine.id}`}
      data-activity-color={colorKey}
      className={`rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] ${
        isCollapsed ? '' : 'p-3'
      }`}
    >
      <div className={isCollapsed ? '' : 'flex flex-wrap items-start justify-between gap-2'}>
        <div className="min-w-0 flex-1">
          <div className={isCollapsed ? '' : 'flex flex-wrap items-center gap-1.5'}>
            <h3
              className={`font-bold text-[var(--ft-text-primary)] ${
                largeTextMode ? 'text-sm' : 'text-xs'
              } ${isCollapsed ? 'min-w-0' : ''}`}
            >
              {canToggleCollapse ? (
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={disclosure.onToggle}
                  className={
                    isCollapsed
                      ? 'flex w-full min-w-0 items-center justify-between gap-2 rounded-xl p-3 text-left transition hover:bg-[var(--ft-bg-muted)]'
                      : 'inline-flex items-center gap-1 rounded-md text-left transition hover:text-[var(--ft-accent-text)]'
                  }
                >
                  {isCollapsed ? (
                    <WorkoutCollapsedSummaryContent
                      label={routine.name}
                      summaryText={disclosure.summaryLabel}
                      labelClassName={`font-bold text-[var(--ft-text-primary)] ${
                        largeTextMode ? 'text-sm' : 'text-xs'
                      }`}
                      summaryClassName="whitespace-nowrap rounded-full bg-[var(--ft-accent-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--ft-accent-text)] tabular-nums"
                    />
                  ) : (
                    <>
                      <span>{routine.name}</span>
                      <span aria-hidden="true" className="text-[11px] text-[var(--ft-text-muted)]">
                        ▴
                      </span>
                    </>
                  )}
                </button>
              ) : (
                routine.name
              )}
            </h3>
            {!isCollapsed && badge}
            {!isCollapsed && elapsedBadge}
          </div>
          {!isCollapsed && routine.memo && (
            <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">{routine.memo}</p>
          )}
        </div>
        {!isCollapsed && canEdit && (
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
      {!isCollapsed && children}
    </article>
  )
}

function WorkoutItemCollapseButton({
  name,
  onCollapse,
}: {
  name: string
  onCollapse: () => void
}) {
  return (
    <button
      type="button"
      aria-expanded="true"
      aria-label={`${name} 접기`}
      onClick={onCollapse}
      className="shrink-0 rounded-md px-1.5 py-0.5 text-[11px] text-[var(--ft-text-muted)] transition hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)]"
    >
      ▴
    </button>
  )
}

function WorkoutActivityRowLayout({
  leftContent,
  statusContent,
  actionsContent,
  collapseButton,
  footerContent,
  twoTierActions,
  actionBarMarginClass = 'mt-2',
}: {
  leftContent: ReactNode
  statusContent: ReactNode
  actionsContent: ReactNode
  collapseButton?: ReactNode
  footerContent?: ReactNode
  twoTierActions: boolean
  actionBarMarginClass?: string
}) {
  return (
    <>
      <div className="flex min-w-0 max-w-full flex-wrap items-center justify-between gap-2">
        {leftContent}
        <div className="flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1.5">
          {statusContent}
          {!twoTierActions && actionsContent}
          {collapseButton}
        </div>
      </div>
      {footerContent}
      {twoTierActions && (
        <div
          className={`${actionBarMarginClass} flex min-w-0 max-w-full flex-wrap items-center justify-end gap-1.5`}
        >
          {actionsContent}
        </div>
      )}
    </>
  )
}

const ROUTINE_ITEM_LI_CLASS =
  'min-w-0 max-w-full rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)]'

function WorkoutCollapsedItemButton({
  name,
  achievedText,
  dotColor,
  largeTextMode,
  onExpand,
}: {
  name: string
  achievedText: string
  dotColor?: ActivityColorKey
  largeTextMode: boolean
  onExpand: () => void
}) {
  return (
    <button
      type="button"
      aria-expanded="false"
      onClick={onExpand}
      className="flex w-full min-w-0 max-w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition hover:bg-[var(--ft-bg-subtle)]"
    >
      <WorkoutCollapsedSummaryContent
        label={name}
        summaryText={achievedText}
        dotColor={dotColor}
        labelClassName={`font-semibold text-[var(--ft-text-primary)] ${
          largeTextMode ? 'text-sm' : 'text-xs'
        }`}
        summaryClassName={`font-bold tabular-nums text-[var(--ft-accent-text)] ${
          largeTextMode ? 'text-xs' : 'text-[11px]'
        }`}
      />
    </button>
  )
}

function formatGoalProgressLabel(
  goalType: keyof typeof WORKOUT_GOAL_UNIT_LABEL,
  goalValue: number | null,
  currentValue: number,
  goalPerSide = false,
): string {
  const unit = WORKOUT_GOAL_UNIT_LABEL[goalType]
  return goalPerSide ? `각 ${goalValue}${unit}` : `${currentValue} / ${goalValue}${unit}`
}

function WorkoutRoutineItemRow({
  activityName,
  note,
  largeTextMode,
  rightContent,
  actionsContent,
  collapseButton,
  footerContent,
  twoTierActions = false,
}: {
  activityName: string
  note: string | null
  largeTextMode: boolean
  rightContent: ReactNode
  actionsContent: ReactNode
  collapseButton?: ReactNode
  footerContent?: ReactNode
  twoTierActions?: boolean
}) {
  return (
    <div className="px-3 py-2">
      <WorkoutActivityRowLayout
        leftContent={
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
        }
        statusContent={rightContent}
        actionsContent={actionsContent}
        collapseButton={collapseButton}
        footerContent={footerContent}
        twoTierActions={twoTierActions}
      />
    </div>
  )
}

interface RegularActivityActionState {
  quickLogLabel: string | null
  showTimerControls: boolean
  hasSideField: boolean
  recommendedSide: EntrySide | null
  hasMultipleActions: boolean
}

function resolveRegularActivityActionState({
  activityType,
  canEdit,
  latestByActivity,
  sideBadge,
  runningTimer,
  hasExtraActions = false,
}: {
  activityType: ActivityTypeItem | null
  canEdit: boolean
  latestByActivity?: Record<string, LatestEntryTemplate>
  sideBadge: WorkoutSideBadgeState | null
  runningTimer: EntryItem | null
  hasExtraActions?: boolean
}): RegularActivityActionState {
  const latestEntry = activityType ? latestByActivity?.[String(activityType.id)] : undefined
  const latestTemplate =
    canEdit && activityType && !activityType.supports_timer ? latestEntry : undefined
  const quickLogLabel =
    latestTemplate && activityType
      ? getWorkoutQuickLogLabel(latestTemplate.details, Boolean(activityType.template_fields?.side))
      : null
  const showTimerControls = canEdit && Boolean(activityType?.supports_timer)
  const hasSideField = Boolean(activityType?.template_fields?.side)
  const recommendedSide = hasSideField
    ? computeRecommendedSide(sideBadge, latestEntry?.details.side)
    : null
  const hasMultipleActions =
    Boolean(runningTimer) ||
    Boolean(quickLogLabel && activityType) ||
    (showTimerControls && Boolean(activityType)) ||
    hasExtraActions

  return {
    quickLogLabel,
    showTimerControls,
    hasSideField,
    recommendedSide,
    hasMultipleActions,
  }
}

const ROUTINE_ITEM_BOLD_BUTTON_BASE_CLASS =
  'shrink-0 whitespace-nowrap rounded-lg px-2 py-1 font-bold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60'
const ROUTINE_ITEM_ACTION_BUTTON_CLASS =
  'shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2 py-1 font-semibold text-[var(--ft-text-primary)] transition hover:border-[var(--ft-accent)] hover:bg-[var(--ft-accent-soft)] hover:text-[var(--ft-accent-text)] disabled:cursor-not-allowed disabled:opacity-60'
const ROUTINE_ITEM_ACCENT_BUTTON_CLASS =
  `${ROUTINE_ITEM_BOLD_BUTTON_BASE_CLASS} border border-[var(--ft-accent)] bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]`
const ROUTINE_ITEM_TIMER_ACTIVE_BUTTON_CLASS =
  `${ROUTINE_ITEM_BOLD_BUTTON_BASE_CLASS} border border-[var(--ft-timer-border)] bg-[var(--ft-timer-bg)] text-[var(--ft-timer-text)]`
const ROUTINE_ITEM_TIMER_OVERDUE_BUTTON_CLASS =
  `${ROUTINE_ITEM_BOLD_BUTTON_BASE_CLASS} border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] text-[var(--ft-warn-text)]`
const ROUTINE_ITEM_STOP_BUTTON_CLASS =
  `${ROUTINE_ITEM_BOLD_BUTTON_BASE_CLASS} bg-[var(--ft-at-fg)] text-[var(--ft-at-bg)]`
const ROUTINE_ITEM_OVERDUE_STOP_BUTTON_CLASS =
  `${ROUTINE_ITEM_BOLD_BUTTON_BASE_CLASS} bg-[var(--ft-accent)] text-white`

interface RenderActivityActionsOptions {
  sideBadge: WorkoutSideBadgeState | null
  runningTimer: EntryItem | null
  extraActions?: ReactNode
}

interface RenderedActivityActions {
  node: ReactNode
  twoTier: boolean
}

function WorkoutInlineTimerControls({
  runningTimer,
  nowMs,
  canEdit,
  isPending,
  textSizeClass,
  onStopTimer,
  onSelectTimer,
}: {
  runningTimer: EntryItem
  nowMs: number
  canEdit: boolean
  isPending: boolean
  textSizeClass: string
  onStopTimer?: (timer: EntryItem) => Promise<void> | void
  onSelectTimer?: (timer: EntryItem) => void
}) {
  const overdue = isTimerOverdue(runningTimer, nowMs)
  return (
    <>
      <button
        type="button"
        disabled={isPending}
        aria-busy={isPending || undefined}
        data-overdue={overdue ? 'true' : undefined}
        onClick={() => onSelectTimer?.(runningTimer)}
        className={`${
          overdue
            ? ROUTINE_ITEM_TIMER_OVERDUE_BUTTON_CLASS
            : ROUTINE_ITEM_TIMER_ACTIVE_BUTTON_CLASS
        } font-mono tabular-nums ${textSizeClass}`}
      >
        {formatInlineTimerLabel(runningTimer, nowMs)}
      </button>
      {canEdit && (
        <button
          type="button"
          disabled={isPending}
          aria-busy={isPending || undefined}
          onClick={() => {
            if (overdue) {
              onSelectTimer?.(runningTimer)
            } else {
              void onStopTimer?.(runningTimer)
            }
          }}
          className={`${
            overdue
              ? ROUTINE_ITEM_OVERDUE_STOP_BUTTON_CLASS
              : ROUTINE_ITEM_STOP_BUTTON_CLASS
          } ${textSizeClass}`}
        >
          종료
        </button>
      )}
    </>
  )
}

function WorkoutRegularActivityActions({
  activityType,
  canEdit,
  largeTextMode,
  pendingTimerActivityTypeIds,
  pendingEntryIds,
  pendingQuickLogActivityTypeIds,
  actionState,
  runningTimer,
  nowMs,
  onQuickLog,
  onStartDirectTimer,
  onStopTimer,
  onSelectTimer,
  onSelectActivityType,
  extraActions,
}: {
  activityType: ActivityTypeItem | null
  canEdit: boolean
  largeTextMode: boolean
  pendingTimerActivityTypeIds?: ReadonlySet<number>
  pendingEntryIds?: ReadonlySet<number>
  pendingQuickLogActivityTypeIds: ReadonlySet<number>
  actionState: RegularActivityActionState
  runningTimer: EntryItem | null
  nowMs: number
  onQuickLog: (activityType: ActivityTypeItem) => Promise<unknown> | void
  onStartDirectTimer?: (
    activityType: ActivityTypeItem,
    side?: EntrySide,
  ) => Promise<unknown> | void
  onStopTimer?: (timer: EntryItem) => Promise<void> | void
  onSelectTimer?: (timer: EntryItem) => void
  onSelectActivityType: (activityType: ActivityTypeItem) => void
  extraActions?: ReactNode
}) {
  const isPendingTimer = activityType
    ? (pendingTimerActivityTypeIds?.has(activityType.id) ?? false)
    : false
  const isPendingTimerEntry = runningTimer
    ? (pendingEntryIds?.has(runningTimer.id) ?? false)
    : false
  const isPendingQuickLog = activityType
    ? pendingQuickLogActivityTypeIds.has(activityType.id)
    : false
  const isActionPending = isPendingTimer || isPendingTimerEntry || isPendingQuickLog
  const textSizeClass = largeTextMode ? 'text-xs' : 'text-[11px]'
  const { quickLogLabel, showTimerControls, hasSideField, recommendedSide } = actionState

  return (
    <>
      {quickLogLabel && activityType && (
        <button
          type="button"
          disabled={isActionPending}
          aria-busy={isPendingQuickLog || undefined}
          onClick={() => void onQuickLog(activityType)}
          className={`${ROUTINE_ITEM_ACCENT_BUTTON_CLASS} ${textSizeClass}`}
        >
          {quickLogLabel}
        </button>
      )}
      {runningTimer ? (
        <WorkoutInlineTimerControls
          runningTimer={runningTimer}
          nowMs={nowMs}
          canEdit={canEdit}
          isPending={isPendingTimerEntry}
          textSizeClass={textSizeClass}
          onStopTimer={onStopTimer}
          onSelectTimer={onSelectTimer}
        />
      ) : (
        showTimerControls &&
        activityType &&
        (hasSideField ? (
          (['좌', '우'] as const).map((side) => {
            const isRecommended = recommendedSide === side
            return (
              <button
                key={side}
                type="button"
                disabled={isActionPending}
                aria-busy={isPendingTimer || undefined}
                data-recommended={isRecommended ? 'true' : undefined}
                onClick={() => void onStartDirectTimer?.(activityType, side)}
                className={`${
                  isRecommended ? ROUTINE_ITEM_ACCENT_BUTTON_CLASS : ROUTINE_ITEM_ACTION_BUTTON_CLASS
                } ${textSizeClass}`}
              >
                ▶ {side}
              </button>
            )
          })
        ) : (
          <button
            type="button"
            disabled={isActionPending}
            aria-busy={isPendingTimer || undefined}
            onClick={() => void onStartDirectTimer?.(activityType)}
            className={`${ROUTINE_ITEM_ACCENT_BUTTON_CLASS} ${textSizeClass}`}
          >
            ▶ 시작
          </button>
        ))
      )}
      <button
        type="button"
        disabled={!canEdit || !activityType || isActionPending}
        onClick={() => {
          if (activityType) onSelectActivityType(activityType)
        }}
        className={`${ROUTINE_ITEM_ACTION_BUTTON_CLASS} ${textSizeClass}`}
      >
        + 기록
      </button>
      {extraActions}
    </>
  )
}

function WorkoutGoalProgressBar({
  currentValue,
  goalValue,
  progressRatio,
}: {
  currentValue: number
  goalValue: number | null
  progressRatio?: number
}) {
  const computedRatio =
    progressRatio !== undefined
      ? progressRatio
      : goalValue && goalValue > 0
        ? currentValue / goalValue
        : 0
  const percent = Math.max(0, Math.min(100, Math.round(computedRatio * 100)))
  return (
    <div
      role="progressbar"
      aria-label="목표 진행률"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--ft-bg-muted)]"
    >
      <div
        className="h-full rounded-full bg-[var(--ft-accent)] transition-all"
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}

function WorkoutMuscleGroupItemRow({
  itemProgress,
  canEdit,
  largeTextMode,
  pendingActivityIds,
  isPickerOpen,
  collapseButton,
  onTogglePicker,
  onAddPendingActivity,
  onRemovePendingActivity,
  renderActivityActions,
}: {
  itemProgress: WorkoutRegularMuscleGroupItemProgress
  canEdit: boolean
  largeTextMode: boolean
  pendingActivityIds: readonly number[]
  isPickerOpen: boolean
  collapseButton?: ReactNode
  onTogglePicker: () => void
  onAddPendingActivity: (activityTypeId: number) => void
  onRemovePendingActivity: (activityTypeId: number) => void
  renderActivityActions: (
    activityType: ActivityTypeItem,
    options: RenderActivityActionsOptions,
  ) => RenderedActivityActions
}) {
  const {
    item,
    muscleGroupName,
    muscleGroupColor,
    goalType,
    goalValue,
    hasGoal,
    currentValue,
    todayEntryCount,
    achieved,
    elapsedBadge,
    recordedActivities,
    availableActivities,
  } = itemProgress

  const recordedIdSet = new Set(recordedActivities.map((r) => r.activityType.id))
  const availableById = new Map(availableActivities.map((a) => [a.id, a]))
  const pendingRows = pendingActivityIds
    .filter((id) => !recordedIdSet.has(id))
    .map((id) => availableById.get(id))
    .filter((at): at is ActivityTypeItem => at !== undefined)

  const shownIdSet = new Set([
    ...recordedActivities.map((r) => r.activityType.id),
    ...pendingRows.map((a) => a.id),
  ])
  const pickerCandidates = availableActivities.filter((at) => !shownIdSet.has(at.id))
  const visibleRows = [
    ...recordedActivities.map((rec) => ({
      activityType: rec.activityType,
      currentValue: rec.currentValue,
      todayEntryCount: rec.todayEntryCount,
      runningTimer: rec.runningTimer,
      elapsedBadge: rec.elapsedBadge,
      sideBadge: rec.sideBadge,
      isPending: false,
    })),
    ...pendingRows.map((at) => ({
      activityType: at,
      currentValue: 0,
      todayEntryCount: 0,
      runningTimer: null as EntryItem | null,
      elapsedBadge: null,
      sideBadge: computeWorkoutSideBadge(goalType, at, []),
      isPending: true,
    })),
  ]

  return (
    <div className="px-3 py-2">
      <WorkoutActivityRowLayout
        leftContent={
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              aria-hidden="true"
              data-activity-color={muscleGroupColor}
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)]"
            />
            <span
              className={`font-semibold text-[var(--ft-text-primary)] ${
                largeTextMode ? 'text-sm' : 'text-xs'
              }`}
            >
              {muscleGroupName}
            </span>
            {item.note && (
              <span className="ml-0.5 ft-text-xs text-[var(--ft-text-muted)]">{item.note}</span>
            )}
          </div>
        }
        statusContent={
          <>
            <WorkoutElapsedBadge badge={elapsedBadge} />
            {hasGoal ? (
              <span
                className={`font-bold tabular-nums ${
                  achieved ? 'text-[var(--ft-accent-text)]' : 'text-[var(--ft-text-secondary)]'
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
          canEdit && (
            <button
              type="button"
              aria-expanded={isPickerOpen}
              onClick={onTogglePicker}
              className={`${ROUTINE_ITEM_ACTION_BUTTON_CLASS} ${
                largeTextMode ? 'text-xs' : 'text-[11px]'
              }`}
            >
              + 활동 추가
            </button>
          )
        }
        collapseButton={collapseButton}
        footerContent={
          hasGoal ? (
            <WorkoutGoalProgressBar currentValue={currentValue} goalValue={goalValue} />
          ) : undefined
        }
        twoTierActions={false}
      />

      {isPickerOpen && canEdit && (
        <div
          role="region"
          aria-label={`${muscleGroupName} 활동 선택`}
          className="mt-2 rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] p-2"
        >
          {pickerCandidates.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {pickerCandidates.map((at) => (
                <button
                  key={at.id}
                  type="button"
                  onClick={() => onAddPendingActivity(at.id)}
                  className={`rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 font-semibold text-[var(--ft-text-primary)] transition hover:border-[var(--ft-accent)] hover:bg-[var(--ft-accent-soft)] hover:text-[var(--ft-accent-text)] ${
                    largeTextMode ? 'text-xs' : 'text-[11px]'
                  }`}
                >
                  {at.name}
                </button>
              ))}
            </div>
          ) : (
            <p className="ft-text-xs text-[var(--ft-text-muted)]">
              추가할 수 있는 활동이 없습니다.
            </p>
          )}
        </div>
      )}

      {visibleRows.length > 0 && (
        <ul className="mt-2 space-y-1.5 border-t border-[var(--ft-border)] pt-2">
          {visibleRows.map((row) => {
            const hasExtraActions = row.isPending && canEdit
            const { node: actionsContent, twoTier: twoTierActions } = renderActivityActions(
              row.activityType,
              {
                sideBadge: row.sideBadge,
                runningTimer: row.runningTimer,
                extraActions: hasExtraActions ? (
                  <button
                    type="button"
                    aria-label={`${row.activityType.name} 제거`}
                    onClick={() => onRemovePendingActivity(row.activityType.id)}
                    className="shrink-0 rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-1.5 py-1 text-[11px] font-bold leading-none text-[var(--ft-text-muted)] transition hover:border-[var(--ft-border-strong)] hover:text-[var(--ft-text-primary)]"
                  >
                    ×
                  </button>
                ) : undefined,
              },
            )

            return (
              <li
                key={row.activityType.id}
                className="min-w-0 max-w-full rounded-md bg-[var(--ft-bg-subtle)] px-2.5 py-1.5"
              >
                <WorkoutActivityRowLayout
                  leftContent={
                    <span
                      className={`min-w-0 font-medium text-[var(--ft-text-primary)] ${
                        largeTextMode ? 'text-xs' : 'text-[11px]'
                      }`}
                    >
                      {row.activityType.name}
                    </span>
                  }
                  statusContent={
                    <>
                      <WorkoutSideBadge badge={row.sideBadge} />
                      <WorkoutElapsedBadge badge={row.runningTimer ? null : row.elapsedBadge} />
                      <span
                        className={`font-semibold tabular-nums ${
                          row.isPending ? 'text-[var(--ft-text-muted)]' : 'text-[var(--ft-text-secondary)]'
                        } ${largeTextMode ? 'text-xs' : 'text-[11px]'}`}
                      >
                        {hasGoal
                          ? `${row.currentValue}${WORKOUT_GOAL_UNIT_LABEL[goalType]}`
                          : `오늘 ${row.todayEntryCount}건`}
                      </span>
                    </>
                  }
                  actionsContent={actionsContent}
                  twoTierActions={twoTierActions}
                  actionBarMarginClass="mt-1.5"
                />
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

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
  trackerId,
  projection,
  myRole,
  largeTextMode,
  pendingTimerActivityTypeIds,
  pendingEntryIds,
  latestByActivity,
  onActivateRoutine,
  onDeactivateRoutine,
  onSelectActivityType,
  onQuickLogActivityType,
  onStartDirectTimer,
  onStopTimer,
  onSelectTimer,
  onSelectBenchmarkItem,
  onOpenSettings,
}: WorkoutTodaySectionProps) {
  const hasAnyInlineActiveTimer = projection.activeRegularRoutines.some(
    (card) => card.hasActiveTimer,
  )
  const nowMs = useVisibilityNow(1000, hasAnyInlineActiveTimer)
  const { pendingIds: pendingRoutineIds, runWithPending: runRoutineWithPending } = usePendingIds()
  const { pendingIds: pendingQuickLogActivityTypeIds, runWithPending: runQuickLogWithPending } =
    usePendingIds()
  const resolvedTrackerId =
    trackerId ??
    projection.activeRegularRoutines[0]?.routine.tracker_id ??
    projection.activeBenchmarkRoutines[0]?.routine.tracker_id ??
    0
  const pendingStorageKey = getMuscleGroupPendingStorageKey(resolvedTrackerId, projection.todayKey)
  const [pendingState, setPendingState] = useState<{
    key: string
    map: Record<string, number[]>
  }>(() => ({
    key: pendingStorageKey,
    map: readMuscleGroupPendingMap(pendingStorageKey),
  }))
  const pendingMap =
    pendingState.key === pendingStorageKey
      ? pendingState.map
      : readMuscleGroupPendingMap(pendingStorageKey)
  const [openPickerItemId, setOpenPickerItemId] = useState<number | null>(null)
  const { buildRoutineDisclosure, isItemExpanded, expandItem, collapseItem } =
    useWorkoutDisclosureState(projection)
  const canEdit = myRole !== 'Viewer'

  const renderCollapsibleRoutineItem = ({
    itemId,
    name,
    isCompleted,
    achievedText,
    dotColor,
    completionSnapshot,
    hasActiveTimer,
    renderExpanded,
  }: {
    itemId: number
    name: string
    isCompleted: boolean
    achievedText: string
    dotColor?: ActivityColorKey
    completionSnapshot: ItemCompletionSnapshot
    hasActiveTimer: boolean
    renderExpanded: (collapseButton: ReactNode) => ReactNode
  }) => {
    const isExpanded = isItemExpanded(itemId, completionSnapshot, hasActiveTimer)
    const collapseButton =
      isCompleted && !hasActiveTimer ? (
        <WorkoutItemCollapseButton name={name} onCollapse={() => collapseItem(itemId)} />
      ) : undefined
    return (
      <li key={itemId} className={ROUTINE_ITEM_LI_CLASS}>
        {isCompleted && !isExpanded ? (
          <WorkoutCollapsedItemButton
            name={name}
            achievedText={achievedText}
            dotColor={dotColor}
            largeTextMode={largeTextMode}
            onExpand={() => expandItem(itemId, completionSnapshot)}
          />
        ) : (
          renderExpanded(collapseButton)
        )}
      </li>
    )
  }

  const updatePendingForItem = (itemId: number, updater: (prevIds: number[]) => number[]) => {
    const key = String(itemId)
    const nextIds = updater(pendingMap[key] ?? [])
    const nextMap = { ...pendingMap }
    if (nextIds.length === 0) {
      delete nextMap[key]
    } else {
      nextMap[key] = nextIds
    }
    writeMuscleGroupPendingMap(pendingStorageKey, nextMap)
    setPendingState({ key: pendingStorageKey, map: nextMap })
  }

  const handleAddPendingActivity = (itemId: number, activityTypeId: number) => {
    updatePendingForItem(itemId, (prev) =>
      prev.includes(activityTypeId) ? prev : [...prev, activityTypeId],
    )
    setOpenPickerItemId(null)
  }

  const handleRemovePendingActivity = (itemId: number, activityTypeId: number) => {
    updatePendingForItem(itemId, (prev) => prev.filter((id) => id !== activityTypeId))
  }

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
          {projection.activeRegularRoutines.map((card) => {
            const { routine, items, allGoalsAchieved, lastSetElapsedBadge } = card
            return (
              <WorkoutRoutineCardShell
                key={routine.id}
                routine={routine}
                largeTextMode={largeTextMode}
                canEdit={canEdit}
                isPending={pendingRoutineIds.has(routine.id)}
                disclosure={buildRoutineDisclosure(card, '목표 달성')}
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
                    const renderActivityActions = (
                      activityType: ActivityTypeItem | null,
                      options: RenderActivityActionsOptions,
                    ): RenderedActivityActions => {
                      const actionState = resolveRegularActivityActionState({
                        activityType,
                        canEdit,
                        latestByActivity,
                        sideBadge: options.sideBadge,
                        runningTimer: options.runningTimer,
                        hasExtraActions: Boolean(options.extraActions),
                      })
                      return {
                        twoTier: actionState.hasMultipleActions,
                        node: (
                          <WorkoutRegularActivityActions
                            activityType={activityType}
                            canEdit={canEdit}
                            largeTextMode={largeTextMode}
                            pendingTimerActivityTypeIds={pendingTimerActivityTypeIds}
                            pendingEntryIds={pendingEntryIds}
                            pendingQuickLogActivityTypeIds={pendingQuickLogActivityTypeIds}
                            actionState={actionState}
                            runningTimer={options.runningTimer}
                            nowMs={nowMs}
                            onQuickLog={runQuickLogAction}
                            onStartDirectTimer={onStartDirectTimer}
                            onStopTimer={onStopTimer}
                            onSelectTimer={onSelectTimer}
                            onSelectActivityType={onSelectActivityType}
                            extraActions={options.extraActions}
                          />
                        ),
                      }
                    }

                    if (itemProgress.targetKind === 'muscle_group') {
                      return renderCollapsibleRoutineItem({
                        itemId: itemProgress.item.id,
                        name: itemProgress.muscleGroupName,
                        isCompleted: itemProgress.achieved,
                        achievedText: formatGoalProgressLabel(
                          itemProgress.goalType,
                          itemProgress.goalValue,
                          itemProgress.currentValue,
                        ),
                        dotColor: itemProgress.muscleGroupColor,
                        completionSnapshot: getRegularItemCompletionSnapshot(itemProgress),
                        hasActiveTimer: hasWorkoutItemActiveTimer(itemProgress),
                        renderExpanded: (collapseButton) => (
                          <WorkoutMuscleGroupItemRow
                            itemProgress={itemProgress}
                            canEdit={canEdit}
                            largeTextMode={largeTextMode}
                            pendingActivityIds={pendingMap[String(itemProgress.item.id)] ?? []}
                            isPickerOpen={openPickerItemId === itemProgress.item.id}
                            collapseButton={collapseButton}
                            onTogglePicker={() =>
                              setOpenPickerItemId((prev) =>
                                prev === itemProgress.item.id ? null : itemProgress.item.id,
                              )
                            }
                            onAddPendingActivity={(activityTypeId) =>
                              handleAddPendingActivity(itemProgress.item.id, activityTypeId)
                            }
                            onRemovePendingActivity={(activityTypeId) =>
                              handleRemovePendingActivity(itemProgress.item.id, activityTypeId)
                            }
                            renderActivityActions={renderActivityActions}
                          />
                        ),
                      })
                    }

                    const {
                      item,
                      activityType,
                      activityName,
                      goalType,
                      goalValue,
                      goalPerSide,
                      hasGoal,
                      currentValue,
                      progressRatio,
                      todayEntryCount,
                      achieved,
                      runningTimer,
                      elapsedBadge,
                      sideBadge,
                    } = itemProgress

                    const { node: actionsContent, twoTier: twoTierActions } =
                      renderActivityActions(activityType, {
                        sideBadge,
                        runningTimer,
                      })
                    const goalProgressLabel = formatGoalProgressLabel(
                      goalType,
                      goalValue,
                      currentValue,
                      goalPerSide,
                    )

                    return renderCollapsibleRoutineItem({
                      itemId: item.id,
                      name: activityName,
                      isCompleted: achieved,
                      achievedText: goalProgressLabel,
                      completionSnapshot: getRegularItemCompletionSnapshot(itemProgress),
                      hasActiveTimer: hasWorkoutItemActiveTimer(itemProgress),
                      renderExpanded: (collapseButton) => (
                        <WorkoutRoutineItemRow
                          activityName={activityName}
                          note={item.note}
                          largeTextMode={largeTextMode}
                          twoTierActions={twoTierActions}
                          collapseButton={collapseButton}
                          rightContent={
                            <>
                              <WorkoutSideBadge badge={sideBadge} />
                              <WorkoutElapsedBadge badge={runningTimer ? null : elapsedBadge} />
                              {hasGoal ? (
                                <span
                                  className={`font-bold tabular-nums ${
                                    achieved
                                      ? 'text-[var(--ft-accent-text)]'
                                      : 'text-[var(--ft-text-secondary)]'
                                  } ${largeTextMode ? 'text-xs' : 'text-[11px]'}`}
                                >
                                  {goalProgressLabel}
                                </span>
                              ) : (
                                <span className="ft-text-xs font-semibold text-[var(--ft-text-secondary)]">
                                  오늘 {todayEntryCount}건
                                </span>
                              )}
                            </>
                          }
                          actionsContent={actionsContent}
                          footerContent={
                            hasGoal ? (
                              <WorkoutGoalProgressBar
                                currentValue={currentValue}
                                goalValue={goalValue}
                                progressRatio={progressRatio}
                              />
                            ) : undefined
                          }
                        />
                      ),
                    })
                  })}
                </ul>
              </WorkoutRoutineCardShell>
            )
          })}
        </div>
      )}

      {projection.activeBenchmarkRoutines.length > 0 && (
        <div className="space-y-2.5">
          {projection.activeBenchmarkRoutines.map((card) => {
            const { routine, items, lastSetElapsedBadge } = card
            return (
              <WorkoutRoutineCardShell
                key={routine.id}
                routine={routine}
                largeTextMode={largeTextMode}
                canEdit={canEdit}
                isPending={pendingRoutineIds.has(routine.id)}
                disclosure={buildRoutineDisclosure(card, '측정 완료')}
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
                    const isBenchCompleted = isBenchmarkItemCompleted(benchItem)
                    const todayMeasureLabel = isBenchCompleted ? `오늘 ${todayValue}${unit}` : null
                    return renderCollapsibleRoutineItem({
                      itemId: item.id,
                      name: activityName,
                      isCompleted: isBenchCompleted,
                      achievedText: todayMeasureLabel ?? '',
                      completionSnapshot: getBenchmarkItemCompletionSnapshot(benchItem),
                      hasActiveTimer: hasWorkoutItemActiveTimer(benchItem),
                      renderExpanded: (collapseButton) => (
                        <WorkoutRoutineItemRow
                          activityName={activityName}
                          note={item.note}
                          largeTextMode={largeTextMode}
                          collapseButton={collapseButton}
                          rightContent={
                            <>
                              <WorkoutElapsedBadge badge={elapsedBadge} />
                              <span className="rounded-full bg-[var(--ft-bg-muted)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ft-text-secondary)] tabular-nums">
                                {bestValue !== null ? `PR ${bestValue}${unit}` : 'PR 없음'}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                                  todayMeasureLabel !== null
                                    ? 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                                    : 'text-[var(--ft-text-muted)]'
                                }`}
                              >
                                {todayMeasureLabel ?? '오늘 미측정'}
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
                      ),
                    })
                })}
              </ul>
              </WorkoutRoutineCardShell>
            )
          })}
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
