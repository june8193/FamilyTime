import { useId, useMemo, useState } from 'react'
import type { TrackerLiveStore } from '../stores/trackerLiveStore'
import type { TrackerDetail } from '../types/tracker'
import {
  getElapsedSummaryOptions,
  hasActiveActivityTypes,
  resolveElapsedSummaryKeys,
} from '../utils/elapsedSummary'
import { ElapsedSummaryConfigModal } from './ElapsedSummaryConfigModal'

interface TrackerElapsedSummarySettingsSectionProps {
  store: TrackerLiveStore
  tracker: TrackerDetail
}

/**
 * Settings section in `트래커 설정 > 활동 관리` allowing Owner/Editor to inspect,
 * edit, re-enable (from `[]`), or reset (`null`) the Tracker's elapsed summary banner.
 */
export function TrackerElapsedSummarySettingsSection({
  store,
  tracker,
}: TrackerElapsedSummarySettingsSectionProps) {
  const headingId = useId()
  const [modalOpen, setModalOpen] = useState(false)

  const elapsedSummaryKeys = tracker.elapsed_summary_keys ?? null
  const hasActiveTypes = useMemo(
    () => hasActiveActivityTypes(tracker.activity_types),
    [tracker.activity_types],
  )
  const availableOptions = useMemo(
    () => getElapsedSummaryOptions(tracker.category, tracker.activity_types),
    [tracker.category, tracker.activity_types],
  )
  const selectedKeys = useMemo(
    () => resolveElapsedSummaryKeys(tracker.category, elapsedSummaryKeys, tracker.activity_types),
    [tracker.category, elapsedSummaryKeys, tracker.activity_types],
  )
  const selectedOptions = useMemo(() => {
    const optionByKey = new Map(availableOptions.map((opt) => [opt.key, opt]))
    return selectedKeys
      .map((key) => optionByKey.get(key))
      .filter((opt): opt is NonNullable<typeof opt> => opt !== undefined)
  }, [availableOptions, selectedKeys])

  const isDefault = elapsedSummaryKeys === null

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div>
        <h3 id={headingId} className="text-sm font-semibold text-[var(--ft-text-primary)]">
          경과 요약 배너
        </h3>
        <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
          선택된 항목이 1개 이상일 때만 홈 상단에 배너가 표시됩니다. 모두 해제하면 배너가 숨겨집니다.
        </p>
      </div>

      {!hasActiveTypes ? (
        <div className="rounded-xl border border-dashed border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] p-4 text-xs text-[var(--ft-text-muted)]">
          등록된 활동 유형이 없습니다. 활동 유형을 1개 이상 추가하면 경과 요약 배너가 자동으로 활성화되고 항목을 설정할 수 있습니다.
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--ft-text-secondary)]">
              표시 항목 ({selectedOptions.length}개){isDefault ? ' (기본값)' : ''}
            </span>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] hover:text-[var(--ft-text-primary)]"
            >
              {selectedOptions.length > 0 ? '항목 편집' : '항목 선택해서 켜기'}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {selectedOptions.length > 0 ? (
              selectedOptions.map((opt) => (
                <span
                  key={opt.key}
                  className="rounded-full border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ft-text-primary)]"
                >
                  {opt.label}
                </span>
              ))
            ) : (
              <span className="text-xs text-[var(--ft-text-muted)]">
                선택된 항목 없음 (홈 배너 숨김)
              </span>
            )}
          </div>
        </div>
      )}

      {hasActiveTypes && (
        <ElapsedSummaryConfigModal
          open={modalOpen}
          options={availableOptions}
          initialSelectedKeys={selectedKeys}
          onClose={() => setModalOpen(false)}
          onSaveKeys={(keys) => store.updateElapsedSummarySettings({ elapsed_summary_keys: keys })}
        />
      )}
    </section>
  )
}
