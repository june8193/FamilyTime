import { describe, expect, it } from 'vitest'
import {
  type ActivityTypeColorSource,
  ACTIVITY_COLOR_KEYS,
  ACTIVITY_COLOR_LABELS,
  getFallbackColorForCode,
  isActivityColorKey,
  resolveActivityTypeColor,
  resolveEntryColor,
  resolveRoutineBlockColor,
} from './activityColor'

describe('activityColor', () => {
  it('defines the 15 Warm Paper preset color keys', () => {
    expect(ACTIVITY_COLOR_KEYS).toEqual([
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
    ])
    expect(ACTIVITY_COLOR_LABELS.yellow).toBe('노랑')
    expect(ACTIVITY_COLOR_LABELS.brown).toBe('브라운')
    expect(ACTIVITY_COLOR_LABELS.pink).toBe('핑크')
    expect(isActivityColorKey('indigo')).toBe(true)
    expect(isActivityColorKey('olive')).toBe(true)
    expect(isActivityColorKey('yellow')).toBe(true)
    expect(isActivityColorKey('brown')).toBe(true)
    expect(isActivityColorKey('pink')).toBe(true)
    expect(isActivityColorKey('#ff0000')).toBe(false)
    expect(isActivityColorKey(null)).toBe(false)
  })

  it('maps the 9 built-in babycare activity types to their designated colors', () => {
    expect(resolveActivityTypeColor({ code: 'sleep' })).toBe('indigo')
    expect(resolveActivityTypeColor({ code: 'breastfeeding' })).toBe('orange')
    expect(resolveActivityTypeColor({ code: 'formula' })).toBe('amber')
    expect(resolveActivityTypeColor({ code: 'baby_food' })).toBe('emerald')
    expect(resolveActivityTypeColor({ code: 'diaper' })).toBe('teal')
    expect(resolveActivityTypeColor({ code: 'medication' })).toBe('rose')
    expect(resolveActivityTypeColor({ code: 'hospital' })).toBe('red')
    expect(resolveActivityTypeColor({ code: 'bath' })).toBe('cyan')
    expect(resolveActivityTypeColor({ code: 'memo' })).toBe('slate')
  })

  it('prefers explicit valid color over built-in or hash fallback', () => {
    expect(resolveActivityTypeColor({ code: 'custom_walk', color: 'violet' })).toBe('violet')
    expect(resolveActivityTypeColor({ code: 'sleep', color: 'rose' })).toBe('rose')
  })

  it('falls back deterministically by code when color is null, undefined, or invalid', () => {
    const first = resolveActivityTypeColor({ code: 'custom_tummy_time', color: null })
    const second = resolveActivityTypeColor({ code: 'custom_tummy_time' })
    const invalid = resolveActivityTypeColor({ code: 'custom_tummy_time', color: 'not-a-color' })

    expect(ACTIVITY_COLOR_KEYS).toContain(first)
    expect(first).toBe(second)
    expect(first).toBe(invalid)
    expect(first).toBe(getFallbackColorForCode('custom_tummy_time'))
  })

  it('distinguishes night sleep (indigo) and nap sleep (sky) for sleep entries', () => {
    expect(
      resolveEntryColor({ activity_type_code: 'sleep', details: { sleep_type: '밤잠' } }),
    ).toBe('indigo')
    expect(
      resolveEntryColor({ activity_type_code: 'sleep', details: { sleep_type: '낮잠' } }),
    ).toBe('sky')
    expect(resolveEntryColor({ activity_type_code: 'sleep', details: {} })).toBe('indigo')
  })

  it('resolves custom entry colors from matching activityType or deterministic fallback', () => {
    expect(
      resolveEntryColor(
        { activity_type_code: 'custom_play', details: {} },
        { code: 'custom_play', color: 'olive' },
      ),
    ).toBe('olive')

    expect(resolveEntryColor({ activity_type_code: 'custom_play', details: {} })).toBe(
      getFallbackColorForCode('custom_play'),
    )
  })

  it('prioritizes subtype_colors for sleep, diaper, and breastfeeding with proper fallbacks', () => {
    const sleepType = {
      code: 'sleep',
      color: 'violet',
      subtype_colors: { 밤잠: 'pink', 낮잠: 'yellow' },
    }
    expect(
      resolveEntryColor({ activity_type_code: 'sleep', details: { sleep_type: '밤잠' } }, sleepType),
    ).toBe('pink')
    expect(
      resolveEntryColor({ activity_type_code: 'sleep', details: { sleep_type: '낮잠' } }, sleepType),
    ).toBe('yellow')
    // When subtype_colors is unset: 낮잠 keeps sky default, 밤잠 falls back to representative color override
    expect(
      resolveEntryColor(
        { activity_type_code: 'sleep', details: { sleep_type: '낮잠' } },
        { code: 'sleep', color: 'violet', subtype_colors: {} },
      ),
    ).toBe('sky')
    expect(
      resolveEntryColor(
        { activity_type_code: 'sleep', details: { sleep_type: '밤잠' } },
        { code: 'sleep', color: 'violet', subtype_colors: {} },
      ),
    ).toBe('violet')

    const diaperType = {
      code: 'diaper',
      color: 'emerald',
      subtype_colors: { 소변: 'yellow', 대변: 'brown', 혼합: 'olive' },
    }
    expect(
      resolveEntryColor({ activity_type_code: 'diaper', details: { diaper_type: '소변' } }, diaperType),
    ).toBe('yellow')
    expect(
      resolveEntryColor({ activity_type_code: 'diaper', details: { diaper_type: '대변' } }, diaperType),
    ).toBe('brown')
    expect(
      resolveEntryColor({ activity_type_code: 'diaper', details: { diaper_type: '혼합' } }, diaperType),
    ).toBe('olive')
    expect(
      resolveEntryColor(
        { activity_type_code: 'diaper', details: { diaper_type: '소변' } },
        { code: 'diaper', color: 'emerald', subtype_colors: { 대변: 'brown' } },
      ),
    ).toBe('emerald')

    const breastfeedingType = {
      code: 'breastfeeding',
      color: 'rose',
      subtype_colors: { 좌: 'sky', 우: 'indigo' },
    }
    expect(
      resolveEntryColor(
        { activity_type_code: 'breastfeeding', details: { side: '좌' } },
        breastfeedingType,
      ),
    ).toBe('sky')

    const bathType = {
      code: 'bath',
      color: 'cyan',
      subtype_colors: { 물목욕: 'sky', 거품목욕: 'violet' },
    }
    expect(
      resolveEntryColor({ activity_type_code: 'bath', details: { bath_type: '물목욕' } }, bathType),
    ).toBe('sky')
    expect(
      resolveEntryColor({ activity_type_code: 'bath', details: { bath_type: '거품목욕' } }, bathType),
    ).toBe('violet')
    expect(
      resolveEntryColor({ activity_type_code: 'bath', details: {} }, bathType),
    ).toBe('cyan')
    expect(
      resolveEntryColor(
        { activity_type_code: 'breastfeeding', details: { side: '우' } },
        breastfeedingType,
      ),
    ).toBe('indigo')
    expect(
      resolveEntryColor(
        { activity_type_code: 'breastfeeding', details: {} },
        breastfeedingType,
      ),
    ).toBe('rose')

    // Alcohol ignores subtype_colors and uses representative color only
    expect(
      resolveEntryColor(
        { activity_type_code: 'alcohol', details: { drink_type: ['맥주', '소주'] } },
        { code: 'alcohol', color: 'rose', subtype_colors: { 맥주: 'amber', 소주: 'emerald' } },
      ),
    ).toBe('rose')
    expect(
      resolveEntryColor(
        { activity_type_code: 'alcohol', details: { drink_type: '맥주' } },
        { code: 'alcohol', color: null, subtype_colors: { 맥주: 'amber' } },
      ),
    ).toBe('violet')
  })

  it('ignores invalid subtype_colors values and falls back cleanly', () => {
    expect(
      resolveEntryColor(
        { activity_type_code: 'sleep', details: { sleep_type: '낮잠' } },
        { code: 'sleep', color: 'violet', subtype_colors: { 낮잠: 'not-a-color' } },
      ),
    ).toBe('sky')
    expect(
      resolveEntryColor(
        { activity_type_code: 'diaper', details: { diaper_type: '소변' } },
        { code: 'diaper', color: null, subtype_colors: { 소변: '#123456' } },
      ),
    ).toBe('teal')
  })

  it('resolves RoutineBlockItem colors with subtype priority and default fallbacks', () => {
    expect(resolveRoutineBlockColor({ kind: 'night_sleep' })).toBe('indigo')
    expect(resolveRoutineBlockColor({ kind: 'nap_sleep' })).toBe('sky')
    expect(resolveRoutineBlockColor({ kind: 'formula' })).toBe('amber')
    expect(resolveRoutineBlockColor({ kind: 'breastfeeding' })).toBe('orange')
    expect(resolveRoutineBlockColor({ kind: 'baby_food' })).toBe('emerald')
    expect(resolveRoutineBlockColor({ kind: 'diaper' })).toBe('teal')

    const customTypes: ActivityTypeColorSource[] = [
      { code: 'sleep', color: 'violet', subtype_colors: { 밤잠: 'pink', 낮잠: 'yellow' } },
      { code: 'formula', color: 'cyan', subtype_colors: {} },
      { code: 'breastfeeding', color: 'rose', subtype_colors: { 좌: 'sky', 우: 'indigo' } },
      { code: 'baby_food', color: 'olive', subtype_colors: {} },
      { code: 'diaper', color: 'brown', subtype_colors: { 대변: 'red' } },
    ]

    expect(resolveRoutineBlockColor({ kind: 'night_sleep', subtype: '밤잠' }, customTypes)).toBe('pink')
    expect(resolveRoutineBlockColor({ kind: 'nap_sleep', subtype: '낮잠' }, customTypes)).toBe('yellow')
    expect(resolveRoutineBlockColor({ kind: 'formula', subtype: null }, customTypes)).toBe('cyan')
    expect(resolveRoutineBlockColor({ kind: 'breastfeeding', subtype: '좌' }, customTypes)).toBe('sky')
    expect(resolveRoutineBlockColor({ kind: 'breastfeeding', subtype: null }, customTypes)).toBe('rose')
    expect(resolveRoutineBlockColor({ kind: 'baby_food' }, customTypes)).toBe('olive')
    expect(resolveRoutineBlockColor({ kind: 'diaper', subtype: '대변' }, customTypes)).toBe('red')
    expect(resolveRoutineBlockColor({ kind: 'diaper', subtype: '소변' }, customTypes)).toBe('brown')
  })
})
