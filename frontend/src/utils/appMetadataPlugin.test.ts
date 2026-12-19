import { describe, expect, it, vi } from 'vitest'
import { appMetadataPlugin } from './appMetadataPlugin'

function loadVirtualMetadata(plugin: ReturnType<typeof appMetadataPlugin>) {
  const resolveId = plugin.resolveId as (id: string) => string | undefined
  const resolvedId = resolveId('virtual:app-metadata')
  expect(resolvedId).toBe('\0virtual:app-metadata')

  const load = plugin.load as (this: { addWatchFile: (path: string) => void }, id: string) => string | undefined
  const code = load.call({ addWatchFile: vi.fn() }, resolvedId!)
  expect(code).toBeDefined()

  const match = /^export const appMetadata = (.+)\n/.exec(code!)
  expect(match).not.toBeNull()
  return JSON.parse(match![1]) as { version: string; buildId: string }
}

describe('appMetadataPlugin contract', () => {
  it('emits version.json in generateBundle matching virtual:app-metadata version and buildId', () => {
    const plugin = appMetadataPlugin()
    const metadata = loadVirtualMetadata(plugin)

    const emitFile = vi.fn()
    const generateBundle = plugin.generateBundle as unknown as (this: { emitFile: typeof emitFile }) => void
    generateBundle.call({ emitFile })

    expect(emitFile).toHaveBeenCalledTimes(1)
    const emitted = emitFile.mock.calls[0][0] as { type: string; fileName: string; source: string }
    expect(emitted.type).toBe('asset')
    expect(emitted.fileName).toBe('version.json')
    expect(JSON.parse(emitted.source)).toEqual({
      version: metadata.version,
      buildId: metadata.buildId,
    })
  })

  it('generates a distinct buildId for each plugin instantiation', () => {
    const first = loadVirtualMetadata(appMetadataPlugin())
    const second = loadVirtualMetadata(appMetadataPlugin())

    expect(first.buildId).toBeTruthy()
    expect(second.buildId).toBeTruthy()
    expect(first.buildId).not.toBe(second.buildId)
  })

  it('serves /version.json in configureServer with no-cache header matching appMetadata', () => {
    const plugin = appMetadataPlugin()
    const metadata = loadVirtualMetadata(plugin)

    const middlewares: Array<{ route: string; handler: (req: unknown, res: unknown) => void }> = []
    const configureServer = plugin.configureServer as (server: {
      middlewares: { use: (route: string, handler: (req: unknown, res: unknown) => void) => void }
    }) => void

    configureServer({
      middlewares: {
        use(route, handler) {
          middlewares.push({ route, handler })
        },
      },
    })

    const versionRoute = middlewares.find((m) => m.route === '/version.json')
    expect(versionRoute).toBeDefined()

    const headers: Record<string, string> = {}
    let body = ''
    const res = {
      statusCode: 0,
      setHeader(name: string, value: string) {
        headers[name.toLowerCase()] = value
      },
      end(chunk: string) {
        body = chunk
      },
    }

    versionRoute!.handler({}, res)

    expect(res.statusCode).toBe(200)
    expect(headers['content-type']).toBe('application/json; charset=utf-8')
    expect(headers['cache-control']).toBe('no-cache')
    expect(JSON.parse(body)).toEqual({
      version: metadata.version,
      buildId: metadata.buildId,
    })
  })
})
