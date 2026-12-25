import type { ActivityColorUpdatePayload } from '../transport/trackerTransport'
import type {
  ActivityTypeItem,
  CustomFieldDefinition,
  EntryItem,
  EntryPrefillHints,
  EntrySide,
  MealType,
  SleepType,
  WorkoutSet,
  WorkoutTemplateFields,
} from '../types/tracker'
import type { ActivityColorKey } from './activityColor'
import {
  formatDurationSeconds,
  fromLocalDateTimeInputValue,
  toLocalDateTimeInputValue,
} from './babycare'
export { formatDurationSeconds }
import type { PresetApplyMode } from './presets'

export type ActivityTypeDescriptor = Pick<ActivityTypeItem, 'code' | 'field_schema'> & {
  id?: number
  category?: string
  supports_timer?: boolean
  copy_previous_entry?: boolean
  template_fields?: WorkoutTemplateFields | null
  core_field_options?: Record<string, string[]> | null
}

export interface WorkoutSetDraft {
  weightKg: string
  reps: string
}

export function createEmptyWorkoutSet(): WorkoutSetDraft {
  return { weightKg: '', reps: '' }
}

export type EntryDraftDetailValue = string | string[] | boolean | WorkoutSetDraft[]
export type EntryDraftDetails = Record<string, EntryDraftDetailValue>

export interface EntryDraft {
  startedAt: string
  endedAt: string
  memo: string
  details: EntryDraftDetails
}

export interface NightSleepWindow {
  start: string
  end: string
}

export const DEFAULT_NIGHT_SLEEP_WINDOW: NightSleepWindow = {
  start: '18:00',
  end: '05:00',
}

export const DEFAULT_DIET_NIGHT_SLEEP_WINDOW: NightSleepWindow = {
  start: '21:00',
  end: '06:00',
}

/** Returns the default night sleep window for a Tracker category (`diet`: `21:00`–`06:00`, otherwise `18:00`–`05:00`). */
export function getDefaultNightSleepWindow(category?: string | null): NightSleepWindow {
  return category === 'diet' ? DEFAULT_DIET_NIGHT_SLEEP_WINDOW : DEFAULT_NIGHT_SLEEP_WINDOW
}

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/

/** Normalizes a Tracker's night sleep window, falling back to the category default if invalid. */
export function resolveNightSleepWindow(
  source?: {
    category?: string | null
    night_sleep_start?: string | null
    night_sleep_end?: string | null
  } | null,
): NightSleepWindow {
  const start = source?.night_sleep_start ?? ''
  const end = source?.night_sleep_end ?? ''
  if (HHMM_PATTERN.test(start) && HHMM_PATTERN.test(end) && start !== end) {
    return { start, end }
  }
  return getDefaultNightSleepWindow(source?.category)
}

function parseMinutesOfDay(hhmm: string): number {
  const [hourStr, minStr] = hhmm.split(':')
  return Number(hourStr) * 60 + Number(minStr)
}

export interface HydrateEntryDraftOptions {
  activityType: ActivityTypeDescriptor
  entry?: Pick<EntryItem, 'started_at' | 'ended_at' | 'memo' | 'details'> | null
  isActiveTimer?: boolean
  prefill?: EntryPrefillHints
  nightSleepWindow?: NightSleepWindow
  now?: Date
}

export type CatalogFieldType = CustomFieldDefinition['type'] | 'multi_select' | 'workout_sets'

export interface CatalogFieldDescriptor extends Omit<CustomFieldDefinition, 'type'> {
  type: CatalogFieldType
  allowOptionOverride?: boolean
  optionItemLabel?: string
  optionPlaceholder?: string
  placeholder?: string
  errorMessage?: string
  min?: number
  max?: number
  maxLength?: number
  step?: string
  inputMode?: 'numeric' | 'decimal'
  presetMode?: PresetApplyMode
  supportsPreset?: boolean
  filterLabel?: string
  filterOptions?: readonly string[]
  legend?: string
  formatLegend?: (ctx: { nightSleepWindow?: NightSleepWindow; category?: string | null }) => string
  legendHint?: (prefill?: EntryPrefillHints) => string | null
  formatSummaryValue?: (value: unknown) => string | null
  skipCopyPrevious?: boolean
  rowGroup?: string
  tone?: 'blue' | 'pink' | 'teal'
  layout?: 'grid-2' | 'grid-3' | 'wrap'
  subtypeColorKey?: boolean
  subtypeResetLabels?: Readonly<Record<string, string>>
  directDefault?: boolean
  isExtraCustomField?: boolean
}

export interface ResolvedActivityCatalog {
  code: string
  fields: readonly CatalogFieldDescriptor[]
  overdueThresholdMs: number
  defaultColor: ActivityColorKey | null
  recommendedColorPreset?: ActivityColorUpdatePayload
  memoLabel: string
  showMemo?: boolean
  staticSummary?: string
  usesMemoAsSummary?: boolean
  requiresQuickEntryModal?: boolean
  resolveDefaultFieldValue?: (
    fieldKey: string,
    ctx: { now: Date; prefill?: EntryPrefillHints; nightSleepWindow?: NightSleepWindow },
  ) => string | boolean | undefined
  formatDetailsSummary?: (entry: Pick<EntryItem, 'details' | 'memo'>) => string
}

const HOUR_MS = 3_600_000
const DEFAULT_OVERDUE_THRESHOLD_MS = 4 * HOUR_MS

/** Suggests `'밤잠'` or `'낮잠'` from local time against the configured night sleep window. */
export function suggestSleepType(
  date: Date,
  window: NightSleepWindow = DEFAULT_NIGHT_SLEEP_WINDOW,
): SleepType {
  const resolved = resolveNightSleepWindow({
    night_sleep_start: window.start,
    night_sleep_end: window.end,
  })
  const currentMinutes = date.getHours() * 60 + date.getMinutes()
  const startMinutes = parseMinutesOfDay(resolved.start)
  const endMinutes = parseMinutesOfDay(resolved.end)
  if (startMinutes > endMinutes) {
    return currentMinutes >= startMinutes || currentMinutes < endMinutes ? '밤잠' : '낮잠'
  }
  return currentMinutes >= startMinutes && currentMinutes < endMinutes ? '밤잠' : '낮잠'
}

/** Suggests `'아침' | '점심' | '저녁' | '야식'` from local time (`05-10`, `11-15`, `16-20`, `21-04`). */
export function suggestMealType(date: Date): MealType {
  const hour = date.getHours()
  if (hour >= 5 && hour < 11) return '아침'
  if (hour >= 11 && hour < 16) return '점심'
  if (hour >= 16 && hour < 21) return '저녁'
  return '야식'
}

/** Updates `startedAt` on an `EntryDraft`, auto-syncing `sleep_type` or `meal_type` unless manually overridden. */
export function applyStartedAtToEntryDraft(
  prev: EntryDraft,
  startedAt: string,
  activityCode: string,
  subtypeManuallyEdited: boolean,
  nightSleepWindow?: NightSleepWindow,
): EntryDraft {
  if ((activityCode !== 'sleep' && activityCode !== 'meal') || subtypeManuallyEdited) {
    return { ...prev, startedAt }
  }
  const parsed = new Date(startedAt)
  if (Number.isNaN(parsed.getTime())) {
    return { ...prev, startedAt }
  }
  const nextSubtypePatch: EntryDraftDetails =
    activityCode === 'sleep'
      ? { sleep_type: suggestSleepType(parsed, nightSleepWindow) }
      : { meal_type: suggestMealType(parsed) }
  return {
    ...prev,
    startedAt,
    details: {
      ...prev.details,
      ...nextSubtypePatch,
    },
  }
}

const SIDE_OPTIONS: readonly EntrySide[] = ['좌', '우']

function isEntrySide(val: unknown): val is EntrySide {
  return val === '좌' || val === '우'
}

/** Recommends the opposite side (`'좌'` ↔ `'우'`), defaulting to `'좌'`. */
export function getOppositeSide(lastSide: unknown): EntrySide {
  return lastSide === '좌' ? '우' : '좌'
}

function formatOppositeSideHint(lastSide: EntrySide | null | undefined): string | null {
  return lastSide ? `직전: ${lastSide} → 반대편(${getOppositeSide(lastSide)}) 추천` : null
}

export function formatSideSummary(val: unknown): string | null {
  return isEntrySide(val) ? `${val}측` : null
}

/** Returns the number when finite and strictly positive, or `null` otherwise. */
export function getPositiveNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function getLatestSideForActivity(
  activityType: ActivityTypeDescriptor,
  prefill?: EntryPrefillHints,
): EntrySide | null {
  if (activityType.id === undefined) return null
  const side = prefill?.latest_by_activity?.[String(activityType.id)]?.details.side
  return isEntrySide(side) ? side : null
}

function toNumberField(
  field: Pick<
    CatalogFieldDescriptor,
    'key' | 'label' | 'required' | 'unit' | 'min' | 'max' | 'step' | 'inputMode' | 'placeholder' | 'errorMessage'
  >,
): CatalogFieldDescriptor {
  return {
    ...field,
    type: 'number',
    supportsPreset: true,
    presetMode: 'replace',
    inputMode: field.inputMode ?? 'decimal',
    step: field.step ?? 'any',
  }
}

function toTextField(
  field: Pick<
    CatalogFieldDescriptor,
    'key' | 'label' | 'required' | 'placeholder' | 'presetMode' | 'maxLength'
  >,
): CatalogFieldDescriptor {
  return {
    ...field,
    type: 'text',
    supportsPreset: true,
    presetMode: field.presetMode ?? 'replace',
  }
}

export interface WorkoutSetsSummary {
  setCount: number
  totalVolumeKg: number
  hasWeightedSets: boolean
}

/** Extracts normalized set count and total volume (kg) from a workout Entry's details. */
export function summarizeWorkoutSets(details: Record<string, unknown>): WorkoutSetsSummary {
  const rawSets = Array.isArray(details.sets) ? details.sets : []

  let setCount = 0
  let totalVolumeKg = 0
  let hasWeightedSets = false

  for (const raw of rawSets) {
    if (typeof raw !== 'object' || raw === null) continue
    const record = raw as Record<string, unknown>
    const reps = typeof record.reps === 'number' && Number.isFinite(record.reps) ? record.reps : 0
    if (reps < 1) continue
    const weight =
      typeof record.weight_kg === 'number' && Number.isFinite(record.weight_kg) && record.weight_kg >= 0
        ? record.weight_kg
        : null
    setCount += 1
    if (weight !== null && weight > 0) {
      hasWeightedSets = true
      totalVolumeKg += weight * reps
    }
  }

  return {
    setCount,
    totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
    hasWeightedSets,
  }
}

export function formatWorkoutVolumeLabel(
  summary: Pick<WorkoutSetsSummary, 'hasWeightedSets' | 'totalVolumeKg'>,
  prefix = '',
): string {
  return summary.hasWeightedSets
    ? `${prefix}${summary.totalVolumeKg.toLocaleString('en-US')}kg`
    : '맨몸'
}

const TEMPERATURE_FIELD = toNumberField({
  key: 'temperature_c',
  label: '체온',
  required: false,
  unit: '℃',
  min: 30,
  max: 45,
  step: '0.1',
  inputMode: 'decimal',
})

const CALORIES_KCAL_FIELD = toNumberField({
  key: 'calories_kcal',
  label: '칼로리',
  required: false,
  unit: 'kcal',
  min: 0,
  step: '1',
  inputMode: 'numeric',
})

const BUILT_IN_CATALOG: Readonly<Record<string, ResolvedActivityCatalog>> = {
  sleep: {
    code: 'sleep',
    fields: [
      {
        key: 'sleep_type',
        label: '수면 구분',
        legend: '수면 구분 (18:00~05:00 밤잠 자동 제안)',
        formatLegend: ({ nightSleepWindow, category }) => {
          const w = resolveNightSleepWindow({
            category,
            night_sleep_start: nightSleepWindow?.start,
            night_sleep_end: nightSleepWindow?.end,
          })
          return `수면 구분 (${w.start}~${w.end} 밤잠 자동 제안)`
        },
        filterLabel: '수면 유형',
        type: 'select',
        required: true,
        options: ['밤잠', '낮잠'],
        filterOptions: ['낮잠', '밤잠'],
        display_mode: 'chip',
        tone: 'blue',
        layout: 'grid-2',
        supportsPreset: false,
        subtypeColorKey: true,
        subtypeResetLabels: { 밤잠: '대표색 따름', 낮잠: '기본값' },
        directDefault: true,
      },
    ],
    overdueThresholdMs: 14 * HOUR_MS,
    defaultColor: 'indigo',
    recommendedColorPreset: { color: 'indigo', subtype_colors: { 밤잠: 'indigo', 낮잠: 'sky' } },
    memoLabel: '메모 (선택)',
    resolveDefaultFieldValue: (key, ctx) =>
      key === 'sleep_type' ? suggestSleepType(ctx.now, ctx.nightSleepWindow) : undefined,
  },
  breastfeeding: {
    code: 'breastfeeding',
    fields: [
      {
        key: 'side',
        label: '수유 방향',
        filterLabel: '방향',
        type: 'select',
        required: true,
        options: [...SIDE_OPTIONS],
        display_mode: 'chip',
        tone: 'pink',
        layout: 'grid-2',
        legendHint: (prefill) => formatOppositeSideHint(prefill?.breastfeeding_last_side),
        supportsPreset: false,
        subtypeColorKey: true,
        subtypeResetLabels: { 좌: '대표색 따름', 우: '대표색 따름' },
        directDefault: true,
      },
    ],
    overdueThresholdMs: 2 * HOUR_MS,
    defaultColor: 'orange',
    recommendedColorPreset: { color: 'orange', subtype_colors: { 좌: 'orange', 우: 'pink' } },
    memoLabel: '메모 (선택)',
    resolveDefaultFieldValue: (key, ctx) =>
      key === 'side' ? getOppositeSide(ctx.prefill?.breastfeeding_last_side) : undefined,
    formatDetailsSummary: (entry) => formatSideSummary(entry.details.side) ?? '',
  },
  formula: {
    code: 'formula',
    fields: [
      toNumberField({
        key: 'amount_ml',
        label: '수유량',
        required: false,
        unit: 'ml',
        min: 1,
        max: 2000,
        inputMode: 'numeric',
        errorMessage: '수유량을 입력하세요 (1~2000ml).',
      }),
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'amber',
    memoLabel: '메모 (선택)',
    resolveDefaultFieldValue: (key, ctx) =>
      key === 'amount_ml' && ctx.prefill?.formula_last_amount_ml != null
        ? String(ctx.prefill.formula_last_amount_ml)
        : undefined,
  },
  baby_food: {
    code: 'baby_food',
    fields: [
      {
        ...toTextField({
          key: 'menu',
          label: '메뉴',
          required: false,
          placeholder: '예: 소고기 미음',
          presetMode: 'append',
        }),
        rowGroup: 'baby_food_main',
      },
      {
        ...toNumberField({
          key: 'amount_g',
          label: '양',
          required: false,
          unit: 'g',
          min: 1,
          max: 2000,
          inputMode: 'numeric',
        }),
        rowGroup: 'baby_food_main',
      },
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'emerald',
    memoLabel: '메모 (선택)',
    formatDetailsSummary: (entry) => {
      const menu = typeof entry.details.menu === 'string' ? entry.details.menu.trim() : ''
      const amount = typeof entry.details.amount_g === 'number' ? `${entry.details.amount_g}g` : ''
      return [menu, amount].filter(Boolean).join(' ')
    },
  },
  diaper: {
    code: 'diaper',
    fields: [
      {
        key: 'diaper_type',
        label: '기저귀 구분',
        filterLabel: '종류',
        type: 'select',
        required: true,
        options: ['소변', '대변', '혼합'],
        display_mode: 'chip',
        tone: 'teal',
        layout: 'grid-3',
        supportsPreset: false,
        subtypeColorKey: true,
        subtypeResetLabels: { 소변: '대표색 따름', 대변: '대표색 따름', 혼합: '대표색 따름' },
        directDefault: true,
      },
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'teal',
    recommendedColorPreset: {
      color: 'yellow',
      subtype_colors: { 소변: 'yellow', 대변: 'brown', 혼합: 'olive' },
    },
    memoLabel: '메모 (선택)',
    resolveDefaultFieldValue: (key) => (key === 'diaper_type' ? '소변' : undefined),
  },
  medication: {
    code: 'medication',
    fields: [
      {
        ...toTextField({
          key: 'medicine_name',
          label: '약명',
          required: false,
          presetMode: 'replace',
        }),
        rowGroup: 'medication_main',
      },
      {
        ...toTextField({
          key: 'dosage',
          label: '용량',
          required: false,
          placeholder: '예: 5ml',
          presetMode: 'replace',
        }),
        rowGroup: 'medication_main',
      },
      TEMPERATURE_FIELD,
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'rose',
    memoLabel: '메모 (선택)',
    formatDetailsSummary: (entry) => {
      const name =
        typeof entry.details.medicine_name === 'string' ? entry.details.medicine_name.trim() : ''
      const dosage = typeof entry.details.dosage === 'string' ? entry.details.dosage.trim() : ''
      const namePart = [name, dosage].filter(Boolean).join(' ')
      const tempPart =
        typeof entry.details.temperature_c === 'number' ? `${entry.details.temperature_c}℃` : ''
      return [namePart, tempPart].filter(Boolean).join(' · ')
    },
  },
  hospital: {
    code: 'hospital',
    fields: [
      toTextField({
        key: 'hospital_name',
        label: '병원명',
        required: false,
        presetMode: 'replace',
      }),
      toTextField({
        key: 'diagnosis',
        label: '진료 내용',
        required: false,
        presetMode: 'append',
      }),
      TEMPERATURE_FIELD,
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'red',
    memoLabel: '메모 (선택)',
  },
  bath: {
    code: 'bath',
    fields: [
      {
        key: 'bath_type',
        label: '목욕 구분',
        filterLabel: '종류',
        type: 'select',
        required: true,
        options: ['물목욕', '거품목욕'],
        display_mode: 'chip',
        tone: 'teal',
        layout: 'grid-2',
        supportsPreset: false,
        subtypeColorKey: true,
        subtypeResetLabels: { 물목욕: '대표색 따름', 거품목욕: '대표색 따름' },
        directDefault: true,
      },
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'cyan',
    recommendedColorPreset: {
      color: 'cyan',
      subtype_colors: { 물목욕: 'cyan', 거품목욕: 'violet' },
    },
    memoLabel: '메모 (선택)',
    resolveDefaultFieldValue: (key) => (key === 'bath_type' ? '물목욕' : undefined),
    formatDetailsSummary: (entry) => {
      const bathType =
        typeof entry.details.bath_type === 'string' ? entry.details.bath_type.trim() : ''
      return bathType || '목욕 완료'
    },
  },
  memo: {
    code: 'memo',
    fields: [],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'slate',
    memoLabel: '메모 내용',
    usesMemoAsSummary: true,
  },
  benchmark: {
    code: 'benchmark',
    fields: [
      toTextField({
        key: 'exercise_name',
        label: '종목명',
        required: true,
        maxLength: 120,
        placeholder: '예: 푸시업, 턱걸이, 플랭크',
        presetMode: 'replace',
      }),
      toNumberField({
        key: 'metric_value',
        label: '측정값',
        required: true,
        min: 0,
        step: 'any',
        inputMode: 'decimal',
        placeholder: '예: 30',
        errorMessage: '0 이상의 측정값을 입력하세요.',
      }),
      {
        key: 'unit',
        label: '단위',
        filterLabel: '단위',
        type: 'select',
        required: true,
        options: ['회', 'kg', '초', '분', 'km', 'm'],
        display_mode: 'chip',
        tone: 'blue',
        layout: 'wrap',
        supportsPreset: false,
      },
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'violet',
    memoLabel: '메모 (선택)',
    requiresQuickEntryModal: true,
    resolveDefaultFieldValue: (key) => (key === 'unit' ? '회' : undefined),
    formatDetailsSummary: (entry) => {
      const name =
        typeof entry.details.exercise_name === 'string' ? entry.details.exercise_name.trim() : ''
      const rawVal = entry.details.metric_value
      const unit = typeof entry.details.unit === 'string' ? entry.details.unit : ''
      const valStr =
        typeof rawVal === 'number' && Number.isFinite(rawVal) ? `${rawVal}${unit}` : ''
      return [name, valStr].filter(Boolean).join(' · ')
    },
  },
  meal: {
    code: 'meal',
    fields: [
      {
        key: 'meal_type',
        label: '식사 구분',
        legend: '식사 구분 (시간대별 자동 제안)',
        filterLabel: '식사 구분',
        type: 'select',
        required: true,
        options: ['아침', '점심', '저녁', '야식'],
        display_mode: 'chip',
        tone: 'teal',
        layout: 'grid-2',
        supportsPreset: false,
        subtypeColorKey: true,
        subtypeResetLabels: {
          아침: '대표색 따름',
          점심: '대표색 따름',
          저녁: '대표색 따름',
          야식: '대표색 따름',
        },
        directDefault: true,
      },
      toTextField({
        key: 'menu',
        label: '메뉴',
        required: false,
        placeholder: '예: 현미밥, 된장찌개',
        presetMode: 'append',
      }),
      CALORIES_KCAL_FIELD,
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'amber',
    recommendedColorPreset: {
      color: 'amber',
      subtype_colors: { 아침: 'yellow', 점심: 'amber', 저녁: 'orange', 야식: 'indigo' },
    },
    memoLabel: '메모 (선택)',
    requiresQuickEntryModal: true,
    resolveDefaultFieldValue: (key, ctx) =>
      key === 'meal_type' ? suggestMealType(ctx.now) : undefined,
  },
  snack: {
    code: 'snack',
    fields: [
      toTextField({
        key: 'menu',
        label: '메뉴',
        required: false,
        placeholder: '예: 아메리카노, 견과류',
        presetMode: 'append',
      }),
      CALORIES_KCAL_FIELD,
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'pink',
    memoLabel: '메모 (선택)',
    requiresQuickEntryModal: true,
  },
  alcohol: {
    code: 'alcohol',
    fields: [
      {
        key: 'drink_type',
        label: '주종',
        filterLabel: '주종',
        type: 'multi_select',
        required: false,
        options: ['맥주', '소주', '와인', '위스키', '기타'],
        allowOptionOverride: true,
        optionItemLabel: '주종',
        optionPlaceholder: '예: 하이볼, 막걸리',
        display_mode: 'chip',
        tone: 'teal',
        layout: 'wrap',
        supportsPreset: false,
      },
      toTextField({
        key: 'amount',
        label: '음주량',
        required: false,
        placeholder: '예: 2잔, 1병',
        presetMode: 'replace',
      }),
      CALORIES_KCAL_FIELD,
    ],
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: 'violet',
    recommendedColorPreset: {
      color: 'violet',
    },
    memoLabel: '메모 (선택)',
    requiresQuickEntryModal: true,
  },
}

function normalizeCustomField(field: CustomFieldDefinition): CatalogFieldDescriptor {
  if (field.type === 'number') {
    return { ...toNumberField(field), isExtraCustomField: true }
  }
  if (field.type === 'text') {
    return { ...toTextField({ ...field, presetMode: 'append' }), isExtraCustomField: true }
  }
  return {
    ...field,
    supportsPreset: false,
    isExtraCustomField: true,
  }
}

/** Returns the protected core fields for a built-in Activity Type code (empty for custom types). */
export function getBuiltInCoreFields(code: string): readonly CatalogFieldDescriptor[] {
  return BUILT_IN_CATALOG[code]?.fields ?? []
}

function createDefaultCatalog(
  code: string,
  fields: readonly CatalogFieldDescriptor[],
  showMemo = true,
): ResolvedActivityCatalog {
  return {
    code,
    fields,
    overdueThresholdMs: DEFAULT_OVERDUE_THRESHOLD_MS,
    defaultColor: null,
    memoLabel: '메모 (선택)',
    showMemo,
  }
}

function buildWorkoutTemplateCatalogFields(
  activityType: ActivityTypeDescriptor,
): CatalogFieldDescriptor[] {
  const templateFields = activityType.template_fields
  if (!templateFields) return []
  const fields: CatalogFieldDescriptor[] = []
  if (templateFields.sets) {
    fields.push({
      key: 'sets',
      label: '세트',
      type: 'workout_sets',
      required: false,
      supportsPreset: false,
    })
  }
  if (templateFields.reps) {
    fields.push(
      toNumberField({
        key: 'reps',
        label: '횟수',
        required: false,
        unit: '회',
        min: 1,
        step: '1',
        inputMode: 'numeric',
        errorMessage: '1 이상의 정수를 입력하세요.',
      }),
    )
  }
  if (templateFields.duration_seconds) {
    fields.push({
      ...toNumberField({
        key: 'duration_seconds',
        label: '시간',
        required: false,
        unit: '초',
        min: 1,
        step: '1',
        inputMode: 'numeric',
        errorMessage: '1 이상의 정수를 입력하세요.',
      }),
      formatSummaryValue: (val) =>
        typeof val === 'number' && Number.isFinite(val) && val > 0
          ? formatDurationSeconds(val)
          : null,
    })
  }
  if (templateFields.side) {
    fields.push({
      key: 'side',
      label: '방향',
      filterLabel: '방향',
      type: 'select',
      required: false,
      options: [...SIDE_OPTIONS],
      display_mode: 'chip',
      tone: 'blue',
      layout: 'grid-2',
      legendHint: (prefill) =>
        formatOppositeSideHint(getLatestSideForActivity(activityType, prefill)),
      supportsPreset: false,
      formatSummaryValue: formatSideSummary,
      skipCopyPrevious: true,
    })
  }
  return fields
}

/** Resolves the unified declarative catalog descriptor for any built-in or custom Activity Type. */
export function resolveActivityCatalog(
  activityType: ActivityTypeDescriptor,
): ResolvedActivityCatalog {
  const builtIn = BUILT_IN_CATALOG[activityType.code]
  if (builtIn) {
    const coreOverrides = activityType.core_field_options
    const baseFields = coreOverrides
      ? builtIn.fields.map((field) =>
          field.allowOptionOverride && Object.hasOwn(coreOverrides, field.key)
            ? { ...field, options: [...coreOverrides[field.key]] }
            : field,
        )
      : builtIn.fields
    const extraFields =
      Array.isArray(activityType.field_schema) && activityType.field_schema.length > 0
        ? activityType.field_schema
            .filter((f) => !builtIn.fields.some((core) => core.key === f.key))
            .map(normalizeCustomField)
        : []
    if (baseFields !== builtIn.fields || extraFields.length > 0) {
      return {
        ...builtIn,
        fields: [...baseFields, ...extraFields],
      }
    }
    return builtIn
  }

  const templateCatalogFields = buildWorkoutTemplateCatalogFields(activityType)
  const customFields = Array.isArray(activityType.field_schema)
    ? activityType.field_schema.map(normalizeCustomField)
    : []
  const showMemo = activityType.template_fields ? activityType.template_fields.memo : true

  const baseCatalog = createDefaultCatalog(
    activityType.code,
    [...templateCatalogFields, ...customFields],
    showMemo,
  )
  if (!activityType.template_fields?.side) {
    return baseCatalog
  }
  return {
    ...baseCatalog,
    resolveDefaultFieldValue: (key, ctx) =>
      key === 'side'
        ? getOppositeSide(getLatestSideForActivity(activityType, ctx.prefill))
        : undefined,
  }
}

function sanitizeWorkoutSets(rawVal: unknown): WorkoutSet[] | undefined {
  if (!Array.isArray(rawVal) || rawVal.length === 0) return undefined
  const validSets: WorkoutSet[] = []
  for (const item of rawVal) {
    if (typeof item !== 'object' || item === null) continue
    const rec = item as Record<string, unknown>
    if (typeof rec.reps !== 'number' || !Number.isInteger(rec.reps) || rec.reps < 1) {
      continue
    }
    const setObj: WorkoutSet = { reps: rec.reps }
    if (
      typeof rec.weight_kg === 'number' &&
      Number.isFinite(rec.weight_kg) &&
      rec.weight_kg >= 0
    ) {
      setObj.weight_kg = rec.weight_kg
    }
    validSets.push(setObj)
  }
  return validSets.length > 0 ? validSets : undefined
}

/** Normalizes a `multi_select` detail value (array or legacy single string) into a deduplicated, trimmed `string[]`. */
export function normalizeMultiSelectValues(rawVal: unknown): string[] {
  if (typeof rawVal === 'string') {
    const trimmed = rawVal.trim()
    return trimmed ? [trimmed] : []
  }
  if (!Array.isArray(rawVal)) return []
  const cleaned: string[] = []
  const seen = new Set<string>()
  for (const item of rawVal) {
    if (typeof item !== 'string') continue
    const trimmed = item.trim()
    if (trimmed && !seen.has(trimmed)) {
      cleaned.push(trimmed)
      seen.add(trimmed)
    }
  }
  return cleaned
}

function sanitizeFieldValue(field: CatalogFieldDescriptor, rawVal: unknown): unknown | undefined {
  if (rawVal === undefined || rawVal === null) return undefined
  if (field.type === 'text') {
    if (typeof rawVal !== 'string') return undefined
    const trimmed = rawVal.trim()
    return trimmed === '' ? undefined : trimmed
  }
  if (field.type === 'number') {
    return typeof rawVal === 'number' && Number.isFinite(rawVal) ? rawVal : undefined
  }
  if (field.type === 'boolean') {
    return typeof rawVal === 'boolean' ? rawVal : undefined
  }
  if (field.type === 'select') {
    return typeof rawVal === 'string' &&
      rawVal !== '' &&
      (!field.options || field.options.includes(rawVal))
      ? rawVal
      : undefined
  }
  if (field.type === 'multi_select') {
    const normalized = normalizeMultiSelectValues(rawVal)
    return normalized.length > 0 ? normalized : undefined
  }
  if (field.type === 'workout_sets') {
    return sanitizeWorkoutSets(rawVal)
  }
  return undefined
}

function hydrateWorkoutSets(rawVal: unknown): WorkoutSetDraft[] {
  const valid = sanitizeWorkoutSets(rawVal)
  if (!valid) return [createEmptyWorkoutSet()]
  return valid.map((item) => ({
    weightKg: item.weight_kg !== undefined ? String(item.weight_kg) : '',
    reps: String(item.reps),
  }))
}

function hydrateFieldValue(
  field: CatalogFieldDescriptor,
  rawVal: unknown,
  defaultVal: EntryDraftDetailValue | undefined,
): EntryDraftDetailValue | undefined {
  if (field.type === 'workout_sets') {
    return hydrateWorkoutSets(rawVal)
  }
  const sanitized = sanitizeFieldValue(field, rawVal)
  if (field.type === 'boolean') {
    if (typeof sanitized === 'boolean') return sanitized
    return typeof defaultVal === 'boolean' ? defaultVal : undefined
  }
  if (field.type === 'select') {
    if (typeof sanitized === 'string') return sanitized
    if (field.required && typeof defaultVal === 'string') return defaultVal
    return ''
  }
  if (field.type === 'multi_select') {
    return Array.isArray(sanitized) ? sanitized : []
  }
  if (typeof sanitized === 'number' || typeof sanitized === 'string') {
    return String(sanitized)
  }
  return ''
}

/** Returns the previous entry template when `copy_previous_entry` is enabled for the Activity Type. */
export function getCopiedEntryTemplate(
  activityType: ActivityTypeDescriptor,
  prefill?: EntryPrefillHints,
) {
  if (!activityType.copy_previous_entry || activityType.id === undefined) {
    return undefined
  }
  return prefill?.latest_by_activity?.[String(activityType.id)]
}

/** Hydrates a uniform `EntryDraft` from an existing Entry, Active Timer, or prefill defaults. */
export function hydrateEntryDraft(options: HydrateEntryDraftOptions): EntryDraft {
  const {
    activityType,
    entry,
    isActiveTimer = false,
    prefill,
    nightSleepWindow,
    now = new Date(),
  } = options
  const catalog = resolveActivityCatalog(activityType)
  const details: EntryDraftDetails = {}

  if (entry) {
    const startedDate = new Date(entry.started_at)
    const defaultCtx = {
      now: Number.isNaN(startedDate.getTime()) ? now : startedDate,
      prefill,
      nightSleepWindow,
    }
    for (const field of catalog.fields) {
      const defaultVal = catalog.resolveDefaultFieldValue?.(field.key, defaultCtx)
      const hydrated = hydrateFieldValue(field, entry.details?.[field.key], defaultVal)
      if (hydrated !== undefined) {
        details[field.key] = hydrated
      }
    }
    return {
      startedAt: toLocalDateTimeInputValue(entry.started_at),
      endedAt: isActiveTimer
        ? toLocalDateTimeInputValue(now)
        : activityType.supports_timer !== false && entry.ended_at
          ? toLocalDateTimeInputValue(entry.ended_at)
          : '',
      memo: entry.memo ?? '',
      details,
    }
  }

  const copied = getCopiedEntryTemplate(activityType, prefill)
  const filteredCopied = copied ? filterValidFieldDetails(activityType, copied.details) : null

  for (const field of catalog.fields) {
    const defaultVal = catalog.resolveDefaultFieldValue?.(field.key, {
      now,
      prefill,
      nightSleepWindow,
    })
    if (
      !field.skipCopyPrevious &&
      filteredCopied &&
      Object.hasOwn(filteredCopied, field.key)
    ) {
      const hydrated = hydrateFieldValue(field, filteredCopied[field.key], defaultVal)
      if (hydrated !== undefined) {
        details[field.key] = hydrated
        continue
      }
    }
    if (defaultVal !== undefined) {
      details[field.key] = defaultVal
    } else if (field.type === 'workout_sets') {
      details[field.key] = [createEmptyWorkoutSet()]
    } else if (field.type === 'multi_select') {
      details[field.key] = []
    } else if (field.type !== 'boolean') {
      details[field.key] = ''
    }
  }

  return {
    startedAt: toLocalDateTimeInputValue(now),
    endedAt: '',
    memo: copied?.memo ?? '',
    details,
  }
}

/** Serializes an `EntryDraft`'s details map into the server `details` JSON payload. */
export function serializeEntryDraftDetails(
  activityType: ActivityTypeDescriptor,
  draft: Pick<EntryDraft, 'details'>,
): Record<string, unknown> {
  const catalog = resolveActivityCatalog(activityType)
  const out: Record<string, unknown> = {}

  for (const field of catalog.fields) {
    const raw = draft.details[field.key]
    if (field.type === 'workout_sets') {
      if (!Array.isArray(raw)) continue
      const serializedSets: WorkoutSet[] = []
      for (const item of raw) {
        if (typeof item !== 'object' || item === null || !('reps' in item)) continue
        const repsNum = Number(item.reps.trim())
        if (!item.reps.trim() || !Number.isInteger(repsNum) || repsNum < 1) continue
        const setObj: WorkoutSet = { reps: repsNum }
        const trimmedWeight = item.weightKg.trim()
        if (trimmedWeight !== '') {
          const weightNum = Number(trimmedWeight)
          if (Number.isFinite(weightNum) && weightNum >= 0) {
            setObj.weight_kg = weightNum
          }
        }
        serializedSets.push(setObj)
      }
      if (serializedSets.length > 0) {
        out[field.key] = serializedSets
      }
      continue
    }
    if (field.type === 'boolean') {
      if (typeof raw === 'boolean') {
        out[field.key] = raw
      }
      continue
    }
    if (field.type === 'multi_select') {
      const normalized = normalizeMultiSelectValues(raw)
      if (normalized.length > 0) {
        out[field.key] = normalized
      }
      continue
    }
    if (typeof raw !== 'string') continue
    const trimmed = raw.trim()
    if (!trimmed) continue
    if (field.type === 'number') {
      const num = Number(trimmed)
      if (!Number.isNaN(num)) {
        out[field.key] = num
      }
    } else {
      out[field.key] = trimmed
    }
  }

  return out
}

export interface EntryTimeOverrides {
  startedAt?: string | null
  endedAt?: string | null
}

export interface SerializedEntryDraftPayload {
  started_at: string
  ended_at: string | null
  memo: string | null
  details: Record<string, unknown>
  activity_type_id?: number
}

/** Serializes a full `EntryDraft` into the request body for Entry create/update/stop APIs. */
export function serializeEntryDraftPayload(
  activityType: ActivityTypeDescriptor,
  draft: EntryDraft,
  activityTypeId?: number,
  timeOverrides?: EntryTimeOverrides,
): SerializedEntryDraftPayload {
  const endedAt =
    activityType.supports_timer === false
      ? null
      : timeOverrides && 'endedAt' in timeOverrides
        ? (timeOverrides.endedAt ?? null)
        : draft.endedAt
          ? fromLocalDateTimeInputValue(draft.endedAt)
          : null
  const payload: SerializedEntryDraftPayload = {
    started_at: timeOverrides?.startedAt ?? fromLocalDateTimeInputValue(draft.startedAt),
    ended_at: endedAt,
    memo: draft.memo.trim() || null,
    details: serializeEntryDraftDetails(activityType, draft),
  }
  if (activityTypeId !== undefined) {
    payload.activity_type_id = activityTypeId
  }
  return payload
}

/** Filters historical `details` to values compatible with the Activity Type's current field schema. */
export function filterValidFieldDetails(
  activityType: ActivityTypeDescriptor,
  rawDetails: unknown,
): Record<string, unknown> {
  if (typeof rawDetails !== 'object' || rawDetails === null || Array.isArray(rawDetails)) {
    return {}
  }
  const source = rawDetails as Record<string, unknown>
  const catalog = resolveActivityCatalog(activityType)
  const filtered: Record<string, unknown> = {}

  for (const field of catalog.fields) {
    const sanitized = sanitizeFieldValue(field, source[field.key])
    if (sanitized !== undefined) {
      filtered[field.key] = sanitized
    }
  }
  return filtered
}

/** Builds default `details` for 1-tap quick Entry creation or direct timer start. */
export function buildDirectEntryDetails(
  activityType: ActivityTypeDescriptor,
  prefill?: EntryPrefillHints,
  now: Date = new Date(),
  nightSleepWindow?: NightSleepWindow,
): Record<string, unknown> {
  const catalog = resolveActivityCatalog(activityType)
  const out: Record<string, unknown> = {}
  for (const field of catalog.fields) {
    if (!field.directDefault) continue
    const val = catalog.resolveDefaultFieldValue?.(field.key, {
      now,
      prefill,
      nightSleepWindow,
    })
    if (val !== undefined) {
      out[field.key] = val
    }
  }
  return out
}

/** Builds `details` and `memo` for direct Entry creation or timer start, honoring `copy_previous_entry`. */
export function buildDirectEntryPayload(
  activityType: ActivityTypeDescriptor,
  prefill?: EntryPrefillHints,
  now: Date = new Date(),
  nightSleepWindow?: NightSleepWindow,
  isTimer: boolean = false,
  detailsOverride?: Record<string, unknown>,
): { details: Record<string, unknown>; memo: string | null } {
  const defaults = buildDirectEntryDetails(
    activityType,
    isTimer ? prefill : undefined,
    now,
    nightSleepWindow,
  )
  const copied = getCopiedEntryTemplate(activityType, prefill)
  if (!copied) {
    return {
      details: detailsOverride ? { ...defaults, ...detailsOverride } : defaults,
      memo: null,
    }
  }
  const filtered = filterValidFieldDetails(activityType, copied.details)
  const catalog = resolveActivityCatalog(activityType)
  for (const field of catalog.fields) {
    if (field.skipCopyPrevious) {
      delete filtered[field.key]
    }
  }
  return {
    details: detailsOverride
      ? { ...defaults, ...filtered, ...detailsOverride }
      : { ...defaults, ...filtered },
    memo: copied.memo ?? null,
  }
}

function formatCatalogFieldsSummary(
  details: Record<string, unknown>,
  fields: readonly CatalogFieldDescriptor[],
): string {
  const parts: string[] = []
  for (const field of fields) {
    const val = details[field.key]
    if (val === undefined || val === null || val === '') continue
    if (field.formatSummaryValue) {
      const formatted = field.formatSummaryValue(val)
      if (formatted) parts.push(formatted)
    } else if (field.type === 'workout_sets') {
      const summary = summarizeWorkoutSets({ sets: val })
      if (summary.setCount > 0) {
        const vol = formatWorkoutVolumeLabel(summary)
        parts.push(vol ? `${summary.setCount}세트 · ${vol}` : `${summary.setCount}세트`)
      }
    } else if (field.type === 'number' && typeof val === 'number') {
      parts.push(`${val}${field.unit ?? ''}`)
    } else if (field.type === 'boolean' && typeof val === 'boolean') {
      parts.push(`${field.label} ${val ? '예' : '아니오'}`)
    } else if (field.type === 'multi_select') {
      const normalized = normalizeMultiSelectValues(val)
      if (normalized.length > 0) parts.push(normalized.join(', '))
    } else if (typeof val === 'string') {
      const trimmed = val.trim()
      if (trimmed) parts.push(trimmed)
    } else {
      parts.push(String(val))
    }
  }
  return parts.join(' · ')
}

/** Formats a single-line timeline/banner summary for a built-in or custom Entry. */
export function formatEntrySummary(
  entry: Pick<EntryItem, 'activity_type_id' | 'activity_type_code' | 'details' | 'memo'>,
  activityTypes?: readonly ActivityTypeItem[],
): string {
  const matched = activityTypes?.find(
    (activityType) =>
      activityType.id === entry.activity_type_id ||
      activityType.code === entry.activity_type_code,
  )
  const catalog = resolveActivityCatalog(
    matched ?? { code: entry.activity_type_code, field_schema: null },
  )

  const extraFields = catalog.fields.filter((f) => f.isExtraCustomField)
  const extraSummary =
    extraFields.length > 0 ? formatCatalogFieldsSummary(entry.details, extraFields) : ''

  let baseSummary: string | null = null
  if (catalog.staticSummary !== undefined) {
    baseSummary = catalog.staticSummary
  } else if (catalog.usesMemoAsSummary) {
    baseSummary = entry.memo ?? ''
  } else if (catalog.formatDetailsSummary) {
    baseSummary = catalog.formatDetailsSummary(entry)
  }

  if (baseSummary !== null) {
    if (baseSummary && extraSummary) return `${baseSummary} · ${extraSummary}`
    return baseSummary || extraSummary
  }

  if (
    entry.details.is_benchmark === true &&
    typeof entry.details.metric_value === 'number' &&
    typeof entry.details.unit === 'string' &&
    entry.activity_type_code !== 'benchmark'
  ) {
    const benchmarkSummary = `기록 측정 ${entry.details.metric_value}${entry.details.unit}`
    if (catalog.fields.length > 0) {
      const fieldSummary = formatCatalogFieldsSummary(entry.details, catalog.fields)
      if (fieldSummary) return `${benchmarkSummary} · ${fieldSummary}`
    }
    return benchmarkSummary
  }

  if (catalog.fields.length > 0) {
    const summary = formatCatalogFieldsSummary(entry.details, catalog.fields)
    if (summary) return summary
    if (entry.activity_type_code in BUILT_IN_CATALOG) return ''
  }

  const fallbackParts = Object.values(entry.details)
    .filter((v) => v !== null && v !== undefined && v !== '')
    .map((v) => (typeof v === 'boolean' ? (v ? '예' : '아니오') : String(v)))
  return fallbackParts.length > 0 ? fallbackParts.join(' · ') : (entry.memo ?? '')
}

export interface SupportedPresetField {
  key: string
  label: string
}

/** Derives supported preset fields (text/number fields + memo) for any Activity Type. */
export function getSupportedPresetFields(
  activityType: ActivityTypeDescriptor,
): SupportedPresetField[] {
  const catalog = resolveActivityCatalog(activityType)
  const fields: SupportedPresetField[] = []
  for (const field of catalog.fields) {
    if (field.supportsPreset) {
      fields.push({
        key: field.key,
        label: field.unit ? `${field.label} (${field.unit})` : field.label,
      })
    }
  }
  fields.push({ key: 'memo', label: '메모' })
  return fields
}

export interface SelectFilterField {
  key: string
  label: string
  options: string[]
}

export interface TextFilterField {
  key: string
  label: string
  maxLength: number | null
  placeholder?: string
}

/** Derives selectable routine-rule filter fields for any built-in or custom Activity Type. */
export function getActivitySelectFilterFields(
  activityType: ActivityTypeDescriptor,
): SelectFilterField[] {
  const catalog = resolveActivityCatalog(activityType)
  return catalog.fields
    .filter(
      (field): field is CatalogFieldDescriptor & { options: string[] } =>
        (field.type === 'select' || field.type === 'multi_select') &&
        Array.isArray(field.options) &&
        field.options.length > 0,
    )
    .map((field) => ({
      key: field.key,
      label: field.filterLabel ?? (field.label || field.key),
      options: [...(field.filterOptions ?? field.options)],
    }))
}

/** Derives text routine-rule filter fields for any built-in or custom Activity Type. */
export function getActivityTextFilterFields(
  activityType: ActivityTypeDescriptor,
): TextFilterField[] {
  const catalog = resolveActivityCatalog(activityType)
  return catalog.fields
    .filter((field) => field.type === 'text')
    .map((field) => ({
      key: field.key,
      label: field.filterLabel ?? (field.label || field.key),
      maxLength: field.maxLength ?? null,
      placeholder: field.placeholder,
    }))
}

function findSubtypeField(code: string): CatalogFieldDescriptor | null {
  const builtIn = BUILT_IN_CATALOG[code]
  if (!builtIn) return null
  return builtIn.fields.find((field) => field.subtypeColorKey) ?? null
}

/** Returns the detail key used for subtype colors (e.g. `'sleep_type'`), or `null`. */
export function getEntrySubtypeDetailKey(code: string): string | null {
  return findSubtypeField(code)?.key ?? null
}

export interface SubtypeColorOption {
  key: string
  label: string
  resetLabel: string
}

/** Returns subtype color options for a built-in Activity Type that supports subtype colors. */
export function getSubtypeColorOptions(code: string): SubtypeColorOption[] {
  const subtypeField = findSubtypeField(code)
  if (!subtypeField?.options) return []
  return subtypeField.options.map((opt) => ({
    key: opt,
    label: opt,
    resetLabel: subtypeField.subtypeResetLabels?.[opt] ?? '대표색 따름',
  }))
}

/** Returns recommended representative + subtype color presets for built-in Activity Types. */
export function getBuiltInRecommendedColorPresets(): Readonly<
  Record<string, ActivityColorUpdatePayload>
> {
  const presets: Record<string, ActivityColorUpdatePayload> = {}
  for (const [code, entry] of Object.entries(BUILT_IN_CATALOG)) {
    if (entry.recommendedColorPreset) {
      presets[code] = entry.recommendedColorPreset
    }
  }
  return presets
}

/** Returns the default Warm Paper color key for a built-in Activity Type, or `null`. */
export function getBuiltInDefaultColor(code: string): ActivityColorKey | null {
  return BUILT_IN_CATALOG[code]?.defaultColor ?? null
}

/** Returns the overdue timer threshold in milliseconds for an Activity Type code. */
export function getOverdueThresholdMs(activityTypeCode: string): number {
  return BUILT_IN_CATALOG[activityTypeCode]?.overdueThresholdMs ?? DEFAULT_OVERDUE_THRESHOLD_MS
}

/** Returns true when tapping the activity in QuickActionBar should open a quick-entry modal. */
export function requiresQuickEntryModal(
  activityType: string | Pick<ActivityTypeDescriptor, 'code' | 'category' | 'template_fields'>,
): boolean {
  if (typeof activityType === 'string') {
    return Boolean(BUILT_IN_CATALOG[activityType]?.requiresQuickEntryModal)
  }
  return Boolean(
    BUILT_IN_CATALOG[activityType.code]?.requiresQuickEntryModal ||
      activityType.category === 'workout' ||
      activityType.template_fields,
  )
}

/** Returns true when an Active Timer has exceeded its Activity Type overdue threshold. */
export function isTimerOverdue(
  entry: Pick<EntryItem, 'activity_type_code' | 'started_at'>,
  nowMs: number,
): boolean {
  const startedMs = new Date(entry.started_at).getTime()
  if (Number.isNaN(startedMs)) return false
  return nowMs - startedMs > getOverdueThresholdMs(entry.activity_type_code)
}
