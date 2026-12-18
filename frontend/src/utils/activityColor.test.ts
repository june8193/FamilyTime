import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_COLOR_KEYS,
  ACTIVITY_COLOR_LABELS,
  getFallbackColorForCode,
  isActivityColorKey,
  resolveActivityTypeColor,
  resolveEntryColor,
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
})
