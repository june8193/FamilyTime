import type { RoutineBlockItem, RoutineBlockKind } from '../types/stats'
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

const ENTRY_SUBTYPE_DETAIL_KEY: Readonly<Record<string, string>> = {
  sleep: 'sleep_type',
  diaper: 'diaper_type',
  breastfeeding: 'side',
}

export type ActivityTypeColorSource = Pick<ActivityTypeItem, 'code'> & {
  color?: string | null
  subtype_colors?: Record<string, string> | null
}

function resolveActivityColorWithSubtype(
  code: string,
  subtype: string | null | undefined,
  activityType?: ActivityTypeColorSource | null,
): ActivityColorKey {
  if (typeof subtype === 'string' && subtype.length > 0) {
    const subtypeColor = activityType?.subtype_colors?.[subtype]
    if (isActivityColorKey(subtypeColor)) {
      return subtypeColor
    }
  }
  if (code === 'sleep' && subtype === '낮잠') {
    return 'sky'
  }
  if (activityType) {
    return resolveActivityTypeColor(activityType)
  }
  return resolveActivityTypeColor({ code })
}

export function resolveEntryColor(
  entry: Pick<EntryItem, 'activity_type_code' | 'details'>,
  activityType?: ActivityTypeColorSource | null,
): ActivityColorKey {
  const detailKey = ENTRY_SUBTYPE_DETAIL_KEY[entry.activity_type_code]
  const rawSubtype = detailKey ? entry.details?.[detailKey] : undefined
  const subtype = typeof rawSubtype === 'string' ? rawSubtype : undefined
  return resolveActivityColorWithSubtype(entry.activity_type_code, subtype, activityType)
}

const ROUTINE_BLOCK_TARGET: Readonly<
  Record<RoutineBlockKind, { code: string; defaultSubtype?: string }>
> = {
  night_sleep: { code: 'sleep', defaultSubtype: '밤잠' },
  nap_sleep: { code: 'sleep', defaultSubtype: '낮잠' },
  formula: { code: 'formula' },
  breastfeeding: { code: 'breastfeeding' },
  baby_food: { code: 'baby_food' },
  diaper: { code: 'diaper' },
}

export function resolveSubtypeColorOverride(
  code: string,
  subtype: string,
  activityTypes?: readonly ActivityTypeColorSource[],
): ActivityColorKey | undefined {
  const activityType = activityTypes?.find((at) => at.code === code)
  const subtypeColor = activityType?.subtype_colors?.[subtype]
  return isActivityColorKey(subtypeColor) ? subtypeColor : undefined
}

export function resolveRoutineBlockColor(
  block: Pick<RoutineBlockItem, 'kind' | 'subtype'>,
  activityTypes?: readonly ActivityTypeColorSource[],
): ActivityColorKey {
  const target = ROUTINE_BLOCK_TARGET[block.kind]
  const activityType = activityTypes?.find((at) => at.code === target.code)
  const subtype = block.subtype ?? target.defaultSubtype
  return resolveActivityColorWithSubtype(target.code, subtype, activityType)
}
