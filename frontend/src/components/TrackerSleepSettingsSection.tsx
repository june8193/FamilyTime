import { useId, useState, type FormEvent } from 'react'
import type { TrackerLiveStore } from '../stores/trackerLiveStore'
import type { TrackerDetail } from '../types/tracker'
import { getDefaultNightSleepWindow, resolveNightSleepWindow } from '../utils/activityCatalog'

interface TrackerSleepSettingsSectionProps {
  store: TrackerLiveStore
  tracker: TrackerDetail
  onError: (msg: string | null) => void
}

export function TrackerSleepSettingsSection({
  store,
  tracker,
  onError,
}: TrackerSleepSettingsSectionProps) {
  const headingId = useId()
  const startInputId = useId()
  const endInputId = useId()

  const defaultWindow = getDefaultNightSleepWindow(tracker.category)
  const resolved = resolveNightSleepWindow(tracker)
  const windowKey = `${resolved.start}-${resolved.end}`
  const [prevWindowKey, setPrevWindowKey] = useState(windowKey)
  const [start, setStart] = useState(resolved.start)
  const [end, setEnd] = useState(resolved.end)
  const [saving, setSaving] = useState(false)
  const [savedNotice, setSavedNotice] = useState(false)

  if (windowKey !== prevWindowKey) {
    setPrevWindowKey(windowKey)
    setStart(resolved.start)
    setEnd(resolved.end)
  }

  const submitWindow = async (nextStart: string, nextEnd: string) => {
    if (!nextStart || !nextEnd || nextStart === nextEnd) {
      onError('시작 시각과 종료 시각은 달라야 합니다.')
      return
    }
    onError(null)
    setSaving(true)
    setSavedNotice(false)
    try {
      const err = await store.updateSleepSettings({
        night_sleep_start: nextStart,
        night_sleep_end: nextEnd,
      })
      if (err) {
        onError(err)
      } else {
        setSavedNotice(true)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    void submitWindow(start, end)
  }

  const handleResetDefault = () => {
    setStart(defaultWindow.start)
    setEnd(defaultWindow.end)
    void submitWindow(defaultWindow.start, defaultWindow.end)
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 id={headingId} className="text-sm font-semibold text-[var(--ft-text-primary)]">
            밤잠 기준 시간대
          </h3>
          <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
            설정한 시간대 안에 시작된 수면은 자동으로 밤잠으로 분류됩니다. 이미 저장된 기록은 변경되지 않습니다.
          </p>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={handleResetDefault}
          className="shrink-0 whitespace-nowrap rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)] disabled:opacity-50"
        >
          기본값 복원
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3">
        <div>
          <label
            htmlFor={startInputId}
            className="block text-xs font-medium text-[var(--ft-text-secondary)]"
          >
            시작 시각
          </label>
          <input
            id={startInputId}
            type="time"
            required
            disabled={saving}
            value={start}
            onChange={(e) => {
              setStart(e.target.value)
              setSavedNotice(false)
            }}
            className="mt-1 rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-sm text-[var(--ft-text-primary)] tabular-nums"
          />
        </div>
        <div>
          <label
            htmlFor={endInputId}
            className="block text-xs font-medium text-[var(--ft-text-secondary)]"
          >
            종료 시각
          </label>
          <input
            id={endInputId}
            type="time"
            required
            disabled={saving}
            value={end}
            onChange={(e) => {
              setEnd(e.target.value)
              setSavedNotice(false)
            }}
            className="mt-1 rounded-xl border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-sm text-[var(--ft-text-primary)] tabular-nums"
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="shrink-0 whitespace-nowrap rounded-xl bg-[var(--ft-accent)] px-4 py-2 text-xs font-bold text-[var(--ft-accent-fg)] hover:opacity-90 disabled:opacity-50"
        >
          저장
        </button>
        {savedNotice && (
          <span role="status" className="text-xs font-medium text-[var(--ft-text-secondary)]">
            저장됨
          </span>
        )}
      </form>
    </section>
  )
}
