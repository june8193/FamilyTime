import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin } from 'vite'
import { buildAppMetadata } from './appMetadata.ts'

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

      const version = readPackageVersion(packageJsonPath)
      const changelogMarkdown = readTextOrEmpty(changelogPath)
      const metadata = buildAppMetadata(version, changelogMarkdown)

      return `export const appMetadata = ${JSON.stringify(metadata)}\nexport default appMetadata\n`
    },
  }
}
