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

export interface EndTimeAdjustmentOptions {
  startedAt?: string
  nowMs?: number
}

export interface EndTimeAdjustmentResult {
  endedAt: string
  statusMessage: string | null
}

const FUTURE_CLAMP_MESSAGE = '현재 시각 이후로 이동할 수 없어 현재 시각으로 맞췄습니다.'
const END_TIME_ADJUSTED_MESSAGE = '종료 시각이 시작 시각보다 앞서 있어 시작 시각으로 맞췄습니다.'
const DURATION_FLOOR_MESSAGE = '소요 시간은 0분 미만으로 줄일 수 없어 시작 시각으로 맞췄습니다.'
const END_BEFORE_START_NOW_MESSAGE = '종료 시각이 시작 시각보다 앞설 수 없어 시작 시각으로 맞췄습니다.'
const END_INVERTED_REBASE_MESSAGE = '종료 시각이 시작 시각보다 앞서 있어 시작 시각 기준으로 조정했습니다.'

export const START_TIME_NUDGE_OPTIONS: readonly TimeNudgeOption[] = [
  { label: '-1H', deltaMinutes: -60 },
  { label: '-10분', deltaMinutes: -10 },
  { label: '-1분', deltaMinutes: -1 },
  { label: '+1분', deltaMinutes: 1 },
  { label: '+10분', deltaMinutes: 10 },
  { label: '+1H', deltaMinutes: 60 },
]

export const DURATION_NUDGE_OPTIONS: readonly TimeNudgeOption[] = [
  { label: '-30', deltaMinutes: -30 },
  { label: '-5', deltaMinutes: -5 },
  { label: '-1', deltaMinutes: -1 },
  { label: '+1', deltaMinutes: 1 },
  { label: '+5', deltaMinutes: 5 },
  { label: '+30', deltaMinutes: 30 },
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

function parseOptionalMinuteMs(value: string | undefined): number | null {
  return value ? parseLocalDateTimeMinutesMs(value) : null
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
  if (options.supportsTimer) {
    const endedAtMs = parseOptionalMinuteMs(options.endedAt)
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

export function setEndTimeToNow(
  options: EndTimeAdjustmentOptions = {},
): EndTimeAdjustmentResult {
  const nowMinuteMs = floorToMinuteMs(options.nowMs ?? Date.now())
  const startedAtMs = parseOptionalMinuteMs(options.startedAt)
  if (startedAtMs !== null && nowMinuteMs < startedAtMs) {
    return {
      endedAt: toLocalDateTimeInputValue(new Date(startedAtMs)),
      statusMessage: END_BEFORE_START_NOW_MESSAGE,
    }
  }
  return {
    endedAt: toLocalDateTimeInputValue(new Date(nowMinuteMs)),
    statusMessage: null,
  }
}

function resolveEffectiveEndMs(
  endedAtMs: number | null,
  startedAtMs: number | null,
): { baseMs: number | null; wasInverted: boolean } {
  if (endedAtMs !== null && (startedAtMs === null || endedAtMs >= startedAtMs)) {
    return { baseMs: endedAtMs, wasInverted: false }
  }
  return { baseMs: startedAtMs, wasInverted: endedAtMs !== null && startedAtMs !== null }
}

export function getStartTimeStepperState(
  startedAt: string,
  nowMs: number = Date.now(),
): { plusDisabled: boolean; minusDisabled: boolean } {
  const hasValidValue = parseLocalDateTimeMinutesMs(startedAt) !== null
  return {
    plusDisabled: !hasValidValue || isAtOrAfterNowMinute(startedAt, nowMs),
    minusDisabled: !hasValidValue,
  }
}

export function getEndTimeStepperState(
  startedAt: string,
  endedAt: string,
  nowMs: number = Date.now(),
): { plusDisabled: boolean; minusDisabled: boolean } {
  const endedAtMs = parseLocalDateTimeMinutesMs(endedAt)
  const startedAtMs = parseLocalDateTimeMinutesMs(startedAt)
  const { baseMs } = resolveEffectiveEndMs(endedAtMs, startedAtMs)
  const nowMinuteMs = floorToMinuteMs(nowMs)

  return {
    plusDisabled: baseMs === null || baseMs >= nowMinuteMs,
    minusDisabled: endedAtMs === null || (startedAtMs !== null && endedAtMs <= startedAtMs),
  }
}

export function nudgeEndTimeDuration(
  endedAt: string,
  deltaMinutes: number,
  options: EndTimeAdjustmentOptions = {},
): EndTimeAdjustmentResult | null {
  const endedAtMs = parseLocalDateTimeMinutesMs(endedAt)
  const startedAtMs = parseOptionalMinuteMs(options.startedAt)
  const isIncrease = deltaMinutes > 0
  const { baseMs, wasInverted } = isIncrease
    ? resolveEffectiveEndMs(endedAtMs, startedAtMs)
    : { baseMs: endedAtMs, wasInverted: false }

  if (baseMs === null) return null

  const boundMs = isIncrease
    ? floorToMinuteMs(options.nowMs ?? Date.now())
    : startedAtMs

  if (boundMs !== null && (isIncrease ? baseMs >= boundMs : baseMs <= boundMs)) {
    return { endedAt, statusMessage: null }
  }

  let nextMs = baseMs + deltaMinutes * 60_000
  const messages: string[] = []
  if (wasInverted) {
    messages.push(END_INVERTED_REBASE_MESSAGE)
  }
  if (boundMs !== null && (isIncrease ? nextMs > boundMs : nextMs < boundMs)) {
    nextMs = boundMs
    messages.push(isIncrease ? FUTURE_CLAMP_MESSAGE : DURATION_FLOOR_MESSAGE)
  }

  return {
    endedAt: toLocalDateTimeInputValue(new Date(nextMs)),
    statusMessage: messages.length > 0 ? messages.join(' ') : null,
  }
}
