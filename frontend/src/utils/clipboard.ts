export type CopyAsyncTextResult<T> =
  | { status: 'copied'; value: T }
  | { status: 'fetch_failed' }
  | { status: 'clipboard_failed'; value: T }

function resolveNonEmptyText<T>(
  value: T | null,
  extractText: (value: T) => string | null | undefined,
): string | null {
  if (!value) return null
  const text = extractText(value)
  return text ? text : null
}

/**
 * Copies text produced by an async loader while preserving the browser user-gesture context.
 * When `ClipboardItem` and `navigator.clipboard.write` are supported, `clipboard.write` is
 * invoked synchronously with a Promise-backed `Blob` (required by iOS Safari Standalone PWA).
 * Falls back to `navigator.clipboard.writeText` after awaiting the loader otherwise.
 */
export async function copyAsyncTextWithGesture<T>(
  load: () => Promise<T | null>,
  extractText: (value: T) => string | null | undefined,
): Promise<CopyAsyncTextResult<T>> {
  const canUseClipboardItem =
    typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function'

  const loadPromise = load()
  let writePromise: Promise<void> | null = null

  if (canUseClipboardItem) {
    const blobPromise = loadPromise.then((value) => {
      const text = resolveNonEmptyText(value, extractText)
      if (!text) {
        throw new Error('Failed to fetch content for clipboard')
      }
      return new Blob([text], { type: 'text/plain' })
    })
    writePromise = navigator.clipboard.write([
      new ClipboardItem({ 'text/plain': blobPromise }),
    ])
    // Prevent unhandled rejection when short-circuiting on fetch failure
    writePromise.catch(() => {})
  }

  const value = await loadPromise
  const text = resolveNonEmptyText(value, extractText)
  if (!value || !text) {
    return { status: 'fetch_failed' }
  }

  try {
    if (writePromise) {
      await writePromise
    } else if (typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text)
    } else {
      throw new Error('Clipboard unavailable')
    }
    return { status: 'copied', value }
  } catch {
    return { status: 'clipboard_failed', value }
  }
}
