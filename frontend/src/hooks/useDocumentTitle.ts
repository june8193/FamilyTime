import { useEffect } from 'react'

export const BASE_DOCUMENT_TITLE = 'FamilyTime'

export function formatDocumentTitle(subtitle?: string | null): string {
  const trimmed = subtitle?.trim()
  return trimmed ? `${BASE_DOCUMENT_TITLE} - ${trimmed}` : BASE_DOCUMENT_TITLE
}

/**
 * Synchronizes `document.title` with the current screen or active tracker subtitle
 * and restores `BASE_DOCUMENT_TITLE` on unmount.
 */
export function useDocumentTitle(subtitle?: string | null, enabled = true): void {
  useEffect(() => {
    if (!enabled) return
    document.title = formatDocumentTitle(subtitle)
    return () => {
      document.title = BASE_DOCUMENT_TITLE
    }
  }, [subtitle, enabled])
}
