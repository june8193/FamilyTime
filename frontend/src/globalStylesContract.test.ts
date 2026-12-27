import { readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const srcRoot = resolve(import.meta.dirname)
const indexCss = readFileSync(resolve(srcRoot, 'index.css'), 'utf8')

const SCOPE_GUARDED_FILES = new Set<string>()

function parseRawColorTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>()
  const pattern = /(--ft-[a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(css)) !== null) {
    tokens.set(match[1], match[2].toUpperCase())
  }
  return tokens
}

function srgbToLinear(channel: number): number {
  const srgb = channel / 255
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b)
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex)
  const l2 = relativeLuminance(bgHex)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function listNonTestSourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...listNonTestSourceFiles(full))
    } else if (/\.(ts|tsx|css)$/.test(entry.name) && !/\.test\./.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function findUnguardedViolations(pattern: RegExp): string[] {
  const violations: string[] = []
  for (const file of listNonTestSourceFiles(srcRoot)) {
    const rel = relative(srcRoot, file).replace(/\\/g, '/')
    if (SCOPE_GUARDED_FILES.has(rel)) continue
    const lines = readFileSync(file, 'utf8').split(/\r?\n/)
    lines.forEach((line, idx) => {
      if (pattern.test(line)) {
        violations.push(`${rel}:${idx + 1}: ${line.trim()}`)
      }
    })
  }
  return violations
}

function findClosingBraceIndex(css: string, openBraceIndex: number): number {
  let depth = 1
  let i = openBraceIndex + 1
  while (i < css.length && depth > 0) {
    if (css[i] === '{') depth += 1
    else if (css[i] === '}') depth -= 1
    i += 1
  }
  return i
}

function extractAtRuleBlock(css: string, headerPattern: RegExp): string | null {
  const match = headerPattern.exec(css)
  if (!match) return null
  const openBraceIndex = match.index + match[0].length - 1
  const endIndex = findClosingBraceIndex(css, openBraceIndex)
  return css.slice(openBraceIndex + 1, endIndex - 1)
}

function extractLayerBaseBlocks(css: string): { insideBase: string; outsideBase: string } {
  const insideParts: string[] = []
  const outsideParts: string[] = []
  const layerPattern = /@layer\s+base\s*\{/g
  let cursor = 0
  let match: RegExpExecArray | null

  while ((match = layerPattern.exec(css)) !== null) {
    outsideParts.push(css.slice(cursor, match.index))
    const openBraceIndex = match.index + match[0].length - 1
    const endIndex = findClosingBraceIndex(css, openBraceIndex)
    insideParts.push(css.slice(openBraceIndex + 1, endIndex - 1))
    cursor = endIndex
    layerPattern.lastIndex = endIndex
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

  it('declares 24px base and narrowed pointer:coarse 44px touch targets excluding .ft-touch-target with :where(), delegating checkbox/radio to wrapping label', () => {
    const touchTarget24Pattern =
      /:where\([^)]*input:not\(\[type="hidden"\],\s*\[type="checkbox"\],\s*\[type="radio"\]\)[^)]*label:has\(input\[type="checkbox"\],\s*input\[type="radio"\]\)[^)]*\)\s*\{\s*min-height:\s*24px;\s*min-width:\s*24px;\s*\}/
    const touchTarget44Pattern =
      /@media\s*\(pointer:\s*coarse\)\s*\{\s*:where\([^)]*button:not\(\.ft-touch-target\)[^)]*a\[href\]:not\(\.ft-touch-target\)[^)]*\[role="tab"\]:not\(\.ft-touch-target\)[^)]*\[role="button"\]:not\(\.ft-touch-target\)[^)]*input:not\(\[type="hidden"\],\s*\[type="checkbox"\],\s*\[type="radio"\]\)[^)]*label:has\(input\[type="checkbox"\],\s*input\[type="radio"\]\):not\(\.ft-touch-target\)[^)]*\)\s*\{\s*min-height:\s*44px;\s*min-width:\s*44px;\s*\}/

    expect(indexCss).toMatch(touchTarget24Pattern)
    expect(indexCss).toMatch(touchTarget44Pattern)

    const { insideBase, outsideBase } = extractLayerBaseBlocks(indexCss)
    expect(insideBase).toMatch(touchTarget24Pattern)
    expect(insideBase).toMatch(touchTarget44Pattern)
    expect(outsideBase).not.toMatch(touchTarget24Pattern)
    expect(outsideBase).not.toMatch(touchTarget44Pattern)
  })

  it('defines .ft-touch-target with a transparent 44x44 ::before hit area under pointer:coarse without colliding with ::after underlines', () => {
    expect(indexCss).toMatch(/\.ft-touch-target\s*\{\s*position:\s*relative;\s*\}/)
    const coarseTouchTargetMatch = indexCss.match(
      /@media\s*\(pointer:\s*coarse\)\s*\{\s*\.ft-touch-target::before\s*\{([^}]*)\}\s*\}/,
    )
    expect(coarseTouchTargetMatch).not.toBeNull()
    const pseudoBlock = coarseTouchTargetMatch![1]
    expect(pseudoBlock).toContain('content: "";')
    expect(pseudoBlock).toContain('position: absolute;')
    expect(pseudoBlock).toContain('inline-size: max(100%, 44px);')
    expect(pseudoBlock).toContain('block-size: max(100%, 44px);')
    expect(pseudoBlock).toContain('transform: translate(-50%, -50%);')
    expect(pseudoBlock).toContain('background: transparent;')
    expect(pseudoBlock).not.toContain('pointer-events: none')
    expect(indexCss).not.toMatch(/\.ft-touch-target::after/)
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

  it('defines .visually-hidden:where(:not(:focus-within, :active)) and visible focus styling for .skip-link', () => {
    expect(indexCss).not.toMatch(/^\.visually-hidden\s*\{/m)
    expect(indexCss).toMatch(
      /\.visually-hidden:where\(:not\(:focus-within,\s*:active\)\)\s*\{[^}]*clip-path:\s*inset\(50%\)/,
    )
    expect(indexCss).toMatch(
      /\.skip-link:where\(:focus-within,\s*:active\)\s*\{[^}]*position:\s*fixed;/,
    )
  })
})

describe('WCAG 1.4.3 / 1.4.11 contrast token contract', () => {
  const tokens = parseRawColorTokens(indexCss)

  const getToken = (name: string): string => {
    const value = tokens.get(name)
    expect(value, `Expected raw color token ${name} to be defined in index.css`).toBeDefined()
    return value!
  }

  it('meets >= 4.5:1 for primary CTA (--ft-accent-fg on --ft-accent) in light and dark mode', () => {
    expect(contrastRatio(getToken('--ft-accent-fg-light'), getToken('--ft-accent-light'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(getToken('--ft-accent-fg-dark'), getToken('--ft-accent-dark'))).toBeGreaterThanOrEqual(4.5)
  })

  it('meets >= 4.5:1 for destructive confirmation (--ft-danger-fg on --ft-danger-text) in light and dark mode', () => {
    expect(contrastRatio(getToken('--ft-danger-fg-light'), getToken('--ft-danger-text-light'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(getToken('--ft-danger-fg-dark'), getToken('--ft-danger-text-dark'))).toBeGreaterThanOrEqual(4.5)
  })

  it('meets >= 4.5:1 for timer/completed badge (--ft-timer-btn-fg on --ft-timer-btn) in light and dark mode', () => {
    expect(contrastRatio(getToken('--ft-timer-btn-fg-light'), getToken('--ft-timer-btn-light'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(getToken('--ft-timer-btn-fg-dark'), getToken('--ft-timer-btn-dark'))).toBeGreaterThanOrEqual(4.5)
  })

  it('meets >= 4.5:1 for overdue warning badge (--ft-warn-fg on --ft-warn-text) in light and dark mode', () => {
    expect(contrastRatio(getToken('--ft-warn-fg-light'), getToken('--ft-warn-text-light'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(getToken('--ft-warn-fg-dark'), getToken('--ft-warn-text-dark'))).toBeGreaterThanOrEqual(4.5)
  })

  it('meets >= 4.5:1 for light muted text against canvas, subtle, and muted backgrounds', () => {
    const mutedLight = getToken('--ft-text-muted-light')
    expect(contrastRatio(mutedLight, getToken('--ft-bg-canvas-light'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(mutedLight, getToken('--ft-bg-subtle-light'))).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio(mutedLight, getToken('--ft-bg-muted-light'))).toBeGreaterThanOrEqual(4.5)
  })

  it('meets >= 3:1 for light and dark scrollbar thumb contrast against track and primary backgrounds', () => {
    const thumbLight = getToken('--ft-scrollbar-thumb-light')
    const thumbDark = getToken('--ft-scrollbar-thumb-dark')

    expect(contrastRatio(thumbLight, getToken('--ft-bg-subtle-light'))).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(thumbLight, getToken('--ft-bg-canvas-light'))).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(thumbDark, getToken('--ft-bg-canvas-dark'))).toBeGreaterThanOrEqual(3)
    expect(contrastRatio(thumbDark, getToken('--ft-bg-surface-dark'))).toBeGreaterThanOrEqual(3)
  })

  it('wires --ft-accent-fg, --ft-danger-fg, --ft-timer-btn-fg, --ft-warn-fg, and scrollbar-color across light-dark() and @supports not fallbacks', () => {
    expect(indexCss).toContain('--ft-accent-fg: var(--ft-accent-fg-light);')
    expect(indexCss).toContain('--ft-danger-fg: var(--ft-danger-fg-light);')
    expect(indexCss).toContain('--ft-timer-btn-fg: var(--ft-timer-btn-fg-light);')
    expect(indexCss).toContain('--ft-warn-fg: var(--ft-warn-fg-light);')
    expect(indexCss).toContain('--ft-accent-fg: light-dark(var(--ft-accent-fg-light), var(--ft-accent-fg-dark));')
    expect(indexCss).toContain('--ft-danger-fg: light-dark(var(--ft-danger-fg-light), var(--ft-danger-fg-dark));')
    expect(indexCss).toContain('--ft-timer-btn-fg: light-dark(var(--ft-timer-btn-fg-light), var(--ft-timer-btn-fg-dark));')
    expect(indexCss).toContain('--ft-warn-fg: light-dark(var(--ft-warn-fg-light), var(--ft-warn-fg-dark));')
    expect(indexCss).toContain('--ft-accent-fg: var(--ft-accent-fg-dark);')
    expect(indexCss).toContain('--ft-danger-fg: var(--ft-danger-fg-dark);')
    expect(indexCss).toContain('--ft-timer-btn-fg: var(--ft-timer-btn-fg-dark);')
    expect(indexCss).toContain('--ft-warn-fg: var(--ft-warn-fg-dark);')
    expect(indexCss).toContain(
      'scrollbar-color: light-dark(var(--ft-scrollbar-thumb-light), var(--ft-scrollbar-thumb-dark)) light-dark(var(--ft-bg-subtle-light), var(--ft-bg-canvas-dark));',
    )
    expect(indexCss).toContain('scrollbar-color: var(--ft-scrollbar-thumb-light) var(--ft-bg-subtle-light);')
    expect(indexCss).toContain('scrollbar-color: var(--ft-scrollbar-thumb-dark) var(--ft-bg-canvas-dark);')
  })

  it('removes failing text-white pairings on --ft-accent and --ft-danger-text across all source files', () => {
    const violations = findUnguardedViolations(
      /(bg-\[var\(--ft-(accent|danger-text)\)\].*\btext-white\b|\btext-white\b.*bg-\[var\(--ft-(accent|danger-text)\)\])/,
    )
    expect(violations).toEqual([])
  })
})

describe('rem typography contract', () => {
  it('replaces all fixed text-[10px] and text-[11px] utilities with rem-based utilities across all source files', () => {
    const violations = findUnguardedViolations(/text-\[1[01]px\]/)
    expect(violations).toEqual([])
  })
})

describe('SortableList scoped view transition & drop marker contract', () => {
  it('clips nested view transition groups for scrollable sortable lists', () => {
    expect(indexCss).toMatch(
      /\.ft-sortable-list\s*\{[^}]*view-transition-name:\s*match-element;[^}]*view-transition-group:\s*contain;[^}]*view-transition-class:\s*ft-sortable-list;/,
    )
    expect(indexCss).toMatch(
      /::view-transition-group-children\(\.ft-sortable-list\)\s*\{\s*overflow:\s*clip;\s*\}/,
    )
  })

  it('disables view transition animations with !important under prefers-reduced-motion: reduce', () => {
    expect(indexCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*::view-transition-group\(\*\),\s*::view-transition-old\(\*\),\s*::view-transition-new\(\*\)\s*\{\s*animation:\s*none\s*!important;\s*\}\s*\}/,
    )
  })

  it('defines fixed pointer-events-none drop marker styles with forced-colors support', () => {
    expect(indexCss).toMatch(
      /\.ft-sortable-list\[data-drop\]::before,\s*\.ft-sortable-list\[data-drop\]::after\s*\{[^}]*position:\s*fixed;[^}]*pointer-events:\s*none;/,
    )
    expect(indexCss).toMatch(/var\(--drop-x/)
    expect(indexCss).toMatch(/var\(--drop-y/)
    expect(indexCss).toMatch(/var\(--drop-w/)
    expect(indexCss).toMatch(/@media\s*\(forced-colors:\s*active\)[\s\S]*\.ft-sortable-list\[data-drop\]::after[\s\S]*Highlight/)
  })
})

describe('CSS progressive enhancement contract (scrollbar, Top Layer, forced colors)', () => {
  it('declares ::-webkit-scrollbar thumb/track fallback inside @supports not (scrollbar-color: auto) and never transitions/animates scrollbar-color', () => {
    const fallbackBlock = extractAtRuleBlock(
      indexCss,
      /@supports\s+not\s*\(\s*scrollbar-color:\s*auto\s*\)\s*\{/,
    )
    expect(fallbackBlock).not.toBeNull()
    expect(fallbackBlock!).toMatch(/::-webkit-scrollbar\s*\{[^}]*width:\s*\d+px;[^}]*height:\s*\d+px;/)
    expect(fallbackBlock!).toMatch(/::-webkit-scrollbar-thumb\s*\{[^}]*background-color:\s*var\(--ft-scrollbar-thumb\);/)
    expect(fallbackBlock!).toMatch(/::-webkit-scrollbar-track\s*\{[^}]*background-color:\s*var\(--ft-scrollbar-track\);/)
    expect(fallbackBlock!).toContain('--ft-scrollbar-thumb-light')
    expect(fallbackBlock!).toContain('--ft-scrollbar-thumb-dark')

    expect(indexCss).not.toMatch(/\b(?:transition|animation)(?:-[a-z-]+)?\s*:[^;]*scrollbar-color/)
  })

  it('defines Top Layer allow-discrete entry/exit transitions with @starting-style for dialog, ::backdrop, and [popover], and disables them under prefers-reduced-motion: reduce', () => {
    // Transition shorthand MUST NOT include allow-discrete inline; separate transition-behavior declaration follows it
    expect(indexCss).not.toMatch(/\btransition\s*:[^;]*allow-discrete/)

    const sharedTopLayerRule = extractAtRuleBlock(
      indexCss,
      /(?:^|\n)dialog,\s*dialog::backdrop,\s*\[popover\]\s*\{/,
    )
    expect(sharedTopLayerRule).not.toBeNull()
    expect(sharedTopLayerRule!).toMatch(/transition-duration:\s*0\.2s;/)
    expect(sharedTopLayerRule!).toMatch(/transition-timing-function:\s*ease-out;/)
    expect(sharedTopLayerRule!).toMatch(/transition-behavior:\s*allow-discrete;/)

    const dialogRule = extractAtRuleBlock(indexCss, /(?:^|\n)dialog\s*\{/)
    expect(dialogRule).not.toBeNull()
    expect(dialogRule!).toMatch(/opacity:\s*0;/)
    expect(dialogRule!).toMatch(/transition-property:\s*[^;]*\bdisplay\b[^;]*\boverlay\b[^;]*;/)

    const dialogOpenRule = extractAtRuleBlock(indexCss, /(?:^|\n)dialog\[open\]\s*\{/)
    expect(dialogOpenRule).not.toBeNull()
    expect(dialogOpenRule!).toMatch(/opacity:\s*1;/)
    expect(dialogOpenRule!).toMatch(/@starting-style\s*\{\s*opacity:\s*0;\s*\}/)

    const backdropRule = extractAtRuleBlock(indexCss, /(?:^|\n)dialog::backdrop\s*\{/)
    expect(backdropRule).not.toBeNull()
    expect(backdropRule!).toMatch(/background-color:\s*rgba\(23,\s*22,\s*21,\s*0\);/)
    expect(backdropRule!).toMatch(/transition-property:\s*[^;]*\bdisplay\b[^;]*\boverlay\b[^;]*;/)

    const backdropOpenRule = extractAtRuleBlock(indexCss, /(?:^|\n)dialog\[open\]::backdrop\s*\{/)
    expect(backdropOpenRule).not.toBeNull()
    expect(backdropOpenRule!).toMatch(/background-color:\s*rgba\(23,\s*22,\s*21,\s*0\.5\);/)
    expect(backdropOpenRule!).toMatch(/@starting-style\s*\{\s*background-color:\s*rgba\(23,\s*22,\s*21,\s*0\);\s*\}/)

    const popoverSectionIndex = indexCss.indexOf('/* Top-layer popover toast region */')
    expect(popoverSectionIndex).toBeGreaterThan(-1)
    const popoverRule = extractAtRuleBlock(
      indexCss.slice(popoverSectionIndex),
      /(?:^|\n)\[popover\]\s*\{/,
    )
    expect(popoverRule).not.toBeNull()
    expect(popoverRule!).toMatch(/opacity:\s*0;/)
    expect(popoverRule!).toMatch(/transition-property:\s*[^;]*\bdisplay\b[^;]*\boverlay\b[^;]*;/)

    const popoverOpenRule = extractAtRuleBlock(
      indexCss,
      /(?:^|\n)\[popover\]:is\(:popover-open,\s*\.\\:popover-open\)\s*\{/,
    )
    expect(popoverOpenRule).not.toBeNull()
    expect(popoverOpenRule!).toMatch(/display:\s*flex;/)
    expect(popoverOpenRule!).toMatch(/opacity:\s*1;/)
    expect(popoverOpenRule!).toMatch(/@starting-style\s*\{\s*opacity:\s*0;\s*\}/)

    const noPrefBlock = extractAtRuleBlock(
      indexCss,
      /@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{/,
    )
    expect(noPrefBlock).not.toBeNull()
    expect(noPrefBlock!).toMatch(/transform:\s*scale\(/)
    expect(noPrefBlock!).toMatch(/transform:\s*translateY\(/)

    expect(indexCss).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*dialog,\s*dialog::backdrop,\s*\[popover\]\s*\{\s*transition:\s*none;\s*\}\s*\}/,
    )
  })

  it('highlights selected .ft-radio-chip:has(:checked) (including data-tone variants) with Highlight border and outline in forced-colors mode', () => {
    const radioChipIndex = indexCss.indexOf('.ft-radio-chip[data-tone="teal"]:has(:checked)')
    expect(radioChipIndex).toBeGreaterThan(-1)
    const forcedColorsBlock = extractAtRuleBlock(
      indexCss.slice(radioChipIndex),
      /@media\s*\(forced-colors:\s*active\)\s*\{/,
    )
    expect(forcedColorsBlock).not.toBeNull()
    expect(forcedColorsBlock!).toMatch(/\.ft-radio-chip:has\(:checked\)/)
    expect(forcedColorsBlock!).toMatch(/\.ft-radio-chip\[data-tone\]:has\(:checked\)/)
    expect(forcedColorsBlock!).toMatch(/border-color:\s*Highlight;/)
    expect(forcedColorsBlock!).toMatch(/outline:\s*2px\s+solid\s+Highlight;/)
  })
})
