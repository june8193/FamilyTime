import { useEffect, useMemo, useState } from 'react'
import type { ActivityTypeItem, RoutineRuleItem } from '../types/tracker'
import { formatSourceActivityLabel } from '../utils/routineRuleFilters'
import {
  RECOMMENDED_ROUTINE_PRESETS,
  buildRecommendedPresetPayload,
  createRoutineRule,
  deleteRoutineRule,
  fetchRoutineRulesList,
  reorderRoutineRules,
  updateRoutineRule,
  type RecommendedRoutinePreset,
  type RoutineRulePayload,
} from '../utils/routineRulesApi'
import { formatMinutesAsDuration } from '../utils/stats'
import { RoutineRuleModal } from './RoutineRuleModal'

interface TrackerRoutineRulesSectionProps {
  trackerId: number
  activityTypes: ActivityTypeItem[]
  onError: (msg: string | null) => void
  onRulesChanged?: () => void
}

function formatRuleSummary(rule: RoutineRuleItem, activityNameById: Map<number, string>): string {
  if (rule.rule_type === 'daily_window') {
    const windowText =
      rule.daily_start && rule.daily_end ? `매일 ${rule.daily_start} ~ ${rule.daily_end}` : '하루 고정 시간대'
    const targets = rule.target_activity_type_ids
      .map((id) => activityNameById.get(id))
      .filter((name): name is string => Boolean(name))
    return targets.length > 0 ? `${windowText} · 대상: ${targets.join(', ')}` : windowText
  }

  const sources = rule.source_activity_type_ids
    .map((id) => {
      const name = activityNameById.get(id)
      return name ? formatSourceActivityLabel(name, id, rule.source_activity_filters) : null
    })
    .filter((label): label is string => Boolean(label))
  const minText = rule.min_minutes !== null ? formatMinutesAsDuration(rule.min_minutes) : ''
  const maxText = rule.max_minutes !== null ? ` ~ ${formatMinutesAsDuration(rule.max_minutes)}` : ' 이상'
  const windowText =
    rule.active_window_start && rule.active_window_end
      ? ` · ${rule.active_window_start}~${rule.active_window_end}`
      : ''
  const sourceText = sources.length > 0 ? `${sources.join(', ')} 후 ` : ''
  return `${sourceText}${minText}${maxText}${windowText}`
}

export function TrackerRoutineRulesSection({
  trackerId,
  activityTypes,
  onError,
  onRulesChanged,
}: TrackerRoutineRulesSectionProps) {
  const [rules, setRules] = useState<RoutineRuleItem[]>([])
  const [loadedTrackerId, setLoadedTrackerId] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<RoutineRuleItem | null>(null)
  const loading = loadedTrackerId !== trackerId

  useEffect(() => {
    let cancelled = false
    void fetchRoutineRulesList(trackerId).then((items) => {
      if (!cancelled) {
        setRules(items)
        setLoadedTrackerId(trackerId)
      }
    })
    return () => {
      cancelled = true
    }
  }, [trackerId])

  const activeActivityMap = useMemo(() => {
    const map = new Map<number, string>()
    for (const at of activityTypes) {
      if (at.is_active !== false) {
        map.set(at.id, at.name)
      }
    }
    return map
  }, [activityTypes])

  const handleAddPreset = async (preset: RecommendedRoutinePreset) => {
    const payload = buildRecommendedPresetPayload(preset.key, activityTypes)
    if (payload.rule_type === 'elapsed_interval' && payload.source_activity_type_ids.length === 0) {
      onError('이 트래커에 일치하는 기준 활동 유형이 없어 프리셋을 바로 추가할 수 없습니다.')
      return
    }
    onError(null)
    setBusy(true)
    try {
      const result = await createRoutineRule(trackerId, payload)
      if (!result.rule) {
        onError(result.error ?? '추천 프리셋 추가에 실패했습니다.')
        return
      }
      setRules((prev) => [...prev, result.rule!])
      onRulesChanged?.()
    } finally {
      setBusy(false)
    }
  }

  const handleToggleEnabled = async (rule: RoutineRuleItem) => {
    onError(null)
    setBusy(true)
    try {
      const result = await updateRoutineRule(trackerId, rule.id, { is_enabled: !rule.is_enabled })
      if (!result.rule) {
        onError(result.error ?? '일과 규칙 상태 변경에 실패했습니다.')
        return
      }
      setRules((prev) => prev.map((r) => (r.id === rule.id ? result.rule! : r)))
      onRulesChanged?.()
    } finally {
      setBusy(false)
    }
  }

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction
    if (targetIndex < 0 || targetIndex >= rules.length) return
    const nextIds = rules.map((r) => r.id)
    const [movedId] = nextIds.splice(index, 1)
    nextIds.splice(targetIndex, 0, movedId)

    onError(null)
    setBusy(true)
    try {
      const result = await reorderRoutineRules(trackerId, nextIds)
      if (!result.rules) {
        onError(result.error ?? '일과 규칙 순서 변경에 실패했습니다.')
        return
      }
      setRules(result.rules)
      onRulesChanged?.()
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (rule: RoutineRuleItem) => {
    onError(null)
    setBusy(true)
    try {
      const err = await deleteRoutineRule(trackerId, rule.id)
      if (err) {
        onError(err)
        return
      }
      setRules((prev) => prev.filter((r) => r.id !== rule.id))
      onRulesChanged?.()
    } finally {
      setBusy(false)
    }
  }

  const handleSaveModal = async (
    payload: RoutineRulePayload,
    editingRuleId: number | null,
  ): Promise<string | null> => {
    onError(null)
    if (editingRuleId !== null) {
      const result = await updateRoutineRule(trackerId, editingRuleId, payload)
      if (!result.rule) {
        return result.error ?? '일과 규칙을 수정하지 못했습니다.'
      }
      setRules((prev) => prev.map((r) => (r.id === editingRuleId ? result.rule! : r)))
      onRulesChanged?.()
      return null
    }
    const result = await createRoutineRule(trackerId, payload)
    if (!result.rule) {
      return result.error ?? '일과 규칙을 저장하지 못했습니다.'
    }
    setRules((prev) => [...prev, result.rule!])
    onRulesChanged?.()
    return null
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">일과 규칙 관리</h3>
          <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
            권장 식사·수면 시각이나 간식 제한 시간대를 설정하면 메인 화면 일과 가이드에 실시간으로 표시됩니다.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingRule(null)
            setModalOpen(true)
          }}
          className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
        >
          규칙 추가
        </button>
      </div>

      <div className="rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3">
        <p className="text-xs font-semibold text-[var(--ft-text-primary)]">추천 프리셋 1클릭 추가</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {RECOMMENDED_ROUTINE_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              disabled={busy}
              aria-label={`+ ${preset.name}`}
              onClick={() => void handleAddPreset(preset)}
              className={`rounded-lg border px-2.5 py-1.5 text-left text-xs font-medium transition disabled:opacity-50 ${
                preset.intent === 'restricted'
                  ? 'border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] text-[var(--ft-danger-text)] hover:opacity-90'
                  : 'border-[var(--ft-accent)]/40 bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)] hover:opacity-90'
              }`}
              title={preset.description}
            >
              <span className="block font-semibold">+ {preset.name}</span>
              <span className="mt-0.5 block ft-text-2xs font-normal opacity-80">{preset.description}</span>
            </button>
          ))}
        </div>
      </div>

      {!loading && rules.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-4 py-6 text-center">
          <p className="text-xs font-semibold text-[var(--ft-text-primary)]">
            아직 등록된 일과 규칙이 없습니다.
          </p>
          <p className="mt-1 ft-text-xs text-[var(--ft-text-muted)]">
            위의 추천 프리셋을 1클릭으로 추가하거나, 직접 새 규칙을 만들어 보세요.
          </p>
        </div>
      ) : (
        <ul data-testid="routine-rules-list" className="space-y-2">
          {rules.map((rule, idx) => {
            const hasInactiveReference = [...rule.source_activity_type_ids, ...rule.target_activity_type_ids].some(
              (id) => !activeActivityMap.has(id),
            )
            return (
              <li
                key={rule.id}
                data-testid={`routine-rule-row-${rule.id}`}
                className={`rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] px-3 py-2.5 transition-opacity ${
                  rule.is_enabled ? '' : 'opacity-65'
                }`}
              >
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 ft-text-2xs font-bold ${
                          rule.intent === 'restricted'
                            ? 'bg-[var(--ft-danger-bg)] text-[var(--ft-danger-text)]'
                            : 'bg-[var(--ft-accent-soft)] text-[var(--ft-accent-text)]'
                        }`}
                      >
                        {rule.intent === 'restricted' ? '제한' : '권장'}
                      </span>
                      <span className="min-w-0 break-words text-xs font-semibold text-[var(--ft-text-primary)]">
                        {rule.name}
                      </span>
                      {hasInactiveReference && (
                        <span className="shrink-0 whitespace-nowrap rounded-full border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-2 py-0.5 ft-text-2xs font-medium text-[var(--ft-warn-text)]">
                          비활성 활동 포함
                        </span>
                      )}
                    </div>
                    <p className="mt-1 break-words ft-text-xs text-[var(--ft-text-muted)]">
                      {formatRuleSummary(rule, activeActivityMap)}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5 border-t border-[var(--ft-border)] pt-2 sm:border-t-0 sm:pt-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.is_enabled}
                      aria-label={`${rule.name} 활성화`}
                      disabled={busy}
                      onClick={() => void handleToggleEnabled(rule)}
                      className={`shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 ft-text-2xs font-semibold transition disabled:opacity-50 ${
                        rule.is_enabled
                          ? 'border-[var(--ft-accent)] bg-[var(--ft-accent)] text-white'
                          : 'border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] text-[var(--ft-text-muted)]'
                      }`}
                    >
                      {rule.is_enabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      aria-label={`${rule.name} 위로 이동`}
                      disabled={busy || idx === 0}
                      onClick={() => void handleMove(idx, -1)}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 ft-text-2xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-40"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`${rule.name} 아래로 이동`}
                      disabled={busy || idx === rules.length - 1}
                      onClick={() => void handleMove(idx, 1)}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 ft-text-2xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-40"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={`${rule.name} 편집`}
                      disabled={busy}
                      onClick={() => {
                        setEditingRule(rule)
                        setModalOpen(true)
                      }}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 ft-text-2xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
                    >
                      편집
                    </button>
                    <button
                      type="button"
                      aria-label={`${rule.name} 삭제`}
                      disabled={busy}
                      onClick={() => void handleDelete(rule)}
                      className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-2 py-1 ft-text-2xs font-semibold text-[var(--ft-danger-text)] hover:opacity-90 disabled:opacity-50"
                    >
                      삭제
                    </button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {modalOpen && (
        <RoutineRuleModal
          key={editingRule ? `edit-${editingRule.id}` : 'create'}
          open={modalOpen}
          initialRule={editingRule}
          activityTypes={activityTypes}
          onClose={() => {
            setModalOpen(false)
            setEditingRule(null)
          }}
          onSave={handleSaveModal}
        />
      )}
    </section>
  )
}
