import { useCallback, useRef, useState } from 'react'

/**
 * Manages sheet-level submission/validation error state alongside the scroll container ref,
 * resetting `scrollTop = 0` whenever an error is shown so top `role="alert"` banners stay visible.
 */
export function useScrollableError() {
  const scrollBodyRef = useRef<HTMLDivElement | null>(null)
  const [error, setError] = useState<string | null>(null)

  const showError = useCallback((message: string) => {
    setError(message)
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0
    }
  }, [])

  const clearError = useCallback(() => {
    setError(null)
  }, [])

  return { error, scrollBodyRef, showError, clearError }
}
