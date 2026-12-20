import { readErrorDetail } from './api'

/**
 * Formats an ISO timestamp string for API key metadata display in ko-KR.
 */
export function formatApiKeyTimestamp(iso: string | null): string {
  if (!iso) return '미사용'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Builds a ready-to-paste `mcp_config.json` snippet pointing to the current server origin.
 */
export function buildMcpConfigSnippet(rawKey: string, origin: string): string {
  const normalizedOrigin = origin.replace(/\/+$/, '')
  return JSON.stringify(
    {
      mcpServers: {
        'family-time': {
          url: `${normalizedOrigin}/mcp`,
          headers: {
            Authorization: `Bearer ${rawKey}`,
          },
        },
      },
    },
    null,
    2,
  )
}

/**
 * Copies plain text via the Async Clipboard API, returning true on success.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text) return false
  try {
    if (typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text)
      return true
    }
    return false
  } catch {
    return false
  }
}

/**
 * Sends a POST request to revoke an API key, returning the updated record or an error message.
 */
export async function postRevokeApiKey<T>(
  url: string,
  fallbackError: string,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'include',
    })
    if (!res.ok) {
      return { ok: false, error: await readErrorDetail(res, fallbackError) }
    }
    return { ok: true, data: (await res.json()) as T }
  } catch {
    return { ok: false, error: fallbackError }
  }
}
