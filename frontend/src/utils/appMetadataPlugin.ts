import { randomUUID } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { buildAppMetadata, buildVersionManifest } from './appMetadata.ts'

const VIRTUAL_MODULE_ID = 'virtual:app-metadata'
const RESOLVED_VIRTUAL_MODULE_ID = `\0${VIRTUAL_MODULE_ID}`

function readTextOrEmpty(filePath: string): string {
  try {
    return fs.readFileSync(filePath, 'utf8')
  } catch {
    return ''
  }
}

function readPackageVersion(packageJsonPath: string): string {
  try {
    const raw = fs.readFileSync(packageJsonPath, 'utf8')
    const parsed = JSON.parse(raw) as { version?: unknown }
    return typeof parsed.version === 'string' ? parsed.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

export function appMetadataPlugin(): Plugin {
  const currentDir = path.dirname(fileURLToPath(import.meta.url))
  const frontendRoot = path.resolve(currentDir, '..', '..')
  const repoRoot = path.resolve(frontendRoot, '..')
  const packageJsonPath = path.join(frontendRoot, 'package.json')
  const changelogPath = path.join(repoRoot, 'CHANGELOG.md')
  const buildId = randomUUID()

  function readCurrentMetadata() {
    const version = readPackageVersion(packageJsonPath)
    const changelogMarkdown = readTextOrEmpty(changelogPath)
    return buildAppMetadata(version, changelogMarkdown, buildId)
  }

  return {
    name: 'familytime-app-metadata',
    resolveId(id) {
      if (id === VIRTUAL_MODULE_ID) {
        return RESOLVED_VIRTUAL_MODULE_ID
      }
      return undefined
    },
    load(id) {
      if (id !== RESOLVED_VIRTUAL_MODULE_ID) {
        return undefined
      }

      if (fs.existsSync(packageJsonPath)) {
        this.addWatchFile(packageJsonPath)
      }
      if (fs.existsSync(changelogPath)) {
        this.addWatchFile(changelogPath)
      }

      const metadata = readCurrentMetadata()

      return `export const appMetadata = ${JSON.stringify(metadata)}\nexport default appMetadata\n`
    },
    configureServer(server) {
      server.middlewares.use('/version.json', (_req, res) => {
        const manifest = buildVersionManifest(readCurrentMetadata())
        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json; charset=utf-8')
        res.setHeader('Cache-Control', 'no-cache')
        res.end(JSON.stringify(manifest))
      })
    },
    generateBundle() {
      const manifest = buildVersionManifest(readCurrentMetadata())
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(manifest, null, 2),
      })
    },
  }
}
