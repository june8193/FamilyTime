import { toLocalDateTimeInputValue } from './babycare'

export interface TimeNudgeOption {
  label: string
  deltaMinutes: number
}

export interface StartTimeAdjustmentOptions {
  endedAt?: string
  supportsTimer?: boolean
  nowMs?: number
}

export interface StartTimeAdjustmentResult {
  startedAt: string
  endedAt?: string
  clampMessage: string | null
  statusMessage: string | null
}

const FUTURE_CLAMP_MESSAGE = '현재 시각 이후로 이동할 수 없어 현재 시각으로 맞췄습니다.'
const END_TIME_ADJUSTED_MESSAGE = '종료 시각이 시작 시각보다 앞서 있어 시작 시각으로 맞췄습니다.'

export const START_TIME_NUDGE_OPTIONS: readonly TimeNudgeOption[] = [
  { label: '-1H', deltaMinutes: -60 },
  { label: '-10분', deltaMinutes: -10 },
  { label: '-1분', deltaMinutes: -1 },
  { label: '+1분', deltaMinutes: 1 },
  { label: '+10분', deltaMinutes: 10 },
  { label: '+1H', deltaMinutes: 60 },
]

function floorToMinuteMs(source: Date | number = Date.now()): number {
  const date = typeof source === 'number' ? new Date(source) : new Date(source.getTime())
  date.setSeconds(0, 0)
  return date.getTime()
}

export function parseLocalDateTimeMinutesMs(value: string): number | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return floorToMinuteMs(date)
}

export function isAtOrAfterNowMinute(value: string, nowMs: number = Date.now()): boolean {
  const valueMs = parseLocalDateTimeMinutesMs(value)
  if (valueMs === null) return false
  return valueMs >= floorToMinuteMs(nowMs)
}

function buildStartTimeAdjustmentResult(
  nextStartedAtMs: number,
  options: StartTimeAdjustmentOptions,
  clampedToNow = false,
): StartTimeAdjustmentResult {
  const startedAt = toLocalDateTimeInputValue(new Date(nextStartedAtMs))
  const clampMessage = clampedToNow ? FUTURE_CLAMP_MESSAGE : null
  const messages: string[] = clampMessage ? [clampMessage] : []

  let adjustedEndedAt: string | undefined
  if (options.supportsTimer && options.endedAt) {
    const endedAtMs = parseLocalDateTimeMinutesMs(options.endedAt)
    if (endedAtMs !== null && endedAtMs < nextStartedAtMs) {
      adjustedEndedAt = startedAt
      messages.push(END_TIME_ADJUSTED_MESSAGE)
    }
  }

  return {
    startedAt,
    endedAt: adjustedEndedAt,
    clampMessage,
    statusMessage: messages.length > 0 ? messages.join(' ') : null,
  }
}

export function nudgeStartTime(
  value: string,
  deltaMinutes: number,
  options: StartTimeAdjustmentOptions = {},
): StartTimeAdjustmentResult | null {
  const currentMs = parseLocalDateTimeMinutesMs(value)
  if (currentMs === null) return null

  const nowMinuteMs = floorToMinuteMs(options.nowMs ?? Date.now())
  let nextMs = currentMs + deltaMinutes * 60_000
  let clampedToNow = false

  if (deltaMinutes > 0) {
    if (currentMs >= nowMinuteMs) {
      return { startedAt: value, clampMessage: null, statusMessage: null }
    }
    if (nextMs > nowMinuteMs) {
      nextMs = nowMinuteMs
      clampedToNow = true
    }
  }

  return buildStartTimeAdjustmentResult(nextMs, options, clampedToNow)
}

export function setStartTimeToNow(
  options: StartTimeAdjustmentOptions = {},
): StartTimeAdjustmentResult {
  return buildStartTimeAdjustmentResult(floorToMinuteMs(options.nowMs ?? Date.now()), options)
}
