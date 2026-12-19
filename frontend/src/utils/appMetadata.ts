export interface ChangelogItem {
  category: 'Added' | 'Changed' | 'Fixed' | string
  text: string
}

export interface ChangelogRelease {
  version: string
  releaseDate: string
  items: ChangelogItem[]
}

export interface AppMetadata {
  version: string
  buildId: string
  releaseDate: string | null
  changelog: ChangelogRelease[]
}

export interface VersionManifest {
  version: string
  buildId: string
}

const RELEASE_HEADER_RE = /^##\s+\[([^\]]+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?\s*$/
const CATEGORY_HEADER_RE = /^###\s+(.+?)\s*$/
const TOP_LEVEL_BULLET_RE = /^[-*]\s+(.+)$/
const WRAPPED_BACKLOG_LINK_RE = /\s*\(\s*\[[^\]]*\]\([^)]*\.backlog\/[^)]*\)\s*\)/g
const INLINE_BACKLOG_LINK_RE = /\s*\[[^\]]*\]\([^)]*\.backlog\/[^)]*\)/g

function stripInternalBacklogLinks(text: string): string {
  return text
    .replace(WRAPPED_BACKLOG_LINK_RE, '')
    .replace(INLINE_BACKLOG_LINK_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

export function parseChangelog(markdown: string): ChangelogRelease[] {
  if (!markdown.trim()) {
    return []
  }

  const releases: ChangelogRelease[] = []
  let currentRelease: ChangelogRelease | null = null
  let currentCategory: string | null = null

  const lines = markdown.split(/\r?\n/)
  for (const line of lines) {
    const releaseMatch = RELEASE_HEADER_RE.exec(line)
    if (releaseMatch) {
      currentRelease = {
        version: releaseMatch[1].trim(),
        releaseDate: releaseMatch[2] ?? '',
        items: [],
      }
      releases.push(currentRelease)
      currentCategory = null
      continue
    }

    if (!currentRelease) {
      continue
    }

    const categoryMatch = CATEGORY_HEADER_RE.exec(line)
    if (categoryMatch) {
      currentCategory = categoryMatch[1].trim()
      continue
    }

    if (!currentCategory) {
      continue
    }

    const bulletMatch = TOP_LEVEL_BULLET_RE.exec(line)
    if (bulletMatch) {
      const cleanedText = stripInternalBacklogLinks(bulletMatch[1])
      if (cleanedText) {
        currentRelease.items.push({
          category: currentCategory,
          text: cleanedText,
        })
      }
    }
  }

  return releases
}

function normalizeVersion(version: string): string {
  return version.trim().replace(/^v/i, '')
}

export function buildAppMetadata(version: string, changelogMarkdown: string, buildId = ''): AppMetadata {
  const normalizedVersion = normalizeVersion(version)
  const changelog = parseChangelog(changelogMarkdown)

  const matchingRelease = changelog.find(
    (release) => normalizeVersion(release.version) === normalizedVersion && release.releaseDate !== '',
  )
  const fallbackRelease = changelog.find((release) => release.releaseDate !== '')

  return {
    version: normalizedVersion,
    buildId,
    releaseDate: matchingRelease?.releaseDate ?? fallbackRelease?.releaseDate ?? null,
    changelog,
  }
}

export function buildVersionManifest(metadata: Pick<AppMetadata, 'version' | 'buildId'>): VersionManifest {
  return {
    version: metadata.version,
    buildId: metadata.buildId,
  }
}

export function formatAppVersionLabel(metadata: Pick<AppMetadata, 'version' | 'releaseDate'>): string {
  const versionLabel = `v${metadata.version}`
  return metadata.releaseDate ? `${versionLabel} · ${metadata.releaseDate}` : versionLabel
}
