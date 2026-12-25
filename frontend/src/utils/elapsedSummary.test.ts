import { describe, expect, it } from 'vitest'
import type { ActivityTypeItem, EntryItem } from '../types/tracker'
import {
  buildElapsedSummaryCards,
  getDefaultElapsedSummaryKeys,
  getElapsedSummaryOptions,
  matchesElapsedSummaryKey,
  resolveElapsedSummaryKeys,
  shouldShowElapsedSummaryBanner,
  supportsElapsedSummary,
} from './elapsedSummary'

function makeActivityType(
  overrides: Partial<ActivityTypeItem> & Pick<ActivityTypeItem, 'id' | 'category' | 'code' | 'name' | 'display_order'>,
): ActivityTypeItem {
  return {
    tracker_id: null,
    source_type: 'built-in',
    supports_timer: false,
    is_active: true,
    field_schema: null,
    ...overrides,
  }
}

describe('elapsedSummary domain utilities', () => {
  describe('getElapsedSummaryOptions', () => {
    it('prepends category-specific composite option and excludes inactive activity types', () => {
      const babyTypes: ActivityTypeItem[] = [
        makeActivityType({ id: 1, category: 'babycare', code: 'sleep', name: '수면', display_order: 2 }),
        makeActivityType({ id: 2, category: 'babycare', code: 'formula', name: '분유', display_order: 1 }),
        makeActivityType({
          id: 3,
          category: 'babycare',
          code: 'custom_old',
          name: '비활성',
          source_type: 'custom',
          is_active: false,
          display_order: 3,
        }),
      ]
      expect(getElapsedSummaryOptions('babycare', babyTypes)).toEqual([
        { key: '__meal__', label: '마지막 식사' },
        { key: 'formula', label: '마지막 분유' },
        { key: 'sleep', label: '마지막 수면' },
      ])

      const workoutTypes: ActivityTypeItem[] = [
        makeActivityType({ id: 10, category: 'workout', code: 'pushup', name: '푸시업', source_type: 'custom', display_order: 1 }),
        makeActivityType({ id: 11, category: 'workout', code: 'running', name: '러닝', source_type: 'custom', display_order: 2 }),
      ]
      expect(getElapsedSummaryOptions('workout', workoutTypes)).toEqual([
        { key: '__workout__', label: '마지막 운동' },
        { key: 'pushup', label: '마지막 푸시업' },
        { key: 'running', label: '마지막 러닝' },
      ])

      const generalTypes: ActivityTypeItem[] = [
        makeActivityType({ id: 20, category: 'general', code: 'custom_water', name: '물 마시기', source_type: 'custom', display_order: 1 }),
      ]
      expect(getElapsedSummaryOptions('general', generalTypes)).toEqual([
        { key: '__any__', label: '마지막 기록' },
        { key: 'custom_water', label: '마지막 물 마시기' },
      ])

      const dietTypes: ActivityTypeItem[] = [
        makeActivityType({ id: 30, category: 'diet', code: 'meal', name: '식사', display_order: 1 }),
        makeActivityType({ id: 31, category: 'diet', code: 'snack', name: '간식', display_order: 2 }),
        makeActivityType({ id: 33, category: 'diet', code: 'alcohol', name: '음주', display_order: 3 }),
      ]
      expect(getElapsedSummaryOptions('diet', dietTypes)).toEqual([
        { key: '__meal__', label: '마지막 식사' },
        { key: 'meal', label: '마지막 식사' },
        { key: 'snack', label: '마지막 간식' },
        { key: 'alcohol', label: '마지막 음주' },
      ])
    })
  })

  describe('getDefaultElapsedSummaryKeys', () => {
    it('returns fixed defaults for babycare, workout, and diet', () => {
      expect(getDefaultElapsedSummaryKeys('babycare', [])).toEqual(['__meal__', 'sleep', 'diaper'])
      expect(getDefaultElapsedSummaryKeys('workout', [])).toEqual(['__workout__'])
      expect(getDefaultElapsedSummaryKeys('diet', [])).toEqual(['__meal__', 'snack', 'alcohol'])
    })

    it('returns __any__ plus up to 2 active activity types ordered by display_order for general', () => {
      expect(getDefaultElapsedSummaryKeys('general', [])).toEqual(['__any__'])

      const oneActive = [
        makeActivityType({ id: 1, category: 'general', code: 'a', name: 'A', source_type: 'custom', display_order: 1 }),
      ]
      expect(getDefaultElapsedSummaryKeys('general', oneActive)).toEqual(['__any__', 'a'])

      const threeActiveUnsorted = [
        makeActivityType({ id: 3, category: 'general', code: 'third', name: 'Third', source_type: 'custom', display_order: 3 }),
        makeActivityType({ id: 9, category: 'general', code: 'inactive', name: 'Inactive', source_type: 'custom', is_active: false, display_order: 0 }),
        makeActivityType({ id: 2, category: 'general', code: 'second', name: 'Second', source_type: 'custom', display_order: 2 }),
        makeActivityType({ id: 1, category: 'general', code: 'first', name: 'First', source_type: 'custom', display_order: 1 }),
      ]
      expect(getDefaultElapsedSummaryKeys('general', threeActiveUnsorted)).toEqual([
        '__any__',
        'first',
        'second',
      ])
    })
  })

  describe('resolveElapsedSummaryKeys', () => {
    it('resolves null to valid category defaults and filters inactive, unknown, or cross-category keys', () => {
      const workoutTypes = [
        makeActivityType({ id: 1, category: 'workout', code: 'pushup', name: '푸시업', source_type: 'custom', display_order: 1 }),
        makeActivityType({
          id: 2,
          category: 'workout',
          code: 'running',
          name: '러닝',
          source_type: 'custom',
          is_active: false,
          display_order: 2,
        }),
      ]
      expect(resolveElapsedSummaryKeys('workout', null, workoutTypes)).toEqual(['__workout__'])
      expect(
        resolveElapsedSummaryKeys('workout', ['__meal__', '__workout__', 'running', 'unknown', 'pushup'], workoutTypes),
      ).toEqual(['__workout__', 'pushup'])
      expect(resolveElapsedSummaryKeys('workout', [], workoutTypes)).toEqual([])
    })
  })

  describe('matchesElapsedSummaryKey', () => {
    it('matches composite keys according to category semantics', () => {
      expect(matchesElapsedSummaryKey('babycare', '__meal__', 'formula')).toBe(true)
      expect(matchesElapsedSummaryKey('babycare', '__meal__', 'breastfeeding')).toBe(true)
      expect(matchesElapsedSummaryKey('babycare', '__meal__', 'baby_food')).toBe(true)
      expect(matchesElapsedSummaryKey('babycare', '__meal__', 'sleep')).toBe(false)

      expect(matchesElapsedSummaryKey('workout', '__workout__', 'pushup')).toBe(true)
      expect(matchesElapsedSummaryKey('workout', '__workout__', 'custom_stretch')).toBe(true)
      expect(matchesElapsedSummaryKey('workout', '__meal__', 'formula')).toBe(false)

      expect(matchesElapsedSummaryKey('general', '__any__', 'custom_water')).toBe(true)
      expect(matchesElapsedSummaryKey('general', '__meal__', 'formula')).toBe(false)
      expect(matchesElapsedSummaryKey('general', 'custom_water', 'custom_water')).toBe(true)
      expect(matchesElapsedSummaryKey('general', 'custom_water', 'other')).toBe(false)

      expect(matchesElapsedSummaryKey('diet', '__meal__', 'meal')).toBe(true)
      expect(matchesElapsedSummaryKey('diet', '__meal__', 'snack')).toBe(false)
      expect(matchesElapsedSummaryKey('diet', 'snack', 'snack')).toBe(true)
      expect(matchesElapsedSummaryKey('diet', 'alcohol', 'alcohol')).toBe(true)
    })
  })

  describe('shouldShowElapsedSummaryBanner', () => {
    it('hides banner when there are 0 active activity types or when keys is empty array', () => {
      const inactiveOnly = [
        makeActivityType({ id: 1, category: 'general', code: 'x', name: 'X', is_active: false, display_order: 1 }),
      ]
      const activeOne = [
        makeActivityType({ id: 2, category: 'general', code: 'y', name: 'Y', is_active: true, display_order: 1 }),
      ]

      expect(shouldShowElapsedSummaryBanner(null, [])).toBe(false)
      expect(shouldShowElapsedSummaryBanner(['__any__'], inactiveOnly)).toBe(false)
      expect(shouldShowElapsedSummaryBanner([], activeOne)).toBe(false)
      expect(shouldShowElapsedSummaryBanner(null, activeOne)).toBe(true)
      expect(shouldShowElapsedSummaryBanner(['__any__'], activeOne)).toBe(true)
    })
  })

  describe('buildElapsedSummaryCards', () => {
    const nowMs = new Date('2026-12-20T12:00:00Z').getTime()
    const makeEntry = (
      id: number,
      code: string,
      startedAt: string,
      endedAt: string | null,
    ): EntryItem => ({
      id,
      tracker_id: 1,
      activity_type_id: 1,
      activity_type_code: code,
      activity_type_name: code,
      started_at: startedAt,
      ended_at: endedAt,
      memo: null,
      details: {},
      created_by: 1,
      created_by_name: '아빠',
      updated_by: null,
      updated_by_name: null,
      deleted_at: null,
      deleted_by: null,
      deleted_by_name: null,
      created_at: startedAt,
      updated_at: startedAt,
    })

    it('computes running, elapsed, and dash values for workout and general composite keys', () => {
      const workoutTypes = [
        makeActivityType({ id: 1, category: 'workout', code: 'pushup', name: '푸시업', source_type: 'custom', display_order: 1 }),
        makeActivityType({ id: 2, category: 'workout', code: 'running', name: '러닝', source_type: 'custom', display_order: 2 }),
      ]
      const workoutOptions = getElapsedSummaryOptions('workout', workoutTypes)
      const cards = buildElapsedSummaryCards({
        category: 'workout',
        selectedKeys: ['__workout__', 'pushup', 'running'],
        options: workoutOptions,
        entries: [makeEntry(1, 'pushup', '2026-12-20T10:30:00Z', '2026-12-20T11:30:00Z')],
        activeTimers: [makeEntry(2, 'running', '2026-12-20T11:55:00Z', null)],
        nowMs,
      })

      expect(cards).toEqual([
        { key: '__workout__', label: '마지막 운동', value: '진행 중', isRunning: true },
        { key: 'pushup', label: '마지막 푸시업', value: '30분 전', isRunning: false },
        { key: 'running', label: '마지막 러닝', value: '진행 중', isRunning: true },
      ])

      const generalTypes = [
        makeActivityType({ id: 3, category: 'general', code: 'custom_clean', name: '청소', source_type: 'custom', display_order: 1 }),
        makeActivityType({ id: 4, category: 'general', code: 'custom_read', name: '독서', source_type: 'custom', display_order: 2 }),
      ]
      const generalOptions = getElapsedSummaryOptions('general', generalTypes)
      const generalCards = buildElapsedSummaryCards({
        category: 'general',
        selectedKeys: ['__any__', 'custom_clean', 'custom_read'],
        options: generalOptions,
        entries: [makeEntry(3, 'custom_clean', '2026-12-20T11:00:00Z', null)],
        activeTimers: [],
        nowMs,
      })

      expect(generalCards).toEqual([
        { key: '__any__', label: '마지막 기록', value: '1시간 전', isRunning: false },
        { key: 'custom_clean', label: '마지막 청소', value: '1시간 전', isRunning: false },
        { key: 'custom_read', label: '마지막 독서', value: '-', isRunning: false },
      ])
    })
  })

  describe('supportsElapsedSummary', () => {
    it('enables elapsed summary only for babycare and general categories', () => {
      expect(supportsElapsedSummary('babycare')).toBe(true)
      expect(supportsElapsedSummary('general')).toBe(true)
      expect(supportsElapsedSummary('diet')).toBe(false)
      expect(supportsElapsedSummary('workout')).toBe(false)
      expect(supportsElapsedSummary(null)).toBe(false)
      expect(supportsElapsedSummary(undefined)).toBe(false)
    })
  })
})
