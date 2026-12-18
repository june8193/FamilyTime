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
] as const

export type ActivityColorKey = (typeof ACTIVITY_COLOR_KEYS)[number]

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
