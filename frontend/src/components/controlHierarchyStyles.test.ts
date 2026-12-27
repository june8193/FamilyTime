import { describe, expect, it } from 'vitest'
import {
  DANGER_ALERT_CLASS,
  DANGER_COMPACT_BTN_CLASS,
  EDITABLE_CHIP_DELETE_BTN_CLASS,
  EDITABLE_CHIP_WRAPPER_CLASS,
  ENTRY_TIME_NOW_BTN_CLASS,
  ENTRY_TIME_STEPPER_BTN_CLASS,
  ENTRY_TIME_STEPPER_GROUP_CLASS,
  getChoiceChipClass,
  getChoiceChipLabelClass,
  getFilterChipControlClass,
  getSegmentedThumbClass,
  GHOST_ACCENT_BTN_CLASS,
  GHOST_BTN_CLASS,
  GHOST_DANGER_BTN_CLASS,
  GHOST_ICON_BTN_CLASS,
  MUTED_BADGE_TONE_CLASS,
  PRIMARY_COMPACT_BTN_CLASS,
  PRIMARY_CTA_BTN_CLASS,
  ROUTINE_INLINE_ACTION_BTN_CLASS,
  SEGMENTED_TRACK_CLASS,
  STATUS_BADGE_BASE_CLASS,
  STATUS_BADGE_TONE_CLASSES,
  SUMMARY_KPI_TILE_CLASS,
  TONAL_BTN_CLASS,
  WARN_ALERT_CLASS,
} from './layoutStyles'
import * as subtabStyles from './subtabStyles'
import {
  getSubtabUnderlineClass,
  SETTINGS_SECTION_CARD_CLASS,
  SUBTAB_LIST_CLASS,
  SUBTAB_LIST_WRAPPER_CLASS,
} from './subtabStyles'

function tokens(className: string): string[] {
  return className.trim().split(/\s+/)
}

describe('5-tier control hierarchy shared styles', () => {
  it('defines borderless solid Primary CTA (44px, rounded-xl)', () => {
    const classes = tokens(PRIMARY_CTA_BTN_CLASS)
    expect(classes).toContain('h-11')
    expect(classes).toContain('rounded-xl')
    expect(classes).toContain('bg-[var(--ft-accent)]')
    expect(classes).toContain('text-[var(--ft-accent-fg)]')
    expect(classes).not.toContain('border')
    expect(classes).not.toContain('shadow-xs')
  })

  it('defines compact borderless solid Primary and Danger buttons (36px, rounded-xl, focus ring)', () => {
    const primary = tokens(PRIMARY_COMPACT_BTN_CLASS)
    expect(primary).toContain('h-9')
    expect(primary).toContain('rounded-xl')
    expect(primary).toContain('bg-[var(--ft-accent)]')
    expect(primary).toContain('focus-visible:outline-2')
    expect(primary).toContain('disabled:cursor-not-allowed')
    expect(primary).not.toContain('border')

    const danger = tokens(DANGER_COMPACT_BTN_CLASS)
    expect(danger).toContain('h-9')
    expect(danger).toContain('rounded-xl')
    expect(danger).toContain('bg-[var(--ft-danger-bg)]')
    expect(danger).toContain('text-[var(--ft-danger-text)]')
    expect(danger).toContain('focus-visible:outline-2')
    expect(danger).toContain('disabled:cursor-not-allowed')
    expect(danger).not.toContain('border')
  })

  it('defines borderless soft-fill Tonal button (36px, rounded-xl)', () => {
    const classes = tokens(TONAL_BTN_CLASS)
    expect(classes).toContain('h-9')
    expect(classes).toContain('rounded-xl')
    expect(classes).toContain('bg-[var(--ft-bg-subtle)]')
    expect(classes).not.toContain('border')
    expect(classes).not.toContain('shadow-xs')
  })

  it('defines Ghost/Text button variants and routine inline action with .ft-touch-target and no resting border/fill', () => {
    for (const value of [
      GHOST_BTN_CLASS,
      GHOST_ACCENT_BTN_CLASS,
      GHOST_DANGER_BTN_CLASS,
      GHOST_ICON_BTN_CLASS,
      ROUTINE_INLINE_ACTION_BTN_CLASS,
    ]) {
      const classes = tokens(value)
      expect(classes).toContain('ft-touch-target')
      expect(classes).toContain('rounded-lg')
      expect(classes).not.toContain('border')
      expect(classes).not.toContain('bg-[var(--ft-bg-surface)]')
    }
    expect(tokens(GHOST_BTN_CLASS)).toContain('h-8')
    expect(tokens(GHOST_ACCENT_BTN_CLASS)).toContain('text-[var(--ft-accent-text)]')
    expect(tokens(GHOST_ACCENT_BTN_CLASS)).not.toContain('text-[var(--ft-text-secondary)]')
    expect(tokens(GHOST_DANGER_BTN_CLASS)).toContain('text-[var(--ft-danger-text)]')
    expect(tokens(GHOST_DANGER_BTN_CLASS)).not.toContain('text-[var(--ft-text-secondary)]')
    expect(tokens(GHOST_ICON_BTN_CLASS)).toContain('w-8')
    expect(tokens(GHOST_ICON_BTN_CLASS)).not.toContain('px-2')
  })

  it('defines compact borderless Choice Chip (30px, rounded-lg, .ft-touch-target)', () => {
    const selected = tokens(getChoiceChipClass(true))
    const idle = tokens(getChoiceChipClass(false))

    for (const classes of [selected, idle]) {
      expect(classes).toContain('ft-touch-target')
      expect(classes).toContain('h-[30px]')
      expect(classes).toContain('rounded-lg')
      expect(classes).not.toContain('border')
      expect(classes).not.toContain('rounded-full')
    }
    expect(selected).toContain('bg-[var(--ft-accent-soft)]')
    expect(selected).toContain('text-[var(--ft-accent-text)]')
    expect(idle).toContain('bg-[var(--ft-bg-subtle)]')
    expect(idle).toContain('text-[var(--ft-text-secondary)]')

    const surfaceIdle = tokens(getChoiceChipClass(false, 'accent', 'surface'))
    expect(surfaceIdle).toContain('bg-[var(--ft-bg-surface)]')
    expect(surfaceIdle).not.toContain('bg-[var(--ft-bg-subtle)]')
    expect(tokens(getChoiceChipLabelClass(false, 'accent', 'surface'))).toContain(
      'bg-[var(--ft-bg-surface)]',
    )

    const filterCtrl = tokens(getFilterChipControlClass(true))
    expect(filterCtrl).toContain('h-[30px]')
    expect(filterCtrl).toContain('rounded-lg')
    expect(filterCtrl).toContain('focus-visible:outline-2')
    expect(filterCtrl).toContain('disabled:cursor-not-allowed')
    expect(filterCtrl).not.toContain('ft-touch-target')
    expect(filterCtrl).not.toContain('border')

    const tealSelected = tokens(getChoiceChipLabelClass(true, 'teal'))
    expect(tealSelected).toContain('ft-touch-target')
    expect(tealSelected).toContain('h-[30px]')
    expect(tealSelected).toContain('rounded-lg')
    expect(tealSelected).toContain('bg-[var(--ft-timer-bg)]')
    expect(tealSelected).toContain('text-[var(--ft-timer-text)]')
    expect(tealSelected).not.toContain('focus-visible:outline-2')
    expect(tealSelected).not.toContain('disabled:opacity-50')
    expect(tealSelected).toContain('has-[:focus-visible]:outline-2')
    expect(tealSelected).toContain('has-[:disabled]:opacity-50')

    expect(tokens(EDITABLE_CHIP_WRAPPER_CLASS)).toContain('h-[30px]')
    expect(tokens(EDITABLE_CHIP_WRAPPER_CLASS)).toContain('rounded-lg')
    expect(tokens(EDITABLE_CHIP_WRAPPER_CLASS)).not.toContain('border')
    expect(tokens(EDITABLE_CHIP_DELETE_BTN_CLASS)).toContain('ft-touch-target')
    expect(tokens(SUMMARY_KPI_TILE_CLASS)).toContain('bg-[var(--ft-bg-subtle)]')
    expect(tokens(SUMMARY_KPI_TILE_CLASS)).not.toContain('border')
  })

  it('defines Segmented Control track and active-only shadow thumb', () => {
    const track = tokens(SEGMENTED_TRACK_CLASS)
    expect(track).toContain('rounded-xl')
    expect(track).toContain('bg-[var(--ft-bg-subtle)]')
    expect(track).toContain('p-1')

    const activeThumb = tokens(getSegmentedThumbClass(true))
    const idleThumb = tokens(getSegmentedThumbClass(false))
    expect(activeThumb).toContain('bg-[var(--ft-bg-surface)]')
    expect(activeThumb).toContain('rounded-lg')
    expect(activeThumb).toContain('shadow-xs')
    expect(activeThumb).not.toContain('flex-1')
    expect(idleThumb).not.toContain('shadow-xs')
    expect(idleThumb).not.toContain('bg-[var(--ft-bg-surface)]')
    expect(idleThumb).not.toContain('flex-1')
  })

  it('defines non-interactive borderless soft-fill Status Badges (20px, rounded-md)', () => {
    const base = tokens(STATUS_BADGE_BASE_CLASS)
    expect(base).toContain('h-5')
    expect(base).toContain('rounded-md')
    expect(base).toContain('ft-text-xs')
    expect(base).not.toContain('border')
    expect(base).not.toContain('rounded-full')
    expect(base).not.toContain('shadow-xs')

    for (const tone of ['neutral', 'accent', 'timer', 'warn', 'danger'] as const) {
      const toneClasses = tokens(STATUS_BADGE_TONE_CLASSES[tone])
      expect(toneClasses).not.toContain('border')
    }
    expect(tokens(STATUS_BADGE_TONE_CLASSES.timer)).toContain('bg-[var(--ft-timer-bg)]')
    expect(tokens(STATUS_BADGE_TONE_CLASSES.timer)).toContain('text-[var(--ft-timer-text)]')
    expect(tokens(MUTED_BADGE_TONE_CLASS)).toContain('bg-[var(--ft-bg-muted)]')
    expect(tokens(MUTED_BADGE_TONE_CLASS)).not.toContain('border')

    for (const alert of [DANGER_ALERT_CLASS, WARN_ALERT_CLASS]) {
      const alertClasses = tokens(alert)
      expect(alertClasses).toContain('rounded-xl')
      expect(alertClasses).not.toContain('border')
    }
    expect(tokens(DANGER_ALERT_CLASS)).toContain('bg-[var(--ft-danger-bg)]')
    expect(tokens(WARN_ALERT_CLASS)).toContain('bg-[var(--ft-warn-bg)]')
  })

  it('defines time now action as accent ghost text link and stepper as borderless divide-x group', () => {
    const nowClasses = tokens(ENTRY_TIME_NOW_BTN_CLASS)
    expect(nowClasses).toContain('ft-touch-target')
    expect(nowClasses).toContain('text-[var(--ft-accent-text)]')
    expect(nowClasses).not.toContain('border')
    expect(nowClasses).not.toContain('bg-[var(--ft-bg-subtle)]')

    const groupClasses = tokens(ENTRY_TIME_STEPPER_GROUP_CLASS)
    expect(groupClasses).toContain('grid')
    expect(groupClasses).toContain('grid-cols-3')
    expect(groupClasses).toContain('sm:grid-cols-6')
    expect(groupClasses).toContain('sm:divide-x')
    expect(groupClasses).not.toContain('divide-x')
    expect(groupClasses).toContain('max-sm:[&>*:not(:nth-child(3n))]:border-r')
    expect(groupClasses).toContain('max-sm:[&>*:nth-child(n+4)]:border-t')
    expect(groupClasses).toContain('bg-[var(--ft-bg-subtle)]')
    expect(groupClasses).not.toContain('border')
    expect(groupClasses).not.toContain('overflow-hidden')

    const btnClasses = tokens(ENTRY_TIME_STEPPER_BTN_CLASS)
    expect(btnClasses).toContain('ft-touch-target')
    expect(btnClasses).toContain('max-sm:min-h-11')
    expect(btnClasses).toContain('min-w-0')
    expect(btnClasses).toContain('whitespace-nowrap')
    expect(btnClasses).toContain('tabular-nums')
    expect(btnClasses).not.toContain('border')
    expect(btnClasses).not.toContain('bg-[var(--ft-bg-subtle)]')
  })
})

describe('Underline subtab styles', () => {
  it('replaces 5-cue pill styling with borderless underline tabs and unclipped 44x44 hit box', () => {
    const selected = tokens(getSubtabUnderlineClass(true))
    const idle = tokens(getSubtabUnderlineClass(false))

    for (const classes of [selected, idle]) {
      expect(classes).toContain('min-h-11')
      expect(classes).toContain('min-w-11')
      expect(classes).toContain('items-center')
      expect(classes).toContain('justify-center')
      expect(classes).toContain('flex-none')
      expect(classes).toContain('shrink-0')
      expect(classes).toContain('whitespace-nowrap')
      expect(classes).not.toContain('ft-touch-target')
      expect(classes).not.toContain('rounded-full')
      expect(classes).not.toContain('border')
      expect(classes).not.toContain('shadow-xs')
      expect(classes).not.toContain('bg-[var(--ft-bg-surface)]')
      expect(classes).not.toContain('bg-[var(--ft-bg-subtle)]')
    }

    expect(selected).toContain('text-[var(--ft-accent-text)]')
    expect(selected).toContain('after:border-b-2')
    expect(selected).toContain('after:border-[var(--ft-accent)]')
    expect(idle).not.toContain('after:border-b-2')

    expect(subtabStyles).not.toHaveProperty('getSubtabPillClass')

    expect(tokens(SUBTAB_LIST_WRAPPER_CLASS)).toContain('border-b')
    expect(tokens(SUBTAB_LIST_WRAPPER_CLASS)).not.toContain('py-2.5')
    expect(tokens(SUBTAB_LIST_CLASS)).not.toContain('py-0.5')

    const sectionCard = tokens(SETTINGS_SECTION_CARD_CLASS)
    expect(sectionCard).toContain('lg:border')
    expect(sectionCard).not.toContain('lg:bg-[var(--ft-bg-subtle)]')
  })
})
