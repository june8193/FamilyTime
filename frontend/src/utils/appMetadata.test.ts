import { describe, expect, it } from 'vitest'
import { appMetadata } from 'virtual:app-metadata'
import { buildAppMetadata, buildVersionManifest, formatAppVersionLabel, parseChangelog } from './appMetadata'

describe('appMetadata parser', () => {
  it('parses Keep a Changelog releases, dates, and Added/Changed/Fixed items', () => {
    const markdown = `# Changelog

## [1.2.0] - 2026-12-18

### Added
- **새 기능 추가**
  - 하위 설명은 별도 최상위 항목으로 분리하지 않음

### Changed
- **기존 동작 개선**

### Fixed
- **버그 수정**

## [1.1.0] - 2026-12-17

### Added
- **이전 기능**
`

    const releases = parseChangelog(markdown)

    expect(releases).toEqual([
      {
        version: '1.2.0',
        releaseDate: '2026-12-18',
        items: [
          { category: 'Added', text: '**새 기능 추가**' },
          { category: 'Changed', text: '**기존 동작 개선**' },
          { category: 'Fixed', text: '**버그 수정**' },
        ],
      },
      {
        version: '1.1.0',
        releaseDate: '2026-12-17',
        items: [{ category: 'Added', text: '**이전 기능**' }],
      },
    ])
  })

  it('strips internal .backlog/ markdown links from user-facing item text', () => {
    const markdown = `## [1.2.0] - 2026-12-18

### Added
- **데스크탑·모바일 UI 전면 개편 (Warm Paper 테마)** ([상세 스펙](.backlog/done/ui-redesign-whitelist-timer/spec.md))
- **다른 기능** [내부 링크](.backlog/app-settings-and-version/spec.md) 요약
`

    const releases = parseChangelog(markdown)

    expect(releases[0]?.items).toEqual([
      { category: 'Added', text: '**데스크탑·모바일 UI 전면 개편 (Warm Paper 테마)**' },
      { category: 'Added', text: '**다른 기능** 요약' },
    ])
  })

  it('resolves releaseDate by matching version, falling back to top release date or null', () => {
    const markdown = `## [1.2.0] - 2026-12-18

### Added
- 최신 항목

## [1.1.0] - 2026-12-17

### Added
- 이전 항목
`

    expect(buildAppMetadata('1.1.0', markdown).releaseDate).toBe('2026-12-17')
    expect(buildAppMetadata('1.3.0', markdown).releaseDate).toBe('2026-12-18')
    expect(buildAppMetadata('1.2.0', '', 'build-xyz')).toEqual({
      version: '1.2.0',
      buildId: 'build-xyz',
      releaseDate: null,
      changelog: [],
    })
    expect(buildVersionManifest({ version: '1.2.0', buildId: 'build-xyz' })).toEqual({
      version: '1.2.0',
      buildId: 'build-xyz',
    })
  })

  it('handles releases without a date safely', () => {
    const markdown = `## [Unreleased]

### Added
- 작업 중 항목
`

    const metadata = buildAppMetadata('1.2.0', markdown)
    expect(metadata.releaseDate).toBeNull()
    expect(metadata.changelog).toEqual([
      {
        version: 'Unreleased',
        releaseDate: '',
        items: [{ category: 'Added', text: '작업 중 항목' }],
      },
    ])
  })

  it('provides repository package version, non-empty buildId, and CHANGELOG metadata via virtual:app-metadata', () => {
    expect(appMetadata.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(appMetadata.buildId).toBeTruthy()
    expect(appMetadata.releaseDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(appMetadata.changelog.length).toBeGreaterThan(0)
    const allTexts = appMetadata.changelog.flatMap((release) => release.items.map((item) => item.text))
    expect(allTexts.some((text) => text.includes('.backlog/'))).toBe(false)
  })

  it('formats app version label with releaseDate when present and omits separator when null', () => {
    expect(formatAppVersionLabel({ version: '1.2.0', releaseDate: '2026-12-18' })).toBe('v1.2.0 · 2026-12-18')
    expect(formatAppVersionLabel({ version: '1.2.0', releaseDate: null })).toBe('v1.2.0')
  })
})
