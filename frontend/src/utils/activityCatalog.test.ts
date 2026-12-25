import { describe, expect, it } from 'vitest'
import type { ActivityTypeItem } from '../types/tracker'
import {
  applyStartedAtToEntryDraft,
  buildDirectEntryDetails,
  buildDirectEntryPayload,
  formatEntrySummary,
  getActivitySelectFilterFields,
  getBuiltInCoreFields,
  getBuiltInDefaultColor,
  getBuiltInRecommendedColorPresets,
  getEntrySubtypeDetailKey,
  getOppositeSide,
  getOverdueThresholdMs,
  getSubtypeColorOptions,
  getSupportedPresetFields,
  hydrateEntryDraft,
  isTimerOverdue,
  requiresQuickEntryModal,
  resolveActivityCatalog,
  resolveNightSleepWindow,
  serializeEntryDraftDetails,
  serializeEntryDraftPayload,
  suggestMealType,
  suggestSleepType,
} from './activityCatalog'

function makeBuiltIn(code: string, name = code): ActivityTypeItem {
  return {
    id: 1,
    tracker_id: null,
    category: 'babycare',
    code,
    name,
    source_type: 'built-in',
    supports_timer: code === 'sleep' || code === 'breastfeeding',
    display_order: 1,
    field_schema: null,
  }
}

function makeCustomWalk(
  field_schema: ActivityTypeItem['field_schema'],
  id = 10,
): ActivityTypeItem {
  return {
    id,
    tracker_id: 1,
    category: 'babycare',
    code: 'custom_walk',
    name: '산책',
    source_type: 'custom',
    supports_timer: true,
    display_order: 10,
    field_schema,
  }
}

describe('activityCatalog', () => {
  describe('catalog resolution & domain hooks', () => {
    it('resolves all 9 built-in activity types into unified field descriptors', () => {
      expect(resolveActivityCatalog(makeBuiltIn('sleep')).fields.map((f) => f.key)).toEqual([
        'sleep_type',
      ])
      expect(resolveActivityCatalog(makeBuiltIn('breastfeeding')).fields.map((f) => f.key)).toEqual([
        'side',
      ])
      expect(resolveActivityCatalog(makeBuiltIn('formula')).fields.map((f) => f.key)).toEqual([
        'amount_ml',
      ])
      expect(resolveActivityCatalog(makeBuiltIn('baby_food')).fields.map((f) => f.key)).toEqual([
        'menu',
        'amount_g',
      ])
      expect(resolveActivityCatalog(makeBuiltIn('diaper')).fields.map((f) => f.key)).toEqual([
        'diaper_type',
      ])
      expect(resolveActivityCatalog(makeBuiltIn('medication')).fields.map((f) => f.key)).toEqual([
        'medicine_name',
        'dosage',
        'temperature_c',
      ])
      expect(resolveActivityCatalog(makeBuiltIn('hospital')).fields.map((f) => f.key)).toEqual([
        'hospital_name',
        'diagnosis',
        'temperature_c',
      ])
      expect(resolveActivityCatalog(makeBuiltIn('bath')).fields.map((f) => f.key)).toEqual([
        'bath_type',
      ])
      expect(resolveActivityCatalog(makeBuiltIn('memo')).fields).toEqual([])
      expect(resolveActivityCatalog(makeBuiltIn('memo')).memoLabel).toBe('메모 내용')
    })

    it('suggests meal_type by time of day and syncs startedAt until manually edited', () => {
      expect(suggestMealType(new Date('2026-12-20T05:00:00'))).toBe('아침')
      expect(suggestMealType(new Date('2026-12-20T10:59:00'))).toBe('아침')
      expect(suggestMealType(new Date('2026-12-20T11:00:00'))).toBe('점심')
      expect(suggestMealType(new Date('2026-12-20T15:59:00'))).toBe('점심')
      expect(suggestMealType(new Date('2026-12-20T16:00:00'))).toBe('저녁')
      expect(suggestMealType(new Date('2026-12-20T20:59:00'))).toBe('저녁')
      expect(suggestMealType(new Date('2026-12-20T21:00:00'))).toBe('야식')
      expect(suggestMealType(new Date('2026-12-20T04:59:00'))).toBe('야식')

      const mealType = { ...makeBuiltIn('meal', '식사'), category: 'diet', supports_timer: false }
      const initial = hydrateEntryDraft({
        activityType: mealType,
        now: new Date('2026-12-20T08:00:00'),
      })
      expect(initial.details.meal_type).toBe('아침')

      const synced = applyStartedAtToEntryDraft(initial, '2026-12-20T12:30', 'meal', false)
      expect(synced.details.meal_type).toBe('점심')

      const manuallyEdited = { ...synced, details: { ...synced.details, meal_type: '야식' } }
      const preserved = applyStartedAtToEntryDraft(manuallyEdited, '2026-12-20T18:00', 'meal', true)
      expect(preserved.details.meal_type).toBe('야식')
    })

    it('resolves custom field_schema into the same field descriptor shape', () => {
      const custom = makeCustomWalk([
        { key: 'distance_km', label: '거리', type: 'number', required: false, unit: 'km' },
        { key: 'place', label: '장소', type: 'text', required: false },
        {
          key: 'mood',
          label: '기분',
          type: 'select',
          required: false,
          options: ['좋음', '보통'],
          display_mode: 'chip',
        },
        { key: 'sunscreen', label: '선크림', type: 'boolean', required: false },
      ])

      const resolved = resolveActivityCatalog(custom)
      expect(resolved.fields).toHaveLength(4)
      expect(resolved.fields[0]).toMatchObject({
        key: 'distance_km',
        type: 'number',
        unit: 'km',
        supportsPreset: true,
        presetMode: 'replace',
      })
      expect(resolved.fields[1]).toMatchObject({
        key: 'place',
        type: 'text',
        supportsPreset: true,
        presetMode: 'append',
      })
      expect(resolved.fields[2]).toMatchObject({
        key: 'mood',
        type: 'select',
        options: ['좋음', '보통'],
        supportsPreset: false,
      })
      expect(resolved.fields[3]).toMatchObject({
        key: 'sunscreen',
        type: 'boolean',
        supportsPreset: false,
      })
    })

    it('preserves sleep time suggestion (default 18:00-04:59 밤잠, 05:00-17:59 낮잠) and supports custom windows', () => {
      expect(suggestSleepType(new Date(2026, 3, 10, 18, 0))).toBe('밤잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 18, 42))).toBe('밤잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 4, 59))).toBe('밤잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 5, 0))).toBe('낮잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 17, 59))).toBe('낮잠')

      // Custom minute-precision overnight window (18:30 ~ 05:30)
      const customWindow = { start: '18:30', end: '05:30' }
      expect(suggestSleepType(new Date(2026, 3, 10, 18, 29), customWindow)).toBe('낮잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 18, 30), customWindow)).toBe('밤잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 5, 29), customWindow)).toBe('밤잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 5, 30), customWindow)).toBe('낮잠')

      // Same-day window (01:00 ~ 06:00)
      const sameDayWindow = { start: '01:00', end: '06:00' }
      expect(suggestSleepType(new Date(2026, 3, 10, 0, 59), sameDayWindow)).toBe('낮잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 1, 0), sameDayWindow)).toBe('밤잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 5, 59), sameDayWindow)).toBe('밤잠')
      expect(suggestSleepType(new Date(2026, 3, 10, 6, 0), sameDayWindow)).toBe('낮잠')

      // Invalid/fallback window handling
      expect(resolveNightSleepWindow(null)).toEqual({ start: '18:00', end: '05:00' })
      expect(
        resolveNightSleepWindow({ night_sleep_start: '25:00', night_sleep_end: '05:00' }),
      ).toEqual({ start: '18:00', end: '05:00' })
      expect(
        resolveNightSleepWindow({ night_sleep_start: '18:00', night_sleep_end: '18:00' }),
      ).toEqual({ start: '18:00', end: '05:00' })
      expect(
        resolveNightSleepWindow({ night_sleep_start: '18:30', night_sleep_end: '05:30' }),
      ).toEqual({ start: '18:30', end: '05:30' })
      expect(resolveNightSleepWindow({ category: 'diet' })).toEqual({
        start: '21:00',
        end: '06:00',
      })
      expect(resolveNightSleepWindow({ category: 'babycare' })).toEqual({
        start: '18:00',
        end: '05:00',
      })
      expect(
        resolveNightSleepWindow({
          category: 'diet',
          night_sleep_start: '22:00',
          night_sleep_end: '07:00',
        }),
      ).toEqual({ start: '22:00', end: '07:00' })

      expect(
        buildDirectEntryDetails(
          makeBuiltIn('sleep'),
          undefined,
          new Date(2026, 3, 10, 18, 42),
          { start: '19:00', end: '05:00' },
        ),
      ).toEqual({ sleep_type: '낮잠' })
      expect(
        buildDirectEntryDetails(
          makeBuiltIn('sleep'),
          undefined,
          new Date(2026, 3, 10, 18, 42),
          { start: '18:30', end: '05:30' },
        ),
      ).toEqual({ sleep_type: '밤잠' })

      expect(getOppositeSide('좌')).toBe('우')
      expect(getOppositeSide('우')).toBe('좌')
      expect(getOppositeSide(null)).toBe('좌')
      expect(getOppositeSide(undefined)).toBe('좌')
    })
  })

  describe('EntryDraft codec (hydrate & serialize)', () => {
    it('round-trips all 9 built-in activity types losslessly', () => {
      const cases: Array<{ code: string; details: Record<string, unknown>; memo?: string | null }> = [
        { code: 'sleep', details: { sleep_type: '밤잠' } },
        { code: 'breastfeeding', details: { side: '우' } },
        { code: 'formula', details: { amount_ml: 180 } },
        { code: 'baby_food', details: { menu: '소고기 미음', amount_g: 120 } },
        { code: 'diaper', details: { diaper_type: '혼합' } },
        {
          code: 'medication',
          details: { medicine_name: '해열제', dosage: '5ml', temperature_c: 38.2 },
        },
        {
          code: 'hospital',
          details: { hospital_name: '서울소아과', diagnosis: '감기', temperature_c: 37.5 },
        },
        { code: 'bath', details: { bath_type: '거품목욕' } },
        { code: 'memo', details: {}, memo: '컨디션 좋음' },
      ]

      for (const testCase of cases) {
        const at = makeBuiltIn(testCase.code)
        const draft = hydrateEntryDraft({
          activityType: at,
          entry: {
            started_at: '2026-04-10T01:00:00.000Z',
            ended_at: '2026-04-10T01:30:00.000Z',
            memo: testCase.memo ?? null,
            details: testCase.details,
          },
        })
        expect(serializeEntryDraftDetails(at, draft)).toEqual(testCase.details)
        expect(draft.memo).toBe(testCase.memo ?? '')
      }
    })

    it('round-trips custom field_schema types including boolean false and unset', () => {
      const custom = makeCustomWalk(
        [
          { key: 'minutes', label: '시간', type: 'number', required: false, unit: '분' },
          { key: 'place', label: '장소', type: 'text', required: false },
          { key: 'weather', label: '날씨', type: 'select', required: false, options: ['맑음', '흐림'] },
          { key: 'stroller', label: '유모차', type: 'boolean', required: false },
          { key: 'nap', label: '낮잠', type: 'boolean', required: false },
        ],
        11,
      )

      const draft = hydrateEntryDraft({
        activityType: custom,
        entry: {
          started_at: '2026-04-10T02:00:00.000Z',
          ended_at: null,
          memo: '  공원 한 바퀴  ',
          details: { minutes: 25, place: '중앙공원', weather: '맑음', stroller: false },
        },
      })

      expect(serializeEntryDraftDetails(custom, draft)).toEqual({
        minutes: 25,
        place: '중앙공원',
        weather: '맑음',
        stroller: false,
      })

      const payload = serializeEntryDraftPayload(custom, draft, custom.id)
      expect(payload).toEqual({
        activity_type_id: 11,
        started_at: new Date(draft.startedAt).toISOString(),
        ended_at: null,
        memo: '공원 한 바퀴',
        details: {
          minutes: 25,
          place: '중앙공원',
          weather: '맑음',
          stroller: false,
        },
      })
    })

    it('clears endedAt on hydrate and serializes ended_at as null when supports_timer is false', () => {
      const formula = makeBuiltIn('formula')
      const draft = hydrateEntryDraft({
        activityType: formula,
        entry: {
          started_at: '2026-04-10T01:00:00.000Z',
          ended_at: '2026-04-10T02:30:00.000Z',
          memo: '160ml',
          details: { amount_ml: 160 },
        },
      })
      expect(draft.endedAt).toBe('')

      const payload = serializeEntryDraftPayload(formula, {
        ...draft,
        endedAt: '2026-04-10T11:30',
      })
      expect(payload.ended_at).toBeNull()
    })

    it('preserves existing details when hydrating an Active Timer and defaults endedAt to now', () => {
      const now = new Date(2026, 3, 10, 14, 30)
      const formulaType = makeBuiltIn('formula')
      const formulaDraft = hydrateEntryDraft({
        activityType: formulaType,
        isActiveTimer: true,
        now,
        entry: {
          started_at: '2026-04-10T05:00:00.000Z',
          ended_at: null,
          memo: '절반 먹음',
          details: { amount_ml: 180 },
        },
      })
      expect(formulaDraft.endedAt).toBe('2026-04-10T14:30')
      expect(formulaDraft.memo).toBe('절반 먹음')
      expect(serializeEntryDraftDetails(formulaType, formulaDraft)).toEqual({ amount_ml: 180 })

      const diaperType = makeBuiltIn('diaper')
      const diaperDraft = hydrateEntryDraft({
        activityType: diaperType,
        isActiveTimer: true,
        now,
        entry: {
          started_at: '2026-04-10T05:00:00.000Z',
          ended_at: null,
          memo: null,
          details: { diaper_type: '대변' },
        },
      })
      expect(serializeEntryDraftDetails(diaperType, diaperDraft)).toEqual({ diaper_type: '대변' })

      const bathType = makeBuiltIn('bath')
      const legacyBathDraft = hydrateEntryDraft({
        activityType: bathType,
        now,
        entry: {
          started_at: '2026-04-10T05:00:00.000Z',
          ended_at: '2026-04-10T05:00:00.000Z',
          memo: null,
          details: {},
        },
      })
      expect(legacyBathDraft.details).toEqual({ bath_type: '물목욕' })
      expect(serializeEntryDraftDetails(bathType, legacyBathDraft)).toEqual({
        bath_type: '물목욕',
      })
    })

    it('hydrates new drafts from prefill hints and builds direct entry details', () => {
      const nightNow = new Date(2026, 3, 10, 21, 15)
      const sleepDraft = hydrateEntryDraft({
        activityType: makeBuiltIn('sleep'),
        now: nightNow,
      })
      expect(sleepDraft.details.sleep_type).toBe('밤잠')
      expect(sleepDraft.endedAt).toBe('')

      const bfDraft = hydrateEntryDraft({
        activityType: makeBuiltIn('breastfeeding'),
        prefill: { breastfeeding_last_side: '좌', formula_last_amount_ml: 140 },
        now: nightNow,
      })
      expect(bfDraft.details.side).toBe('우')

      const formulaDraft = hydrateEntryDraft({
        activityType: makeBuiltIn('formula'),
        prefill: { breastfeeding_last_side: '좌', formula_last_amount_ml: 140 },
        now: nightNow,
      })
      expect(formulaDraft.details.amount_ml).toBe('140')

      expect(buildDirectEntryDetails(makeBuiltIn('sleep'), undefined, nightNow)).toEqual({
        sleep_type: '밤잠',
      })
      expect(
        buildDirectEntryDetails(
          makeBuiltIn('breastfeeding'),
          { breastfeeding_last_side: '우', formula_last_amount_ml: null },
          nightNow,
        ),
      ).toEqual({ side: '좌' })
      expect(buildDirectEntryDetails(makeBuiltIn('diaper'), undefined, nightNow)).toEqual({
        diaper_type: '소변',
      })
      expect(buildDirectEntryDetails(makeBuiltIn('bath'), undefined, nightNow)).toEqual({
        bath_type: '물목욕',
      })
      expect(
        buildDirectEntryDetails(
          makeBuiltIn('formula'),
          { breastfeeding_last_side: null, formula_last_amount_ml: 160 },
          nightNow,
        ),
      ).toEqual({})
    })
  })

  describe('formatEntrySummary', () => {
    function makeEntry(
      code: string,
      details: Record<string, unknown>,
      memo: string | null = null,
      activityTypeId = 1,
    ) {
      return {
        id: 1,
        tracker_id: 1,
        activity_type_id: activityTypeId,
        activity_type_code: code,
        activity_type_name: code,
        started_at: '2026-04-10T01:00:00.000Z',
        ended_at: null,
        memo,
        details,
        created_by: null,
        created_by_name: null,
        updated_by: null,
        updated_by_name: null,
        deleted_at: null,
        deleted_by: null,
        deleted_by_name: null,
        created_at: '2026-04-10T01:00:00.000Z',
        updated_at: '2026-04-10T01:00:00.000Z',
      }
    }

    it('formats all 9 built-in activity types consistently', () => {
      expect(formatEntrySummary(makeEntry('sleep', { sleep_type: '밤잠' }))).toBe('밤잠')
      expect(formatEntrySummary(makeEntry('breastfeeding', { side: '좌' }))).toBe('좌측')
      expect(formatEntrySummary(makeEntry('formula', { amount_ml: 160 }))).toBe('160ml')
      expect(formatEntrySummary(makeEntry('baby_food', { menu: '소고기 미음', amount_g: 120 }))).toBe(
        '소고기 미음 120g',
      )
      expect(formatEntrySummary(makeEntry('baby_food', { amount_g: 90 }))).toBe('90g')
      expect(formatEntrySummary(makeEntry('diaper', { diaper_type: '대변' }))).toBe('대변')
      expect(
        formatEntrySummary(
          makeEntry('medication', { medicine_name: '해열제', dosage: '5ml', temperature_c: 38.2 }),
        ),
      ).toBe('해열제 5ml · 38.2℃')
      expect(
        formatEntrySummary(
          makeEntry('hospital', { hospital_name: '서울소아과', diagnosis: '감기', temperature_c: 37.5 }),
        ),
      ).toBe('서울소아과 · 감기 · 37.5℃')
      expect(formatEntrySummary(makeEntry('bath', { bath_type: '물목욕' }))).toBe('물목욕')
      expect(formatEntrySummary(makeEntry('bath', { bath_type: '거품목욕' }))).toBe('거품목욕')
      expect(formatEntrySummary(makeEntry('bath', {}))).toBe('목욕 완료')
      expect(formatEntrySummary(makeEntry('memo', {}, '잘 놀았음'))).toBe('잘 놀았음')
      expect(formatEntrySummary(makeEntry('formula', {}, '메모만 있음'))).toBe('')
    })

    it('formats custom field_schema entries and falls back to raw details or memo', () => {
      const custom = makeCustomWalk(
        [
          { key: 'minutes', label: '시간', type: 'number', required: false, unit: '분' },
          { key: 'place', label: '장소', type: 'text', required: false },
          { key: 'stroller', label: '유모차', type: 'boolean', required: false },
        ],
        20,
      )

      expect(
        formatEntrySummary(
          makeEntry('custom_walk', { minutes: 30, place: '공원', stroller: true }, null, 20),
          [custom],
        ),
      ).toBe('30분 · 공원 · 유모차 예')

      expect(
        formatEntrySummary(makeEntry('custom_unknown', { note: '직접입력', ok: false }, null, 99)),
      ).toBe('직접입력 · 아니오')

      expect(formatEntrySummary(makeEntry('custom_unknown', {}, '메모 폴백', 99))).toBe('메모 폴백')
    })
  })

  describe('metadata derivation', () => {
    it('derives supported preset fields for built-in and custom activity types', () => {
      expect(getSupportedPresetFields(makeBuiltIn('formula'))).toEqual([
        { key: 'amount_ml', label: '수유량 (ml)' },
        { key: 'memo', label: '메모' },
      ])
      expect(getSupportedPresetFields(makeBuiltIn('medication'))).toEqual([
        { key: 'medicine_name', label: '약명' },
        { key: 'dosage', label: '용량' },
        { key: 'temperature_c', label: '체온 (℃)' },
        { key: 'memo', label: '메모' },
      ])
      expect(getSupportedPresetFields(makeBuiltIn('sleep'))).toEqual([{ key: 'memo', label: '메모' }])

      const custom = makeCustomWalk(
        [
          { key: 'minutes', label: '시간', type: 'number', required: false, unit: '분' },
          { key: 'place', label: '장소', type: 'text', required: false },
          { key: 'mood', label: '기분', type: 'select', required: false, options: ['좋음'] },
          { key: 'sunscreen', label: '선크림', type: 'boolean', required: false },
        ],
        30,
      )
      expect(getSupportedPresetFields(custom)).toEqual([
        { key: 'minutes', label: '시간 (분)' },
        { key: 'place', label: '장소' },
        { key: 'memo', label: '메모' },
      ])
    })

    it('derives select filter fields for routine rules from built-in and custom types', () => {
      expect(getActivitySelectFilterFields(makeBuiltIn('sleep'))).toEqual([
        { key: 'sleep_type', label: '수면 유형', options: ['낮잠', '밤잠'] },
      ])
      expect(getActivitySelectFilterFields(makeBuiltIn('diaper'))).toEqual([
        { key: 'diaper_type', label: '종류', options: ['소변', '대변', '혼합'] },
      ])
      expect(getActivitySelectFilterFields(makeBuiltIn('bath'))).toEqual([
        { key: 'bath_type', label: '종류', options: ['물목욕', '거품목욕'] },
      ])
      expect(getActivitySelectFilterFields(makeBuiltIn('breastfeeding'))).toEqual([
        { key: 'side', label: '방향', options: ['좌', '우'] },
      ])
      expect(getActivitySelectFilterFields(makeBuiltIn('formula'))).toEqual([])
      expect(getActivitySelectFilterFields(makeBuiltIn('alcohol'))).toEqual([
        { key: 'drink_type', label: '주종', options: ['맥주', '소주', '와인', '위스키', '기타'] },
      ])
      expect(
        getActivitySelectFilterFields({
          ...makeBuiltIn('alcohol'),
          core_field_options: { drink_type: ['하이볼', '사케'] },
        }),
      ).toEqual([{ key: 'drink_type', label: '주종', options: ['하이볼', '사케'] }])
      expect(
        getActivitySelectFilterFields({
          ...makeBuiltIn('alcohol'),
          core_field_options: { drink_type: [] },
        }),
      ).toEqual([])

      const customSelect: ActivityTypeItem = {
        id: 31,
        tracker_id: 1,
        category: 'babycare',
        code: 'custom_play',
        name: '놀이',
        source_type: 'custom',
        supports_timer: false,
        display_order: 11,
        field_schema: [
          { key: 'intensity', label: '강도', type: 'select', required: false, options: ['약', '강'] },
          { key: 'empty_sel', label: '빈선택', type: 'select', required: false, options: [] },
        ],
      }
      expect(getActivitySelectFilterFields(customSelect)).toEqual([
        { key: 'intensity', label: '강도', options: ['약', '강'] },
      ])
    })

    it('derives subtype color keys, subtype options, recommended presets, default colors, and overdue thresholds', () => {
      expect(getEntrySubtypeDetailKey('sleep')).toBe('sleep_type')
      expect(getEntrySubtypeDetailKey('diaper')).toBe('diaper_type')
      expect(getEntrySubtypeDetailKey('breastfeeding')).toBe('side')
      expect(getEntrySubtypeDetailKey('bath')).toBe('bath_type')
      expect(getEntrySubtypeDetailKey('formula')).toBeNull()

      expect(getSubtypeColorOptions('sleep')).toEqual([
        { key: '밤잠', label: '밤잠', resetLabel: '대표색 따름' },
        { key: '낮잠', label: '낮잠', resetLabel: '기본값' },
      ])
      expect(getSubtypeColorOptions('diaper')).toHaveLength(3)
      expect(getSubtypeColorOptions('breastfeeding')).toHaveLength(2)
      expect(getSubtypeColorOptions('bath')).toEqual([
        { key: '물목욕', label: '물목욕', resetLabel: '대표색 따름' },
        { key: '거품목욕', label: '거품목욕', resetLabel: '대표색 따름' },
      ])

      expect(getBuiltInRecommendedColorPresets()).toEqual({
        sleep: { color: 'indigo', subtype_colors: { 밤잠: 'indigo', 낮잠: 'sky' } },
        breastfeeding: { color: 'orange', subtype_colors: { 좌: 'orange', 우: 'pink' } },
        diaper: { color: 'yellow', subtype_colors: { 소변: 'yellow', 대변: 'brown', 혼합: 'olive' } },
        bath: { color: 'cyan', subtype_colors: { 물목욕: 'cyan', 거품목욕: 'violet' } },
        meal: {
          color: 'amber',
          subtype_colors: { 아침: 'yellow', 점심: 'amber', 저녁: 'orange', 야식: 'indigo' },
        },
        alcohol: {
          color: 'violet',
        },
      })

      expect(getBuiltInDefaultColor('sleep')).toBe('indigo')
      expect(getBuiltInDefaultColor('memo')).toBe('slate')
      expect(getBuiltInDefaultColor('custom_x')).toBeNull()

      expect(getOverdueThresholdMs('sleep')).toBe(14 * 3_600_000)
      expect(getOverdueThresholdMs('breastfeeding')).toBe(2 * 3_600_000)
      expect(getOverdueThresholdMs('formula')).toBe(4 * 3_600_000)
      expect(getOverdueThresholdMs('custom_walk')).toBe(4 * 3_600_000)

      const nowMs = Date.parse('2026-12-18T16:00:00Z')
      expect(
        isTimerOverdue(
          { activity_type_code: 'sleep', started_at: '2026-12-18T01:59:59Z' },
          nowMs,
        ),
      ).toBe(true)
      expect(
        isTimerOverdue(
          { activity_type_code: 'sleep', started_at: '2026-12-18T02:00:00Z' },
          nowMs,
        ),
      ).toBe(false)
      expect(
        isTimerOverdue(
          { activity_type_code: 'breastfeeding', started_at: '2026-12-18T13:59:59Z' },
          nowMs,
        ),
      ).toBe(true)
      expect(
        isTimerOverdue(
          { activity_type_code: 'custom_walk', started_at: '2026-12-18T11:59:59Z' },
          nowMs,
        ),
      ).toBe(true)
      expect(isTimerOverdue({ activity_type_code: 'sleep', started_at: 'invalid' }, nowMs)).toBe(false)
    })
  })

  describe('workout custom & benchmark catalog', () => {
    const customBenchPress: ActivityTypeItem = {
      id: 101,
      tracker_id: 1,
      category: 'workout',
      code: 'bench_press',
      name: '벤치프레스',
      source_type: 'custom',
      supports_timer: true,
      is_active: true,
      display_order: 1,
      color: null,
      copy_previous_entry: false,
      template_fields: { sets: true, reps: false, memo: true },
      field_schema: [
        { key: 'grip', label: '그립', type: 'select', required: false, options: ['기본', '와이드'] },
        { key: 'note', label: '노트', type: 'text', required: false },
      ],
    }

    it('hydrates and serializes custom workout drafts including bodyweight sets', () => {
      const customDraft = hydrateEntryDraft({
        activityType: customBenchPress,
        entry: {
          started_at: '2026-12-19T08:00:00.000Z',
          ended_at: '2026-12-19T08:40:00.000Z',
          memo: '폼 좋았음',
          details: {
            grip: '와이드',
            sets: [
              { weight_kg: 60, reps: 10 },
              { weight_kg: 80, reps: 8 },
              { reps: 12 },
            ],
          },
        },
      })
      expect(serializeEntryDraftDetails(customBenchPress, customDraft)).toEqual({
        grip: '와이드',
        sets: [
          { weight_kg: 60, reps: 10 },
          { weight_kg: 80, reps: 8 },
          { reps: 12 },
        ],
      })

      const newCustomDraft = hydrateEntryDraft({ activityType: customBenchPress })
      expect(Array.isArray(newCustomDraft.details.sets)).toBe(true)
      expect((newCustomDraft.details.sets as Array<unknown>).length).toBe(1)
    })

    it('exposes custom text fields and memo as presettable on custom workout types', () => {
      expect(getSupportedPresetFields(customBenchPress).map((f) => f.key)).toEqual([
        'note',
        'memo',
      ])
    })

    it('formats custom workout summaries with set count, total volume, and benchmark details', () => {
      expect(
        formatEntrySummary(
          {
            activity_type_id: 101,
            activity_type_code: 'bench_press',
            details: {
              grip: '와이드',
              sets: [
                { weight_kg: 60, reps: 10 },
                { weight_kg: 80, reps: 8 },
              ],
            },
            memo: null,
          },
          [customBenchPress],
        ),
      ).toBe('2세트 · 1,240kg · 와이드')

      expect(
        formatEntrySummary(
          {
            activity_type_id: 101,
            activity_type_code: 'bench_press',
            details: {
              sets: [{ reps: 10 }, { weight_kg: 0, reps: 8 }],
            },
            memo: null,
          },
          [customBenchPress],
        ),
      ).toBe('2세트 · 맨몸')

      expect(
        formatEntrySummary({
          activity_type_id: 4,
          activity_type_code: 'benchmark',
          details: { exercise_name: '푸시업', metric_value: 30, unit: '회' },
          memo: null,
        }),
      ).toBe('푸시업 · 30회')
    })

    it('supports workout duration_seconds and side template fields (format, presets, optional existing hydration)', () => {
      const stretchType: ActivityTypeItem = {
        id: 205,
        tracker_id: 1,
        category: 'workout',
        code: 'ankle_stretch',
        name: '발목 스트레칭',
        source_type: 'custom',
        supports_timer: false,
        is_active: true,
        display_order: 2,
        color: 'teal',
        copy_previous_entry: true,
        template_fields: {
          sets: false,
          reps: false,
          duration_seconds: true,
          side: true,
          memo: true,
        },
        field_schema: [],
      }

      expect(getSupportedPresetFields(stretchType).map((f) => f.key)).toEqual([
        'duration_seconds',
        'memo',
      ])

      expect(
        formatEntrySummary(
          {
            activity_type_id: 205,
            activity_type_code: 'ankle_stretch',
            details: { duration_seconds: 30, side: '좌' },
            memo: null,
          },
          [stretchType],
        ),
      ).toBe('30초 · 좌측')
      expect(
        formatEntrySummary(
          {
            activity_type_id: 205,
            activity_type_code: 'ankle_stretch',
            details: { duration_seconds: 60, side: '우' },
            memo: null,
          },
          [stretchType],
        ),
      ).toBe('1분 · 우측')
      expect(
        formatEntrySummary(
          {
            activity_type_id: 205,
            activity_type_code: 'ankle_stretch',
            details: { duration_seconds: 90, side: '우' },
            memo: null,
          },
          [stretchType],
        ),
      ).toBe('1분 30초 · 우측')

      // Existing benchmark PR entry on the same Activity Type stays empty for side & duration_seconds
      const existingDraft = hydrateEntryDraft({
        activityType: stretchType,
        entry: {
          started_at: '2026-12-25T08:00:00.000Z',
          ended_at: '2026-12-25T08:00:00.000Z',
          memo: null,
          details: { is_benchmark: true, metric_value: 60, unit: '초' },
        },
      })
      expect(existingDraft.details.side).toBe('')
      expect(existingDraft.details.duration_seconds).toBe('')
    })

    it('hydrates, serializes, presets, and copies previous entry for benchmark', () => {
      const benchmark: ActivityTypeItem = {
        ...makeBuiltIn('benchmark', '기록 측정'),
        id: 4,
        supports_timer: false,
        copy_previous_entry: true,
      }
      expect(requiresQuickEntryModal('benchmark')).toBe(true)
      expect(getSupportedPresetFields(benchmark).map((f) => f.key)).toEqual([
        'exercise_name',
        'metric_value',
        'memo',
      ])

      const defaultDraft = hydrateEntryDraft({ activityType: benchmark })
      expect(defaultDraft.details).toEqual({
        exercise_name: '',
        metric_value: '',
        unit: '회',
      })

      const copiedDraft = hydrateEntryDraft({
        activityType: benchmark,
        prefill: {
          breastfeeding_last_side: null,
          formula_last_amount_ml: null,
          latest_by_activity: {
            '4': {
              memo: '최대 반복',
              details: { exercise_name: '푸시업', metric_value: 30, unit: '회' },
            },
          },
        },
      })
      expect(copiedDraft.details).toEqual({
        exercise_name: '푸시업',
        metric_value: '30',
        unit: '회',
      })
      expect(copiedDraft.memo).toBe('최대 반복')

      expect(serializeEntryDraftDetails(benchmark, copiedDraft)).toEqual({
        exercise_name: '푸시업',
        metric_value: 30,
        unit: '회',
      })
    })

    it('merges built-in core fields with extra custom field_schema and formats combined summary', () => {
      const sleepWithExtra: ActivityTypeItem = {
        ...makeBuiltIn('sleep', '수면'),
        field_schema: [
          {
            key: 'sleep_place',
            label: '수면 장소',
            type: 'select',
            required: false,
            options: ['아기침대', '안아서'],
            display_mode: 'chip',
          },
          {
            key: 'sleep_type',
            label: '충돌 무시',
            type: 'text',
            required: false,
          },
        ],
      }

      const coreFields = getBuiltInCoreFields('sleep')
      expect(coreFields.map((f) => f.key)).toEqual(['sleep_type'])
      expect(getBuiltInCoreFields('custom_walk')).toEqual([])

      const catalog = resolveActivityCatalog(sleepWithExtra)
      expect(catalog.fields.map((f) => f.key)).toEqual(['sleep_type', 'sleep_place'])
      expect(catalog.fields[0].isExtraCustomField).toBeUndefined()
      expect(catalog.fields[1].isExtraCustomField).toBe(true)

      const draft = hydrateEntryDraft({
        activityType: sleepWithExtra,
        entry: {
          started_at: '2026-12-17T10:00:00Z',
          ended_at: '2026-12-17T11:00:00Z',
          memo: null,
          details: { sleep_type: '낮잠', sleep_place: '아기침대' },
        },
      })
      expect(draft.details.sleep_type).toBe('낮잠')
      expect(draft.details.sleep_place).toBe('아기침대')

      const serialized = serializeEntryDraftPayload(sleepWithExtra, draft)
      expect(serialized.details).toEqual({ sleep_type: '낮잠', sleep_place: '아기침대' })

      expect(
        formatEntrySummary(
          {
            activity_type_id: sleepWithExtra.id,
            activity_type_code: 'sleep',
            details: { sleep_type: '낮잠', sleep_place: '아기침대' },
            memo: null,
          },
          [sleepWithExtra],
        ),
      ).toBe('낮잠 · 아기침대')

      const memoWithExtra: ActivityTypeItem = {
        ...makeBuiltIn('memo', '메모'),
        id: 9,
        field_schema: [
          { key: 'mood', label: '기분', type: 'text', required: false },
        ],
      }
      expect(
        formatEntrySummary(
          {
            activity_type_id: 9,
            activity_type_code: 'memo',
            details: { mood: '좋음' },
            memo: '낮에 잘 놀음',
          },
          [memoWithExtra],
        ),
      ).toBe('낮에 잘 놀음 · 좋음')
    })
  })

  describe('diet built-in catalog (meal, snack, alcohol)', () => {
    it('hydrates and serializes meal, snack, and alcohol drafts', () => {
      const mealType = { ...makeBuiltIn('meal', '식사'), category: 'diet', supports_timer: false }
      const snackType = { ...makeBuiltIn('snack', '간식'), category: 'diet', supports_timer: false }
      const alcoholType = { ...makeBuiltIn('alcohol', '음주'), category: 'diet', supports_timer: false }

      const mealDraft = hydrateEntryDraft({
        activityType: mealType,
        now: new Date('2026-12-20T12:15:00'),
      })
      expect(mealDraft.details.meal_type).toBe('점심')
      const mealPayload = serializeEntryDraftDetails(mealType, {
        ...mealDraft,
        details: { meal_type: '점심', menu: '현미밥', calories_kcal: '550' },
      })
      expect(mealPayload).toEqual({ meal_type: '점심', menu: '현미밥', calories_kcal: 550 })

      const snackPayload = serializeEntryDraftDetails(snackType, {
        details: { menu: '아메리카노', calories_kcal: '10' },
      })
      expect(snackPayload).toEqual({ menu: '아메리카노', calories_kcal: 10 })

      const alcoholPayload = serializeEntryDraftDetails(alcoholType, {
        details: { drink_type: ['맥주'], amount: '2잔', calories_kcal: '300' },
      })
      expect(alcoholPayload).toEqual({ drink_type: ['맥주'], amount: '2잔', calories_kcal: 300 })

      const emptyAlcoholPayload = serializeEntryDraftDetails(alcoholType, {
        details: { drink_type: [], amount: '1잔' },
      })
      expect(emptyAlcoholPayload).toEqual({ amount: '1잔' })
    })

    it('exposes diet preset fields with append for menu and replace for others', () => {
      const mealCatalog = resolveActivityCatalog(makeBuiltIn('meal'))
      expect(mealCatalog.fields.find((f) => f.key === 'menu')?.presetMode).toBe('append')
      expect(mealCatalog.fields.find((f) => f.key === 'calories_kcal')?.presetMode).toBe('replace')

      const snackCatalog = resolveActivityCatalog(makeBuiltIn('snack'))
      expect(snackCatalog.fields.find((f) => f.key === 'menu')?.presetMode).toBe('append')
      expect(snackCatalog.fields.find((f) => f.key === 'calories_kcal')?.presetMode).toBe('replace')

      const alcoholCatalog = resolveActivityCatalog(makeBuiltIn('alcohol'))
      expect(alcoholCatalog.fields.find((f) => f.key === 'amount')?.presetMode).toBe('replace')
      expect(alcoholCatalog.fields.find((f) => f.key === 'calories_kcal')?.presetMode).toBe('replace')
      expect(getEntrySubtypeDetailKey('meal')).toBe('meal_type')
      expect(getEntrySubtypeDetailKey('alcohol')).toBeNull()
      expect(getSubtypeColorOptions('alcohol')).toEqual([])
    })

    it('formats readable timeline summaries for meal, snack, and alcohol', () => {
      expect(
        formatEntrySummary({
          activity_type_id: 1,
          activity_type_code: 'meal',
          details: { meal_type: '점심', menu: '김치찌개', calories_kcal: 620 },
          memo: null,
        }),
      ).toBe('점심 · 김치찌개 · 620kcal')

      expect(
        formatEntrySummary({
          activity_type_id: 2,
          activity_type_code: 'snack',
          details: { menu: '요거트' },
          memo: null,
        }),
      ).toBe('요거트')

      expect(
        formatEntrySummary({
          activity_type_id: 4,
          activity_type_code: 'alcohol',
          details: { drink_type: '와인', amount: '2잔', calories_kcal: 250 },
          memo: null,
        }),
      ).toBe('와인 · 2잔 · 250kcal')

      expect(
        formatEntrySummary({
          activity_type_id: 4,
          activity_type_code: 'alcohol',
          details: { drink_type: ['소주', '맥주'], amount: '소주 1병, 맥주 2잔', calories_kcal: 480 },
          memo: null,
        }),
      ).toBe('소주, 맥주 · 소주 1병, 맥주 2잔 · 480kcal')
    })

    it('supports multi_select core_field_options override, legacy normalization, deleted options, and copy_previous_entry', () => {
      const alcoholWithOverride = {
        ...makeBuiltIn('alcohol', '음주'),
        id: 4,
        category: 'diet',
        supports_timer: false,
        copy_previous_entry: true,
        core_field_options: { drink_type: ['하이볼', '소주'] },
      }
      const catalog = resolveActivityCatalog(alcoholWithOverride)
      expect(catalog.fields[0].type).toBe('multi_select')
      expect(catalog.fields[0].options).toEqual(['하이볼', '소주'])

      // Empty override [] is preserved
      const emptyOverrideCatalog = resolveActivityCatalog({
        ...alcoholWithOverride,
        core_field_options: { drink_type: [] },
      })
      expect(emptyOverrideCatalog.fields[0].options).toEqual([])

      // Legacy single-string entry hydrates as ['와인'] even if '와인' was deleted from options
      const legacyDraft = hydrateEntryDraft({
        activityType: alcoholWithOverride,
        entry: {
          started_at: '2026-12-20T19:00:00Z',
          ended_at: '2026-12-20T19:00:00Z',
          memo: null,
          details: { drink_type: '와인', amount: '2잔' },
        },
      })
      expect(legacyDraft.details.drink_type).toEqual(['와인'])

      // copy_previous_entry copies multi_select drink_type
      const copiedDraft = hydrateEntryDraft({
        activityType: alcoholWithOverride,
        prefill: {
          breastfeeding_last_side: null,
          formula_last_amount_ml: null,
          latest_by_activity: {
            '4': {
              memo: '회식',
              details: { drink_type: ['하이볼', '소주'], amount: '3잔' },
            },
          },
        },
      })
      expect(copiedDraft.details.drink_type).toEqual(['하이볼', '소주'])
      expect(copiedDraft.details.amount).toBe('3잔')
    })
  })

  describe('buildDirectEntryPayload', () => {
    it('does not copy skipCopyPrevious fields (workout side) when copy_previous_entry is true', () => {
      const sideWorkout = {
        id: 77,
        category: 'workout',
        code: 'ankle_stretch',
        name: '발목 스트레칭',
        source_type: 'custom' as const,
        supports_timer: true,
        copy_previous_entry: true,
        template_fields: {
          sets: false,
          reps: false,
          duration_seconds: true,
          side: true,
          memo: true,
        },
        field_schema: null,
      }
      const payload = buildDirectEntryPayload(
        sideWorkout,
        {
          breastfeeding_last_side: null,
          formula_last_amount_ml: null,
          latest_by_activity: {
            '77': {
              memo: '발목 주의',
              details: { side: '우', duration_seconds: 30 },
            },
          },
        },
        new Date('2026-12-20T10:00:00Z'),
        undefined,
        true,
      )
      expect(payload.details).toEqual({ duration_seconds: 30 })
      expect(payload.details.side).toBeUndefined()
      expect(payload.memo).toBe('발목 주의')
    })
  })
})
