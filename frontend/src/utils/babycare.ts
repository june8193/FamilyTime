import type {
  BreastfeedingSide,
  DiaperType,
  EntryItem,
  SleepType,
} from '../types/tracker'
import { readErrorDetail } from './api'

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
}

export function getOppositeBreastfeedingSide(
  lastSide: BreastfeedingSide | null | undefined,
): BreastfeedingSide {
  return lastSide === '좌' ? '우' : '좌'
}

export async function saveEntryRequest(params: {
  url: string
  method: 'POST' | 'PATCH'
  activityTypeId?: number
  activityTypeCode: string
  form: EntryFormState
  fallbackError: string
}): Promise<string | null> {
  const { url, method, activityTypeId, activityTypeCode, form, fallbackError } = params
  const payload: Record<string, unknown> = {
    started_at: fromLocalDateTimeInputValue(form.startedAt),
    ended_at: form.endedAt ? fromLocalDateTimeInputValue(form.endedAt) : null,
    memo: form.memo.trim() || null,
    details: buildEntryDetailsPayload(activityTypeCode, form),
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
  code: string,
  form: EntryFormState,
): Record<string, unknown> {
  switch (code) {
    case 'sleep':
      return { sleep_type: form.sleepType }
    case 'breastfeeding':
      return { side: form.side }
    case 'formula':
      return { amount_ml: Number(form.amountMl) }
    case 'baby_food':
      return {
        menu: form.menu.trim(),
        ...(form.amountG.trim() ? { amount_g: Number(form.amountG) } : {}),
      }
    case 'diaper':
      return { diaper_type: form.diaperType }
    case 'medication':
      return {
        medicine_name: form.medicineName.trim(),
        dosage: form.dosage.trim(),
        ...(form.temperatureC.trim() ? { temperature_c: Number(form.temperatureC) } : {}),
      }
    case 'hospital':
      return {
        hospital_name: form.hospitalName.trim(),
        diagnosis: form.diagnosis.trim(),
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

export function formatEntrySummary(entry: EntryItem): string {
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
      const name = typeof d.medicine_name === 'string' ? d.medicine_name : ''
      const dosage = typeof d.dosage === 'string' ? ` ${d.dosage}` : ''
      const temp = typeof d.temperature_c === 'number' ? ` · ${d.temperature_c}℃` : ''
      return `${name}${dosage}${temp}`.trim()
    }
    case 'hospital': {
      const hosp = typeof d.hospital_name === 'string' ? d.hospital_name : ''
      const diag = typeof d.diagnosis === 'string' ? ` · ${d.diagnosis}` : ''
      const temp = typeof d.temperature_c === 'number' ? ` · ${d.temperature_c}℃` : ''
      return `${hosp}${diag}${temp}`.trim()
    }
    case 'bath':
      return '목욕 완료'
    case 'memo':
      return entry.memo ?? ''
    default:
      return entry.memo ?? ''
  }
}
