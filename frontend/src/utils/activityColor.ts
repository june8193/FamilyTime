import type { ActivityTypeItem, EntryItem } from '../types/tracker'

export const ACTIVITY_COLOR_KEYS = [
  'indigo',
  'sky',
  'amber',
  'orange',
  'emerald',
  'teal',
  'rose',
  'red',
  'cyan',
  'violet',
  'olive',
  'slate',
  'yellow',
  'brown',
  'pink',
] as const

export type ActivityColorKey = (typeof ACTIVITY_COLOR_KEYS)[number]

export const ACTIVITY_COLOR_LABELS: Readonly<Record<ActivityColorKey, string>> = {
  indigo: '인디고',
  sky: '하늘',
  amber: '앰버',
  orange: '주황',
  emerald: '에메랄드',
  teal: '청록',
  rose: '로즈',
  red: '레드',
  cyan: '시안',
  violet: '바이올렛',
  olive: '올리브',
  slate: '슬레이트',
  yellow: '노랑',
  brown: '브라운',
  pink: '핑크',
}

const ACTIVITY_COLOR_KEY_SET: ReadonlySet<string> = new Set(ACTIVITY_COLOR_KEYS)

const BUILT_IN_ACTIVITY_COLORS: Readonly<Record<string, ActivityColorKey>> = {
  sleep: 'indigo',
  breastfeeding: 'orange',
  formula: 'amber',
  baby_food: 'emerald',
  diaper: 'teal',
  medication: 'rose',
  hospital: 'red',
  bath: 'cyan',
  memo: 'slate',
}

export function getBuiltInDefaultColor(code: string): ActivityColorKey | null {
  return BUILT_IN_ACTIVITY_COLORS[code] ?? null
}

export function isActivityColorKey(value: unknown): value is ActivityColorKey {
  return typeof value === 'string' && ACTIVITY_COLOR_KEY_SET.has(value)
}

export function getFallbackColorForCode(code: string): ActivityColorKey {
  let hash = 2166136261
  for (let i = 0; i < code.length; i += 1) {
    hash ^= code.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const index = (hash >>> 0) % ACTIVITY_COLOR_KEYS.length
  return ACTIVITY_COLOR_KEYS[index]
}

export function resolveActivityTypeColor(
  activityType: Pick<ActivityTypeItem, 'code'> & { color?: string | null },
): ActivityColorKey {
  if (isActivityColorKey(activityType.color)) {
    return activityType.color
  }
  const builtIn = BUILT_IN_ACTIVITY_COLORS[activityType.code]
  if (builtIn) {
    return builtIn
  }
  return getFallbackColorForCode(activityType.code)
}

export function resolveEntryColor(
  entry: Pick<EntryItem, 'activity_type_code' | 'details'>,
  activityType?: (Pick<ActivityTypeItem, 'code'> & { color?: string | null }) | null,
): ActivityColorKey {
  if (entry.activity_type_code === 'sleep') {
    const sleepType = entry.details?.sleep_type
    return sleepType === '낮잠' ? 'sky' : 'indigo'
  }
  if (activityType) {
    return resolveActivityTypeColor(activityType)
  }
  return resolveActivityTypeColor({ code: entry.activity_type_code })
}
