import type { ActivityTypeItem, SourceActivityFilters } from '../types/tracker'

export interface SelectFilterField {
  key: string
  label: string
  options: string[]
}

const BUILTIN_SELECT_FIELDS: Record<string, readonly SelectFilterField[]> = {
  sleep: [{ key: 'sleep_type', label: '수면 유형', options: ['낮잠', '밤잠'] }],
  diaper: [{ key: 'diaper_type', label: '종류', options: ['소변', '대변', '혼합'] }],
  breastfeeding: [{ key: 'side', label: '방향', options: ['좌', '우'] }],
}

/** Returns selectable detail filter fields for a built-in or custom Activity Type. */
export function getActivitySelectFilterFields(activityType: ActivityTypeItem): SelectFilterField[] {
  if (activityType.source_type === 'built-in') {
    const builtin = BUILTIN_SELECT_FIELDS[activityType.code]
    return builtin ? builtin.map((field) => ({ ...field, options: [...field.options] })) : []
  }
  if (!Array.isArray(activityType.field_schema)) {
    return []
  }
  return activityType.field_schema
    .filter(
      (field): field is typeof field & { options: string[] } =>
        field.type === 'select' && Array.isArray(field.options) && field.options.length > 0,
    )
    .map((field) => ({
      key: field.key,
      label: field.label || field.key,
      options: [...field.options],
    }))
}

/** Returns a new `SourceActivityFilters` with the given Activity Type key removed. */
export function removeActivityFromSourceFilters(
  filters: SourceActivityFilters,
  activityTypeId: number,
): SourceActivityFilters {
  const aidKey = String(activityTypeId)
  if (!(aidKey in filters)) return filters
  const next: SourceActivityFilters = {}
  for (const [key, val] of Object.entries(filters)) {
    if (key !== aidKey) next[key] = val
  }
  return next
}

/** Toggles a detail filter chip (`null` = `전체`) and normalizes empty/all-selected states. */
export function toggleSourceFilterOption(
  filters: SourceActivityFilters,
  activityTypeId: number,
  fieldKey: string,
  option: string | null,
  allOptions: readonly string[],
): SourceActivityFilters {
  const aidKey = String(activityTypeId)
  const existingActivityFilters = filters[aidKey] ?? {}

  const clearField = (): SourceActivityFilters => {
    const nextActivityFilters: Record<string, string[]> = {}
    for (const [k, v] of Object.entries(existingActivityFilters)) {
      if (k !== fieldKey) nextActivityFilters[k] = v
    }
    if (Object.keys(nextActivityFilters).length === 0) {
      return removeActivityFromSourceFilters(filters, activityTypeId)
    }
    return { ...filters, [aidKey]: nextActivityFilters }
  }

  if (option === null) {
    return clearField()
  }

  const currentValues = existingActivityFilters[fieldKey] ?? []
  const nextSet = new Set(currentValues)
  if (nextSet.has(option)) {
    nextSet.delete(option)
  } else {
    nextSet.add(option)
  }

  const orderedNext = allOptions.filter((opt) => nextSet.has(opt))
  if (orderedNext.length === 0 || orderedNext.length === allOptions.length) {
    return clearField()
  }

  return {
    ...filters,
    [aidKey]: {
      ...existingActivityFilters,
      [fieldKey]: orderedNext,
    },
  }
}

/** Sanitizes persisted `source_activity_filters` against active Activity Types and current select options. */
export function sanitizeSourceActivityFilters(
  rawFilters: SourceActivityFilters | undefined,
  selectedSourceIds: readonly number[],
  activeActivityById: ReadonlyMap<number, ActivityTypeItem>,
): { filters: SourceActivityFilters; hadInvalidFilters: boolean } {
  if (!rawFilters) {
    return { filters: {}, hadInvalidFilters: false }
  }
  const selectedSet = new Set(selectedSourceIds)
  const cleaned: SourceActivityFilters = {}
  let hadInvalidFilters = false

  for (const [aidKey, fieldMap] of Object.entries(rawFilters)) {
    const aidNum = Number(aidKey)
    if (!selectedSet.has(aidNum)) continue
    const activityType = activeActivityById.get(aidNum)
    if (!activityType) continue

    const fieldsByKey = new Map(getActivitySelectFilterFields(activityType).map((f) => [f.key, f]))
    const cleanedFields: Record<string, string[]> = {}

    for (const [fieldKey, values] of Object.entries(fieldMap ?? {})) {
      const field = fieldsByKey.get(fieldKey)
      if (!field) {
        hadInvalidFilters = true
        continue
      }
      const allowedSet = new Set(field.options)
      if (!Array.isArray(values) || values.some((val) => !allowedSet.has(val))) {
        hadInvalidFilters = true
      }
      const validValues = Array.isArray(values) ? field.options.filter((opt) => values.includes(opt)) : []
      if (validValues.length > 0 && validValues.length < field.options.length) {
        cleanedFields[fieldKey] = validValues
      }
    }

    if (Object.keys(cleanedFields).length > 0) {
      cleaned[aidKey] = cleanedFields
    }
  }

  return { filters: cleaned, hadInvalidFilters }
}

/** Formats an Activity Type name with its detail filter values (e.g., `수면(밤잠)`, `기저귀(대변·혼합)`). */
export function formatSourceActivityLabel(
  activityName: string,
  activityTypeId: number,
  sourceFilters?: SourceActivityFilters,
): string {
  const fieldFilters = sourceFilters?.[String(activityTypeId)]
  if (!fieldFilters) return activityName
  const values = Object.values(fieldFilters).flat().filter(Boolean)
  if (values.length === 0) return activityName
  return `${activityName}(${values.join('·')})`
}
