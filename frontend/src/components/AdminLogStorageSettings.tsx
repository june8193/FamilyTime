import { useEffect, useId, useState, type FormEvent } from 'react'
import type { LogSettingsResponse, UpdateLogSettingsRequest } from '../types/logs'
import { readErrorDetail } from '../utils/api'

export interface AdminLogStorageSettingsProps {
  id?: string
  isOpen?: boolean
  onFallbackDetected?: () => void
}

export function AdminLogStorageSettings({
  id,
  isOpen = true,
  onFallbackDetected,
}: AdminLogStorageSettingsProps) {
  const idPrefix = useId()
  const [settings, setSettings] = useState<LogSettingsResponse | null>(null)
  const [logDirInput, setLogDirInput] = useState('')
  const [retentionInput, setRetentionInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null)

  const applySettings = (data: LogSettingsResponse) => {
    setSettings(data)
    setLogDirInput(data.log_dir)
    setRetentionInput(String(data.retention_days))
  }

  const clearFeedback = () => {
    setSaveError(null)
    setSaveSuccess(null)
  }

  useEffect(() => {
    let cancelled = false

    async function loadSettings() {
      try {
        const res = await fetch('/api/admin/logs/settings', { credentials: 'include' })
        if (cancelled) return
        if (!res.ok) {
          setLoadError(await readErrorDetail(res, '로그 보관 설정을 불러오지 못했습니다.'))
          return
        }
        const data = (await res.json()) as LogSettingsResponse
        if (!cancelled && typeof data.log_dir === 'string') {
          applySettings(data)
          setLoadError(null)
          if (data.is_fallback) {
            onFallbackDetected?.()
          }
        }
      } catch {
        if (!cancelled) {
          setLoadError('로그 보관 설정을 불러오지 못했습니다.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void loadSettings()
    return () => {
      cancelled = true
    }
  }, [onFallbackDetected])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    clearFeedback()

    const trimmedDir = logDirInput.trim()
    if (!trimmedDir) {
      setSaveError('로그 보관 경로를 입력해 주세요.')
      return
    }

    const parsedRetention = Number(retentionInput)
    if (!Number.isInteger(parsedRetention) || parsedRetention < 1) {
      setSaveError('최대 보관 일수는 1 이상의 정수여야 합니다.')
      return
    }

    const payload: UpdateLogSettingsRequest = {
      log_dir: trimmedDir,
      retention_days: parsedRetention,
    }

    setSaving(true)
    try {
      const res = await fetch('/api/admin/logs/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        setSaveError(await readErrorDetail(res, '로그 보관 설정을 저장하지 못했습니다.'))
        return
      }
      const updated = (await res.json()) as LogSettingsResponse
      applySettings(updated)
      setSaveSuccess('로그 보관 설정을 저장했습니다.')
    } catch {
      setSaveError('로그 보관 설정을 저장하지 못했습니다.')
    } finally {
      setSaving(false)
    }
  }

  if (!isOpen) {
    return null
  }

  return (
    <section
      id={id}
      aria-labelledby={`${idPrefix}-heading`}
      className="space-y-3 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 id={`${idPrefix}-heading`} className="text-xs font-semibold text-[var(--ft-text-primary)]">
            로그 보관 설정
          </h4>
          {settings && (
            <p className="mt-0.5 ft-text-2xs text-[var(--ft-text-muted)]">
              현재 적용 경로: <code className="break-all font-mono">{settings.active_log_dir}</code>
            </p>
          )}
        </div>
      </div>

      {settings?.is_fallback && (
        <div
          role="alert"
          data-testid="log-fallback-warning"
          className="rounded-lg border border-[var(--ft-warn-border)] bg-[var(--ft-warn-bg)] px-3 py-2 text-xs text-[var(--ft-warn-text)]"
        >
          <p className="font-semibold">
            대상 로그 경로에 쓸 수 없어 기본 경로(<code className="break-all font-mono">{settings.active_log_dir}</code>)로 폴백 중입니다.
          </p>
          {settings.fallback_reason && (
            <p className="mt-0.5 ft-text-2xs break-words">{settings.fallback_reason}</p>
          )}
        </div>
      )}

      {loadError && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]"
        >
          {loadError}
        </div>
      )}

      <form
        noValidate
        onSubmit={(e) => void handleSubmit(e)}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_140px_auto] sm:items-end"
      >
        <div>
          <label
            htmlFor={`${idPrefix}-log-dir`}
            className="block ft-text-2xs font-semibold text-[var(--ft-text-secondary)]"
          >
            로그 보관 경로
          </label>
          <input
            id={`${idPrefix}-log-dir`}
            type="text"
            value={logDirInput}
            onChange={(e) => {
              setLogDirInput(e.target.value)
              clearFeedback()
            }}
            disabled={loading || saving}
            placeholder="/var/log/familytime"
            className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--ft-text-primary)] disabled:opacity-50"
          />
        </div>

        <div>
          <label
            htmlFor={`${idPrefix}-retention`}
            className="block ft-text-2xs font-semibold text-[var(--ft-text-secondary)]"
          >
            최대 보관 일수
          </label>
          <input
            id={`${idPrefix}-retention`}
            type="number"
            min={1}
            step={1}
            value={retentionInput}
            onChange={(e) => {
              setRetentionInput(e.target.value)
              clearFeedback()
            }}
            disabled={loading || saving}
            className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1.5 text-xs tabular-nums text-[var(--ft-text-primary)] disabled:opacity-50"
          />
        </div>

        <button
          type="submit"
          disabled={loading || saving}
          className="shrink-0 whitespace-nowrap rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-semibold text-[var(--ft-accent-fg)] transition hover:opacity-90 disabled:opacity-50"
        >
          {saving ? '저장 중...' : '설정 저장'}
        </button>
      </form>

      {saveError && (
        <p
          role="alert"
          className="rounded-lg border border-[var(--ft-danger-border)] bg-[var(--ft-danger-bg)] px-3 py-2 text-xs text-[var(--ft-danger-text)]"
        >
          {saveError}
        </p>
      )}

      {saveSuccess && (
        <p role="status" className="text-xs font-medium text-[var(--ft-timer-text)]">
          {saveSuccess}
        </p>
      )}
    </section>
  )
}
