import { useId, useState } from 'react'
import type { QuickActionRuleBadgeStatus } from '../types/tracker'
import { ROUTINE_BADGE_META } from '../utils/routineBadgeMeta'
import type { EvaluatedRoutineRule } from '../utils/routineRules'
import { formatMinutesAsDuration } from '../utils/stats'

interface RoutineGuideSectionProps {
  evaluatedRules: readonly EvaluatedRoutineRule[]
  nowMs: number
  largeTextMode?: boolean
  canEdit?: boolean
  onOpenSettings?: () => void
}

function formatLocalHhmm(ms: number): string {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

function getLocalDayDiff(targetMs: number, baseMs: number): number {
  const target = new Date(targetMs)
  const base = new Date(baseMs)
  const targetDayStart = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  const baseDayStart = new Date(base.getFullYear(), base.getMonth(), base.getDate()).getTime()
  return Math.round((targetDayStart - baseDayStart) / 86_400_000)
}

function formatReferenceTimestamp(referenceTimeMs: number, nowMs: number): string {
  const refDate = new Date(referenceTimeMs)
  const diffDays = getLocalDayDiff(nowMs, referenceTimeMs)
  const hhmm = formatLocalHhmm(referenceTimeMs)
  if (diffDays === 0) return hhmm
  if (diffDays === 1) return `어제 ${hhmm}`
  return `${refDate.getMonth() + 1}/${refDate.getDate()} ${hhmm}`
}

function formatReferenceSubtitle(item: EvaluatedRoutineRule, nowMs: number): string | null {
  if (item.referenceTimeMs === null || !item.referenceActivityName) return null
  const anchorLabel =
    item.referenceAnchor === 'start' ? ' 시작' : item.referenceAnchor === 'end' ? ' 종료' : ''
  return `기준: ${item.referenceActivityName}${anchorLabel} (${formatReferenceTimestamp(item.referenceTimeMs, nowMs)})`
}

function formatUpcomingReferenceSubtitle(item: EvaluatedRoutineRule, nowMs: number): string | null {
  const baseSubtitle =
    item.rule.rule_type === 'daily_window' && item.rule.daily_start && item.rule.daily_end
      ? `매일 ${item.rule.daily_start} ~ ${item.rule.daily_end}`
      : formatReferenceSubtitle(item, nowMs)
  if (!baseSubtitle || item.nextAtMs === null) return baseSubtitle
  const remainingMinutes = Math.max(0, Math.ceil((item.nextAtMs - nowMs) / 60_000))
  return `${baseSubtitle} · ${formatMinutesAsDuration(remainingMinutes)} 남음`
}

function formatRuleTiming(item: EvaluatedRoutineRule): string | null {
  if (item.rule.rule_type === 'daily_window' && item.rule.daily_start && item.rule.daily_end) {
    return `${item.rule.daily_start} ~ ${item.rule.daily_end}`
  }
  if (item.elapsedMinutes !== null) {
    return `${formatMinutesAsDuration(item.elapsedMinutes)} 경과`
  }
  return null
}

function formatUpcomingTarget(item: EvaluatedRoutineRule, nowMs: number): string {
  if (item.nextAtMs === null) return '예정'
  const hhmm = formatLocalHhmm(item.nextAtMs)
  const diffDays = getLocalDayDiff(item.nextAtMs, nowMs)
  if (diffDays <= 0) return `${hhmm} 예정`
  if (diffDays === 1) return `내일 ${hhmm} 예정`
  const nextDate = new Date(item.nextAtMs)
  return `${nextDate.getMonth() + 1}/${nextDate.getDate()} ${hhmm} 예정`
}

function getUpcomingIntentMeta(intent: EvaluatedRoutineRule['rule']['intent']) {
  return ROUTINE_BADGE_META[intent === 'restricted' ? 'restricted' : 'active']
}

export function RoutineGuideSection({
  evaluatedRules,
  nowMs,
  largeTextMode = false,
  canEdit = false,
  onOpenSettings,
}: RoutineGuideSectionProps) {
  const [upcomingExpanded, setUpcomingExpanded] = useState(false)
  const upcomingListId = useId()

  const triggeredRules = evaluatedRules.filter(
    (item): item is EvaluatedRoutineRule & { status: QuickActionRuleBadgeStatus } =>
      item.status === 'restricted' || item.status === 'overdue' || item.status === 'active',
  )

  const upcomingRules = evaluatedRules
    .filter((item) => item.status === 'upcoming')
    .toSorted((a, b) => (a.nextAtMs ?? Number.MAX_SAFE_INTEGER) - (b.nextAtMs ?? Number.MAX_SAFE_INTEGER))

  if (triggeredRules.length === 0 && upcomingRules.length === 0) {
    return null
  }

  const soonestUpcoming = upcomingRules[0]
  const soonestIntentMeta = soonestUpcoming ? getUpcomingIntentMeta(soonestUpcoming.rule.intent) : null

  return (
    <section
      data-testid="routine-guide-section"
      aria-label="일과 가이드"
      aria-live="polite"
      className="space-y-2"
    >
      {canEdit && onOpenSettings && (
        <div className="flex items-center justify-between gap-2 px-1">
          <span
            className={`font-bold uppercase tracking-wider text-[var(--ft-text-muted)] ${
              largeTextMode ? 'text-xs' : 'text-[11px]'
            }`}
          >
            일과 가이드
          </span>
          <button
            type="button"
            onClick={onOpenSettings}
            className={`shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2.5 py-1 font-semibold text-[var(--ft-text-secondary)] transition hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)] ${
              largeTextMode ? 'text-xs' : 'text-[11px]'
            }`}
          >
            규칙 설정
          </button>
        </div>
      )}
      {triggeredRules.length > 0 && (
        <div className="space-y-2">
          {triggeredRules.map((item) => {
            const meta = ROUTINE_BADGE_META[item.status]
            const timing = formatRuleTiming(item)
            const referenceSubtitle = formatReferenceSubtitle(item, nowMs)
            return (
              <div
                key={item.rule.id}
                data-testid={`routine-guide-card-${item.rule.id}`}
                className={`rounded-2xl border px-4 py-3 shadow-2xs ${meta.cardContainerClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 font-bold ${
                        largeTextMode ? 'text-xs' : 'text-[11px]'
                      } ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span
                      className={`truncate font-bold ${
                        largeTextMode ? 'text-base' : 'text-sm'
                      } ${meta.cardTextClass}`}
                    >
                      {item.rule.name}
                    </span>
                  </div>
                  {timing && (
                    <span
                      className={`shrink-0 font-semibold tabular-nums ${
                        largeTextMode ? 'text-xs' : 'text-[11px]'
                      } ${meta.cardTextClass}`}
                    >
                      {timing}
                    </span>
                  )}
                </div>
                {referenceSubtitle && (
                  <p
                    className={`mt-1 tabular-nums text-[var(--ft-text-secondary)] ${
                      largeTextMode ? 'text-xs' : 'text-[11px]'
                    }`}
                  >
                    {referenceSubtitle}
                  </p>
                )}
                {item.rule.message && (
                  <p
                    className={`mt-1 ${
                      largeTextMode ? 'text-sm' : 'text-xs'
                    } text-[var(--ft-text-primary)]`}
                  >
                    {item.rule.message}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
      {soonestUpcoming && soonestIntentMeta && (
        <div className="rounded-2xl border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-4 py-2.5 shadow-2xs">
          <button
            type="button"
            aria-expanded={upcomingExpanded}
            aria-controls={upcomingListId}
            onClick={() => setUpcomingExpanded((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span
                className={`shrink-0 rounded-full bg-[var(--ft-bg-muted)] px-2 py-0.5 font-semibold text-[var(--ft-text-secondary)] ${
                  largeTextMode ? 'text-xs' : 'text-[11px]'
                }`}
              >
                다음 규칙
              </span>
              <span
                className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold ${
                  largeTextMode ? 'text-[11px]' : 'text-[10px]'
                } ${soonestIntentMeta.badgeClass}`}
              >
                {soonestIntentMeta.label}
              </span>
              <span
                className={`truncate font-semibold text-[var(--ft-text-primary)] ${
                  largeTextMode ? 'text-sm' : 'text-xs'
                }`}
              >
                {soonestUpcoming.rule.name}
              </span>
              <span
                className={`shrink-0 font-medium tabular-nums text-[var(--ft-text-muted)] ${
                  largeTextMode ? 'text-sm' : 'text-xs'
                }`}
              >
                {formatUpcomingTarget(soonestUpcoming, nowMs)}
              </span>
            </span>
            <span aria-hidden="true" className="shrink-0 text-xs text-[var(--ft-text-muted)]">
              {upcomingExpanded ? '▴' : '▾'}
            </span>
          </button>

          {upcomingExpanded && (
            <ul
              id={upcomingListId}
              className="mt-2.5 space-y-2 border-t border-[var(--ft-border)] pt-2"
            >
              {upcomingRules.map((item) => {
                const upcomingSubtitle = formatUpcomingReferenceSubtitle(item, nowMs)
                const intentMeta = getUpcomingIntentMeta(item.rule.intent)
                return (
                  <li
                    key={item.rule.id}
                    className={`space-y-0.5 ${largeTextMode ? 'text-sm' : 'text-xs'}`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <span
                          className={`shrink-0 rounded-full px-1.5 py-0.5 font-bold ${
                            largeTextMode ? 'text-[11px]' : 'text-[10px]'
                          } ${intentMeta.badgeClass}`}
                        >
                          {intentMeta.label}
                        </span>
                        <span className="font-semibold text-[var(--ft-text-primary)]">
                          {item.rule.name}
                        </span>
                        {item.rule.message && (
                          <span className="text-[var(--ft-text-secondary)]">
                            {item.rule.message}
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 tabular-nums text-[var(--ft-text-muted)]">
                        {formatUpcomingTarget(item, nowMs)}
                      </span>
                    </div>
                    {upcomingSubtitle && (
                      <p
                        className={`tabular-nums text-[var(--ft-text-muted)] ${
                          largeTextMode ? 'text-xs' : 'text-[11px]'
                        }`}
                      >
                        {upcomingSubtitle}
                      </p>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
