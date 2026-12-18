import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAccessibleFormValidation } from '../hooks/useAccessibleFormValidation'
import type {
  ActivityTypeItem,
  CustomFieldDefinition,
  CustomFieldType,
} from '../types/tracker'
import { readErrorDetail } from '../utils/api'
import {
  ACTIVITY_COLOR_KEYS,
  ACTIVITY_COLOR_LABELS,
  isActivityColorKey,
  resolveActivityTypeColor,
  type ActivityColorKey,
} from '../utils/activityColor'

interface DraftField {
  uid: string
  key: string
  label: string
  type: CustomFieldType
  required: boolean
  unit: string
  optionsText: string
  displayMode: 'chip' | 'dropdown'
}

function emptyDraftField(uid: string, index: number): DraftField {
  return {
    uid,
    key: `field_${index + 1}`,
    label: '',
    type: 'text',
    required: false,
    unit: '',
    optionsText: '',
    displayMode: 'chip',
  }
}

function toDraftFields(
  schema: CustomFieldDefinition[] | null,
  makeUid: () => string,
): DraftField[] {
  if (!Array.isArray(schema)) return []
  return schema.map((f) => ({
    uid: makeUid(),
    key: f.key,
    label: f.label,
    type: f.type,
    required: f.required,
    unit: f.unit ?? '',
    optionsText: Array.isArray(f.options) ? f.options.join(', ') : '',
    displayMode: f.display_mode === 'dropdown' ? 'dropdown' : 'chip',
  }))
}

function toFieldSchemaPayload(fields: DraftField[]): CustomFieldDefinition[] {
  return fields.map((f, idx) => ({
    key: f.key.trim() || `field_${idx + 1}`,
    label: f.label.trim(),
    type: f.type,
    required: f.required,
    unit: f.type === 'number' && f.unit.trim() ? f.unit.trim() : null,
    options:
      f.type === 'select'
        ? f.optionsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : null,
    display_mode: f.type === 'select' ? f.displayMode : null,
  }))
}

interface CustomActivityTypesSectionProps {
  trackerId: number
  onUpdated: () => Promise<void>
  onError: (msg: string | null) => void
}

async function fetchAllTrackerActivityTypes(trackerId: number): Promise<ActivityTypeItem[]> {
  const res = await fetch(
    `/api/trackers/${trackerId}/activity-types?include_inactive=true`,
    { credentials: 'include' },
  )
  return res.ok ? ((await res.json()) as ActivityTypeItem[]) : []
}

function ColorCheckIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
    >
      <path d="M3.5 8.5 6.5 11.5 12.5 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function CustomActivityTypesSection({
  trackerId,
  onUpdated,
  onError,
}: CustomActivityTypesSectionProps) {
  const idPrefix = useId()
  const nextUidRef = useRef(0)
  const makeUid = () => `${idPrefix}-field-${nextUidRef.current++}`
  const customAtNameId = `${idPrefix}-at-name`
  const formRef = useRef<HTMLFormElement>(null)
  useAccessibleFormValidation(formRef)

  const [types, setTypes] = useState<ActivityTypeItem[]>([])
  const [editingId, setEditingId] = useState<number | null>(null)
  const [name, setName] = useState('')
  const [supportsTimer, setSupportsTimer] = useState(false)
  const [color, setColor] = useState<ActivityColorKey | null>(null)
  const [fields, setFields] = useState<DraftField[]>([])
  const [saving, setSaving] = useState(false)

  const loadTypes = async () => {
    setTypes(await fetchAllTrackerActivityTypes(trackerId))
  }

  useEffect(() => {
    let cancelled = false
    async function init() {
      const list = await fetchAllTrackerActivityTypes(trackerId)
      if (!cancelled) {
        setTypes(list)
      }
    }
    void init()
    return () => {
      cancelled = true
    }
  }, [trackerId])

  const resetForm = () => {
    setEditingId(null)
    setName('')
    setSupportsTimer(false)
    setColor(null)
    setFields([])
  }

  const startEdit = (activityType: ActivityTypeItem) => {
    setEditingId(activityType.id)
    setName(activityType.name)
    setSupportsTimer(activityType.supports_timer)
    setColor(isActivityColorKey(activityType.color) ? activityType.color : null)
    setFields(toDraftFields(activityType.field_schema, makeUid))
    onError(null)
  }

  const updateField = (idx: number, patch: Partial<DraftField>) => {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)))
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    onError(null)
    setSaving(true)
    try {
      const url =
        editingId !== null
          ? `/api/trackers/${trackerId}/activity-types/${editingId}`
          : `/api/trackers/${trackerId}/activity-types`
      const method = editingId !== null ? 'PATCH' : 'POST'
      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          supports_timer: supportsTimer,
          color,
          field_schema: toFieldSchemaPayload(fields),
        }),
      })
      if (!res.ok) {
        onError(await readErrorDetail(res, '커스텀 활동 유형을 저장하지 못했습니다.'))
        return
      }
      resetForm()
      await loadTypes()
      await onUpdated()
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async (activityType: ActivityTypeItem) => {
    onError(null)
    const currentlyActive = activityType.is_active !== false
    const res = currentlyActive
      ? await fetch(`/api/trackers/${trackerId}/activity-types/${activityType.id}`, {
          method: 'DELETE',
          credentials: 'include',
        })
      : await fetch(`/api/trackers/${trackerId}/activity-types/${activityType.id}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ is_active: true }),
        })
    if (!res.ok) {
      onError(await readErrorDetail(res, '활동 유형 상태를 변경하지 못했습니다.'))
      return
    }
    await loadTypes()
    await onUpdated()
  }

  const customTypes = types.filter((t) => t.source_type === 'custom')

  return (
    <section>
      <h3 className="text-sm font-semibold text-[var(--ft-text-primary)]">커스텀 활동 유형 관리</h3>
      <p className="mt-0.5 ft-text-xs text-[var(--ft-text-muted)]">
        사전 정의 9종 외에 트래커 전용 활동 유형과 동적 입력 필드를 추가할 수 있습니다.
      </p>

      <form ref={formRef} onSubmit={(e) => void handleSubmit(e)} className="mt-3 space-y-3 rounded-xl border border-[var(--ft-border)] bg-[var(--ft-bg-subtle)] p-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[160px] flex-1">
            <label htmlFor={customAtNameId} className="block text-xs font-medium text-[var(--ft-text-secondary)]">
              활동 유형 이름
            </label>
            <input
              id={customAtNameId}
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="예: 체온 측정, 터미타임"
              className="mt-1 w-full rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs text-[var(--ft-text-primary)]"
            />
          </div>
          <label className="flex items-center gap-1.5 pb-1.5 text-xs font-medium text-[var(--ft-text-secondary)]">
            <input
              type="checkbox"
              checked={supportsTimer}
              onChange={(e) => setSupportsTimer(e.target.checked)}
            />
            <span>타이머 지원</span>
          </label>
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-xs font-medium text-[var(--ft-text-secondary)]">색상</legend>
          <div className="flex flex-wrap items-center gap-2">
            <div>
              <input
                id={`${idPrefix}-color-auto`}
                type="radio"
                name={`${idPrefix}-color`}
                value=""
                checked={color === null}
                onChange={() => setColor(null)}
                className="sr-only peer"
              />
              <label
                htmlFor={`${idPrefix}-color-auto`}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 ft-text-xs font-medium text-[var(--ft-text-secondary)] transition-colors hover:bg-[var(--ft-bg-muted)] peer-checked:border-[var(--ft-accent)] peer-checked:bg-[var(--ft-bg-surface)] peer-checked:text-[var(--ft-accent-text)] peer-checked:ring-2 peer-checked:ring-[var(--ft-accent)]/30 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ft-accent)]"
              >
                {color === null && <ColorCheckIcon className="h-3 w-3 shrink-0" />}
                <span>자동</span>
              </label>
            </div>
            {ACTIVITY_COLOR_KEYS.map((key) => {
              const radioId = `${idPrefix}-color-${key}`
              const selected = color === key
              return (
                <div key={key}>
                  <input
                    id={radioId}
                    type="radio"
                    name={`${idPrefix}-color`}
                    value={key}
                    checked={selected}
                    onChange={() => setColor(key)}
                    className="sr-only peer"
                  />
                  <label
                    htmlFor={radioId}
                    data-activity-color={key}
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--ft-at-border)] bg-[var(--ft-at-bar)] text-white transition-transform hover:scale-105 peer-checked:ring-2 peer-checked:ring-[var(--ft-text-primary)] peer-checked:ring-offset-2 peer-checked:ring-offset-[var(--ft-bg-subtle)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ft-accent)]"
                  >
                    <span className="sr-only">{ACTIVITY_COLOR_LABELS[key]}</span>
                    {selected && <ColorCheckIcon className="h-3.5 w-3.5" />}
                  </label>
                </div>
              )
            })}
          </div>
        </fieldset>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--ft-text-secondary)] tabular-nums">입력 필드 ({fields.length})</span>
            <button
              type="button"
              onClick={() => setFields((prev) => [...prev, emptyDraftField(makeUid(), prev.length)])}
              className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2.5 py-1 ft-text-xs font-semibold text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              + 필드 추가
            </button>
          </div>

          {fields.map((field, idx) => (
            <div key={field.uid} className="space-y-2 rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] p-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor={`${field.uid}-label`}
                    className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                  >
                    필드 {idx + 1} 이름
                  </label>
                  <input
                    id={`${field.uid}-label`}
                    type="text"
                    required
                    value={field.label}
                    onChange={(e) => updateField(idx, { label: e.target.value })}
                    className="mt-0.5 w-full rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs text-[var(--ft-text-primary)]"
                  />
                </div>
                <div>
                  <label
                    htmlFor={`${field.uid}-type`}
                    className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                  >
                    필드 {idx + 1} 타입
                  </label>
                  <select
                    id={`${field.uid}-type`}
                    value={field.type}
                    onChange={(e) =>
                      updateField(idx, { type: e.target.value as CustomFieldType })
                    }
                    className="mt-0.5 w-full rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs text-[var(--ft-text-primary)]"
                  >
                    <option value="number">숫자</option>
                    <option value="text">텍스트</option>
                    <option value="select">단일 선택</option>
                    <option value="boolean">불리언 (예/아니오)</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {field.type === 'number' && (
                  <div className="w-28">
                    <label
                      htmlFor={`${field.uid}-unit`}
                      className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                    >
                      필드 {idx + 1} 단위
                    </label>
                    <input
                      id={`${field.uid}-unit`}
                      type="text"
                      value={field.unit}
                      onChange={(e) => updateField(idx, { unit: e.target.value })}
                      placeholder="예: ℃, kg"
                      className="mt-0.5 w-full rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs text-[var(--ft-text-primary)]"
                    />
                  </div>
                )}

                {field.type === 'select' && (
                  <>
                    <div className="min-w-[160px] flex-1">
                      <label
                        htmlFor={`${field.uid}-options`}
                        className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                      >
                        필드 {idx + 1} 선택지 (쉼표 구분)
                      </label>
                      <input
                        id={`${field.uid}-options`}
                        type="text"
                        required
                        value={field.optionsText}
                        onChange={(e) => updateField(idx, { optionsText: e.target.value })}
                        placeholder="좋음, 보통, 보챔"
                        className="mt-0.5 w-full rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs text-[var(--ft-text-primary)]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`${field.uid}-mode`}
                        className="block ft-text-xs font-medium text-[var(--ft-text-secondary)]"
                      >
                        필드 {idx + 1} 표시 방식
                      </label>
                      <select
                        id={`${field.uid}-mode`}
                        value={field.displayMode}
                        onChange={(e) =>
                          updateField(idx, {
                            displayMode: e.target.value as 'chip' | 'dropdown',
                          })
                        }
                        className="mt-0.5 rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-2 py-1 text-xs text-[var(--ft-text-primary)]"
                      >
                        <option value="chip">칩</option>
                        <option value="dropdown">드롭다운</option>
                      </select>
                    </div>
                  </>
                )}

                <label className="mt-3 flex items-center gap-1 ft-text-xs font-medium text-[var(--ft-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(e) => updateField(idx, { required: e.target.checked })}
                  />
                  <span>필드 {idx + 1} 필수</span>
                </label>

                <button
                  type="button"
                  onClick={() => setFields((prev) => prev.filter((_, i) => i !== idx))}
                  className="ml-auto mt-3 rounded px-2 py-0.5 ft-text-xs font-medium text-[var(--ft-danger-text)] hover:bg-[var(--ft-danger-bg)]"
                >
                  삭제
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end gap-2">
          {editingId !== null && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-[var(--ft-border-strong)] bg-[var(--ft-bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
            >
              편집 취소
            </button>
          )}
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[var(--ft-accent)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {editingId !== null ? '커스텀 활동 수정' : '커스텀 활동 저장'}
          </button>
        </div>
      </form>

      {customTypes.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {customTypes.map((activityType) => {
            const active = activityType.is_active !== false
            return (
              <li
                key={activityType.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-[var(--ft-border)] bg-[var(--ft-bg-surface)] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    data-activity-color={resolveActivityTypeColor(activityType)}
                    className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--ft-at-bar)]"
                  />
                  <div>
                    <span className={`font-semibold ${active ? 'text-[var(--ft-text-primary)]' : 'text-[var(--ft-text-muted)] line-through'}`}>
                      {activityType.name}
                    </span>
                    <span className="ml-2 ft-text-xs text-[var(--ft-text-muted)] tabular-nums">
                      {activityType.supports_timer ? '타이머' : '시점'} · 필드 {activityType.field_schema?.length ?? 0}개
                    </span>
                    {!active && (
                      <span className="ml-1.5 rounded bg-[var(--ft-bg-muted)] px-1.5 py-0.5 ft-text-2xs text-[var(--ft-text-muted)]">
                        비활성
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startEdit(activityType)}
                    className="rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2 py-1 ft-text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleToggleActive(activityType)}
                    className="rounded border border-[var(--ft-border-strong)] bg-[var(--ft-bg-subtle)] px-2 py-1 ft-text-xs font-medium text-[var(--ft-text-secondary)] hover:bg-[var(--ft-bg-muted)]"
                  >
                    {active ? '비활성화' : '활성화'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
