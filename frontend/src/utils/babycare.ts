import type {
  ActivityTypeItem,
  BreastfeedingSide,
  CustomFieldDefinition,
  DiaperType,
  EntryItem,
  EntryPrefillHints,
  SleepType,
} from '../types/tracker'
import { readErrorDetail } from './api'
import { formatMinutesAsDuration } from './stats'

export interface EntryFormState {
  startedAt: string
  endedAt: string
  memo: string
  sleepType: SleepType
  sleepManuallySet: boolean
  side: BreastfeedingSide
  amountMl: string
  menu: string
  amountG: string
  diaperType: DiaperType
  medicineName: string
  dosage: string
  hospitalName: string
  diagnosis: string
  temperatureC: string
  customDetails: Record<string, string | boolean>
}

export function getOppositeBreastfeedingSide(
  lastSide: BreastfeedingSide | null | undefined,
): BreastfeedingSide {
  return lastSide === '좌' ? '우' : '좌'
}

export function toCustomDetailsFormState(
  details: Record<string, unknown>,
  fieldSchema?: CustomFieldDefinition[] | null,
): Record<string, string | boolean> {
  if (!Array.isArray(fieldSchema)) return {}
  const result: Record<string, string | boolean> = {}
  for (const field of fieldSchema) {
    const val = details[field.key]
    if (field.type === 'boolean') {
      if (typeof val === 'boolean') {
        result[field.key] = val
      }
    } else if (typeof val === 'number' || typeof val === 'string') {
      result[field.key] = String(val)
    } else {
      result[field.key] = ''
    }
  }
  return result
}

export type ActivityTypeDescriptor = Pick<ActivityTypeItem, 'code' | 'field_schema'>

export function buildDirectEntryDetails(
  activityType: ActivityTypeDescriptor,
  prefill?: EntryPrefillHints,
  now: Date = new Date(),
): Record<string, unknown> {
  if (Array.isArray(activityType.field_schema)) {
    return {}
  }
  switch (activityType.code) {
    case 'sleep':
      return { sleep_type: suggestSleepType(now) }
    case 'breastfeeding':
      return { side: getOppositeBreastfeedingSide(prefill?.breastfeeding_last_side) }
    case 'diaper':
      return { diaper_type: '소변' }
    default:
      return {}
  }
}

export async function saveEntryRequest(params: {
  url: string
  method: 'POST' | 'PATCH'
  activityTypeId?: number
  activityType: ActivityTypeDescriptor
  form: EntryFormState
  fallbackError: string
}): Promise<string | null> {
  const { url, method, activityTypeId, activityType, form, fallbackError } = params
  const payload: Record<string, unknown> = {
    started_at: fromLocalDateTimeInputValue(form.startedAt),
    ended_at: form.endedAt ? fromLocalDateTimeInputValue(form.endedAt) : null,
    memo: form.memo.trim() || null,
    details: buildEntryDetailsPayload(activityType, form),
  }
  if (activityTypeId !== undefined) {
    payload.activity_type_id = activityTypeId
  }
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    return readErrorDetail(res, fallbackError)
  }
  return null
}

export function buildEntryDetailsPayload(
  activityType: ActivityTypeDescriptor,
  form: EntryFormState,
): Record<string, unknown> {
  if (Array.isArray(activityType.field_schema)) {
    const out: Record<string, unknown> = {}
    for (const field of activityType.field_schema) {
      const raw = form.customDetails[field.key]
      if (field.type === 'boolean') {
        if (typeof raw === 'boolean') {
          out[field.key] = raw
        }
        continue
      }
      if (typeof raw !== 'string') continue
      const trimmed = raw.trim()
      if (!trimmed) continue
      if (field.type === 'number') {
        out[field.key] = Number(trimmed)
      } else {
        out[field.key] = trimmed
      }
    }
    return out
  }
  switch (activityType.code) {
    case 'sleep':
      return { sleep_type: form.sleepType }
    case 'breastfeeding':
      return { side: form.side }
    case 'formula':
      return form.amountMl.trim() ? { amount_ml: Number(form.amountMl) } : {}
    case 'baby_food':
      return {
        ...(form.menu.trim() ? { menu: form.menu.trim() } : {}),
        ...(form.amountG.trim() ? { amount_g: Number(form.amountG) } : {}),
      }
    case 'diaper':
      return { diaper_type: form.diaperType }
    case 'medication':
      return {
        ...(form.medicineName.trim() ? { medicine_name: form.medicineName.trim() } : {}),
        ...(form.dosage.trim() ? { dosage: form.dosage.trim() } : {}),
        ...(form.temperatureC.trim() ? { temperature_c: Number(form.temperatureC) } : {}),
      }
    case 'hospital':
      return {
        ...(form.hospitalName.trim() ? { hospital_name: form.hospitalName.trim() } : {}),
        ...(form.diagnosis.trim() ? { diagnosis: form.diagnosis.trim() } : {}),
        ...(form.temperatureC.trim() ? { temperature_c: Number(form.temperatureC) } : {}),
      }
    default:
      return {}
  }
}

const WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'] as const

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

function getDateParts(source: Date | string) {
  const d = typeof source === 'string' ? new Date(source) : source
  return {
    year: d.getFullYear(),
    month: pad2(d.getMonth() + 1),
    day: pad2(d.getDate()),
    hour: pad2(d.getHours()),
    minute: pad2(d.getMinutes()),
    weekday: WEEKDAYS_KO[d.getDay()],
  }
}

export function suggestSleepType(date: Date): SleepType {
  const hour = date.getHours()
  return hour >= 19 || hour < 5 ? '밤잠' : '낮잠'
}

export function toLocalDateTimeInputValue(source: Date | string): string {
  const p = getDateParts(source)
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`
}

export function fromLocalDateTimeInputValue(value: string): string {
  return new Date(value).toISOString()
}

export function formatTimelineDateHeader(iso: string): string {
  const p = getDateParts(iso)
  return `${p.year}-${p.month}-${p.day} (${p.weekday})`
}

export function getLocalDateKey(iso: string): string {
  const p = getDateParts(iso)
  return `${p.year}-${p.month}-${p.day}`
}

export function formatTimeHHmm(iso: string): string {
  const p = getDateParts(iso)
  return `${p.hour}:${p.minute}`
}

export function formatDurationBetween(
  startedAt: string,
  endedAt: string | null | undefined,
): string | null {
  if (!endedAt) return null
  const startMs = new Date(startedAt).getTime()
  const endMs = new Date(endedAt).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return null
  const roundedMinutes = Math.round((endMs - startMs) / 60_000)
  if (roundedMinutes <= 0) return null
  return formatMinutesAsDuration(roundedMinutes)
}

export function formatEntryTimeRange(
  startedAt: string,
  endedAt: string | null | undefined,
): string {
  if (endedAt && endedAt !== startedAt) {
    const range = `${formatTimeHHmm(startedAt)} ~ ${formatTimeHHmm(endedAt)}`
    const duration = formatDurationBetween(startedAt, endedAt)
    return duration ? `${range} (${duration})` : range
  }
  return formatTimeHHmm(startedAt)
}

export function formatEntrySummary(
  entry: EntryItem,
  activityTypes?: ActivityTypeItem[],
): string {
  const d = entry.details
  switch (entry.activity_type_code) {
    case 'sleep':
      return typeof d.sleep_type === 'string' ? d.sleep_type : ''
    case 'breastfeeding':
      return typeof d.side === 'string' ? `${d.side}측` : ''
    case 'formula':
      return typeof d.amount_ml === 'number' ? `${d.amount_ml}ml` : ''
    case 'baby_food': {
      const menu = typeof d.menu === 'string' ? d.menu : ''
      const amount = typeof d.amount_g === 'number' ? ` ${d.amount_g}g` : ''
      return `${menu}${amount}`.trim()
    }
    case 'diaper':
      return typeof d.diaper_type === 'string' ? d.diaper_type : ''
    case 'medication': {
      const name = typeof d.medicine_name === 'string' ? d.medicine_name.trim() : ''
      const dosage = typeof d.dosage === 'string' ? d.dosage.trim() : ''
      const namePart = [name, dosage].filter(Boolean).join(' ')
      const tempPart = typeof d.temperature_c === 'number' ? `${d.temperature_c}℃` : ''
      return [namePart, tempPart].filter(Boolean).join(' · ')
    }
    case 'hospital': {
      const hosp = typeof d.hospital_name === 'string' ? d.hospital_name.trim() : ''
      const diag = typeof d.diagnosis === 'string' ? d.diagnosis.trim() : ''
      const temp = typeof d.temperature_c === 'number' ? `${d.temperature_c}℃` : ''
      return [hosp, diag, temp].filter(Boolean).join(' · ')
    }
    case 'bath':
      return '목욕 완료'
    case 'memo':
      return entry.memo ?? ''
    default: {
      const matched = activityTypes?.find(
        (activityType) => activityType.id === entry.activity_type_id,
      )
      const schema = matched?.field_schema
      if (Array.isArray(schema) && schema.length > 0) {
        const parts: string[] = []
        for (const field of schema) {
          const val = d[field.key]
          if (val === undefined || val === null || val === '') continue
          if (field.type === 'number' && typeof val === 'number') {
            parts.push(`${val}${field.unit ?? ''}`)
          } else if (field.type === 'boolean' && typeof val === 'boolean') {
            parts.push(`${field.label} ${val ? '예' : '아니오'}`)
          } else {
            parts.push(String(val))
          }
        }
        if (parts.length > 0) return parts.join(' · ')
      }
      const fallbackParts = Object.values(d)
        .filter((v) => v !== null && v !== undefined && v !== '')
        .map((v) => (typeof v === 'boolean' ? (v ? '예' : '아니오') : String(v)))
      return fallbackParts.length > 0 ? fallbackParts.join(' · ') : (entry.memo ?? '')
    }
  }
}

export async function executeTimerMutation(params: {
  url: string
  method: 'POST' | 'PATCH' | 'DELETE'
  body?: Record<string, unknown>
  fallbackError: string
  conflictStatuses: number[]
  onUpdated: () => Promise<void>
  onConflict?: (message: string) => void
  onClose: () => void
  setError: (msg: string | null) => void
  setSubmitting: (val: boolean) => void
}): Promise<void> {
  const {
    url,
    method,
    body,
    fallbackError,
    conflictStatuses,
    onUpdated,
    onConflict,
    onClose,
    setError,
    setSubmitting,
  } = params
  setError(null)
  setSubmitting(true)
  try {
    const res = await fetch(url, {
      method,
      credentials: 'include',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) {
      const msg = await readErrorDetail(res, fallbackError)
      if (conflictStatuses.includes(res.status) && onConflict) {
        onConflict(msg)
        await onUpdated()
        onClose()
        return
      }
      setError(msg)
      return
    }
    await onUpdated()
    onClose()
  } catch {
    setError('네트워크 오류가 발생했습니다.')
  } finally {
    setSubmitting(false)
  }
}

const HOUR_MS = 3_600_000

export function getOverdueThresholdMs(activityTypeCode: string): number {
  switch (activityTypeCode) {
    case 'sleep':
      return 14 * HOUR_MS
    case 'breastfeeding':
      return 2 * HOUR_MS
    default:
      return 4 * HOUR_MS
  }
}

export function isTimerOverdue(entry: EntryItem, nowMs: number): boolean {
  const startedMs = new Date(entry.started_at).getTime()
  if (Number.isNaN(startedMs)) return false
  return nowMs - startedMs > getOverdueThresholdMs(entry.activity_type_code)
}

export function formatTimerElapsed(startedAtIso: string, nowMs: number): string {
  const startedMs = new Date(startedAtIso).getTime()
  if (Number.isNaN(startedMs)) return '00:00'
  const totalSeconds = Math.max(0, Math.floor((nowMs - startedMs) / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) {
    return `${hours}시간 ${pad2(minutes)}분 ${pad2(seconds)}초`
  }
  return `${pad2(minutes)}:${pad2(seconds)}`
}

const relativeTimeFormatterKo = new Intl.RelativeTimeFormat('ko-KR', { numeric: 'always' })

export function formatElapsedSince(iso: string, nowMs: number): string {
  const targetMs = new Date(iso).getTime()
  if (Number.isNaN(targetMs)) return '-'
  const diffMinutes = Math.max(0, Math.floor((nowMs - targetMs) / 60_000))
  if (diffMinutes < 1) return '방금 전'
  if (diffMinutes < 60) {
    return relativeTimeFormatterKo.format(-diffMinutes, 'minute')
  }
  const hours = Math.floor(diffMinutes / 60)
  const mins = diffMinutes % 60
  if (hours < 24) {
    if (mins > 0) {
      return `${formatMinutesAsDuration(diffMinutes)} 전`
    }
    return relativeTimeFormatterKo.format(-hours, 'hour')
  }
  const days = Math.floor(hours / 24)
  return relativeTimeFormatterKo.format(-days, 'day')
}
