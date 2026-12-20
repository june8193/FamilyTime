import type { ActivityTypeItem, EntryItem, TrackerCategory } from '../types/tracker'
import { formatElapsedSince } from './babycare'

export interface ElapsedSummaryOption {
  key: string
  label: string
}

export interface ElapsedSummaryCard {
  key: string
  label: string
  value: string
  isRunning: boolean
}

interface CompositeSpec {
  key: string
  label: string
  defaultKeys: readonly string[] | null
  matches: (activityTypeCode: string) => boolean
}

const MEAL_CODES = new Set(['formula', 'breastfeeding', 'baby_food'])

const COMPOSITE_BY_CATEGORY: Readonly<Record<TrackerCategory, CompositeSpec>> = {
  babycare: {
    key: '__meal__',
    label: '마지막 식사',
    defaultKeys: ['__meal__', 'sleep', 'diaper'],
    matches: (code) => MEAL_CODES.has(code),
  },
  workout: {
    key: '__workout__',
    label: '마지막 운동',
    defaultKeys: ['__workout__', 'strength', 'cardio'],
    matches: () => true,
  },
  diet: {
    key: '__meal__',
    label: '마지막 식사',
    defaultKeys: ['__meal__', 'water', 'alcohol'],
    matches: (code) => code === 'meal',
  },
  general: {
    key: '__any__',
    label: '마지막 기록',
    defaultKeys: null,
    matches: () => true,
  },
}

function getCompositeSpec(category: TrackerCategory): CompositeSpec {
  return (
    (COMPOSITE_BY_CATEGORY as Record<string, CompositeSpec | undefined>)[category] ??
    COMPOSITE_BY_CATEGORY.general
  )
}

function getOrderedActiveActivityTypes(
  activityTypes: readonly ActivityTypeItem[],
): ActivityTypeItem[] {
  return activityTypes
    .filter((at) => at.is_active !== false)
    .sort((a, b) => a.display_order - b.display_order)
}

/** Returns selectable elapsed-summary options (composite + active Activity Types) for a Category. */
export function getElapsedSummaryOptions(
  category: TrackerCategory,
  activityTypes: readonly ActivityTypeItem[],
): ElapsedSummaryOption[] {
  const composite = getCompositeSpec(category)
  const active = getOrderedActiveActivityTypes(activityTypes)
  return [
    { key: composite.key, label: composite.label },
    ...active.map((at) => ({ key: at.code, label: `마지막 ${at.name}` })),
  ]
}

/** Returns default elapsed-summary keys when Tracker.elapsed_summary_keys is null. */
export function getDefaultElapsedSummaryKeys(
  category: TrackerCategory,
  activityTypes: readonly ActivityTypeItem[],
): string[] {
  const composite = getCompositeSpec(category)
  if (composite.defaultKeys !== null) {
    return [...composite.defaultKeys]
  }
  const topActiveCodes = getOrderedActiveActivityTypes(activityTypes)
    .slice(0, 2)
    .map((at) => at.code)
  return [composite.key, ...topActiveCodes]
}

/** Resolves effective elapsed-summary keys, filtering invalid, inactive, or cross-category keys. */
export function resolveElapsedSummaryKeys(
  category: TrackerCategory,
  elapsedSummaryKeys: readonly string[] | null,
  activityTypes: readonly ActivityTypeItem[],
): string[] {
  const validKeys = new Set(getElapsedSummaryOptions(category, activityTypes).map((o) => o.key))
  const raw =
    elapsedSummaryKeys === null
      ? getDefaultElapsedSummaryKeys(category, activityTypes)
      : elapsedSummaryKeys
  return raw.filter((key) => validKeys.has(key))
}

/** Returns true when an Entry or Active Timer activity code matches the given summary key. */
export function matchesElapsedSummaryKey(
  category: TrackerCategory,
  key: string,
  activityTypeCode: string,
): boolean {
  const composite = getCompositeSpec(category)
  if (key === composite.key) {
    return composite.matches(activityTypeCode)
  }
  return activityTypeCode === key
}

/** Returns true when at least one Activity Type is active. */
export function hasActiveActivityTypes(
  activityTypes: readonly ActivityTypeItem[],
): boolean {
  return activityTypes.some((at) => at.is_active !== false)
}

/** Returns false when the Tracker has 0 active Activity Types or the banner is explicitly hidden ([]). */
export function shouldShowElapsedSummaryBanner(
  elapsedSummaryKeys: readonly string[] | null,
  activityTypes: readonly ActivityTypeItem[],
): boolean {
  if (!hasActiveActivityTypes(activityTypes)) {
    return false
  }
  if (elapsedSummaryKeys !== null && elapsedSummaryKeys.length === 0) {
    return false
  }
  return true
}

/** Returns whether a Tracker Category uses elapsed summary banners and routine guides. */
export function supportsElapsedAndRoutineGuide(
  category: TrackerCategory | null | undefined,
): boolean {
  return category === 'babycare' || category === 'general'
}

export interface BuildElapsedSummaryCardsParams {
  category: TrackerCategory
  selectedKeys: readonly string[]
  options: readonly ElapsedSummaryOption[]
  entries: readonly EntryItem[]
  activeTimers: readonly EntryItem[]
  nowMs: number
}

/** Builds rendered elapsed-summary pill cards from loaded Entries and Active Timers. */
export function buildElapsedSummaryCards({
  category,
  selectedKeys,
  options,
  entries,
  activeTimers,
  nowMs,
}: BuildElapsedSummaryCardsParams): ElapsedSummaryCard[] {
  const labelByKey = new Map(options.map((o) => [o.key, o.label]))
  return selectedKeys.map((key) => {
    const label = labelByKey.get(key) ?? key
    const isRunning = activeTimers.some((t) =>
      matchesElapsedSummaryKey(category, key, t.activity_type_code),
    )
    if (isRunning) {
      return { key, label, value: '진행 중', isRunning: true }
    }
    let latestMs = -1
    let latestIso: string | null = null
    for (const entry of entries) {
      if (!matchesElapsedSummaryKey(category, key, entry.activity_type_code)) continue
      const iso = entry.ended_at ?? entry.started_at
      const ms = new Date(iso).getTime()
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms
        latestIso = iso
      }
    }
    return {
      key,
      label,
      value: latestIso ? formatElapsedSince(latestIso, nowMs) : '-',
      isRunning: false,
    }
  })
}
