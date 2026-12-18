import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const indexCss = readFileSync(resolve(import.meta.dirname, 'index.css'), 'utf8')

describe('Global stylesheet mobile layout & touch target contract', () => {
  it('defines scroll-padding-top and scroll-padding-bottom for fixed mobile bars', () => {
    expect(indexCss).toMatch(/scroll-padding-top:\s*calc\(/)
    expect(indexCss).toMatch(/scroll-padding-bottom:\s*calc\(/)
  })

  it('sets Korean-safe word-break and overflow-wrap on body', () => {
    const bodyMatch = indexCss.match(/body\s*\{[^}]*\}/)
    expect(bodyMatch).not.toBeNull()
    const bodyBlock = bodyMatch![0]
    expect(bodyBlock).toContain('word-break: keep-all;')
    expect(bodyBlock).toContain('overflow-wrap: break-word;')
  })

  it('declares 24px and pointer:coarse 44px touch targets with :where(), excluding raw checkbox/radio and delegating to wrapping label', () => {
    expect(indexCss).toMatch(
      /:where\([^)]*input:not\(\[type="hidden"\],\s*\[type="checkbox"\],\s*\[type="radio"\]\)[^)]*label:has\(input\[type="checkbox"\],\s*input\[type="radio"\]\)[^)]*\)\s*\{\s*min-height:\s*24px;\s*min-width:\s*24px;\s*\}/,
    )
    expect(indexCss).toMatch(
      /@media\s*\(pointer:\s*coarse\)\s*\{\s*:where\([^)]*input:not\(\[type="hidden"\],\s*\[type="checkbox"\],\s*\[type="radio"\]\)[^)]*label:has\(input\[type="checkbox"\],\s*input\[type="radio"\]\)[^)]*\)\s*\{\s*min-height:\s*44px;\s*min-width:\s*44px;\s*\}/,
    )
  })

  it('shares horizontal scroll fade mask rules across .ft-quick-scroller and .ft-subtab-scroller and hides subtab scrollbars', () => {
    expect(indexCss).toContain('.ft-quick-scroller,')
    expect(indexCss).toContain('.ft-subtab-scroller')
    expect(indexCss).toMatch(/\.ft-subtab-scroller\s*\{[^}]*scrollbar-width:\s*none;/)
    expect(indexCss).toMatch(/\.ft-subtab-scroller::-webkit-scrollbar\s*\{\s*display:\s*none;\s*\}/)
  })
})
