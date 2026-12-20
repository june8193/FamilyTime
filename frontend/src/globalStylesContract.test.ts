import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const indexCss = readFileSync(resolve(import.meta.dirname, 'index.css'), 'utf8')

function extractLayerBaseBlocks(css: string): { insideBase: string; outsideBase: string } {
  const insideParts: string[] = []
  const outsideParts: string[] = []
  const layerPattern = /@layer\s+base\s*\{/g
  let cursor = 0
  let match: RegExpExecArray | null

  while ((match = layerPattern.exec(css)) !== null) {
    outsideParts.push(css.slice(cursor, match.index))
    const openBraceIndex = match.index + match[0].length - 1
    let depth = 1
    let i = openBraceIndex + 1
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1
      else if (css[i] === '}') depth -= 1
      i += 1
    }
    insideParts.push(css.slice(openBraceIndex + 1, i - 1))
    cursor = i
    layerPattern.lastIndex = i
  }
  outsideParts.push(css.slice(cursor))

  return {
    insideBase: insideParts.join('\n'),
    outsideBase: outsideParts.join('\n'),
  }
}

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
    const touchTarget24Pattern =
      /:where\([^)]*input:not\(\[type="hidden"\],\s*\[type="checkbox"\],\s*\[type="radio"\]\)[^)]*label:has\(input\[type="checkbox"\],\s*input\[type="radio"\]\)[^)]*\)\s*\{\s*min-height:\s*24px;\s*min-width:\s*24px;\s*\}/
    const touchTarget44Pattern =
      /@media\s*\(pointer:\s*coarse\)\s*\{\s*:where\([^)]*input:not\(\[type="hidden"\],\s*\[type="checkbox"\],\s*\[type="radio"\]\)[^)]*label:has\(input\[type="checkbox"\],\s*input\[type="radio"\]\)[^)]*\)\s*\{\s*min-height:\s*44px;\s*min-width:\s*44px;\s*\}/

    expect(indexCss).toMatch(touchTarget24Pattern)
    expect(indexCss).toMatch(touchTarget44Pattern)

    const { insideBase, outsideBase } = extractLayerBaseBlocks(indexCss)
    expect(insideBase).toMatch(touchTarget24Pattern)
    expect(insideBase).toMatch(touchTarget44Pattern)
    expect(outsideBase).not.toMatch(touchTarget24Pattern)
    expect(outsideBase).not.toMatch(touchTarget44Pattern)
  })

  it('shares horizontal scroll fade mask rules across .ft-quick-scroller and .ft-subtab-scroller and hides subtab scrollbars', () => {
    expect(indexCss).toContain('.ft-quick-scroller,')
    expect(indexCss).toContain('.ft-subtab-scroller')
    expect(indexCss).toMatch(/\.ft-subtab-scroller\s*\{[^}]*scrollbar-width:\s*none;/)
    expect(indexCss).toMatch(/\.ft-subtab-scroller::-webkit-scrollbar\s*\{\s*display:\s*none;\s*\}/)
  })

  it('declares safe-area-inset-top padding on .ft-mobile-top-header', () => {
    expect(indexCss).toMatch(/\.ft-mobile-top-header\s*\{[^}]*padding-top:\s*env\(safe-area-inset-top,\s*0px\);/)
  })
})
